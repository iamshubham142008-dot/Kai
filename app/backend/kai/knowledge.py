"""Local Personal Knowledge Engine 2.0 (Kai 1.7.0).

Pure-Python extractors (PDF, DOCX + tables, PPTX + speaker notes, XLSX + sheet names,
Markdown/TXT/Code) + hybrid semantic search (BM25 + stemming + local concept graph +
char n-gram cosine + optional local Ollama neural embeddings) + collections +
auto-summary/topics + incremental sync. All data stored encrypted in kai.sqlite.
"""

import hashlib
import json
import math
import os
import re
import subprocess
import sys
import time
import xml.etree.ElementTree as ET
import zipfile
import zlib
from collections import Counter
from pathlib import Path

from kai import semantic

TEXT_EXTENSIONS = {
    ".txt", ".md", ".markdown", ".rst", ".csv", ".tsv", ".json", ".yaml", ".yml",
    ".toml", ".ini", ".cfg", ".log", ".sql", ".py", ".js", ".mjs", ".cjs", ".jsx",
    ".ts", ".tsx", ".html", ".htm", ".css", ".scss", ".xml", ".svg", ".sh", ".ps1",
    ".bat", ".c", ".h", ".cpp", ".hpp", ".java", ".go", ".rs", ".rb", ".php",
}
DOC_EXTENSIONS = TEXT_EXTENSIONS | {".docx", ".pptx", ".xlsx", ".pdf"}
MAX_FILE_BYTES = 24 * 1024 * 1024
MAX_TEXT_CHARS = 350_000
MAX_CHUNKS_PER_DOC = 240
SKIP_DIRS = {
    "node_modules", ".git", "__pycache__", ".venv", "venv", "dist", "build",
    "$recycle.bin", "system volume information", ".next", ".cache",
}
LIGATURES = str.maketrans({
    "\ufb00": "ff", "\ufb01": "fi", "\ufb02": "fl", "\ufb03": "ffi", "\ufb04": "ffl",
    "\u2018": "'", "\u2019": "'", "\u201c": '"', "\u201d": '"', "\u2013": "-", "\u2014": "—",
    "\u00a0": " ",
})


def _clean_text(text):
    text = str(text or "").translate(LIGATURES).replace("\r\n", "\n").replace("\r", "\n").replace("\x00", "")
    text = re.sub(r"[ \t\f\v]+", " ", text)
    text = re.sub(r"\n{3,}", "\n\n", text)
    return text.strip()


def _extract_docx(path):
    sections = []
    with zipfile.ZipFile(path, "r") as zf:
        names = set(zf.namelist())
        if "word/document.xml" not in names:
            raise ValueError("Invalid DOCX archive.")
        root = ET.fromstring(zf.read("word/document.xml"))
        blocks = []
        body = next((el for el in root.iter() if el.tag.split("}")[-1] == "body"), root)
        for child in body:
            tag = child.tag.split("}")[-1]
            if tag == "p":
                txt = "".join(t.text or "" for t in child.iter() if t.tag.split("}")[-1] == "t").strip()
                if txt:
                    blocks.append(txt)
            elif tag == "tbl":
                for tr in child:
                    if tr.tag.split("}")[-1] != "tr":
                        continue
                    cells = []
                    for tc in tr:
                        if tc.tag.split("}")[-1] != "tc":
                            continue
                        cell_txt = " ".join(
                            (t.text or "").strip()
                            for t in tc.iter()
                            if t.tag.split("}")[-1] == "t" and (t.text or "").strip()
                        )
                        if cell_txt:
                            cells.append(cell_txt)
                    if cells:
                        blocks.append(" | ".join(cells))
        if blocks:
            cur, cur_len, sec = [], 0, 1
            for b in blocks:
                cur.append(b)
                cur_len += len(b) + 1
                if cur_len >= 1200:
                    sections.append((f"Section {sec}", "\n".join(cur)))
                    cur, cur_len, sec = [], 0, sec + 1
            if cur:
                sections.append((f"Section {sec}", "\n".join(cur)))
    return sections


def _extract_pptx(path):
    sections = []
    with zipfile.ZipFile(path, "r") as zf:
        names = set(zf.namelist())
        slides = sorted(
            (n for n in names if re.fullmatch(r"ppt/slides/slide\d+\.xml", n)),
            key=lambda n: int(re.search(r"(\d+)", n).group(1)),
        )
        for name in slides:
            num = int(re.search(r"(\d+)", name).group(1))
            root = ET.fromstring(zf.read(name))
            texts = [
                (t.text or "").strip()
                for t in root.iter()
                if t.tag.split("}")[-1] == "t" and (t.text or "").strip()
            ]
            # Include speaker notes when present
            note_name = f"ppt/notesSlides/notesSlide{num}.xml"
            if note_name in names:
                try:
                    nroot = ET.fromstring(zf.read(note_name))
                    ntexts = [
                        (t.text or "").strip()
                        for t in nroot.iter()
                        if t.tag.split("}")[-1] == "t" and (t.text or "").strip()
                    ]
                    if ntexts:
                        texts.append("[Speaker Notes] " + " ".join(ntexts))
                except ET.ParseError:
                    pass
            if texts:
                sections.append((f"Slide {num}", "\n".join(texts)))
    return sections


def _extract_xlsx(path):
    sections = []
    with zipfile.ZipFile(path, "r") as zf:
        names = set(zf.namelist())
        sheet_names = {}
        if "xl/workbook.xml" in names:
            try:
                wb = ET.fromstring(zf.read("xl/workbook.xml"))
                for idx, el in enumerate((e for e in wb.iter() if e.tag.split("}")[-1] == "sheet"), 1):
                    if el.attrib.get("name"):
                        sheet_names[idx] = el.attrib["name"][:40]
            except ET.ParseError:
                pass
        shared = []
        if "xl/sharedStrings.xml" in names:
            sroot = ET.fromstring(zf.read("xl/sharedStrings.xml"))
            for si in sroot.iter():
                if si.tag.split("}")[-1] == "si":
                    shared.append("".join(t.text or "" for t in si.iter() if t.tag.split("}")[-1] == "t"))
        sheets = sorted(
            (n for n in names if re.fullmatch(r"xl/worksheets/sheet\d+\.xml", n)),
            key=lambda n: int(re.search(r"(\d+)", n).group(1)),
        )
        for idx, sname in enumerate(sheets[:12], 1):
            root = ET.fromstring(zf.read(sname))
            rows_out = []
            for row in root.iter():
                if row.tag.split("}")[-1] != "row":
                    continue
                vals = []
                for c in row:
                    if c.tag.split("}")[-1] != "c":
                        continue
                    ctype = c.attrib.get("t", "")
                    v_el = next((ch for ch in c if ch.tag.split("}")[-1] == "v"), None)
                    is_el = next((ch for ch in c if ch.tag.split("}")[-1] == "is"), None)
                    if ctype == "s" and v_el is not None and (v_el.text or "").isdigit():
                        sidx = int(v_el.text)
                        if 0 <= sidx < len(shared):
                            vals.append(shared[sidx])
                    elif ctype == "inlineStr" and is_el is not None:
                        vals.append("".join(t.text or "" for t in is_el.iter() if t.tag.split("}")[-1] == "t"))
                    elif v_el is not None and v_el.text:
                        vals.append(v_el.text)
                if vals:
                    rows_out.append(" | ".join(vals[:20]))
                if len(rows_out) >= 200:
                    break
            if rows_out:
                label = sheet_names.get(idx) or f"Sheet {idx}"
                sections.append((label, "\n".join(rows_out)))
    return sections


def _decode_pdf_literal(raw_bytes):
    out = bytearray()
    i = 0
    n = len(raw_bytes)
    esc = {ord("n"): 10, ord("r"): 13, ord("t"): 9, ord("b"): 8, ord("f"): 12, ord("("): 40, ord(")"): 41, ord("\\"): 92}
    while i < n:
        ch = raw_bytes[i]
        if ch == 92 and i + 1 < n:
            nxt = raw_bytes[i + 1]
            if nxt in esc:
                out.append(esc[nxt])
                i += 2
            elif 48 <= nxt <= 55:
                digits = re.match(rb"[0-7]{1,3}", raw_bytes[i + 1:i + 4])
                if digits:
                    out.append(int(digits.group(0), 8) & 0xFF)
                    i += 1 + len(digits.group(0))
                else:
                    i += 2
            elif nxt in (10, 13):
                i += 2 + (1 if nxt == 13 and i + 2 < n and raw_bytes[i + 2] == 10 else 0)
            else:
                out.append(nxt)
                i += 2
        else:
            out.append(ch)
            i += 1
    if out.startswith(b"\xfe\xff"):
        return out[2:].decode("utf-16-be", errors="ignore")
    try:
        return out.decode("utf-8")
    except UnicodeDecodeError:
        return out.decode("latin-1", errors="ignore")


def _parse_tounicode_cmap(stream_bytes):
    mapping = {}
    text = stream_bytes.decode("latin-1", errors="ignore")
    for block in re.findall(r"beginbfchar(.*?)endbfchar", text, re.S):
        for src, dst in re.findall(r"<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>", block):
            try:
                mapping[src.upper()] = bytes.fromhex(dst).decode("utf-16-be", errors="ignore")
            except ValueError:
                pass
    for block in re.findall(r"beginbfrange(.*?)endbfrange", text, re.S):
        for s_hex, e_hex, d_hex in re.findall(r"<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>", block):
            try:
                start, end = int(s_hex, 16), int(e_hex, 16)
                dst_start = int(d_hex, 16)
                width = len(s_hex)
                if 0 <= end - start <= 512:
                    for code in range(start, end + 1):
                        mapping[f"{code:0{width}X}"] = chr(dst_start + (code - start))
            except ValueError:
                pass
    return mapping


def _decode_pdf_hex(hex_bytes, cmap):
    hx = re.sub(rb"\s+", b"", hex_bytes).decode("ascii", errors="ignore").upper()
    if len(hx) % 2 == 1:
        hx += "0"
    if cmap:
        for step in (4, 2):
            if len(hx) % step == 0:
                pieces = [cmap.get(hx[i:i + step]) for i in range(0, len(hx), step)]
                if any(p is not None for p in pieces):
                    return "".join(p if p is not None else "" for p in pieces)
    try:
        raw = bytes.fromhex(hx)
        if raw.startswith(b"\xfe\xff"):
            return raw[2:].decode("utf-16-be", errors="ignore")
        return raw.decode("latin-1", errors="ignore")
    except ValueError:
        return ""


def _extract_pdf_text_from_stream(data, cmap):
    chunks = []
    pos = 0
    n = len(data)
    while pos < n:
        if data[pos:pos + 1] == b"(":
            depth = 1
            start = pos + 1
            pos += 1
            while pos < n and depth > 0:
                b = data[pos]
                if b == 92:
                    pos += 2
                    continue
                if b == 40:
                    depth += 1
                elif b == 41:
                    depth -= 1
                pos += 1
            raw_str = data[start:pos - 1]
            tail = data[pos:pos + 12].lstrip()
            if tail.startswith((b"Tj", b"'", b'"')):
                t = _decode_pdf_literal(raw_str)
                if t.strip():
                    chunks.append(t)
        elif data[pos:pos + 1] == b"<" and data[pos + 1:pos + 2] != b"<":
            end = data.find(b">", pos + 1)
            if end == -1:
                break
            raw_hex = data[pos + 1:end]
            pos = end + 1
            tail = data[pos:pos + 12].lstrip()
            if tail.startswith((b"Tj", b"'", b'"')):
                t = _decode_pdf_hex(raw_hex, cmap)
                if t.strip():
                    chunks.append(t)
        elif data[pos:pos + 1] == b"[":
            end = data.find(b"]", pos + 1)
            if end != -1 and end - pos < 16000:
                tail = data[end + 1:end + 14].lstrip()
                if tail.startswith(b"TJ"):
                    arr = data[pos + 1:end]
                    parts = []
                    j = 0
                    while j < len(arr):
                        if arr[j:j + 1] == b"(":
                            d2, s2 = 1, j + 1
                            j += 1
                            while j < len(arr) and d2 > 0:
                                if arr[j] == 92:
                                    j += 2
                                    continue
                                if arr[j] == 40:
                                    d2 += 1
                                elif arr[j] == 41:
                                    d2 -= 1
                                j += 1
                            parts.append(_decode_pdf_literal(arr[s2:j - 1]))
                        elif arr[j:j + 1] == b"<":
                            e2 = arr.find(b">", j + 1)
                            if e2 == -1:
                                break
                            parts.append(_decode_pdf_hex(arr[j + 1:e2], cmap))
                            j = e2 + 1
                        else:
                            m_num = re.match(rb"(-?\d+(?:\.\d+)?)", arr[j:])
                            if m_num:
                                try:
                                    if float(m_num.group(1)) <= -180:
                                        parts.append(" ")
                                except ValueError:
                                    pass
                                j += len(m_num.group(0))
                            else:
                                j += 1
                    joined = "".join(parts).strip()
                    if joined:
                        chunks.append(joined)
                    pos = end + 1
                    continue
            pos += 1
        elif data[pos:pos + 2] == b"ET" or data[pos:pos + 2] == b"T*":
            chunks.append("\n")
            pos += 2
        else:
            pos += 1
    out = re.sub(r"[ \t]+", " ", " ".join(chunks))
    out = re.sub(r" *\n *", "\n", out)
    out = "".join(ch for ch in out if ch == "\n" or ord(ch) >= 32)
    return _clean_text(out)


def ocr_pdf_winrt(path, max_pages=25, timeout=90):
    """Run offline Windows 10/11 built-in WinRT PdfDocument + OcrEngine on a scanned PDF."""
    if sys.platform != "win32":
        return [], "needs_ocr"
    script = Path(__file__).with_name("ocr.ps1")
    if not script.is_file():
        return [], "needs_ocr"
    sys_root = os.environ.get("SystemRoot", r"C:\Windows")
    ps = os.path.join(sys_root, "System32", "WindowsPowerShell", "v1.0", "powershell.exe")
    if not os.path.isfile(ps):
        ps = "powershell.exe"
    try:
        proc = subprocess.run(
            [
                ps, "-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass",
                "-File", str(script), "-PdfPath", str(Path(path).resolve()),
                "-MaxPages", str(max_pages),
            ],
            capture_output=True,
            timeout=timeout,
            creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
        )
        raw_out = proc.stdout.decode("utf-8", errors="ignore").strip()
        if not raw_out:
            return [], "needs_ocr"
        last_line = raw_out.splitlines()[-1]
        data = json.loads(last_line)
        if not data.get("ok"):
            return [], "needs_ocr"
        sections = []
        for entry in data.get("pages") or []:
            txt = _clean_text(entry.get("text", ""))
            if len(txt) >= 4:
                sections.append((f"Page {int(entry.get('page', len(sections) + 1))} (OCR)", txt))
        if not sections:
            return [], "needs_ocr"
        return sections, "ok_ocr"
    except (OSError, subprocess.SubprocessError, ValueError, json.JSONDecodeError):
        return [], "needs_ocr"


def _extract_pdf(path, allow_ocr=True):
    raw = path.read_bytes()
    if not raw.startswith(b"%PDF-"):
        raise ValueError("Not a valid PDF file.")
    if re.search(rb"/Encrypt\s+\d+\s+\d+\s+R", raw):
        return [], "encrypted"

    decompressed = []
    cmap = {}
    for m in re.finditer(rb"stream\r?\n(.*?)\r?\n?endstream", raw, re.S):
        body = m.group(1)
        head = raw[max(0, m.start() - 360):m.start()]
        if b"/FlateDecode" in head:
            try:
                data = zlib.decompress(body)
            except zlib.error:
                try:
                    data = zlib.decompress(body.strip(b"\r\n"))
                except zlib.error:
                    continue
        else:
            data = body
        if b"beginbfchar" in data or b"beginbfrange" in data:
            cmap.update(_parse_tounicode_cmap(data))
        else:
            decompressed.append(data)

    sections = []
    page_idx = 0
    for data in decompressed:
        if b"BT" not in data or (b"Tj" not in data and b"TJ" not in data):
            continue
        txt = _extract_pdf_text_from_stream(data, cmap)
        readable = sum(1 for ch in txt if ch.isalnum() or ch.isspace() or ch in ".,;:!?-()/'\"")
        if len(txt) >= 12 and readable / max(1, len(txt)) >= 0.72:
            page_idx += 1
            sections.append((f"Page {page_idx}", txt))
        if len(sections) >= 120:
            break
    if not sections:
        if allow_ocr:
            return ocr_pdf_winrt(path)
        return [], "needs_ocr"
    return sections, "ok"


def _strip_html(raw_html):
    text = re.sub(r"<(script|style)[^>]*>.*?</\1>", " ", raw_html, flags=re.S | re.I)
    text = re.sub(r"<[^>]+>", " ", text)
    return _clean_text(text)


def extract_document(file_path, allow_ocr=True):
    """Return dict(title, path, ext, size, mtime, status, sections=[(locator, text)])."""
    p = Path(file_path)
    if not p.is_file():
        raise ValueError(f"File not found: {p.name}")
    ext = p.suffix.lower()
    if ext not in DOC_EXTENSIONS:
        raise ValueError(f"Unsupported file format: {ext or '(none)'}")
    stat = p.stat()
    if stat.st_size > MAX_FILE_BYTES:
        raise ValueError(f"{p.name} exceeds 24 MB limit.")

    status = "ok"
    if ext == ".docx":
        sections = _extract_docx(p)
    elif ext == ".pptx":
        sections = _extract_pptx(p)
    elif ext == ".xlsx":
        sections = _extract_xlsx(p)
    elif ext == ".pdf":
        sections, status = _extract_pdf(p, allow_ocr=allow_ocr)
    else:
        raw = p.read_bytes()
        if b"\x00" in raw[:4096]:
            raise ValueError(f"{p.name} appears to be a binary file.")
        decoded = raw.decode("utf-8", errors="ignore")[:MAX_TEXT_CHARS]
        text = _strip_html(decoded) if ext in (".html", ".htm") else _clean_text(decoded)
        lines = text.split("\n")
        sections = []
        step = 45
        for i in range(0, len(lines), step):
            block = "\n".join(lines[i:i + step]).strip()
            if block:
                sections.append((f"Lines {i + 1}–{min(len(lines), i + step)}", block))

    return dict(
        path=str(p.resolve()),
        title=p.name,
        ext=ext,
        size=stat.st_size,
        mtime=int(stat.st_mtime * 1000),
        status=status,
        sections=sections,
    )


def chunk_sections(sections, chunk_size=900, overlap=120):
    chunks = []
    for locator, text in sections:
        clean = _clean_text(text)
        if not clean:
            continue
        if len(clean) <= chunk_size:
            chunks.append(dict(locator=locator, text=clean))
        else:
            start = 0
            while start < len(clean) and len(chunks) < MAX_CHUNKS_PER_DOC:
                end = min(len(clean), start + chunk_size)
                if end < len(clean):
                    ws = clean.rfind(" ", start + chunk_size // 2, end)
                    if ws > start:
                        end = ws
                piece = clean[start:end].strip()
                if piece:
                    chunks.append(dict(locator=locator, text=piece))
                if end >= len(clean):
                    break
                start = max(end - overlap, start + 1)
        if len(chunks) >= MAX_CHUNKS_PER_DOC:
            break
    return chunks


def doc_id_for(file_path):
    return "doc-" + hashlib.sha256(str(Path(file_path).resolve()).lower().encode("utf-8")).hexdigest()[:16]


def clean_collection(name):
    val = re.sub(r"\s+", " ", str(name or "").strip())[:40]
    return val or "General"


def build_doc_record(file_path, collection="General", existing=None):
    p = Path(file_path)
    if existing and p.is_file():
        st = p.stat()
        if existing.get("size") == st.st_size and existing.get("mtime") == int(st.st_mtime * 1000) and existing.get("topics") is not None and existing.get("status") != "needs_ocr":
            return existing
    info = extract_document(file_path)
    chunks = chunk_sections(info["sections"])
    doc_id = doc_id_for(info["path"])
    full_text = "\n\n".join(c["text"] for c in chunks[:20])
    topics, summary, word_count, reading_min = semantic.extract_topics_and_summary(full_text)
    preview = summary or (chunks[0]["text"][:260] if chunks else "")
    total_chars = sum(len(c["text"]) for c in chunks)
    col = clean_collection(collection or (existing.get("collection") if existing else "General"))
    return dict(
        id=doc_id,
        title=info["title"],
        path=info["path"],
        ext=info["ext"],
        size=info["size"],
        mtime=info["mtime"],
        indexedAt=int(time.time() * 1000),
        status=info["status"],
        collection=col,
        wordCount=word_count,
        readingMin=reading_min,
        topics=topics,
        summary=summary,
        chunkCount=len(chunks),
        charCount=total_chars,
        preview=preview,
        hasEmbeddings=False,
        chunks=chunks,
    )


def strip_chunks(doc):
    out = {k: v for k, v in doc.items() if k not in ("chunks", "embeddings")}
    return out


def index_file(store, file_path, collection="General"):
    existing = store.knowledge_get(doc_id_for(file_path))
    record = build_doc_record(file_path, collection=collection, existing=existing)
    store.knowledge_put(record["id"], record)
    return strip_chunks(record)


def scan_folder_records(folder_path, max_files=60, collection="General", existing_map=None):
    root = Path(folder_path)
    if not root.is_dir():
        raise ValueError("Selected folder does not exist.")
    existing_map = existing_map or {}
    records = []
    skipped = []
    count = 0
    for dirpath, dirnames, filenames in os.walk(root):
        dirnames[:] = [d for d in dirnames if d.lower() not in SKIP_DIRS and not d.startswith(".")]
        for fname in sorted(filenames):
            if count >= max_files:
                break
            p = Path(dirpath) / fname
            if p.suffix.lower() not in DOC_EXTENSIONS or p.is_symlink():
                continue
            try:
                stat = p.stat()
                if stat.st_size > MAX_FILE_BYTES or stat.st_size == 0:
                    skipped.append(dict(name=fname, reason="Empty or >24 MB"))
                    continue
                rec = build_doc_record(p, collection=collection, existing=existing_map.get(doc_id_for(p)))
                records.append(rec)
                count += 1
            except Exception as exc:
                skipped.append(dict(name=fname, reason=str(exc)[:100]))
        if count >= max_files:
            break
    return records, skipped


def sync_records_fs(docs):
    """Pure FS check: re-index modified sources, mark missing ones."""
    updated = []
    stats = {"unchanged": 0, "reindexed": 0, "missing": 0, "errors": 0}
    for doc in docs:
        p = Path(doc.get("path", ""))
        if not p.is_file():
            if doc.get("status") != "missing":
                updated.append({**doc, "status": "missing"})
            stats["missing"] += 1
            continue
        try:
            st = p.stat()
            if doc.get("size") == st.st_size and doc.get("mtime") == int(st.st_mtime * 1000) and doc.get("topics") is not None and doc.get("status") != "needs_ocr":
                stats["unchanged"] += 1
                continue
            rec = build_doc_record(p, collection=doc.get("collection", "General"))
            updated.append(rec)
            stats["reindexed"] += 1
        except Exception:
            stats["errors"] += 1
    return updated, stats


def index_folder(store, folder_path, max_files=60, collection="General"):
    existing_map = {d["id"]: d for d in store.knowledge_all()}
    records, skipped = scan_folder_records(folder_path, max_files=max_files, collection=collection, existing_map=existing_map)
    added = []
    for rec in records:
        store.knowledge_put(rec["id"], rec)
        added.append(strip_chunks(rec))
    return dict(added=len(added), skipped=skipped[:20], docs=added)


def list_docs(store):
    return sorted(
        (strip_chunks(doc) for doc in store.knowledge_all()),
        key=lambda d: d.get("indexedAt", 0),
        reverse=True,
    )


def collections_summary(docs):
    counts = Counter(clean_collection(d.get("collection")) for d in docs)
    return [dict(name=name, count=cnt) for name, cnt in sorted(counts.items())]


def search_docs(docs, query, limit=6, doc_ids=None, collection="", query_vec=None):
    if collection and collection.lower() != "all":
        col_low = collection.strip().lower()
        docs = [d for d in docs if clean_collection(d.get("collection")).lower() == col_low]
    if doc_ids:
        allow = set(doc_ids)
        docs = [d for d in docs if d.get("id") in allow]
    if not docs:
        return []

    q_raw = str(query or "").strip().lower()
    exact_toks, q_stems, syn_map = semantic.expand_query(q_raw)
    if not exact_toks:
        out = []
        for d in docs[:limit]:
            chunks = d.get("chunks") or []
            if chunks:
                out.append(dict(
                    docId=d["id"], title=d["title"], path=d["path"], ext=d["ext"],
                    collection=clean_collection(d.get("collection")),
                    locator=chunks[0]["locator"], text=chunks[0]["text"],
                    highlight=chunks[0]["text"][:240], score=1.0, matchReason="Overview",
                ))
        return out

    corpus = []
    for d in docs:
        title_text = d.get("title", "") + " " + " ".join(d.get("topics") or [])
        title_toks = set(semantic.tokenize(title_text))
        title_stems = {semantic.stem(t) for t in title_toks}
        embs = d.get("embeddings") or []
        for idx, ch in enumerate(d.get("chunks") or []):
            toks = semantic.tokenize(ch.get("text", ""))
            stems = [semantic.stem(t) for t in toks]
            emb = embs[idx] if idx < len(embs) else None
            corpus.append((d, ch, Counter(toks), Counter(stems), len(toks), title_toks, title_stems, emb))
    if not corpus:
        return []

    n_docs = len(corpus)
    avgdl = sum(c[4] for c in corpus) / max(1, n_docs)
    df = Counter()
    df_stem = Counter()
    for _, _, counts, stem_counts, _, _, _, _ in corpus:
        for tok in counts:
            df[tok] += 1
        for st in stem_counts:
            df_stem[st] += 1

    k1, b = 1.5, 0.75
    scored = []
    q_exact_set = set(exact_toks)
    syn_keys = set(syn_map.keys())
    all_match_terms = list(q_exact_set | syn_keys)

    for d, ch, counts, stem_counts, dl, title_toks, title_stems, emb in corpus:
        score = 0.0
        reasons = set()
        # 1. Exact BM25
        for tok in q_exact_set:
            tf = counts.get(tok, 0)
            if tf > 0:
                idf = math.log(1 + (n_docs - df[tok] + 0.5) / (df[tok] + 0.5))
                score += idf * (tf * (k1 + 1)) / (tf + k1 * (1 - b + b * dl / max(1, avgdl)))
                reasons.add("Exact")
            if tok in title_toks:
                score += 1.4
                reasons.add("Title")
        # 2. Stemmed BM25 (catches morphological variants)
        for st in q_stems:
            stf = stem_counts.get(st, 0)
            if stf > 0:
                idf_s = math.log(1 + (n_docs - df_stem[st] + 0.5) / (df_stem[st] + 0.5))
                score += 0.55 * idf_s * (stf * (k1 + 1)) / (stf + k1 * (1 - b + b * dl / max(1, avgdl)))
                if "Exact" not in reasons:
                    reasons.add("Stem")
            if st in title_stems and "Title" not in reasons:
                score += 0.7
        # 3. Local semantic concept/synonym expansion
        syn_hits = 0
        for syn in syn_keys:
            tf = counts.get(syn, 0) + stem_counts.get(syn, 0)
            if tf > 0:
                score += 0.65 * min(3, tf)
                syn_hits += 1
        if syn_hits:
            reasons.add("Concept")
        # 4. Exact phrase boost
        txt_raw = ch.get("text", "")
        if len(q_raw) >= 4 and q_raw in txt_raw.lower():
            score += 2.6
            reasons.add("Phrase")
        # 5. Character 3-gram cosine similarity (typos, abbreviations, Hinglish)
        ngram_sim = semantic.char_ngram_cosine(q_raw, txt_raw[:500])
        if ngram_sim >= 0.14:
            score += ngram_sim * 3.8
            if not reasons:
                reasons.add("Semantic")
        # 6. Optional local Ollama neural embedding similarity
        if query_vec and emb:
            vec_sim = semantic.cosine_vec(query_vec, emb)
            if vec_sim > 0.25:
                score += vec_sim * 5.2
                reasons.add("Neural")

        if score >= 0.35:
            label = "Neural" if "Neural" in reasons else (
                "Phrase" if "Phrase" in reasons else (
                    "Exact" if "Exact" in reasons else (
                        "Concept" if "Concept" in reasons else (
                            "Title" if "Title" in reasons else "Semantic"
                        )
                    )
                )
            )
            scored.append((score, d, ch, label))

    scored.sort(key=lambda item: item[0], reverse=True)
    return [
        dict(
            docId=d["id"],
            title=d["title"],
            path=d["path"],
            ext=d["ext"],
            collection=clean_collection(d.get("collection")),
            locator=ch["locator"],
            text=ch["text"],
            highlight=semantic.make_snippet_window(ch["text"], all_match_terms),
            score=round(score, 3),
            matchReason=label,
        )
        for score, d, ch, label in scored[:max(1, min(16, int(limit or 6)))]
    ]


def search_knowledge(store, query, limit=6, doc_ids=None, collection=""):
    return search_docs(store.knowledge_all(), query, limit=limit, doc_ids=doc_ids, collection=collection)


def format_knowledge_context(excerpts, max_chars=2800):
    if not excerpts:
        return ""
    lines = []
    used = 0
    for idx, ex in enumerate(excerpts, 1):
        block = f"[{idx}] {ex['title']} ({ex['locator']}):\n{ex['text']}"
        if used + len(block) + 2 > max_chars:
            remaining = max_chars - used - 2
            if remaining > 160:
                lines.append(block[:remaining] + "…")
            break
        lines.append(block)
        used += len(block) + 2
    return "\n\n".join(lines)
