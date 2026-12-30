import posixpath
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch
from xml.etree import ElementTree as ET
from zipfile import ZipFile


BACKEND = Path(__file__).resolve().parents[1] / "backend"
sys.path.insert(0, str(BACKEND))

from kai.office import export_document


class OfficeExportTests(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.folder = Path(directory.name)

    def export(self, kind, title, content):
        path = self.folder / f"test.{kind}"
        self.assertEqual(export_document(kind, title, content, path), path)
        return path

    def assert_package_valid(self, path, main_part):
        with ZipFile(path) as archive:
            self.assertIsNone(archive.testzip())
            roots = {name: ET.fromstring(archive.read(name)) for name in archive.namelist()}
        types = roots["[Content_Types].xml"]
        mime_types = {node.attrib["PartName"][1:] for node in types.findall("{*}Override")}
        self.assertEqual(mime_types, {name for name in roots if name.endswith(".xml") and name != "[Content_Types].xml"})
        self.assertEqual(roots["_rels/.rels"][0].attrib["Target"], main_part)
        for name, relationships in roots.items():
            if name.endswith(".rels"):
                directory = posixpath.dirname(posixpath.dirname(name))
                for relation in relationships:
                    target = posixpath.normpath(posixpath.join(directory, relation.attrib["Target"]))
                    self.assertIn(target, roots)
        return roots

    def test_word_preserves_unicode_line_breaks_tabs_and_empty_paragraphs(self):
        path = self.export("docx", "Roadmap & priorities", {
            "paragraphs": ["Planning <scope>", "", "  你好 🔒\tNext\nLine  "],
        })
        parts = self.assert_package_valid(path, "word/document.xml")
        paragraphs = parts["word/document.xml"].findall(".//{*}p")
        self.assertEqual(len(paragraphs), 4)
        self.assertEqual(paragraphs[0].find(".//{*}t").text, "Roadmap & priorities")
        self.assertEqual(paragraphs[1].find(".//{*}t").text, "Planning <scope>")
        self.assertIsNone(paragraphs[2].find(".//{*}t"))
        self.assertEqual([node.text for node in paragraphs[3].findall(".//{*}t")], ["  你好 🔒", "Next", "Line  "])
        self.assertIsNotNone(paragraphs[3].find(".//{*}tab"))
        self.assertIsNotNone(paragraphs[3].find(".//{*}br"))

    def test_workbook_preserves_typed_cells_and_keeps_formula_text_inert(self):
        path = self.export("xlsx", "Workbook", {
            "sheets": [
                {"name": "Budget/Q1", "rows": [["Name", "Value"], [None, 42, True, "=1+1", 1234567890123456]]},
                {"name": "budget q1", "rows": [[None, "Separate sheet"]]},
            ],
        })
        parts = self.assert_package_valid(path, "xl/workbook.xml")
        sheets = parts["xl/workbook.xml"].findall(".//{*}sheet")
        self.assertEqual([sheet.attrib["name"] for sheet in sheets], ["Budget Q1", "budget q1 (2)"])
        sheet = parts["xl/worksheets/sheet1.xml"]
        cells = {cell.attrib["r"]: cell for cell in sheet.findall(".//{*}c")}
        self.assertNotIn("A2", cells)
        self.assertEqual(cells["B2"].find("{*}v").text, "42")
        self.assertEqual((cells["C2"].attrib["t"], cells["C2"].find("{*}v").text), ("b", "1"))
        self.assertEqual(cells["D2"].find(".//{*}t").text, "=1+1")
        self.assertIsNone(cells["D2"].find("{*}f"))
        self.assertEqual(cells["E2"].find(".//{*}t").text, "1234567890123456")
        self.assertEqual(parts["xl/worksheets/sheet2.xml"].find(".//{*}c").attrib["r"], "B1")

    def test_workbook_accepts_quoted_csv_tsv_and_markdown_tables(self):
        cases = [
            ('Key,Value\r\n001,"contains, comma\r\nnext line"', ["Key", "Value", "001", "contains, comma_x000D_\nnext line"]),
            ("Key\tValue\n002\tand, comma", ["Key", "Value", "002", "and, comma"]),
            (r"| Key | Value |" "\n" r"| :--- | ---: |" "\n" r"| 003 | a\|b |", ["Key", "Value", "003", "a|b"]),
        ]
        for content, expected in cases:
            with self.subTest(content=content):
                path = self.export("xlsx", "Workbook", content)
                with ZipFile(path) as archive:
                    sheet = ET.fromstring(archive.read("xl/worksheets/sheet1.xml"))
                self.assertEqual([cell.text for cell in sheet.findall(".//{*}t")], expected)

    def test_powerpoint_creates_editable_slides_from_separated_text(self):
        path = self.export("pptx", "Deck", "Roadmap\nEditable body\n---\nActions\n- Follow up")
        parts = self.assert_package_valid(path, "ppt/presentation.xml")
        self.assertEqual(len(parts["ppt/presentation.xml"].findall(".//{*}sldId")), 2)
        slide1 = parts["ppt/slides/slide1.xml"]
        slide2 = parts["ppt/slides/slide2.xml"]
        self.assertEqual([node.text for node in slide1.findall(".//{*}t")], ["Roadmap", "Editable body"])
        self.assertEqual([node.text for node in slide2.findall(".//{*}t")], ["Actions", "Follow up"])
        self.assertEqual(slide2.find(".//{*}ph").attrib["type"], "title")
        self.assertEqual(slide2.find(".//{*}buChar").attrib["char"], "•")

    def test_powerpoint_accepts_markdown_and_structured_slide_content(self):
        cases = [
            ("## Learn C#\n- Fundamentals\n## Next topic ##\nPractice", "Learn C#", "Next topic", "Practice"),
            ({"slides": [{"body": "Fundamentals"}, {"title": "Next topic", "body": ["Practice"]}]},
             "Deck", "Next topic", "Practice"),
        ]
        for content, first, second, body in cases:
            with self.subTest(content=content):
                path = self.export("pptx", "Deck", content)
                with ZipFile(path) as archive:
                    slide1 = ET.fromstring(archive.read("ppt/slides/slide1.xml"))
                    slide2 = ET.fromstring(archive.read("ppt/slides/slide2.xml"))
                self.assertEqual(slide1.find(".//{*}t").text, first)
                self.assertEqual([node.text for node in slide2.findall(".//{*}t")], [second, body])

    def test_invalid_input_does_not_overwrite_an_existing_file(self):
        path = self.export("xlsx", "Sheet", {"rows": [["Original"]]})
        original = path.read_bytes()
        with self.assertRaisesRegex(ValueError, "finite number"):
            export_document("xlsx", "Sheet", {"rows": [[float("nan")]]}, path)
        self.assertEqual(path.read_bytes(), original)
        self.assertEqual(list(self.folder.iterdir()), [path])

    def test_failed_atomic_replace_preserves_destination_and_cleans_temporary_file(self):
        path = self.export("docx", "Document", "Original")
        original = path.read_bytes()
        with patch("kai.office.os.replace", side_effect=PermissionError):
            with self.assertRaises(PermissionError):
                export_document("docx", "Document", "Replacement", path)
        self.assertEqual(path.read_bytes(), original)
        self.assertEqual(list(self.folder.iterdir()), [path])


if __name__ == "__main__":
    unittest.main()
