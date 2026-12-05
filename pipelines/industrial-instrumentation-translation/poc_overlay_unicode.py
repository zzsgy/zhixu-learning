from __future__ import annotations

import io
from pathlib import Path

import pymupdf as fitz
from pypdf import PdfReader, PdfWriter
from reportlab.lib.enums import TA_RIGHT
from reportlab.lib.styles import ParagraphStyle
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.pdfgen import canvas
from reportlab.platypus import Paragraph

from poc_overlay import DIAGRAM_WORD_TRANSLATIONS, SOURCE, TRANSLATIONS


ROOT = Path(__file__).resolve().parent
OUTPUT = ROOT / "tmp" / "page-560-pure-chinese-unicode.pdf"
FONT = Path("C:/Windows/Fonts/Deng.ttf")
FONT_NAME = "ZhixuUnicode"


def draw_fitted(
    pdf_canvas: canvas.Canvas,
    rect: fitz.Rect,
    text: str,
    base_size: float,
    page_height: float,
    alignment: int = 0,
) -> None:
    width = max(rect.width, 8)
    height = max(rect.height + 4, 8)
    safe_text = text.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")
    safe_text = safe_text.replace("\n", "<br/>")
    for size in [base_size, base_size - 0.5, base_size - 1, base_size - 1.5, base_size - 2, 5.5]:
        style = ParagraphStyle(
            "overlay",
            fontName=FONT_NAME,
            fontSize=max(size, 5.5),
            leading=max(size, 5.5) * 1.15,
            textColor="#111111",
            alignment=alignment,
            wordWrap="CJK",
        )
        paragraph = Paragraph(safe_text, style)
        used_width, used_height = paragraph.wrap(width, height)
        if used_height <= height:
            paragraph.drawOn(pdf_canvas, rect.x0, page_height - rect.y0 - used_height)
            return
    raise RuntimeError(f"中文无法放入文字框：{text[:40]}")


def main() -> None:
    source = fitz.open(SOURCE)
    base = fitz.open()
    base.insert_pdf(source, from_page=559, to_page=559)
    page = base[0]
    blocks = page.get_text("blocks")
    words = page.get_text("words")
    diagram_words = [word for word in words if 3 <= int(word[5]) <= 16]
    for index, block in enumerate(blocks):
        if 3 <= index <= 16:
            continue
        page.add_redact_annot(fitz.Rect(block[:4]), fill=False, cross_out=False)
    for word in diagram_words:
        page.add_redact_annot(fitz.Rect(word[:4]), fill=False, cross_out=False)
    page.apply_redactions(images=0, graphics=0, text=0)

    pdfmetrics.registerFont(TTFont(FONT_NAME, str(FONT), subfontIndex=0))
    overlay_buffer = io.BytesIO()
    overlay = canvas.Canvas(overlay_buffer, pagesize=(page.rect.width, page.rect.height))
    for index, block in enumerate(blocks):
        if 3 <= index <= 16:
            continue
        rect = fitz.Rect(block[:4])
        if index == 0:
            rect = fitz.Rect(500, rect.y0, 540, rect.y1 + 2)
            draw_fitted(overlay, rect, TRANSLATIONS[index], 8, page.rect.height, TA_RIGHT)
        elif index == 1:
            rect.x1 = 360
            draw_fitted(overlay, rect, TRANSLATIONS[index], 13, page.rect.height)
        else:
            draw_fitted(overlay, rect, TRANSLATIONS[index], 9.5, page.rect.height)
    for word in diagram_words:
        rect = fitz.Rect(word[:4])
        rect.x0 -= 2
        rect.x1 += 7
        translated = DIAGRAM_WORD_TRANSLATIONS.get(str(word[4]), str(word[4]))
        draw_fitted(overlay, rect, translated, min(8.5, rect.height * 0.8), page.rect.height)
    overlay.showPage()
    overlay.save()
    overlay_buffer.seek(0)

    base_reader = PdfReader(io.BytesIO(base.tobytes(garbage=4, deflate=True)))
    overlay_reader = PdfReader(overlay_buffer)
    merged_page = base_reader.pages[0]
    merged_page.merge_page(overlay_reader.pages[0])
    writer = PdfWriter()
    writer.add_page(merged_page)
    writer.add_metadata(
        {
            "/Title": "第7章 仪表文档 - 纯中文 Unicode 页面技术验证",
            "/Author": "Tony R. Kuphaldt；中文译制：Codex / 知序",
            "/Subject": "保留原页矢量图，使用标准 ToUnicode 中文文字层",
        }
    )
    OUTPUT.parent.mkdir(parents=True, exist_ok=True)
    with OUTPUT.open("wb") as stream:
        writer.write(stream)
    print(OUTPUT)


if __name__ == "__main__":
    main()
