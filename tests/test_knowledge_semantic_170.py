"""Automated tests for Kai 1.7.0 semantic search, Knowledge 2.0, and Files 2.0."""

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

from kai import files, knowledge, semantic
from kai.storage import Store


def make_docx_table(path, para, cell_a, cell_b):
    xml = f"""<?xml version="1.0" encoding="UTF-8"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:body>
    <w:p><w:r><w:t>{para}</w:t></w:r></w:p>
    <w:tbl><w:tr>
      <w:tc><w:p><w:r><w:t>{cell_a}</w:t></w:r></w:p></w:tc>
      <w:tc><w:p><w:r><w:t>{cell_b}</w:t></w:r></w:p></w:tc>
    </w:tr></w:tbl>
  </w:body>
</w:document>"""
    with zipfile.ZipFile(path, "w") as zf:
        zf.writestr("word/document.xml", xml)


def make_pptx_with_notes(path, slide_text, note_text):
    slide = f"""<?xml version="1.0" encoding="UTF-8"?>
<p:sld xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"
       xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">
  <p:cSld><p:spTree><p:sp><p:txBody><a:p><a:r><a:t>{slide_text}</a:t></a:r></a:p></p:txBody></p:sp></p:spTree></p:cSld>
</p:sld>"""
    notes = f"""<?xml version="1.0" encoding="UTF-8"?>
<p:notes xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"
         xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">
  <p:cSld><p:spTree><p:sp><p:txBody><a:p><a:r><a:t>{note_text}</a:t></a:r></a:p></p:txBody></p:sp></p:spTree></p:cSld>
</p:notes>"""
    with zipfile.ZipFile(path, "w") as zf:
        zf.writestr("ppt/slides/slide1.xml", slide)
        zf.writestr("ppt/notesSlides/notesSlide1.xml", notes)


def make_xlsx_named(path, sheet_title, cell_text):
    wb = f"""<?xml version="1.0"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheets><sheet name="{sheet_title}" sheetId="1"/></sheets></workbook>"""
    shared = f"""<?xml version="1.0"?><sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><si><t>{cell_text}</t></si></sst>"""
    sheet = """<?xml version="1.0"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData><row r="1"><c r="A1" t="s"><v>0</v></c></row></sheetData></worksheet>"""
    with zipfile.ZipFile(path, "w") as zf:
        zf.writestr("xl/workbook.xml", wb)
        zf.writestr("xl/sharedStrings.xml", shared)
        zf.writestr("xl/worksheets/sheet1.xml", sheet)


def make_pdf_text(path, text):
    stream = zlib.compress(f"BT /F1 12 Tf ({text}) Tj ET".encode("latin-1"))
    data = (
        b"%PDF-1.4\n1 0 obj << /Filter /FlateDecode /Length "
        + str(len(stream)).encode()
        + b" >>\nstream\n"
        + stream
        + b"\nendstream\nendobj\n%%EOF\n"
    )
    path.write_bytes(data)


class Kai170SemanticAndKnowledgeTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.root = Path(self.tmp.name)
        self.store = Store(self.root / "kai.sqlite", Fernet.generate_key())

    def tearDown(self):
        self.store.db.close()
        self.tmp.cleanup()

    def test_hybrid_semantic_synonyms_stemming_and_typos(self):
        self.assertEqual(semantic.stem("studying"), "study")
        self.assertEqual(semantic.stem("emissions"), "emission")
        self.assertGreater(semantic.char_ngram_cosine("thermodinamics", "thermodynamics"), 0.5)

        d = self.root / "kb"
        d.mkdir()
        (d / "transport.md").write_text(
            "Automobile emissions contribute significantly to urban smog and climate impact. "
            "Electric motors reduce carbon exhaust.",
            encoding="utf-8",
        )
        (d / "thermo.md").write_text(
            "Thermodynamics defines entropy in isolated systems as non-decreasing over time.",
            encoding="utf-8",
        )
        knowledge.index_file(self.store, d / "transport.md", collection="Climate")
        knowledge.index_file(self.store, d / "thermo.md", collection="Physics")

        # Synonym concept search ("car pollution" -> "automobile emissions")
        hits_syn = knowledge.search_knowledge(self.store, "car pollution")
        self.assertTrue(hits_syn and hits_syn[0]["title"] == "transport.md")
        self.assertIn(hits_syn[0]["matchReason"], ("Concept", "Semantic"))

        # Typo fuzzy search ("thermodinamics" -> "thermodynamics")
        hits_typo = knowledge.search_knowledge(self.store, "thermodinamics")
        self.assertTrue(hits_typo and hits_typo[0]["title"] == "thermo.md")

        # Collection filter isolation
        hits_col = knowledge.search_knowledge(self.store, "entropy", collection="Climate")
        self.assertEqual(hits_col, [])
        cols = knowledge.collections_summary(self.store.knowledge_all())
        self.assertEqual({c["name"]: c["count"] for c in cols}, {"Climate": 1, "Physics": 1})

    def test_rich_extractors_intelligence_sync_and_chat_persistence(self):
        d = self.root / "docs"
        d.mkdir()
        make_docx_table(d / "spec.docx", "Architecture Overview", "Latency", "12ms")
        make_pptx_with_notes(d / "pitch.pptx", "Growth Metrics", "Mention Q4 retention jumped to 88 percent.")
        make_xlsx_named(d / "finance.xlsx", "Q4Budget", "Annual software expense 42000")

        rec_docx = knowledge.index_file(self.store, d / "spec.docx", collection="Work")
        rec_pptx = knowledge.index_file(self.store, d / "pitch.pptx", collection="Work")
        rec_xlsx = knowledge.index_file(self.store, d / "finance.xlsx", collection="Work")

        self.assertGreater(rec_docx["wordCount"], 0)
        self.assertTrue(rec_docx["topics"])
        self.assertTrue(rec_docx["summary"])
        self.assertTrue(knowledge.search_knowledge(self.store, "Latency 12ms"))
        self.assertTrue(knowledge.search_knowledge(self.store, "retention jumped 88"))
        xlsx_hit = knowledge.search_knowledge(self.store, "software expense")
        self.assertTrue(xlsx_hit and xlsx_hit[0]["locator"] == "Q4Budget")

        # Incremental sync: unchanged -> modified -> missing
        _, stats1 = knowledge.sync_records_fs(self.store.knowledge_all())
        self.assertEqual(stats1["unchanged"], 3)
        self.assertEqual(stats1["reindexed"], 0)

        (d / "spec.docx").unlink()
        updated, stats2 = knowledge.sync_records_fs(self.store.knowledge_all())
        self.assertEqual(stats2["missing"], 1)
        self.assertEqual(updated[0]["status"], "missing")

        # Persistent per-collection Knowledge chat
        self.store.knowledge_chat_save("Work", [{"role": "user", "content": "hi", "citations": []}])
        self.assertEqual(len(self.store.knowledge_chat_load("Work")), 1)
        self.assertEqual(self.store.knowledge_chat_load("Other"), [])
        self.store.knowledge_chat_clear("Work")
        self.assertEqual(self.store.knowledge_chat_load("Work"), [])

    def test_files_20_pdf_content_cache_size_filter_preview_and_duplicates(self):
        dl = self.root / "Downloads"
        dl.mkdir()
        make_pdf_text(dl / "obscure_name_491.pdf", "Vendor bill receipt for October cloud hosting renewal.")
        big = dl / "big_backup.bin"
        big.write_bytes(b"A" * 16_384)
        dup_copy = dl / "big_backup_copy.bin"
        dup_copy.write_bytes(b"A" * 16_384)
        empty = dl / "placeholder.txt"
        empty.write_text("", encoding="utf-8")

        meta1, entries1 = files.scan_roots([str(dl)])
        self.assertEqual(meta1["count"], 4)
        self.assertGreaterEqual(meta1["contentIndexed"], 1)

        # Second scan hits incremental cache
        meta2, entries2 = files.scan_roots([str(dl)], prev_entries=entries1)
        self.assertEqual(meta2["reused"], 4)

        # Find obscure PDF strictly by semantic synonym inside PDF body ("invoice" -> "bill receipt")
        res_inv = files.search_entries(meta2, entries2, "invoice hosting")
        self.assertTrue(res_inv["results"] and res_inv["results"][0]["name"] == "obscure_name_491.pdf")
        self.assertIn(res_inv["results"][0]["matchReason"], ("Content", "Semantic"))

        # Size filters
        res_gt = files.search_entries(meta2, entries2, "> 10 kb")
        self.assertEqual(len(res_gt["results"]), 2)
        res_empty = files.search_entries(meta2, entries2, "empty")
        self.assertEqual([r["name"] for r in res_empty["results"]], ["placeholder.txt"])

        # Preview drawer helper
        prev = files.read_file_preview(dl / "obscure_name_491.pdf")
        self.assertIn("Vendor bill receipt", prev["preview"])

        # Read-only duplicate finder
        dups = files.find_duplicates(entries2, min_size=1024)
        self.assertEqual(dups["totalGroups"], 1)
        self.assertEqual(dups["recoverableBytes"], 16_384)


if __name__ == "__main__":
    unittest.main()
