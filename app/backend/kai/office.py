"""Write editable Office Open XML files using the Python standard library."""

import csv
import io
import math
import os
import re
import tempfile
from pathlib import Path
from xml.etree import ElementTree as ET
from zipfile import ZIP_DEFLATED, ZipFile


OFFICE = "http://schemas.openxmlformats.org/officeDocument/2006/relationships"
PACKAGE = "http://schemas.openxmlformats.org/package/2006"
PACKAGE_CONTENT_TYPE = "application/vnd.openxmlformats-package"
CONTENT_TYPE = "application/vnd.openxmlformats-officedocument."
DRAWING = "http://schemas.openxmlformats.org/drawingml/2006/main"
PRESENTATION = "http://schemas.openxmlformats.org/presentationml/2006/main"
WORD = "http://schemas.openxmlformats.org/wordprocessingml/2006/main"
WORKBOOK = "http://schemas.openxmlformats.org/spreadsheetml/2006/main"
XML_SPACE = "{http://www.w3.org/XML/1998/namespace}space"
INVALID_XML = re.compile(r"[^\t\n\r\x20-\ud7ff\ue000-\ufffd\U00010000-\U0010ffff]")
SHEET_NAME_CHARS = re.compile(r"[\[\]:*?/\\\t\r\n]")
SHEET_ESCAPE = re.compile(r"_x[0-9a-fA-F]{4}_|[\r]|" + INVALID_XML.pattern)
HEADING = re.compile(r"^#{1,6}[ \t]+(.+?)(?:[ \t]+#+)?[ \t]*$")
BULLET = re.compile(r"^\s*[-*+]\s+(.+)$")


def export_document(kind, title, content, path):
    """Write a DOCX, XLSX, or PPTX to `path` and return the resulting Path.

    Content can be plain text, or a dictionary with `paragraphs`, `rows` or
    `sheets`, or `slides`, respectively. Office applications are not required.
    """
    formats = {
        "docx": _word_document,
        "xlsx": _excel_workbook,
        "pptx": _powerpoint_deck,
    }
    aliases = {
        "word": "docx", "document": "docx", "excel": "xlsx",
        "spreadsheet": "xlsx", "powerpoint": "pptx", "presentation": "pptx",
    }
    kind = str(kind).strip().lower().lstrip(".")
    kind = aliases.get(kind, kind)
    if kind not in formats:
        raise ValueError("Choose DOCX, XLSX, or PPTX for the Office export.")
    if not isinstance(title, str):
        raise ValueError("The document title must be text.")

    title = INVALID_XML.sub("", title).strip()
    parts = formats[kind](title, content)
    main_part = next(iter(parts))
    core = ET.Element("cp:coreProperties", {
        "xmlns:cp": f"{PACKAGE}/metadata/core-properties",
        "xmlns:dc": "http://purl.org/dc/elements/1.1/",
    })
    ET.SubElement(core, "dc:title").text = title
    parts["docProps/core.xml"] = (f"{PACKAGE_CONTENT_TYPE}.core-properties+xml", core)

    types = ET.Element("Types", {"xmlns": f"{PACKAGE}/content-types"})
    ET.SubElement(types, "Default", Extension="rels", ContentType=f"{PACKAGE_CONTENT_TYPE}.relationships+xml")
    for name, (mime_type, _) in parts.items():
        if mime_type:
            ET.SubElement(types, "Override", PartName=f"/{name}", ContentType=mime_type)
    root_relationships = _relationships(("officeDocument", main_part))
    ET.SubElement(root_relationships, "Relationship", {
        "Id": "rId2", "Type": f"{PACKAGE}/metadata/core-properties", "Target": "docProps/core.xml",
    })
    parts["[Content_Types].xml"] = (None, types)
    parts["_rels/.rels"] = (None, root_relationships)

    path = Path(path)
    with tempfile.NamedTemporaryFile(dir=path.parent, prefix=".kai-office-", delete=False) as temporary:
        temporary_path = Path(temporary.name)
    try:
        with ZipFile(temporary_path, "w", ZIP_DEFLATED) as archive:
            for name, (_, root) in parts.items():
                archive.writestr(name, ET.tostring(root, encoding="utf-8", xml_declaration=True))
        os.replace(temporary_path, path)
    finally:
        temporary_path.unlink(missing_ok=True)
    return path


def _relationships(*entries):
    root = ET.Element("Relationships", {"xmlns": f"{PACKAGE}/relationships"})
    for index, (relationship, target) in enumerate(entries, 1):
        ET.SubElement(root, "Relationship", Id=f"rId{index}", Type=f"{OFFICE}/{relationship}", Target=target)
    return root


def _text_lines(content, key):
    if isinstance(content, dict):
        content = content.get(key)
    if isinstance(content, str):
        return re.split(r"\r\n|\r|\n", content)
    if isinstance(content, (list, tuple)) and all(isinstance(line, str) for line in content):
        return content
    raise ValueError(f"Provide text or a list of text values for {key}.")


def _word_paragraph(body, text, title=False):
    paragraph = ET.SubElement(body, "w:p")
    properties = ET.SubElement(paragraph, "w:pPr")
    if title:
        ET.SubElement(properties, "w:keepNext")
    ET.SubElement(properties, "w:spacing", {"w:after": "220" if title else "120"})
    run = ET.SubElement(paragraph, "w:r")
    if title:
        run_properties = ET.SubElement(run, "w:rPr")
        ET.SubElement(run_properties, "w:b")
        ET.SubElement(run_properties, "w:sz", {"w:val": "48"})
    for index, line in enumerate(_text_lines(text, "paragraphs")):
        if index:
            ET.SubElement(run, "w:br")
        for piece_index, piece in enumerate(line.split("\t")):
            if piece_index:
                ET.SubElement(run, "w:tab")
            if piece:
                ET.SubElement(run, "w:t", {XML_SPACE: "preserve"}).text = INVALID_XML.sub("", piece)


def _word_document(title, content):
    document = ET.Element("w:document", {"xmlns:w": WORD})
    body = ET.SubElement(document, "w:body")
    if title:
        _word_paragraph(body, title, title=True)
    for paragraph in _text_lines(content, "paragraphs"):
        _word_paragraph(body, paragraph)
    return {"word/document.xml": (f"{CONTENT_TYPE}wordprocessingml.document.main+xml", document)}


def _text_rows(text):
    lines = [line for line in text.splitlines() if line.strip()]
    if lines and all("|" in line for line in lines):
        rows = [re.split(r"(?<!\\)\|", line.strip().removeprefix("|").removesuffix("|")) for line in lines]
        if all(len(row) > 1 for row in rows):
            return [
                [value.strip().replace(r"\|", "|") for value in row]
                for row in rows if not all(re.fullmatch(r"\s*:?-{3,}:?\s*", value) for value in row)
            ]
    for delimiter in ("\t", ","):
        if delimiter not in text:
            continue
        try:
            rows = list(csv.reader(io.StringIO(text, newline=""), delimiter=delimiter, strict=True))
        except csv.Error:
            continue
        if any(len(row) > 1 for row in rows):
            return rows
    return [[line] for line in text.splitlines()]


def _sheet_name(name, index, used):
    if not isinstance(name, str):
        raise ValueError("A worksheet name must be text.")
    name = SHEET_NAME_CHARS.sub(" ", INVALID_XML.sub("", name)).strip(" '") or f"Sheet {index}"
    base = _truncate_sheet_name(name, 31)
    name = base
    suffix = 2
    while name.casefold() in used or name.casefold() == "history":
        ending = f" ({suffix})"
        name = _truncate_sheet_name(base, 31 - len(ending)) + ending
        suffix += 1
    used.add(name.casefold())
    return name


def _truncate_sheet_name(name, limit):
    return name.encode("utf-16-le")[:2 * limit].decode("utf-16-le", errors="ignore").rstrip("'")


def _column_name(index):
    letters = ""
    while index:
        index, remainder = divmod(index - 1, 26)
        letters = chr(ord("A") + remainder) + letters
    return letters


def _sheet_cell(row, value, coordinate):
    if value is None:
        return
    cell = ET.SubElement(row, "c", r=coordinate)
    if isinstance(value, bool):
        cell.set("t", "b")
        ET.SubElement(cell, "v").text = "1" if value else "0"
    elif isinstance(value, float) or (isinstance(value, int) and abs(value) < 10**15):
        if not math.isfinite(value):
            raise ValueError(f"Cell {coordinate} must contain a finite number.")
        ET.SubElement(cell, "v").text = str(value)
    elif isinstance(value, (str, int)):
        try:
            text = str(value)
        except ValueError as exc:
            raise ValueError(f"The number in cell {coordinate} is too large.") from exc
        if len(text.encode("utf-16-le", errors="surrogatepass")) > 2 * 32767:
            raise ValueError(f"Cell {coordinate} exceeds Excel's 32,767 character limit.")
        cell.set("t", "inlineStr")
        inline = ET.SubElement(cell, "is")
        # SpreadsheetML escapes control characters and literal references with the same syntax.
        escaped = SHEET_ESCAPE.sub(lambda match: f"_x{ord(match[0][0]):04X}_" + match[0][1:], text)
        ET.SubElement(inline, "t", {XML_SPACE: "preserve"}).text = escaped
    else:
        raise ValueError(f"Cell {coordinate} must contain text, a number, a boolean, or null.")


def _worksheet(rows):
    if isinstance(rows, str):
        rows = _text_rows(rows)
    if not isinstance(rows, (list, tuple)):
        raise ValueError("Provide worksheet rows as text or a list of rows.")
    root = ET.Element("worksheet", xmlns=WORKBOOK)
    data = ET.SubElement(root, "sheetData")
    if len(rows) > 1048576:
        raise ValueError("A worksheet can contain at most 1,048,576 rows.")
    for row_index, values in enumerate(rows, 1):
        if not isinstance(values, (list, tuple)) or len(values) > 16384:
            raise ValueError(f"Row {row_index} must be a list of up to 16,384 cells.")
        row = ET.SubElement(data, "row", r=str(row_index))
        for column, value in enumerate(values, 1):
            _sheet_cell(row, value, f"{_column_name(column)}{row_index}")
    return root


def _excel_workbook(title, content):
    if isinstance(content, dict) and "sheets" in content:
        sheets = content["sheets"]
    else:
        rows = content.get("rows") if isinstance(content, dict) else content
        sheets = [{"name": title or "Sheet 1", "rows": rows}]
    if not isinstance(sheets, (list, tuple)) or not sheets:
        raise ValueError("Provide at least one worksheet.")
    workbook = ET.Element("workbook", {"xmlns": WORKBOOK, "xmlns:r": OFFICE})
    sheet_list = ET.SubElement(workbook, "sheets")
    parts = {"xl/workbook.xml": (f"{CONTENT_TYPE}spreadsheetml.sheet.main+xml", workbook)}
    relationships = []
    used_names = set()
    for index, sheet in enumerate(sheets, 1):
        if not isinstance(sheet, dict):
            raise ValueError(f"Worksheet {index} must have a name and rows.")
        name = _sheet_name(sheet.get("name", f"Sheet {index}"), index, used_names)
        ET.SubElement(sheet_list, "sheet", {"name": name, "sheetId": str(index), "r:id": f"rId{index}"})
        target = f"worksheets/sheet{index}.xml"
        parts[f"xl/{target}"] = (f"{CONTENT_TYPE}spreadsheetml.worksheet+xml", _worksheet(sheet.get("rows")))
        relationships.append(("worksheet", target))
    parts["xl/_rels/workbook.xml.rels"] = (None, _relationships(*relationships))
    return parts


def _text_slides(title, text):
    blocks = re.split(r"(?m)^[ \t]*---[ \t]*\r?$|\f", text)
    slides = []
    for block in blocks:
        slide = None
        for line in block.strip().splitlines():
            section = HEADING.fullmatch(line.strip())
            if section:
                slide = {"title": section[1], "body": []}
                slides.append(slide)
                continue
            if slide is None:
                slide = {"title": "", "body": []}
                slides.append(slide)
                if not BULLET.fullmatch(line):
                    slide["title"] = line.strip()
                    continue
            slide["body"].append(line)
    return slides or [{"title": title, "body": []}]


def _presentation_part(tag):
    return ET.Element(f"p:{tag}", {"xmlns:p": PRESENTATION, "xmlns:a": DRAWING, "xmlns:r": OFFICE})


def _shape_tree(root):
    common = ET.SubElement(root, "p:cSld")
    tree = ET.SubElement(common, "p:spTree")
    properties = ET.SubElement(tree, "p:nvGrpSpPr")
    ET.SubElement(properties, "p:cNvPr", id="1", name="")
    ET.SubElement(properties, "p:cNvGrpSpPr")
    ET.SubElement(properties, "p:nvPr")
    ET.SubElement(tree, "p:grpSpPr")
    return tree


def _slide_paragraph(text_body, text, title):
    paragraph = ET.SubElement(text_body, "a:p")
    bullet = BULLET.fullmatch(text) if not title else None
    if bullet:
        properties = ET.SubElement(paragraph, "a:pPr", marL="330200", indent="-254000")
        ET.SubElement(properties, "a:buChar", char="•")
        text = bullet[1]
    run = ET.SubElement(paragraph, "a:r")
    properties = ET.SubElement(run, "a:rPr", lang="en-US", sz="3600" if title else "2300")
    if title:
        properties.set("b", "1")
    ET.SubElement(run, "a:t").text = INVALID_XML.sub("", text)


def _slide_text(tree, lines, title=False):
    shape = ET.SubElement(tree, "p:sp")
    nonvisual = ET.SubElement(shape, "p:nvSpPr")
    ET.SubElement(nonvisual, "p:cNvPr", id="2" if title else "3", name="Title" if title else "Content")
    ET.SubElement(nonvisual, "p:cNvSpPr", {} if title else {"txBox": "1"})
    properties = ET.SubElement(nonvisual, "p:nvPr")
    if title:
        ET.SubElement(properties, "p:ph", type="title")
    shape_properties = ET.SubElement(shape, "p:spPr")
    transform = ET.SubElement(shape_properties, "a:xfrm")
    ET.SubElement(transform, "a:off", x="685800", y="411480" if title else "1783080")
    ET.SubElement(transform, "a:ext", cx="10820400", cy="1120140" if title else "4556760")
    geometry = ET.SubElement(shape_properties, "a:prstGeom", prst="rect")
    ET.SubElement(geometry, "a:avLst")
    ET.SubElement(shape_properties, "a:noFill")
    ET.SubElement(ET.SubElement(shape_properties, "a:ln"), "a:noFill")
    text_body = ET.SubElement(shape, "p:txBody")
    body_properties = ET.SubElement(text_body, "a:bodyPr", wrap="square", lIns="0", tIns="0", rIns="0", bIns="0")
    ET.SubElement(body_properties, "a:normAutofit")
    for line in lines or [""]:
        _slide_paragraph(text_body, line, title)


def _theme():
    theme = ET.Element("a:theme", {"xmlns:a": DRAWING, "name": "Kai"})
    elements = ET.SubElement(theme, "a:themeElements")
    colors = ET.SubElement(elements, "a:clrScheme", name="Kai")
    for name, rgb in (
        ("dk1", "202636"), ("lt1", "FFFFFF"), ("dk2", "3E485B"), ("lt2", "F0F3FA"),
        ("accent1", "3759BA"), ("accent2", "457989"), ("accent3", "A3495A"),
        ("accent4", "6150AB"), ("accent5", "386D58"), ("accent6", "A45D38"),
        ("hlink", "154EA0"), ("folHlink", "664595"),
    ):
        ET.SubElement(ET.SubElement(colors, f"a:{name}"), "a:srgbClr", val=rgb)
    fonts = ET.SubElement(elements, "a:fontScheme", name="Kai")
    for family in ("majorFont", "minorFont"):
        font = ET.SubElement(fonts, f"a:{family}")
        ET.SubElement(font, "a:latin", typeface="Calibri")
        ET.SubElement(font, "a:ea", typeface="")
        ET.SubElement(font, "a:cs", typeface="")
    formats = ET.SubElement(elements, "a:fmtScheme", name="Kai")
    for name in ("fillStyleLst", "lnStyleLst", "effectStyleLst", "bgFillStyleLst"):
        styles = ET.SubElement(formats, f"a:{name}")
        for index in range(3):
            if name == "effectStyleLst":
                ET.SubElement(ET.SubElement(styles, "a:effectStyle"), "a:effectLst")
            else:
                style = ET.SubElement(styles, "a:ln", w=str(12700 * (index + 1))) if name == "lnStyleLst" else styles
                ET.SubElement(ET.SubElement(style, "a:solidFill"), "a:schemeClr", val="phClr")
    return theme


def _powerpoint_deck(title, content):
    if isinstance(content, str):
        content = _text_slides(title, content)
    elif isinstance(content, dict):
        content = content.get("slides")
    if not isinstance(content, (list, tuple)) or not content:
        raise ValueError("Provide at least one slide with a title and body.")

    presentation = _presentation_part("presentation")
    master_list = ET.SubElement(presentation, "p:sldMasterIdLst")
    ET.SubElement(master_list, "p:sldMasterId", {"id": "2147483648", "r:id": "rId1"})
    slide_list = ET.SubElement(presentation, "p:sldIdLst")
    ET.SubElement(presentation, "p:sldSz", cx="12192000", cy="6858000", type="screen16x9")
    ET.SubElement(presentation, "p:notesSz", cx="6858000", cy="9144000")
    relationships = [("slideMaster", "slideMasters/slideMaster1.xml")]

    master = _presentation_part("sldMaster")
    _slide_text(_shape_tree(master), [""], title=True)
    color_map = {f"accent{index}": f"accent{index}" for index in range(1, 7)}
    ET.SubElement(master, "p:clrMap", dict(color_map, bg1="lt1", tx1="dk1", bg2="lt2", tx2="dk2", hlink="hlink", folHlink="folHlink"))
    layouts = ET.SubElement(master, "p:sldLayoutIdLst")
    ET.SubElement(layouts, "p:sldLayoutId", {"id": "2147483649", "r:id": "rId1"})
    layout = _presentation_part("sldLayout")
    layout.set("type", "titleOnly")
    _slide_text(_shape_tree(layout), [""], title=True)
    ET.SubElement(ET.SubElement(layout, "p:clrMapOvr"), "a:masterClrMapping")
    parts = {
        "ppt/presentation.xml": (f"{CONTENT_TYPE}presentationml.presentation.main+xml", presentation),
        "ppt/slideMasters/slideMaster1.xml": (f"{CONTENT_TYPE}presentationml.slideMaster+xml", master),
        "ppt/slideLayouts/slideLayout1.xml": (f"{CONTENT_TYPE}presentationml.slideLayout+xml", layout),
        "ppt/theme/theme1.xml": (f"{CONTENT_TYPE}theme+xml", _theme()),
        "ppt/slideMasters/_rels/slideMaster1.xml.rels": (
            None, _relationships(("slideLayout", "../slideLayouts/slideLayout1.xml"), ("theme", "../theme/theme1.xml")),
        ),
        "ppt/slideLayouts/_rels/slideLayout1.xml.rels": (
            None, _relationships(("slideMaster", "../slideMasters/slideMaster1.xml")),
        ),
    }

    for index, item in enumerate(content, 1):
        if not isinstance(item, dict) or not isinstance(item.get("title", ""), str):
            raise ValueError(f"Slide {index} must have a text title and body.")
        fallback = title if index == 1 and title else f"Slide {index}"
        heading = item.get("title") or fallback
        body = [line for value in _text_lines(item.get("body", ""), "body") for line in _text_lines(value, "body")]
        slide = _presentation_part("sld")
        tree = _shape_tree(slide)
        _slide_text(tree, _text_lines(heading, "title"), title=True)
        if any(body):
            _slide_text(tree, body)
        ET.SubElement(ET.SubElement(slide, "p:clrMapOvr"), "a:masterClrMapping")
        ET.SubElement(slide_list, "p:sldId", {"id": str(index + 255), "r:id": f"rId{index + 1}"})
        target = f"slides/slide{index}.xml"
        parts[f"ppt/{target}"] = (f"{CONTENT_TYPE}presentationml.slide+xml", slide)
        parts[f"ppt/slides/_rels/slide{index}.xml.rels"] = (
            None, _relationships(("slideLayout", "../slideLayouts/slideLayout1.xml")),
        )
        relationships.append(("slide", target))
    parts["ppt/_rels/presentation.xml.rels"] = (None, _relationships(*relationships))
    return parts
