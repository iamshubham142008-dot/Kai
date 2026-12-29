"""Universal Semantic File Search 2.0 + Preview/Undo Organizer + Duplicate Finder (Kai 1.7.0).

Runs 100% locally and offline. Extracts snippets from plain text, code, PDF, DOCX,
PPTX, and XLSX with incremental caching and hybrid semantic ranking.
"""

import datetime as dt
import hashlib
import math
import os
import re
import shutil
import time
import uuid
from collections import defaultdict
from pathlib import Path

from kai import knowledge, semantic

SKIP_DIRS = {
    "node_modules", ".git", "__pycache__", ".venv", "venv", "dist", "build",
    "appdata", "$recycle.bin", "system volume information", ".next", ".cache",
}
TYPE_GROUPS = {
    "pdf": {".pdf"},
    "document": {".doc", ".docx", ".odt", ".rtf", ".txt", ".md", ".pdf"},
    "doc": {".doc", ".docx", ".odt", ".rtf", ".txt", ".md"},
    "presentation": {".ppt", ".pptx", ".odp", ".key"},
    "slides": {".ppt", ".pptx", ".odp", ".key"},
    "deck": {".ppt", ".pptx", ".odp", ".key"},
    "spreadsheet": {".xls", ".xlsx", ".csv", ".tsv", ".ods"},
    "excel": {".xls", ".xlsx", ".csv"},
    "image": {".png", ".jpg", ".jpeg", ".webp", ".gif", ".bmp", ".svg", ".heic"},
    "photo": {".png", ".jpg", ".jpeg", ".webp", ".heic"},
    "picture": {".png", ".jpg", ".jpeg", ".webp", ".heic"},
    "screenshot": {".png", ".jpg", ".jpeg", ".webp"},
    "video": {".mp4", ".mov", ".mkv", ".avi", ".webm", ".m4v"},
    "audio": {".mp3", ".wav", ".m4a", ".flac", ".ogg", ".aac", ".opus"},
    "code": {".py", ".js", ".jsx", ".ts", ".tsx", ".java", ".cpp", ".c", ".h", ".go", ".rs", ".html", ".css", ".json", ".sql", ".ps1", ".sh"},
    "script": {".py", ".js", ".ts", ".ps1", ".sh", ".bat"},
    "archive": {".zip", ".rar", ".7z", ".tar", ".gz"},
    "installer": {".exe", ".msi", ".msix"},
}
ORGANIZE_CATEGORIES = {
    "Documents": {".pdf", ".doc", ".docx", ".odt", ".rtf", ".txt", ".md"},
    "Presentations": {".ppt", ".pptx", ".odp", ".key"},
    "Spreadsheets": {".xls", ".xlsx", ".csv", ".tsv", ".ods"},
    "Images": {".png", ".jpg", ".jpeg", ".webp", ".gif", ".bmp", ".svg", ".heic", ".ico"},
    "Videos": {".mp4", ".mov", ".mkv", ".avi", ".webm", ".m4v"},
    "Audio": {".mp3", ".wav", ".m4a", ".flac", ".ogg", ".aac", ".opus"},
    "Archives": {".zip", ".rar", ".7z", ".tar", ".gz"},
    "Installers": {".exe", ".msi", ".msix"},
    "Code": {".py", ".js", ".jsx", ".ts", ".tsx", ".java", ".cpp", ".c", ".h", ".go", ".rs", ".html", ".css", ".json", ".yaml", ".yml", ".sql", ".xml"},
}
SKIP_ORGANIZE_SUFFIXES = {".tmp", ".part", ".crdownload", ".opdownload", ".download", ".lock", ".ini"}
SNIPPET_TEXT_EXTS = {".txt", ".md", ".py", ".js", ".ts", ".jsx", ".tsx", ".json", ".csv", ".log", ".html", ".xml", ".yaml", ".yml", ".sql"}
SNIPPET_DOC_EXTS = {".pdf", ".docx", ".pptx", ".xlsx"}
WEEKDAYS = {
    "monday": 0, "tuesday": 1, "wednesday": 2, "thursday": 3,
    "friday": 4, "saturday": 5, "sunday": 6,
}


def _file_snippet(p, ext, size):
    if size <= 0:
        return ""
    if ext in SNIPPET_TEXT_EXTS and size <= 500_000:
        try:
            raw = p.read_bytes()[:6000]
            if b"\x00" in raw:
                return ""
            return " ".join(raw.decode("utf-8", errors="ignore").split())[:1400]
        except OSError:
            return ""
    if ext in SNIPPET_DOC_EXTS and size <= 8 * 1024 * 1024:
        try:
            info = knowledge.extract_document(p, allow_ocr=False)
            joined = " ".join(txt for _, txt in info.get("sections", [])[:4])
            return " ".join(joined.split())[:1400]
        except Exception:
            return ""
    return ""


def scan_roots(roots, max_files=2500, prev_entries=None):
    cache = {}
    if prev_entries:
        for e in prev_entries:
            key = str(e.get("path", "")).lower()
            if key:
                cache[key] = (e.get("size"), e.get("mtime"), e.get("snippet", ""))

    entries = []
    valid_roots = []
    seen = set()
    for raw_root in roots:
        p = Path(raw_root)
        if not p.is_dir():
            continue
        rp = str(p.resolve())
        if rp.lower() in seen:
            continue
        seen.add(rp.lower())
        valid_roots.append(rp)

    reused = 0
    extracted = 0
    count = 0
    for root in valid_roots:
        for dirpath, dirnames, filenames in os.walk(root):
            dirnames[:] = [
                d for d in dirnames
                if d.lower() not in SKIP_DIRS and not d.startswith(".")
            ]
            for fname in filenames:
                if count >= max_files:
                    break
                if fname.startswith(".") or fname.startswith("~$"):
                    continue
                fp = Path(dirpath) / fname
                try:
                    if fp.is_symlink():
                        continue
                    st = fp.stat()
                except OSError:
                    continue
                resolved = str(fp.resolve())
                mtime_ms = int(st.st_mtime * 1000)
                ext = fp.suffix.lower()
                cached = cache.get(resolved.lower())
                if cached and cached[0] == st.st_size and cached[1] == mtime_ms:
                    snippet = cached[2]
                    reused += 1
                else:
                    snippet = _file_snippet(fp, ext, st.st_size)
                    if snippet:
                        extracted += 1
                entries.append(dict(
                    name=fname,
                    path=resolved,
                    folder=Path(dirpath).name,
                    root=root,
                    ext=ext,
                    size=st.st_size,
                    mtime=mtime_ms,
                    snippet=snippet,
                ))
                count += 1
            if count >= max_files:
                break
        if count >= max_files:
            break

    meta = dict(
        roots=valid_roots,
        count=len(entries),
        reused=reused,
        extracted=extracted,
        contentIndexed=sum(1 for e in entries if e.get("snippet")),
        indexedAt=int(time.time() * 1000),
    )
    return meta, entries


def index_roots(store, roots, max_files=2500):
    _, prev = store.file_index_load()
    meta, entries = scan_roots(roots, max_files=max_files, prev_entries=prev)
    store.file_index_save(meta, entries)
    return meta


def _parse_size_bytes(num_s, unit_s):
    val = float(num_s)
    u = unit_s.lower()
    if u.startswith("g"):
        return int(val * 1024 ** 3)
    if u.startswith("m"):
        return int(val * 1024 ** 2)
    if u.startswith("k"):
        return int(val * 1024)
    return int(val)


def parse_nl_query(query, now=None):
    raw = str(query or "").strip().lower()
    now_dt = now or dt.datetime.now()
    today_start = now_dt.replace(hour=0, minute=0, second=0, microsecond=0)
    min_ms = None
    max_ms = None
    min_size = None
    max_size = None
    exts = set()
    folder_hint = ""
    cleaned = raw

    # Size filters
    m_gt = re.search(r"(?:>|over|larger\s+than|more\s+than|bigger\s+than)\s*(\d+(?:\.\d+)?)\s*(gb|mb|kb|b)\b", cleaned)
    if m_gt:
        min_size = _parse_size_bytes(m_gt.group(1), m_gt.group(2))
        cleaned = cleaned.replace(m_gt.group(0), " ")
    m_lt = re.search(r"(?:<|under|smaller\s+than|less\s+than)\s*(\d+(?:\.\d+)?)\s*(gb|mb|kb|b)\b", cleaned)
    if m_lt:
        max_size = _parse_size_bytes(m_lt.group(1), m_lt.group(2))
        cleaned = cleaned.replace(m_lt.group(0), " ")
    if min_size is None and re.search(r"\b(?:large|huge|big)\b", cleaned):
        min_size = 5 * 1024 * 1024
        cleaned = re.sub(r"\b(?:large|huge|big)\b", " ", cleaned)
    if max_size is None and re.search(r"\bempty\b", cleaned):
        max_size = 0
        cleaned = re.sub(r"\bempty\b", " ", cleaned)

    # Date filters
    if re.search(r"\btoday\b", cleaned):
        min_ms = int(today_start.timestamp() * 1000)
        cleaned = re.sub(r"\btoday\b", " ", cleaned)
    elif re.search(r"\byesterday\b", cleaned):
        y0 = today_start - dt.timedelta(days=1)
        min_ms = int(y0.timestamp() * 1000)
        max_ms = int(today_start.timestamp() * 1000)
        cleaned = re.sub(r"\byesterday\b", " ", cleaned)
    else:
        m_last_day = re.search(r"\blast\s+(monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b", cleaned)
        if m_last_day:
            target_wd = WEEKDAYS[m_last_day.group(1)]
            delta = (today_start.weekday() - target_wd) % 7
            if delta == 0:
                delta = 7
            d0 = today_start - dt.timedelta(days=delta)
            d1 = d0 + dt.timedelta(days=1)
            min_ms = int(d0.timestamp() * 1000)
            max_ms = int(d1.timestamp() * 1000)
            cleaned = cleaned.replace(m_last_day.group(0), " ")
        elif re.search(r"\blast\s+week\b", cleaned):
            min_ms = int((today_start - dt.timedelta(days=14)).timestamp() * 1000)
            max_ms = int((today_start - dt.timedelta(days=today_start.weekday())).timestamp() * 1000)
            cleaned = re.sub(r"\blast\s+week\b", " ", cleaned)
        elif re.search(r"\bthis\s+week\b", cleaned):
            min_ms = int((today_start - dt.timedelta(days=today_start.weekday())).timestamp() * 1000)
            cleaned = re.sub(r"\bthis\s+week\b", " ", cleaned)
        elif re.search(r"\blast\s+month\b", cleaned):
            min_ms = int((today_start - dt.timedelta(days=45)).timestamp() * 1000)
            max_ms = int(today_start.replace(day=1).timestamp() * 1000)
            cleaned = re.sub(r"\blast\s+month\b", " ", cleaned)
        elif re.search(r"\bthis\s+month\b", cleaned):
            min_ms = int(today_start.replace(day=1).timestamp() * 1000)
            cleaned = re.sub(r"\bthis\s+month\b", " ", cleaned)
        else:
            m_weeks = re.search(r"\b(\d{1,2})\s+weeks?\s+ago\b", cleaned)
            m_days = re.search(r"\b(?:last|past)\s+(\d{1,3})\s+days?\b", cleaned)
            if m_weeks:
                w = max(1, min(52, int(m_weeks.group(1))))
                min_ms = int((today_start - dt.timedelta(days=w * 7 + 3)).timestamp() * 1000)
                max_ms = int((today_start - dt.timedelta(days=max(0, (w - 1) * 7))).timestamp() * 1000)
                cleaned = cleaned.replace(m_weeks.group(0), " ")
            elif m_days:
                days = max(1, min(365, int(m_days.group(1))))
                min_ms = int((now_dt - dt.timedelta(days=days)).timestamp() * 1000)
                cleaned = cleaned.replace(m_days.group(0), " ")

    # Folder hints
    m_folder = re.search(r"\b(?:in|from|on)\s+(downloads|documents|desktop|pictures)\b", cleaned)
    if m_folder:
        folder_hint = m_folder.group(1)
        cleaned = cleaned.replace(m_folder.group(0), " ")
    else:
        for name in ("downloads", "documents", "desktop", "pictures"):
            if re.search(rf"\b{name}\b", cleaned):
                folder_hint = name
                cleaned = re.sub(rf"\b{name}\b", " ", cleaned)
                break

    # Type hints
    for label, group in TYPE_GROUPS.items():
        if re.search(rf"\b{label}s?\b", cleaned):
            exts.update(group)
            if label not in ("screenshot",):
                cleaned = re.sub(rf"\b{label}s?\b", " ", cleaned)

    filler = {
        "find", "search", "show", "me", "the", "a", "an", "my", "file", "files",
        "that", "was", "were", "i", "downloaded", "saved", "created", "modified",
        "opened", "edited", "working", "on", "with", "called", "named", "about",
        "for", "from", "of", "where", "is", "recent", "latest", "than", "size",
    }
    terms = [t for t in re.findall(r"[a-z0-9_.-]{2,}", cleaned) if t not in filler]
    return dict(
        terms=terms,
        exts=exts,
        folder_hint=folder_hint,
        min_ms=min_ms,
        max_ms=max_ms,
        min_size=min_size,
        max_size=max_size,
        wants_recent=bool(re.search(r"\b(?:recent|latest|newest|last|yesterday|today)\b", raw)),
    )


def search_entries(meta, entries, query, limit=25, now=None):
    if not entries:
        return dict(meta=meta, results=[], needsIndex=True)
    parsed = parse_nl_query(query, now=now)
    now_ms = int((now or dt.datetime.now()).timestamp() * 1000)
    has_filters = bool(
        parsed["exts"] or parsed["folder_hint"] or parsed["min_ms"] is not None
        or parsed["max_ms"] is not None or parsed["min_size"] is not None or parsed["max_size"] is not None
    )
    term_str = " ".join(parsed["terms"])
    _, q_stems, syn_map = semantic.expand_query(term_str)
    syn_keys = set(syn_map.keys())
    all_terms = list(set(parsed["terms"]) | syn_keys)

    scored = []
    for entry in entries:
        mtime = entry.get("mtime", 0)
        size = entry.get("size", 0)
        if parsed["min_ms"] is not None and mtime < parsed["min_ms"]:
            continue
        if parsed["max_ms"] is not None and mtime >= parsed["max_ms"]:
            continue
        if parsed["min_size"] is not None and size < parsed["min_size"]:
            continue
        if parsed["max_size"] is not None and size > parsed["max_size"]:
            continue
        if parsed["exts"] and entry.get("ext", "") not in parsed["exts"]:
            continue
        if parsed["folder_hint"] and parsed["folder_hint"] not in entry.get("path", "").lower():
            continue

        name_l = entry.get("name", "").lower()
        path_l = entry.get("path", "").lower()
        snip_raw = entry.get("snippet", "")
        snip_l = snip_raw.lower()
        score = 0.0
        reason = "Recent"

        if parsed["terms"]:
            matched = 0
            reasons = []
            for t in parsed["terms"]:
                if t in name_l:
                    score += 7.0 if name_l.startswith(t) else 5.0
                    matched += 1
                    reasons.append("Filename")
                elif t in path_l:
                    score += 2.6
                    matched += 1
                    reasons.append("Path")
                elif t in snip_l:
                    score += 3.2
                    matched += 1
                    reasons.append("Content")
            # Stem + semantic synonym fallback across filename and extracted content
            if matched < len(parsed["terms"]):
                doc_toks = set(semantic.tokenize(name_l + " " + snip_l[:800]))
                doc_stems = {semantic.stem(x) for x in doc_toks}
                for st in q_stems:
                    if st in doc_stems:
                        score += 2.4
                        matched += 0.8
                        reasons.append("Semantic")
                for syn in syn_keys:
                    if syn in doc_toks or syn in name_l or syn in snip_l:
                        score += 2.0
                        matched += 0.7
                        reasons.append("Semantic")
            # Fuzzy char n-gram match for typos / abbreviations on filename
            ng = semantic.char_ngram_cosine(term_str, name_l.replace("_", " ").replace("-", " ").replace(".", " "))
            if ng >= 0.22:
                score += ng * 4.5
                matched += 0.6
                reasons.append("Semantic")
            if matched == 0:
                continue
            score += min(3.0, matched * 0.9)
            reason = "Filename" if "Filename" in reasons else ("Content" if "Content" in reasons else ("Semantic" if "Semantic" in reasons else "Path"))
        elif not has_filters and not parsed["wants_recent"]:
            score = 1.0
            reason = "Recent"
        else:
            score = 2.0
            reason = "Date" if (parsed["min_ms"] is not None or parsed["max_ms"] is not None) else ("Size" if (parsed["min_size"] is not None or parsed["max_size"] is not None) else "Type")

        age_days = max(0.0, (now_ms - mtime) / 86_400_000.0)
        score += max(0.0, 2.0 - math.log1p(age_days) * 0.45)
        scored.append((score, mtime, entry, reason))

    scored.sort(key=lambda item: (item[0], item[1]), reverse=True)
    return dict(
        meta=meta,
        needsIndex=False,
        filters=dict(
            terms=parsed["terms"],
            types=sorted(parsed["exts"])[:12],
            folder=parsed["folder_hint"],
            hasDate=bool(parsed["min_ms"] is not None or parsed["max_ms"] is not None),
            hasSize=bool(parsed["min_size"] is not None or parsed["max_size"] is not None),
        ),
        results=[
            {
                **item[2],
                "snippet": semantic.make_snippet_window(item[2].get("snippet", ""), all_terms, max_len=200) if item[2].get("snippet") else "",
                "score": round(item[0], 2),
                "matchReason": item[3],
            }
            for item in scored[:max(1, min(60, int(limit or 25)))]
        ],
    )


def search_files(store, query, limit=25, now=None):
    meta, entries = store.file_index_load()
    return search_entries(meta, entries, query, limit=limit, now=now)


def read_file_preview(file_path, max_chars=2600):
    p = Path(file_path)
    if not p.is_file():
        raise ValueError("File no longer exists.")
    st = p.stat()
    ext = p.suffix.lower()
    text = ""
    status = "ok"
    if ext in knowledge.DOC_EXTENSIONS:
        try:
            info = knowledge.extract_document(p)
            status = info["status"]
            text = "\n\n".join(f"[{loc}]\n{t}" for loc, t in info["sections"][:5])[:max_chars]
        except Exception as exc:
            status = "unreadable"
            text = str(exc)[:180]
    else:
        status = "binary"
        text = "Binary or media file — use Open or Reveal in Explorer."
    return dict(
        name=p.name,
        path=str(p.resolve()),
        ext=ext,
        size=st.st_size,
        mtime=int(st.st_mtime * 1000),
        status=status,
        preview=text,
    )


def _sha256_file(path, limit_bytes=64 * 1024 * 1024):
    h = hashlib.sha256()
    total = 0
    with path.open("rb") as f:
        while chunk := f.read(1024 * 1024):
            total += len(chunk)
            if total > limit_bytes:
                return None
            h.update(chunk)
    return h.hexdigest()


def find_duplicates(entries, min_size=1024, max_groups=25):
    by_size = defaultdict(list)
    for e in entries:
        sz = int(e.get("size") or 0)
        if sz >= min_size:
            by_size[sz].append(e)
    groups = []
    wasted = 0
    for sz, items in sorted(by_size.items(), key=lambda kv: kv[0] * (len(kv[1]) - 1), reverse=True):
        if len(items) < 2:
            continue
        by_hash = defaultdict(list)
        for e in items[:12]:
            p = Path(e.get("path", ""))
            if not p.is_file():
                continue
            try:
                digest = _sha256_file(p)
                if digest:
                    by_hash[digest].append(e)
            except OSError:
                continue
        for digest, matches in by_hash.items():
            if len(matches) >= 2:
                extra_bytes = sz * (len(matches) - 1)
                wasted += extra_bytes
                groups.append(dict(
                    hash=digest[:12],
                    size=sz,
                    wastedBytes=extra_bytes,
                    files=[{"name": m["name"], "path": m["path"], "folder": m.get("folder", "")} for m in matches],
                ))
        if len(groups) >= max_groups:
            break
    return dict(groups=groups, totalGroups=len(groups), recoverableBytes=wasted)


def _category_for(ext):
    for cat, exts in ORGANIZE_CATEGORIES.items():
        if ext in exts:
            return cat
    return "Other"


def _unique_dest(dest_path):
    if not dest_path.exists():
        return dest_path
    stem, suffix = dest_path.stem, dest_path.suffix
    for i in range(1, 500):
        cand = dest_path.with_name(f"{stem} ({i}){suffix}")
        if not cand.exists():
            return cand
    return dest_path.with_name(f"{stem} ({uuid.uuid4().hex[:6]}){suffix}")


def preview_organize(folder_path):
    root = Path(folder_path).resolve()
    if not root.is_dir():
        raise ValueError("Folder does not exist.")
    moves = []
    counts = {}
    for item in sorted(root.iterdir()):
        if not item.is_file() or item.is_symlink():
            continue
        if item.name.startswith(".") or item.name.startswith("~$"):
            continue
        ext = item.suffix.lower()
        if ext in SKIP_ORGANIZE_SUFFIXES:
            continue
        category = _category_for(ext)
        dest_dir = root / category
        dest = _unique_dest(dest_dir / item.name)
        moves.append(dict(
            name=item.name,
            src=str(item),
            dst=str(dest),
            category=category,
            size=item.stat().st_size,
        ))
        counts[category] = counts.get(category, 0) + 1
    return dict(root=str(root), total=len(moves), counts=counts, moves=moves[:200])


def _inside(root, target):
    try:
        Path(target).resolve().relative_to(Path(root).resolve())
        return True
    except ValueError:
        return False


def apply_organize_fs(root_path, moves):
    root = Path(root_path).resolve()
    if not root.is_dir():
        raise ValueError("Folder does not exist.")
    if not isinstance(moves, list) or not moves:
        raise ValueError("No files to organize.")
    applied = []
    errors = []
    for mv in moves[:200]:
        src_s = str(mv.get("src") or "")
        dst_s = str(mv.get("dst") or "")
        if not src_s or not dst_s:
            continue
        src = Path(src_s).resolve()
        dst = Path(dst_s).resolve()
        if not _inside(root, src) or not _inside(root, dst):
            errors.append(dict(name=src.name, reason="Blocked path outside target folder."))
            continue
        if src == dst or not src.is_file():
            continue
        try:
            dst.parent.mkdir(parents=True, exist_ok=True)
            final_dst = _unique_dest(dst)
            shutil.move(str(src), str(final_dst))
            applied.append(dict(src=str(src), dst=str(final_dst), name=src.name, category=mv.get("category", "Other")))
        except OSError as exc:
            errors.append(dict(name=src.name, reason=str(exc)[:100]))
    batch = None
    if applied:
        batch = dict(
            id="org-" + uuid.uuid4().hex[:10],
            root=str(root),
            at=int(time.time() * 1000),
            count=len(applied),
            moves=applied,
        )
    return dict(applied=len(applied), errors=errors[:20], batch=batch)


def apply_organize(store, root_path, moves):
    res = apply_organize_fs(root_path, moves)
    if res["batch"]:
        store.undo_push(res["batch"])
    return res


def undo_organize_fs(batch):
    root = Path(batch["root"]).resolve()
    restored = 0
    errors = []
    dirs_to_check = set()
    for mv in reversed(batch.get("moves") or []):
        src = Path(mv["src"]).resolve()
        dst = Path(mv["dst"]).resolve()
        if not _inside(root, src) or not _inside(root, dst):
            continue
        if not dst.is_file():
            errors.append(dict(name=mv.get("name", dst.name), reason="Moved file no longer exists."))
            continue
        try:
            target = _unique_dest(src)
            shutil.move(str(dst), str(target))
            restored += 1
            dirs_to_check.add(dst.parent)
        except OSError as exc:
            errors.append(dict(name=dst.name, reason=str(exc)[:100]))
    for d in dirs_to_check:
        try:
            if d != root and d.is_dir() and not any(d.iterdir()):
                d.rmdir()
        except OSError:
            pass
    return dict(restored=restored, errors=errors[:20], batchId=batch["id"])


def undo_organize(store, batch_id):
    batch = store.undo_pop(batch_id)
    if not batch:
        raise ValueError("Undo batch not found or already reverted.")
    return undo_organize_fs(batch)
