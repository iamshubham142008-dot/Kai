"""Automated backend tests for Kai 1.5.0 (files, knowledge, storage, hardware, offline)."""

import asyncio
import datetime as dt
import os
import sys
import tempfile
import unittest
import zipfile
import zlib
from pathlib import Path

from cryptography.fernet import Fernet

ROOT = Path(__file__).resolve().parents[1] / "app" / "backend"
sys.path.insert(0, str(ROOT))

from kai import brain, devices, files, knowledge
from kai.storage import Store


def make_docx(path, text):
    xml = f"""<?xml version="1.0" encoding="UTF-8"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:body><w:p><w:r><w:t>{text}</w:t></w:r></w:p></w:body>
</w:document>"""
    with zipfile.ZipFile(path, "w") as zf:
        zf.writestr("word/document.xml", xml)


def make_pptx(path, slide_text):
    xml = f"""<?xml version="1.0" encoding="UTF-8"?>
<p:sld xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"
       xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">
  <p:cSld><p:spTree><p:sp><p:txBody><a:p><a:r><a:t>{slide_text}</a:t></a:r></a:p></p:txBody></p:sp></p:spTree></p:cSld>
</p:sld>"""
    with zipfile.ZipFile(path, "w") as zf:
        zf.writestr("ppt/slides/slide1.xml", xml)


def make_xlsx(path, cell_text):
    shared = f"""<?xml version="1.0"?><sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><si><t>{cell_text}</t></si></sst>"""
    sheet = """<?xml version="1.0"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData><row r="1"><c r="A1" t="s"><v>0</v></c></row></sheetData></worksheet>"""
    with zipfile.ZipFile(path, "w") as zf:
        zf.writestr("xl/sharedStrings.xml", shared)
        zf.writestr("xl/worksheets/sheet1.xml", sheet)


def make_pdf(path, text=None, encrypted=False):
    if encrypted:
        data = b"%PDF-1.4\n1 0 obj << /Encrypt 2 0 R >> endobj\n%%EOF\n"
    elif text:
        stream = zlib.compress(f"BT /F1 12 Tf ({text}) Tj ET".encode("latin-1"))
        data = (
            b"%PDF-1.4\n1 0 obj << /Filter /FlateDecode /Length "
            + str(len(stream)).encode()
            + b" >>\nstream\n"
            + stream
            + b"\nendstream\nendobj\n%%EOF\n"
        )
    else:
        data = b"%PDF-1.4\n1 0 obj << /Subtype /Image >> endobj\n%%EOF\n"
    path.write_bytes(data)


class Kai150BackendTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.root = Path(self.tmp.name)
        self.store = Store(self.root / "kai.sqlite", Fernet.generate_key())

    def tearDown(self):
        self.store.db.close()
        self.tmp.cleanup()

    def test_storage_access_log_routines_and_undo(self):
        self.store.access_add({"category": "screen", "target": "Spotlight", "detail": "Captured", "local": True})
        self.store.access_add({"category": "cloud", "target": "OpenAI", "detail": "Prompt", "local": False, "redacted": 2})
        self.assertEqual(len(self.store.access_list()), 2)
        self.assertEqual(len(self.store.access_list("cloud")), 1)
        self.assertEqual(self.store.access_list("cloud")[0]["redacted"], 2)
        self.store.access_clear()
        self.assertEqual(self.store.access_list(), [])

        self.store.routines_save({"id": "r1", "name": "Test", "trigger": "test run", "steps": []})
        self.assertEqual(len(self.store.routines_load()), 1)
        self.store.routines_delete("r1")
        self.assertEqual(self.store.routines_load(), [])

    def test_knowledge_extractors_and_bm25_search(self):
        docs_dir = self.root / "docs"
        docs_dir.mkdir()
        (docs_dir / "notes.md").write_text("Photosynthesis converts sunlight into chemical energy in chloroplasts.", encoding="utf-8")
        make_docx(docs_dir / "essay.docx", "Quantum entanglement connects distant particles instantaneously.")
        make_pptx(docs_dir / "deck.pptx", "Newton second law force equals mass times acceleration.")
        make_xlsx(docs_dir / "budget.xlsx", "Monthly textbook expense allocation")
        make_pdf(docs_dir / "chapter.pdf", "Mitochondria are the powerhouse generating ATP molecules.")
        make_pdf(docs_dir / "scanned.pdf", text=None)
        make_pdf(docs_dir / "locked.pdf", encrypted=True)

        res = knowledge.index_folder(self.store, docs_dir)
        self.assertEqual(res["added"], 7)

        all_docs = {d["title"]: d for d in knowledge.list_docs(self.store)}
        self.assertEqual(all_docs["scanned.pdf"]["status"], "needs_ocr")
        self.assertEqual(all_docs["locked.pdf"]["status"], "encrypted")
        self.assertEqual(all_docs["chapter.pdf"]["status"], "ok")

        hits = knowledge.search_knowledge(self.store, "chloroplasts sunlight")
        self.assertTrue(hits and hits[0]["title"] == "notes.md")
        hits_pdf = knowledge.search_knowledge(self.store, "ATP mitochondria")
        self.assertTrue(hits_pdf and hits_pdf[0]["title"] == "chapter.pdf" and hits_pdf[0]["locator"] == "Page 1")
        hits_ppt = knowledge.search_knowledge(self.store, "mass acceleration")
        self.assertTrue(hits_ppt and hits_ppt[0]["title"] == "deck.pptx" and hits_ppt[0]["locator"] == "Slide 1")
        hits_docx = knowledge.search_knowledge(self.store, "quantum entanglement")
        self.assertTrue(hits_docx and hits_docx[0]["title"] == "essay.docx")
        hits_xlsx = knowledge.search_knowledge(self.store, "textbook expense")
        self.assertTrue(hits_xlsx and hits_xlsx[0]["title"] == "budget.xlsx")

    def test_files_nl_search_preview_apply_and_undo(self):
        dl = self.root / "Downloads"
        dl.mkdir()
        now = dt.datetime(2026, 12, 28, 15, 0)
        f_pdf = dl / "report_tuesday.pdf"
        f_pdf.write_bytes(b"%PDF-1.4 test")
        tue = dt.datetime(2026, 12, 22, 12, 0).timestamp()
        os.utime(f_pdf, (tue, tue))

        f_img = dl / "vacation.png"
        f_img.write_bytes(b"png")
        yest = dt.datetime(2026, 12, 27, 12, 0).timestamp()
        os.utime(f_img, (yest, yest))

        f_tmp = dl / "downloading.crdownload"
        f_tmp.write_bytes(b"partial")

        f_py = dl / "helper.py"
        f_py.write_text("def compute_tax(income): return income * 0.2", encoding="utf-8")

        meta = files.index_roots(self.store, [str(dl)])
        self.assertEqual(meta["count"], 4)

        r_tue = files.search_files(self.store, "pdf downloaded last tuesday", now=now)
        self.assertEqual([r["name"] for r in r_tue["results"]], ["report_tuesday.pdf"])

        r_yest = files.search_files(self.store, "image yesterday", now=now)
        self.assertEqual([r["name"] for r in r_yest["results"]], ["vacation.png"])

        r_code = files.search_files(self.store, "compute_tax", now=now)
        self.assertEqual([r["name"] for r in r_code["results"]], ["helper.py"])

        preview = files.preview_organize(dl)
        names = [m["name"] for m in preview["moves"]]
        self.assertIn("report_tuesday.pdf", names)
        self.assertIn("vacation.png", names)
        self.assertIn("helper.py", names)
        self.assertNotIn("downloading.crdownload", names)

        applied = files.apply_organize(self.store, dl, preview["moves"])
        self.assertEqual(applied["applied"], 3)
        self.assertTrue((dl / "Documents" / "report_tuesday.pdf").is_file())
        self.assertTrue((dl / "Images" / "vacation.png").is_file())
        self.assertTrue((dl / "Code" / "helper.py").is_file())

        undone = files.undo_organize(self.store, applied["batch"]["id"])
        self.assertEqual(undone["restored"], 3)
        self.assertTrue(f_pdf.is_file())
        self.assertTrue(f_img.is_file())
        self.assertTrue(f_py.is_file())
        self.assertFalse((dl / "Documents").exists())

    def test_files_apply_blocks_path_traversal(self):
        dl = self.root / "Downloads"
        dl.mkdir()
        outside = self.root / "secret.txt"
        outside.write_text("keep safe", encoding="utf-8")
        res = files.apply_organize(self.store, dl, [{"src": str(outside), "dst": str(dl / "secret.txt"), "name": "secret.txt"}])
        self.assertEqual(res["applied"], 0)
        self.assertTrue(outside.is_file())

    def test_hardware_recommendation_and_offline_guard(self):
        hw = devices.hardware(self.root)
        self.assertIn("recommendedModel", hw)
        self.assertIn(hw["recommendedModel"], ("qwen2.5vl:3b", "qwen2.5vl:7b"))
        self.assertGreaterEqual(hw["cpuCores"], 1)
        self.assertTrue(hw["installNote"])

        with self.assertRaisesRegex(ValueError, "Offline mode"):
            asyncio.run(brain.weather({"city": "Delhi", "offline": True}))


if __name__ == "__main__":
    unittest.main()
