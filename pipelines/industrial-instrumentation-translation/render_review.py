from __future__ import annotations

import argparse
import math
import shutil
import subprocess
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont


ROOT = Path(__file__).resolve().parent


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("pdf", type=Path)
    parser.add_argument("--columns", type=int, default=4)
    parser.add_argument("--rows", type=int, default=3)
    args = parser.parse_args()
    pdf_path = args.pdf.resolve()
    render_dir = ROOT / "tmp" / pdf_path.stem
    render_dir.mkdir(parents=True, exist_ok=True)
    pdftoppm = shutil.which("pdftoppm")
    if not pdftoppm:
        raise RuntimeError("未找到 pdftoppm。")
    subprocess.run(
        [pdftoppm, "-jpeg", "-r", "90", str(pdf_path), str(render_dir / "page")],
        check=True,
    )
    page_paths = sorted(render_dir.glob("page-*.jpg"))
    if not page_paths:
        raise RuntimeError("PDF 没有渲染出页面。")
    sample = Image.open(page_paths[0])
    thumb_width = 330
    thumb_height = round(sample.height * thumb_width / sample.width)
    label_height = 28
    per_sheet = args.columns * args.rows
    for sheet_index in range(math.ceil(len(page_paths) / per_sheet)):
        subset = page_paths[sheet_index * per_sheet : (sheet_index + 1) * per_sheet]
        sheet = Image.new(
            "RGB",
            (args.columns * thumb_width, args.rows * (thumb_height + label_height)),
            "#d7dfdc",
        )
        draw = ImageDraw.Draw(sheet)
        for index, page_path in enumerate(subset):
            image = Image.open(page_path).convert("RGB")
            image.thumbnail((thumb_width - 8, thumb_height - 8))
            column = index % args.columns
            row = index // args.columns
            x = column * thumb_width + (thumb_width - image.width) // 2
            y = row * (thumb_height + label_height) + label_height
            sheet.paste(image, (x, y))
            draw.text(
                (column * thumb_width + 8, row * (thumb_height + label_height) + 6),
                f"PDF page {sheet_index * per_sheet + index + 1}",
                fill="#172a25",
            )
        sheet.save(render_dir / f"contact-{sheet_index + 1:02d}.jpg", quality=88)
    print(render_dir)


if __name__ == "__main__":
    main()
