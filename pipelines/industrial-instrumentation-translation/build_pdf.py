from __future__ import annotations

import argparse
import html
import io
import json
import re
from html.parser import HTMLParser
from pathlib import Path

from pypdf import PdfReader, PdfWriter
from reportlab.lib import colors
from reportlab.lib.enums import TA_CENTER
from reportlab.lib.pagesizes import letter
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import mm
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.platypus import (
    PageBreak,
    Paragraph,
    SimpleDocTemplate,
    Spacer,
    Table,
    TableStyle,
)


ROOT = Path(__file__).resolve().parent
CONFIG = json.loads((ROOT / "config.json").read_text(encoding="utf-8"))
OUTPUT_ROOT = ROOT / "output" / "pdf"
FONT_REGULAR = Path("C:/Windows/Fonts/msyh.ttc")
FONT_BOLD = Path("C:/Windows/Fonts/msyhbd.ttc")


class SemanticHtmlParser(HTMLParser):
    def __init__(self) -> None:
        super().__init__()
        self.blocks: list[tuple[str, str]] = []
        self.current_tag = "p"
        self.buffer: list[str] = []
        self.list_depth = 0
        self.table_row: list[str] = []
        self.table_cell: list[str] | None = None

    def flush(self) -> None:
        text = "".join(self.buffer).strip()
        if text:
            self.blocks.append((self.current_tag, text))
        self.buffer = []

    def handle_starttag(self, tag: str, attrs) -> None:
        if tag in {"h2", "h3", "h4", "p", "blockquote", "pre", "li"}:
            self.flush()
            self.current_tag = tag
        elif tag in {"strong", "b"}:
            self.buffer.append("<b>")
        elif tag in {"em", "i"}:
            self.buffer.append("<i>")
        elif tag == "sub":
            self.buffer.append("<sub>")
        elif tag == "sup":
            self.buffer.append("<super>")
        elif tag == "tr":
            self.flush()
            self.table_row = []
        elif tag in {"th", "td"}:
            self.table_cell = []

    def handle_endtag(self, tag: str) -> None:
        if tag in {"h2", "h3", "h4", "p", "blockquote", "pre", "li"}:
            self.flush()
            self.current_tag = "p"
        elif tag in {"strong", "b"}:
            self.buffer.append("</b>")
        elif tag in {"em", "i"}:
            self.buffer.append("</i>")
        elif tag == "sub":
            self.buffer.append("</sub>")
        elif tag == "sup":
            self.buffer.append("</super>")
        elif tag in {"th", "td"} and self.table_cell is not None:
            self.table_row.append("".join(self.table_cell).strip())
            self.table_cell = None
        elif tag == "tr" and self.table_row:
            self.blocks.append(("table", " | ".join(self.table_row)))
            self.table_row = []

    def handle_data(self, data: str) -> None:
        escaped = html.escape(data)
        if self.table_cell is not None:
            self.table_cell.append(escaped)
        else:
            self.buffer.append(escaped)


def register_fonts() -> None:
    if not FONT_REGULAR.exists():
        raise FileNotFoundError(f"找不到中文字体：{FONT_REGULAR}")
    pdfmetrics.registerFont(TTFont("ZhixuSans", str(FONT_REGULAR), subfontIndex=0))
    bold_path = FONT_BOLD if FONT_BOLD.exists() else FONT_REGULAR
    pdfmetrics.registerFont(TTFont("ZhixuSansBold", str(bold_path), subfontIndex=0))


def styles() -> dict[str, ParagraphStyle]:
    base = getSampleStyleSheet()
    return {
        "title": ParagraphStyle(
            "ZhixuTitle",
            parent=base["Title"],
            fontName="ZhixuSansBold",
            fontSize=18,
            leading=26,
            textColor=colors.HexColor("#18302B"),
            alignment=TA_CENTER,
            spaceAfter=10,
        ),
        "h2": ParagraphStyle(
            "ZhixuH2", parent=base["Heading2"], fontName="ZhixuSansBold", fontSize=15, leading=22, spaceBefore=8, spaceAfter=6
        ),
        "h3": ParagraphStyle(
            "ZhixuH3", parent=base["Heading3"], fontName="ZhixuSansBold", fontSize=13, leading=20, spaceBefore=6, spaceAfter=5
        ),
        "h4": ParagraphStyle(
            "ZhixuH4", parent=base["Heading4"], fontName="ZhixuSansBold", fontSize=11.5, leading=18, spaceBefore=5, spaceAfter=4
        ),
        "p": ParagraphStyle(
            "ZhixuBody", parent=base["BodyText"], fontName="ZhixuSans", fontSize=10.2, leading=16.5, spaceAfter=5
        ),
        "li": ParagraphStyle(
            "ZhixuList", parent=base["BodyText"], fontName="ZhixuSans", fontSize=10.2, leading=16.5, leftIndent=12, firstLineIndent=-8, spaceAfter=3
        ),
        "blockquote": ParagraphStyle(
            "ZhixuQuote", parent=base["BodyText"], fontName="ZhixuSans", fontSize=9.8, leading=16, leftIndent=14, textColor=colors.HexColor("#4E6761"), spaceAfter=5
        ),
        "small": ParagraphStyle(
            "ZhixuSmall", parent=base["BodyText"], fontName="ZhixuSans", fontSize=8, leading=12, textColor=colors.HexColor("#58706A")
        ),
        "table": ParagraphStyle(
            "ZhixuTable", parent=base["BodyText"], fontName="ZhixuSans", fontSize=8.8, leading=14, leftIndent=6, backColor=colors.HexColor("#F1F6F4"), borderPadding=4, spaceAfter=2
        ),
    }


def parse_html_blocks(value: str) -> list[tuple[str, str]]:
    parser = SemanticHtmlParser()
    parser.feed(value)
    parser.flush()
    return parser.blocks


def make_translation_pdf(chapter: dict, source_page: int, translated_html: str) -> bytes:
    buffer = io.BytesIO()
    style = styles()
    document = SimpleDocTemplate(
        buffer,
        pagesize=letter,
        leftMargin=18 * mm,
        rightMargin=18 * mm,
        topMargin=16 * mm,
        bottomMargin=16 * mm,
        title=f"第{chapter['number']}章 {chapter['titleZh']} - 原书PDF第{source_page}页中文译文",
        author="Tony R. Kuphaldt；中文译制：Codex / 知序",
    )
    story = [
        Paragraph(f"第 {chapter['number']} 章　{html.escape(chapter['titleZh'])}", style["title"]),
        Paragraph(
            f"原书 PDF 第 {source_page} 页中文译文｜{html.escape(chapter['titleEn'])}",
            style["small"],
        ),
        Spacer(1, 7 * mm),
    ]
    for tag, content in parse_html_blocks(translated_html):
        selected = style.get(tag, style["p"])
        prefix = "• " if tag == "li" else ""
        try:
            story.append(Paragraph(prefix + content, selected))
        except Exception:
            safe = html.escape(re.sub(r"<[^>]+>", "", content))
            story.append(Paragraph(prefix + safe, selected))
    story.extend(
        [
            Spacer(1, 5 * mm),
            Paragraph(
                "原作：Tony R. Kuphaldt，《Lessons In Industrial Instrumentation, version 2.33》。"
                "本中文译页为知序使用 Codex 制作的翻译改编；原作依 CC BY 4.0 许可。",
                style["small"],
            ),
        ]
    )
    document.build(story)
    return buffer.getvalue()


def load_translations(chapter_dir: Path) -> dict[int, str]:
    result: dict[int, str] = {}
    for translated_path in sorted((chapter_dir / "jobs").glob("job-*/translated.json")):
        payload = json.loads(translated_path.read_text(encoding="utf-8"))
        for page in payload.get("pages", []):
            source_page = int(page["sourcePage"])
            if source_page in result:
                raise RuntimeError(f"译文页重复：{source_page}")
            result[source_page] = str(page["translatedHtml"])
    return result


def build_chapter(chapter: dict) -> Path:
    chapter_dir = ROOT / "work" / f"chapter-{int(chapter['number']):02d}"
    manifest_path = chapter_dir / "manifest.json"
    if not manifest_path.exists():
        raise FileNotFoundError(f"第 {chapter['number']} 章尚未准备。")
    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    translations = load_translations(chapter_dir)
    expected_pages = [item["sourcePage"] for item in manifest["pages"]]
    missing = sorted(set(expected_pages) - set(translations))
    if missing:
        raise RuntimeError(f"第 {chapter['number']} 章仍缺少 {len(missing)} 页译文：{missing[:12]}")
    reader = PdfReader(CONFIG["sourcePdf"])
    writer = PdfWriter()
    writer.add_metadata(
        {
            "/Title": f"第{chapter['number']}章 {chapter['titleZh']}（中英对照）",
            "/Author": "Tony R. Kuphaldt；中文译制：Codex / 知序",
            "/Subject": "原书页与对应中文译页交替排列；CC BY 4.0",
        }
    )
    for source_page in expected_pages:
        writer.add_page(reader.pages[source_page - 1])
        translation_reader = PdfReader(
            io.BytesIO(make_translation_pdf(chapter, source_page, translations[source_page]))
        )
        for translated_page in translation_reader.pages:
            writer.add_page(translated_page)
    OUTPUT_ROOT.mkdir(parents=True, exist_ok=True)
    filename = f"{int(chapter['number']):02d}-{chapter['titleZh']}（中英对照）.pdf"
    output_path = OUTPUT_ROOT / filename
    with output_path.open("wb") as stream:
        writer.write(stream)
    return output_path


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--chapter", type=int)
    args = parser.parse_args()
    register_fonts()
    chapters = CONFIG["chapters"]
    if args.chapter is not None:
        chapters = [item for item in chapters if int(item["number"]) == args.chapter]
    outputs = [str(build_chapter(chapter)) for chapter in chapters]
    print(json.dumps({"outputs": outputs}, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
