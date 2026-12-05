from __future__ import annotations

from pathlib import Path

import pymupdf as fitz


ROOT = Path(__file__).resolve().parent
SOURCE = Path("D:/study/自控/Control-Automation-Textbook.pdf")
OUTPUT = ROOT / "tmp" / "page-560-pure-chinese-poc.pdf"
FONT = Path("C:/Windows/Fonts/Deng.ttf")


TRANSLATIONS = {
    0: "533",
    1: "7.1　工艺流程图",
    2: (
        "为了展示一个实际的工艺示例，我们来考察压缩机控制系统的三种图样，首先从工艺流程图（PFD）开始。"
        "在这个虚构工艺中，水在部分真空条件下（由压缩机提供）从工艺溶液中蒸发。随后，压缩机将蒸气输送到"
        "“分离罐”，蒸气在其中冷凝成液体。作为典型的 PFD，此图显示主要工艺容器和设备之间的连接，但省略"
        "仪表信号线及辅助仪表等细节："
    ),
    17: (
        "可以根据仪表位号推测它们之间的连接关系。例如，分离罐底部的液位变送器（LT）可能发送信号，"
        "最终控制同一容器底部的液位阀（LV）。还可以推测，蒸发器顶部的温度变送器（TT）可能属于温度控制"
        "系统的一部分，该系统控制蒸汽进入容器的加热夹套。"
    ),
    18: "仅根据此图，很难确定究竟由什么控制系统（如果存在）控制压缩机本身。",
}

DIAGRAM_WORD_TRANSLATIONS = {
    "Compressor": "压缩机",
    "Evaporator": "蒸发器",
    "Steam": "蒸汽",
    "Condensate": "冷凝液",
    "Brine": "浓盐水",
    "Water": "水",
    "Knockout": "分离",
    "drum": "罐",
}


def insert_fitted_text(page: fitz.Page, rect: fitz.Rect, text: str, base_size: float) -> None:
    expanded = fitz.Rect(rect.x0, rect.y0 - 1, rect.x1, rect.y1 + 3)
    for font_size in [base_size, base_size - 0.5, base_size - 1, base_size - 1.5, base_size - 2, 5.5]:
        result = page.insert_textbox(
            expanded,
            text,
            fontname="zhixu",
            fontsize=max(font_size, 5.5),
            lineheight=1.18,
            color=(0.05, 0.05, 0.05),
            overlay=True,
        )
        if result >= 0:
            return
    raise RuntimeError(f"中文无法放入文字框：{text[:40]}")


def main() -> None:
    source = fitz.open(SOURCE)
    output = fitz.open()
    output.insert_pdf(source, from_page=559, to_page=559)
    page = output[0]
    blocks = page.get_text("blocks")
    words = page.get_text("words")
    if len(blocks) != 19:
        raise RuntimeError(f"文字块数量变化：{len(blocks)}")
    diagram_words = [word for word in words if 3 <= int(word[5]) <= 16]
    for index, block in enumerate(blocks):
        if 3 <= index <= 16:
            continue
        page.add_redact_annot(fitz.Rect(block[:4]), fill=False, cross_out=False)
    for word in diagram_words:
        page.add_redact_annot(fitz.Rect(word[:4]), fill=False, cross_out=False)
    page.apply_redactions(images=0, graphics=0, text=0)
    page.insert_font(fontname="zhixu", fontfile=str(FONT))
    for index, block in enumerate(blocks):
        if 3 <= index <= 16:
            continue
        rect = fitz.Rect(block[:4])
        if index == 0:
            rect = fitz.Rect(500, rect.y0, 540, rect.y1 + 2)
            base_size = 8
        elif index == 1:
            base_size = 13
        elif index in range(3, 17):
            base_size = 8
        else:
            base_size = 9.5
        insert_fitted_text(page, rect, TRANSLATIONS[index], base_size)
    for word in diagram_words:
        rect = fitz.Rect(word[:4])
        rect.x0 -= 2
        rect.x1 += 5
        translated = DIAGRAM_WORD_TRANSLATIONS.get(str(word[4]), str(word[4]))
        insert_fitted_text(page, rect, translated, min(8.5, rect.height * 0.8))
    OUTPUT.parent.mkdir(parents=True, exist_ok=True)
    output.set_metadata(
        {
            "title": "第7章 仪表文档 - 纯中文页面技术验证",
            "author": "Tony R. Kuphaldt；中文译制：Codex / 知序",
            "subject": "原页矢量图保留，英文文字层替换为中文",
        }
    )
    output.save(OUTPUT, garbage=4, deflate=True)
    print(OUTPUT)


if __name__ == "__main__":
    main()
