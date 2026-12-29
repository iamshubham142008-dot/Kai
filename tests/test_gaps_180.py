import asyncio
import base64
import sys
import tempfile
from pathlib import Path

from cryptography.fernet import Fernet

ROOT = Path(__file__).resolve().parents[1]
BACKEND = ROOT / "app" / "backend"
sys.path.insert(0, str(BACKEND))

from kai import brain, storage, wake


def test_knowledge_folders_storage():
    with tempfile.TemporaryDirectory() as tmp:
        db = storage.Store(Path(tmp) / "kai.sqlite", Fernet.generate_key().decode())
        assert db.knowledge_folders_get() == []
        db.knowledge_folders_add(r"C:\Docs\Bio", "Biology")
        db.knowledge_folders_add(r"c:\docs\bio", "Bio Updated")
        folders = db.knowledge_folders_get()
        assert len(folders) == 1
        assert folders[0]["collection"] == "Bio Updated"
        db.knowledge_folders_add(r"C:\Docs\Phys", "Physics")
        assert len(db.knowledge_folders_get()) == 2
        db.knowledge_folders_remove(r"C:\Docs\Bio")
        remaining = db.knowledge_folders_get()
        assert len(remaining) == 1 and remaining[0]["collection"] == "Physics"
        db.db.close()


def test_wake_check_edge_cases():
    # Invalid wake word
    assert wake.check_wake_word("", "123")["engine"] == "invalid"
    # Invalid base64
    assert wake.check_wake_word("not-base64!!!", "Kai")["engine"] == "invalid"
    # Too short PCM (< 3200 bytes)
    short = base64.b64encode(b"\x00" * 400).decode()
    r_short = wake.check_wake_word(short, "Kai")
    assert r_short["ok"] is True and r_short["matched"] is False and r_short["engine"] == "length_gate"
    # Non-ASCII wake word falls back to Whisper
    ok_len = base64.b64encode(b"\x00" * 6400).decode()
    r_hi = wake.check_wake_word(ok_len, "काइ")
    assert r_hi["matched"] is True and r_hi["engine"] == "fallback"
    # Silence PCM on Windows System.Speech returns matched=False cleanly
    if sys.platform == "win32":
        r_sil = wake.check_wake_word(ok_len, "Kai", timeout=8.0)
        assert r_sil["engine"] in ("win_speech", "fallback")
        if r_sil["engine"] == "win_speech":
            assert r_sil["ok"] is True and r_sil["matched"] is False


def test_current_location_offline_guard():
    try:
        asyncio.run(brain.current_location({"offline": True}))
        raise AssertionError("Expected offline ValueError")
    except ValueError as exc:
        assert "Offline mode" in str(exc)


if __name__ == "__main__":
    test_knowledge_folders_storage()
    test_wake_check_edge_cases()
    test_current_location_offline_guard()
    print("PASS test_gaps_180.py (3/3)")
