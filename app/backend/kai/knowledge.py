"""Local Personal Knowledge Engine: pure-Python extractors + BM25 cited search.

No external binaries or cloud APIs required. All indexed document text is stored
encrypted in kai.sqlite by Store. Scanned/encrypted PDFs are reported honestly.
"""

import hashlib
import math
import os
import re
import time
import xml.etree.ElementTree as ET
import zipfile
import zlib
from collections import Counter
from pathlib import Path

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
STOPWORDS = frozenset({
    "the", "and", "for", "that", "this", "with", "from", "have", "what", "when",
    "where", "which", "who", "how", "why", "can", "could", "would", "should",
    "will", "just", "like", "about", "into", "your", "you", "are", "was", "were",
    "been", "being", "does", "did", "done", "make", "tell", "give", "show", "not",
    "but", "his", "her", "its", "our", "out", "all", "any", "has", "had", "more",
})


def _tokenize(text):
    return [
        t for t in re.findall(r"[a-z0-9\u0900-\u097f]{2,}", str(text or "").lower())
        if t not in STOPWORDS
    ]


def _clean_text(text):
    text = str(text or "").replace("\r\n", "\n").replace("\r", "\n").replace("\x00", "")
    text = re.sub(r"[ \t\f\v]+", " ", text)
    text = re.sub(r"\n{3,}", "\n\n", text)
    return text.strip()


def _extract_docx(path):
    sections = []
    with zipfile.ZipFile(path, "r") as zf:
        if "word/document.xml" not in zf.namelist():
            raise ValueError("Invalid DOCX archive.")
        data = zf.read("word/document.xml")
        root = ET.fromstring(data)
        paras = []
        for elem in root.iter():
            tag = elem.tag.split("}")[-1]
            if tag == "p":
                buf = "".join(t.text or "" for t in elem.iter() if t.tag.split("}")[-1] == "t")
                buf = buf.strip()
                if buf:
                    paras.append(buf)
        if paras:
            # Group into rough ~1200-char logical sections
            cur, cur_len, sec = [], 0, 1
            for p in paras:
                cur.append(p)
                cur_len += len(p) + 1
                if cur_len >= 1200:
                    sections.append((f"Section {sec}", "\n".join(cur)))
                    cur, cur_len, sec = [], 0, sec + 1
            if cur:
                sections.append((f"Section {sec}", "\n".join(cur)))
    return sections


def _extract_pptx(path):
    sections = []
    with zipfile.ZipFile(path, "r") as zf:
        slides = sorted(
            (n for n in zf.namelist() if re.fullmatch(r"ppt/slides/slide\d+\.xml", n)),
            key=lambda n: int(re.search(r"(\d+)", n).group(1)),
        )
        for idx, name in enumerate(slides, 1):
            root = ET.fromstring(zf.read(name))
            texts = [
                (t.text or "").strip()
                for t in root.iter()
                if t.tag.split("}")[-1] == "t" and (t.text or "").strip()
            ]
            if texts:
                sections.append((f"Slide {idx}", "\n".join(texts)))
    return sections


def _extract_xlsx(path):
    sections = []
    with zipfile.ZipFile(path, "r") as zf:
        shared = []
        if "xl/sharedStrings.xml" in zf.namelist():
            sroot = ET.fromstring(zf.read("xl/sharedStrings.xml"))
            for si in sroot.iter():
                if si.tag.split("}")[-1] == "si":
                    shared.append("".join(t.text or "" for t in si.iter() if t.tag.split("}")[-1] == "t"))
        sheets = sorted(n for n in zf.namelist() if re.fullmatch(r"xl/worksheets/sheet\d+\.xml", n))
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
                sections.append((f"Sheet {idx}", "\n".join(rows_out)))
    return sections


def _decode_pdf_literal(raw_bytes):
    out = bytearray()
    i = 0
    n = len(raw_bytes)
    esc = {ord("n"): 10, ord("r"): 13, ord("t"): 9, ord("b"): 8, ord("f"): 12, ord("("): 40, ord(")"): 41, ord("\\"): 92}
    while i < n:
        ch = raw_bytes[i]
        if ch == 92 and i + 1 < n:  # backslash
            nxt = raw_bytes[i + 1]
            if nxt in esc:
                out.append(esc[nxt])
                i += 2
            elif 48 <= nxt <= 55:
                octal = raw_bytes[i + 1:i + 4]
                digits = re.match(rb"[0-7]{1,3}", octal)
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
    # Extract TJ arrays and Tj strings
    pos = 0
    n = len(data)
    while pos < n:
        # Match literal string (...) or hex <...> followed by Tj / ' / "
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
                            # Large negative kern indicates a word space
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
    # Keep printable text only
    out = "".join(ch for ch in out if ch == "\n" or ord(ch) >= 32)
    return _clean_text(out)


def _extract_pdf(path):
    raw = path.read_bytes()
    if not raw.startswith(b"%PDF-"):
        raise ValueError("Not a valid PDF file.")
    if re.search(rb"/Encrypt\s+\d+\s+\d+\s+R", raw):
        return [], "encrypted"

    decompressed = []
    cmap = {}
    for m in re.finditer(rb"stream\r?\n(.*?)\r?\n?endstream", raw, re.S):
        body = m.group(1)
        head = raw[max(0, m.start() - 320):m.start()]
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
        # Filter out pure binary noise
        readable = sum(1 for ch in txt if ch.isalnum() or ch.isspace() or ch in ".,;:!?-()/'\"")
        if len(txt) >= 12 and readable / max(1, len(txt)) >= 0.72:
            page_idx += 1
            sections.append((f"Page {page_idx}", txt))
        if len(sections) >= 120:
            break
    if not sections:
        return [], "needs_ocr"
    return sections, "ok"


def extract_document(file_path):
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
        sections, status = _extract_pdf(p)
    else:
        raw = p.read_bytes()
        if b"\x00" in raw[:4096]:
            raise ValueError(f"{p.name} appears to be a binary file.")
        text = _clean_text(raw.decode("utf-8", errors="ignore")[:MAX_TEXT_CHARS])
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


def build_doc_record(file_path):
    info = extract_document(file_path)
    chunks = chunk_sections(info["sections"])
    doc_id = doc_id_for(info["path"])
    preview = chunks[0]["text"][:260] if chunks else ""
    total_chars = sum(len(c["text"]) for c in chunks)
    return dict(
        id=doc_id,
        title=info["title"],
        path=info["path"],
        ext=info["ext"],
        size=info["size"],
        mtime=info["mtime"],
        indexedAt=int(time.time() * 1000),
        status=info["status"],
        chunkCount=len(chunks),
        charCount=total_chars,
        preview=preview,
        chunks=chunks,
    )


def index_file(store, file_path):
    record = build_doc_record(file_path)
    store.knowledge_put(record["id"], record)
    return {k: v for k, v in record.items() if k != "chunks"}


def scan_folder_records(folder_path, max_files=60):
    root = Path(folder_path)
    if not root.is_dir():
        raise ValueError("Selected folder does not exist.")
    records = []
    skipped = []
    count = 0
    for dirpath, dirnames, filenames in os.walk(root):
        dirnames[:] = [d for d in dirnames if d.lower() not in SKIP_DIRS and not d.startswith(".")]
        for fname in sorted(filenames):
            if count >= max_files:
                break
            p = Path(dirpath) / fname
            if p.suffix.lower() not in DOC_EXTENSIONS:
                continue
            if p.is_symlink():
                continue
            try:
                stat = p.stat()
                if stat.st_size > MAX_FILE_BYTES or stat.st_size == 0:
                    skipped.append(dict(name=fname, reason="Empty or >24 MB"))
                    continue
                rec = build_doc_record(p)
                records.append(rec)
                count += 1
            except Exception as exc:
                skipped.append(dict(name=fname, reason=str(exc)[:100]))
        if count >= max_files:
            break
    return records, skipped


def index_folder(store, folder_path, max_files=60):
    records, skipped = scan_folder_records(folder_path, max_files=max_files)
    added = []
    for rec in records:
        store.knowledge_put(rec["id"], rec)
        added.append({k: v for k, v in rec.items() if k != "chunks"})
    return dict(added=len(added), skipped=skipped[:20], docs=added)


def list_docs(store):
    return sorted(
        (
            {k: v for k, v in doc.items() if k != "chunks"}
            for doc in store.knowledge_all()
        ),
        key=lambda d: d.get("indexedAt", 0),
        reverse=True,
    )


def search_docs(docs, query, limit=6, doc_ids=None):
    if doc_ids:
        allow = set(doc_ids)
        docs = [d for d in docs if d.get("id") in allow]
    if not docs:
        return []
    q_raw = str(query or "").strip().lower()
    q_tokens = _tokenize(q_raw)
    if not q_tokens:
        # Return latest previews when user asks generally ("summarize these PDFs")
        out = []
        for d in docs[:limit]:
            chunks = d.get("chunks") or []
            if chunks:
                out.append(dict(
                    docId=d["id"], title=d["title"], path=d["path"], ext=d["ext"],
                    locator=chunks[0]["locator"], text=chunks[0]["text"], score=1.0,
                ))
        return out

    # Build lightweight BM25 across all chunks
    corpus = []
    for d in docs:
        title_toks = _tokenize(d.get("title", ""))
        for ch in d.get("chunks") or []:
            toks = _tokenize(ch.get("text", ""))
            corpus.append((d, ch, Counter(toks), len(toks), set(title_toks)))
    if not corpus:
        return []

    n_docs = len(corpus)
    avgdl = sum(c[3] for c in corpus) / max(1, n_docs)
    df = Counter()
    for _, _, counts, _, _ in corpus:
        for tok in counts:
            df[tok] += 1

    k1, b = 1.5, 0.75
    scored = []
    q_set = set(q_tokens)
    for d, ch, counts, dl, title_set in corpus:
        score = 0.0
        for tok in q_set:
            tf = counts.get(tok, 0)
            if tf > 0:
                idf = math.log(1 + (n_docs - df[tok] + 0.5) / (df[tok] + 0.5))
                score += idf * (tf * (k1 + 1)) / (tf + k1 * (1 - b + b * dl / max(1, avgdl)))
            if tok in title_set:
                score += 1.2
        if len(q_raw) >= 4 and q_raw in ch.get("text", "").lower():
            score += 2.5
        if score > 0:
            scored.append((score, d, ch))
    scored.sort(key=lambda item: item[0], reverse=True)
    return [
        dict(
            docId=d["id"],
            title=d["title"],
            path=d["path"],
            ext=d["ext"],
            locator=ch["locator"],
            text=ch["text"],
            score=round(score, 3),
        )
        for score, d, ch in scored[:max(1, min(16, int(limit or 6)))]
    ]


def search_knowledge(store, query, limit=6, doc_ids=None):
    return search_docs(store.knowledge_all(), query, limit=limit, doc_ids=doc_ids)


def format_knowledge_context(excerpts, max_chars=2400):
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
