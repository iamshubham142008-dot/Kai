"""Universal Natural-Language File Search + Safe Preview/Undo Folder Organizer.

Runs 100% locally and offline. Only indexes folders explicitly approved by the user.
"""

import datetime as dt
import math
import os
import re
import shutil
import time
import uuid
from pathlib import Path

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
    "spreadsheet": {".xls", ".xlsx", ".csv", ".tsv", ".ods"},
    "excel": {".xls", ".xlsx", ".csv"},
    "image": {".png", ".jpg", ".jpeg", ".webp", ".gif", ".bmp", ".svg", ".heic"},
    "photo": {".png", ".jpg", ".jpeg", ".webp", ".heic"},
    "screenshot": {".png", ".jpg", ".jpeg", ".webp"},
    "video": {".mp4", ".mov", ".mkv", ".avi", ".webm", ".m4v"},
    "audio": {".mp3", ".wav", ".m4a", ".flac", ".ogg", ".aac", ".opus"},
    "code": {".py", ".js", ".jsx", ".ts", ".tsx", ".java", ".cpp", ".c", ".h", ".go", ".rs", ".html", ".css", ".json", ".sql", ".ps1", ".sh"},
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
SNIPPET_EXTS = {".txt", ".md", ".py", ".js", ".ts", ".json", ".csv", ".log", ".html", ".xml", ".yaml", ".yml"}
WEEKDAYS = {
    "monday": 0, "tuesday": 1, "wednesday": 2, "thursday": 3,
    "friday": 4, "saturday": 5, "sunday": 6,
}


def _file_snippet(p, ext, size):
    if ext not in SNIPPET_EXTS or size <= 0 or size > 250_000:
        return ""
    try:
        raw = p.read_bytes()[:3000]
        if b"\x00" in raw:
            return ""
        return " ".join(raw.decode("utf-8", errors="ignore").split())[:320]
    except OSError:
        return ""


def scan_roots(roots, max_files=2500):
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
                ext = fp.suffix.lower()
                snippet = _file_snippet(fp, ext, st.st_size)
                entries.append(dict(
                    name=fname,
                    path=str(fp.resolve()),
                    folder=Path(dirpath).name,
                    root=root,
                    ext=ext,
                    size=st.st_size,
                    mtime=int(st.st_mtime * 1000),
                    snippet=snippet,
                ))
                count += 1
            if count >= max_files:
                break
        if count >= max_files:
            break

    meta = dict(roots=valid_roots, count=len(entries), indexedAt=int(time.time() * 1000))
    return meta, entries


def index_roots(store, roots, max_files=2500):
    meta, entries = scan_roots(roots, max_files=max_files)
    store.file_index_save(meta, entries)
    return meta


def parse_nl_query(query, now=None):
    raw = str(query or "").strip().lower()
    now_dt = now or dt.datetime.now()
    today_start = now_dt.replace(hour=0, minute=0, second=0, microsecond=0)
    min_ms = None
    max_ms = None
    exts = set()
    folder_hint = ""
    cleaned = raw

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
            m_days = re.search(r"\b(?:last|past)\s+(\d{1,3})\s+days?\b", cleaned)
            if m_days:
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
        "for", "from", "of", "where", "is", "recent", "latest",
    }
    terms = [t for t in re.findall(r"[a-z0-9_.-]{2,}", cleaned) if t not in filler]
    return dict(
        terms=terms,
        exts=exts,
        folder_hint=folder_hint,
        min_ms=min_ms,
        max_ms=max_ms,
        wants_recent=bool(re.search(r"\b(?:recent|latest|newest|last|yesterday|today)\b", raw)),
    )


def search_entries(meta, entries, query, limit=25, now=None):
    if not entries:
        return dict(meta=meta, results=[], needsIndex=True)
    parsed = parse_nl_query(query, now=now)
    now_ms = int((now or dt.datetime.now()).timestamp() * 1000)
    has_filters = bool(parsed["exts"] or parsed["folder_hint"] or parsed["min_ms"] or parsed["max_ms"])
    scored = []
    for entry in entries:
        mtime = entry.get("mtime", 0)
        if parsed["min_ms"] is not None and mtime < parsed["min_ms"]:
            continue
        if parsed["max_ms"] is not None and mtime >= parsed["max_ms"]:
            continue
        if parsed["exts"] and entry.get("ext", "") not in parsed["exts"]:
            continue
        if parsed["folder_hint"] and parsed["folder_hint"] not in entry.get("path", "").lower():
            continue

        name_l = entry.get("name", "").lower()
        path_l = entry.get("path", "").lower()
        snip_l = entry.get("snippet", "").lower()
        score = 0.0
        if parsed["terms"]:
            matched = 0
            for t in parsed["terms"]:
                if t in name_l:
                    score += 6.0 if name_l.startswith(t) else 4.0
                    matched += 1
                elif t in path_l:
                    score += 2.0
                    matched += 1
                elif t in snip_l:
                    score += 1.5
                    matched += 1
            if matched == 0:
                continue
            score += matched * 1.2
        elif not has_filters and not parsed["wants_recent"]:
            score = 1.0
        else:
            score = 2.0

        # Mild recency boost (newer files win ties naturally)
        age_days = max(0.0, (now_ms - mtime) / 86_400_000.0)
        score += max(0.0, 2.0 - math.log1p(age_days) * 0.45)
        scored.append((score, mtime, entry))

    scored.sort(key=lambda item: (item[0], item[1]), reverse=True)
    return dict(
        meta=meta,
        needsIndex=False,
        filters=dict(
            terms=parsed["terms"],
            types=sorted(parsed["exts"])[:12],
            folder=parsed["folder_hint"],
            hasDate=bool(parsed["min_ms"] or parsed["max_ms"]),
        ),
        results=[{**item[2], "score": round(item[0], 2)} for item in scored[:max(1, min(60, int(limit or 25)))]],
    )


def search_files(store, query, limit=25, now=None):
    meta, entries = store.file_index_load()
    return search_entries(meta, entries, query, limit=limit, now=now)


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
