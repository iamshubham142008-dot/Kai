"""Hybrid local semantic search engine for Kai 1.7.0.

Combines:
1. Lightweight Porter-style stemming
2. Curated local concept/synonym graph (students, developers, everyday PC)
3. Sparse character n-gram cosine similarity (typos, abbreviations, Hinglish)
4. Optional local Ollama neural embeddings (auto-detected, gracefully degraded)
100% offline — zero cloud calls.
"""

import math
import re
import time
from collections import Counter

import httpx

OLLAMA_HOST = "http://127.0.0.1:11434"
EMBED_CANDIDATES = (
    "nomic-embed-text",
    "mxbai-embed-large",
    "all-minilm",
    "bge-m3",
    "snowflake-arctic-embed",
)
_EMBED_CACHE = {"at": 0.0, "model": None}
_EMBED_TTL = 60.0

STOPWORDS = frozenset({
    "the", "and", "for", "that", "this", "with", "from", "have", "what", "when",
    "where", "which", "who", "how", "why", "can", "could", "would", "should",
    "will", "just", "like", "about", "into", "your", "you", "are", "was", "were",
    "been", "being", "does", "did", "done", "make", "tell", "give", "show", "not",
    "but", "his", "her", "its", "our", "out", "all", "any", "has", "had", "more",
    "also", "than", "then", "them", "they", "their", "there", "here", "only",
    "very", "much", "such", "each", "over", "after", "before", "between", "through",
    "find", "search", "file", "files", "document", "docs", "open", "please", "want",
})

SYNONYM_GROUPS = (
    ("car", "auto", "automobile", "vehicle", "motor", "sedan", "suv", "gaadi"),
    ("pollution", "emission", "emissions", "smog", "exhaust", "environment", "climate", "carbon"),
    ("invoice", "bill", "receipt", "billing", "payment", "tax", "gst", "challan"),
    ("salary", "pay", "payroll", "payslip", "income", "wage", "compensation", "ctc"),
    ("resume", "cv", "curriculum", "biodata", "profile", "portfolio"),
    ("slides", "deck", "ppt", "pptx", "presentation", "keynote", "slideshow"),
    ("budget", "expense", "expenses", "finance", "financial", "cost", "spend", "accounting", "ledger"),
    ("spreadsheet", "excel", "xlsx", "sheet", "table", "csv", "workbook"),
    ("notes", "note", "revision", "summary", "lecture", "handout", "cheatsheet", "outline"),
    ("exam", "test", "quiz", "midterm", "final", "assessment", "mock", "paper", "question"),
    ("study", "learn", "learning", "course", "chapter", "syllabus", "homework", "assignment", "tuition"),
    ("code", "script", "program", "source", "coding", "software", "module", "function", "repo", "algorithm"),
    ("error", "bug", "exception", "traceback", "crash", "failure", "issue", "debug", "fix", "broken"),
    ("photo", "image", "picture", "pic", "img", "screenshot", "snap", "wallpaper"),
    ("video", "clip", "movie", "recording", "footage", "mp4"),
    ("audio", "song", "music", "track", "podcast", "voice", "recording", "mp3"),
    ("meeting", "minutes", "standup", "call", "agenda", "sync", "mom"),
    ("schedule", "timetable", "calendar", "plan", "planner", "roadmap", "deadline", "timeline"),
    ("energy", "power", "atp", "fuel", "electricity", "battery", "joule"),
    ("biology", "bio", "cell", "mitochondria", "chloroplast", "dna", "photosynthesis", "protein"),
    ("physics", "force", "velocity", "acceleration", "newton", "gravity", "quantum", "thermodynamics", "entropy"),
    ("chemistry", "chem", "molecule", "atom", "acid", "reaction", "periodic", "bond"),
    ("math", "maths", "calculus", "algebra", "equation", "matrix", "integral", "derivative", "probability"),
    ("ai", "ml", "machine", "neural", "deep", "llm", "transformer", "model", "embedding", "nlp"),
    ("contract", "agreement", "nda", "terms", "policy", "legal", "clause"),
    ("report", "analysis", "research", "whitepaper", "thesis", "essay", "dissertation"),
    ("travel", "ticket", "flight", "train", "hotel", "itinerary", "booking", "visa", "passport"),
    ("health", "medical", "prescription", "doctor", "hospital", "report", "lab", "blood"),
    ("password", "credential", "login", "auth", "token", "secret", "ssh"),
    ("project", "proj", "app", "prototype", "capstone", "submission"),
)

_SYNONYM_MAP = {}
for _grp in SYNONYM_GROUPS:
    _gset = frozenset(_grp)
    for _w in _grp:
        _SYNONYM_MAP.setdefault(_w, set()).update(_gset - {_w})


def tokenize(text):
    return [
        t for t in re.findall(r"[a-z0-9\u0900-\u097f]{2,}", str(text or "").lower())
        if t not in STOPWORDS
    ]


def stem(word):
    w = str(word or "").lower()
    if len(w) <= 3 or not w.isascii():
        return w
    if w.endswith("ies") and len(w) > 4:
        return w[:-3] + "y"
    if w.endswith("ied") and len(w) > 4:
        return w[:-3] + "y"
    for suffix in ("ation", "ition", "ment", "ness", "able", "ible", "ance", "ence", "izing", "ising"):
        if w.endswith(suffix) and len(w) - len(suffix) >= 3:
            return w[:-len(suffix)]
    for suffix in ("ing", "ers", "ies", "ed", "es", "ly", "er", "al"):
        if w.endswith(suffix) and len(w) - len(suffix) >= 3:
            base = w[:-len(suffix)]
            if len(base) >= 3 and base[-1] == base[-2] and base[-1] not in "lsz":
                base = base[:-1]
            return base
    if w.endswith("s") and not w.endswith(("ss", "us", "is")) and len(w) > 3:
        return w[:-1]
    return w


def expand_query(query):
    """Return (exact_tokens, stem_set, synonym_map: syn -> parent_token)."""
    exact = tokenize(query)
    stems = {stem(t) for t in exact}
    syns = {}
    for tok in exact:
        st = stem(tok)
        for cand in (tok, st):
            for s in _SYNONYM_MAP.get(cand, ()):
                if s not in exact:
                    syns[s] = tok
                    syns[stem(s)] = tok
    return exact, stems, syns


def char_ngrams(text, n=3, limit=800):
    clean = re.sub(r"[^a-z0-9\u0900-\u097f ]+", " ", str(text or "").lower())
    clean = re.sub(r"\s+", " ", clean).strip()[:limit]
    if len(clean) < n:
        return Counter({clean: 1}) if clean else Counter()
    padded = f" {clean} "
    return Counter(padded[i:i + n] for i in range(len(padded) - n + 1))


def counter_cosine(c1, c2):
    if not c1 or not c2:
        return 0.0
    if len(c1) > len(c2):
        c1, c2 = c2, c1
    dot = sum(v * c2[k] for k, v in c1.items() if k in c2)
    if dot <= 0:
        return 0.0
    n1 = math.sqrt(sum(v * v for v in c1.values()))
    n2 = math.sqrt(sum(v * v for v in c2.values()))
    return dot / (n1 * n2) if n1 and n2 else 0.0


def char_ngram_cosine(a, b, n=3):
    return counter_cosine(char_ngrams(a, n=n), char_ngrams(b, n=n))


def cosine_vec(v1, v2):
    if not v1 or not v2 or len(v1) != len(v2):
        return 0.0
    dot = sum(a * b for a, b in zip(v1, v2))
    n1 = math.sqrt(sum(a * a for a in v1))
    n2 = math.sqrt(sum(b * b for b in v2))
    return dot / (n1 * n2) if n1 and n2 else 0.0


def extract_topics_and_summary(text, max_topics=5, max_sentences=2):
    clean = re.sub(r"\s+", " ", str(text or "")).strip()
    if not clean:
        return [], "", 0, 0
    words = re.findall(r"[A-Za-z0-9\u0900-\u097f]+", clean)
    word_count = len(words)
    reading_min = max(1, round(word_count / 220)) if word_count else 0

    toks = [t for t in tokenize(clean[:20000]) if len(t) >= 3 and not t.isdigit()]
    counts = Counter(toks)
    # Collapse duplicate stems to most common surface form
    best_by_stem = {}
    stem_totals = Counter()
    for tok, cnt in counts.most_common(60):
        st = stem(tok)
        stem_totals[st] += cnt
        if st not in best_by_stem:
            best_by_stem[st] = tok
    topics = [best_by_stem[st] for st, _ in stem_totals.most_common(max_topics)]

    # Pick informative sentences using keyword density + mild early-position preference
    sentences = [
        s.strip()
        for s in re.split(r"(?<=[.!?])\s+|\n+", clean[:6000])
        if 35 <= len(s.strip()) <= 260
    ]
    if not sentences:
        summary = clean[:240]
    else:
        top_set = set(topics)
        scored = []
        for idx, s in enumerate(sentences[:25]):
            stoks = set(tokenize(s))
            hits = len(stoks & top_set)
            pos_bonus = 0.6 if idx == 0 else (0.3 if idx < 3 else 0.0)
            scored.append((hits + pos_bonus, -idx, idx, s))
        scored.sort(reverse=True)
        picked = sorted(scored[:max_sentences], key=lambda item: item[2])
        summary = " ".join(item[3] for item in picked)[:340]
    return topics, summary, word_count, reading_min


def make_snippet_window(text, terms, max_len=260):
    clean = re.sub(r"\s+", " ", str(text or "")).strip()
    if len(clean) <= max_len:
        return clean
    low = clean.lower()
    pos = -1
    for t in terms:
        if len(t) >= 2:
            idx = low.find(t.lower())
            if idx != -1 and (pos == -1 or idx < pos):
                pos = idx
    if pos == -1:
        return clean[:max_len].rstrip() + "…"
    start = max(0, pos - max_len // 3)
    if start > 0:
        sp = clean.find(" ", start)
        if 0 < sp < pos:
            start = sp + 1
    end = min(len(clean), start + max_len)
    if end < len(clean):
        sp = clean.rfind(" ", pos, end)
        if sp > pos:
            end = sp
    prefix = "…" if start > 0 else ""
    suffix = "…" if end < len(clean) else ""
    return prefix + clean[start:end].strip() + suffix


async def detect_embedding_model(force=False):
    """Detect any already-installed local Ollama embedding model (never pulls automatically)."""
    now = time.monotonic()
    if not force and now - _EMBED_CACHE["at"] < _EMBED_TTL:
        return _EMBED_CACHE["model"]
    found = None
    try:
        async with httpx.AsyncClient(trust_env=False, timeout=2.5) as client:
            resp = await client.get(OLLAMA_HOST + "/api/tags")
            if resp.is_success:
                data = resp.json()
                names = [
                    str(m.get("name") or m.get("model") or "").lower()
                    for m in (data.get("models") or [])
                    if isinstance(m, dict)
                ]
                for cand in EMBED_CANDIDATES:
                    match = next((n for n in names if n == cand or n.startswith(cand + ":")), None)
                    if match:
                        found = match
                        break
    except (httpx.HTTPError, ValueError):
        found = None
    _EMBED_CACHE["at"] = now
    _EMBED_CACHE["model"] = found
    return found


async def ollama_embed(model, texts):
    """Generate normalized float vectors via local Ollama /api/embed."""
    if not model or not texts:
        return []
    payload = {"model": model, "input": [str(t or "")[:2000] for t in texts]}
    async with httpx.AsyncClient(trust_env=False, timeout=45.0) as client:
        resp = await client.post(OLLAMA_HOST + "/api/embed", json=payload)
        resp.raise_for_status()
        data = resp.json()
        vecs = data.get("embeddings") or []
        return [
            [round(float(x), 5) for x in v[:1024]]
            for v in vecs
            if isinstance(v, list) and v
        ]
