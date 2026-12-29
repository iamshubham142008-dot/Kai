"""Automated test for built-in Windows WinRT PDF OCR in Kai 1.8.0."""

import sys
import tempfile
import unittest
from pathlib import Path

from cryptography.fernet import Fernet
from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parents[1] / "app" / "backend"
sys.path.insert(0, str(ROOT))

from kai import files, knowledge
from kai.storage import Store


class Kai180OcrTests(unittest.TestCase):
    @unittest.skipUnless(sys.platform == "win32", "WinRT OCR requires Windows")
    def test_scanned_image_only_pdf_auto_ocr_and_searchable(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            img = Image.new("RGB", (1300, 420), "white")
            draw = ImageDraw.Draw(img)
            font = None
            for fp in (r"C:\Windows\Fonts\arial.ttf", r"C:\Windows\Fonts\segoeui.ttf"):
                if Path(fp).is_file():
                    font = ImageFont.truetype(fp, 54)
                    break
            draw.text((55, 130), "Quantum mechanics studies atomic particles.", fill="black", font=font)
            docs = root / "docs"
            docs.mkdir()
            pdf_path = docs / "scanned_physics.pdf"
            img.save(pdf_path, "PDF", resolution=150.0)

            store = Store(root / "kai.sqlite", Fernet.generate_key())
            try:
                rec = knowledge.index_file(store, pdf_path, collection="Physics")
                self.assertEqual(rec["status"], "ok_ocr")
                self.assertGreater(rec["wordCount"], 2)
                hits = knowledge.search_knowledge(store, "atomic particles")
                self.assertTrue(hits and hits[0]["title"] == "scanned_physics.pdf")
                self.assertIn("OCR", hits[0]["locator"])

                # Bulk file scan stays fast (allow_ocr=False)
                meta, entries = files.scan_roots([str(docs)])
                self.assertEqual(meta["count"], 1)
                self.assertEqual(entries[0]["snippet"], "")
            finally:
                store.db.close()


if __name__ == "__main__":
    unittest.main()
