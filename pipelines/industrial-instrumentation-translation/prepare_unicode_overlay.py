from __future__ import annotations

import argparse, json, re
from pathlib import Path
import pymupdf as fitz

ROOT = Path(__file__).resolve().parent
CONFIG = json.loads((ROOT / "config.json").read_text(encoding="utf-8"))

def word_count(text: str) -> int:
    return len(re.findall(r"\b[A-Za-z]+(?:[-'][A-Za-z]+)*\b", text))

def prepare(chapter: dict) -> dict:
    source = fitz.open(CONFIG["sourcePdf"])
    chapter_dir = ROOT / "work-unicode" / f"chapter-{int(chapter['number']):02d}"
    pages_dir = chapter_dir / "pages"
    pages_dir.mkdir(parents=True, exist_ok=True)
    all_segments, page_records = [], []
    for source_page in range(int(chapter["startPage"]), int(chapter["endPage"]) + 1):
        page = source[source_page - 1]
        blocks = page.get_text("blocks")
        words = page.get_text("words")
        segments = []
        sequence = 0
        def add(rect, text, action, size, block_no):
            nonlocal sequence
            sequence += 1
            item = {"id": f"p{source_page}-s{sequence:03d}", "sourcePage": source_page,
                    "bbox": [round(float(v), 3) for v in rect], "sourceText": text.strip(),
                    "action": action, "fontSize": round(float(size), 2), "blockNo": int(block_no)}
            segments.append(item)
            if action == "translate": all_segments.append(item)
        for block_no, block in enumerate(blocks):
            rect = fitz.Rect(block[:4]); text = str(block[4]).strip()
            if not text: continue
            block_words = [w for w in words if int(w[5]) == block_no]
            if rect.y0 < 112 and source_page != int(chapter["startPage"]):
                for word in block_words:
                    token = str(word[4]); action = "preserve" if token.isdigit() else "omit"
                    add(word[:4], token, action, 8, block_no)
                continue
            compact = re.sub(r"\s+", " ", text)
            split_labels = len(compact) <= 60 and rect.height <= 60 and rect.y0 > 210
            if split_labels and len(block_words) > 1:
                for word in block_words: add(word[:4], str(word[4]), "translate", min(9, fitz.Rect(word[:4]).height * .8), block_no)
            else:
                add(rect, text, "translate", 13 if re.match(r"^(Chapter\s+\d+|\d+\.\d+)", compact) else 9.5, block_no)
        payload = {"sourcePage": source_page, "width": page.rect.width, "height": page.rect.height, "segments": segments}
        (pages_dir / f"page-{source_page:04d}.json").write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")
        page_records.append({"sourcePage": source_page, "segmentCount": len(segments), "translateCount": sum(s["action"]=="translate" for s in segments)})
    jobs, current, words_total = [], [], 0
    for seg in all_segments:
        count = word_count(seg["sourceText"])
        if current and words_total + count > int(CONFIG["maxWordsPerJob"]): jobs.append(current); current=[]; words_total=0
        current.append(seg); words_total += count
    if current: jobs.append(current)
    jobs_dir = chapter_dir / "jobs"; jobs_dir.mkdir(exist_ok=True)
    for index, items in enumerate(jobs, 1):
        job_dir = jobs_dir / f"job-{index:03d}"; job_dir.mkdir(exist_ok=True)
        (job_dir / "source-segments.json").write_text(json.dumps({"chapter": chapter, "segments": [{"id":s["id"],"sourcePage":s["sourcePage"],"text":s["sourceText"]} for s in items]}, ensure_ascii=False, indent=2), encoding="utf-8")
        (job_dir / "job.json").write_text(json.dumps({"id":f"job-{index:03d}","status":"pending","segmentIds":[s["id"] for s in items]}, ensure_ascii=False, indent=2), encoding="utf-8")
    manifest={"chapter":chapter,"pages":page_records,"jobs":len(jobs),"translateSegments":len(all_segments),"format":"unicode-overlay-v1"}
    (chapter_dir/"manifest.json").write_text(json.dumps(manifest,ensure_ascii=False,indent=2),encoding="utf-8")
    return manifest

def main():
    p=argparse.ArgumentParser(); p.add_argument("--chapter",type=int,required=True); a=p.parse_args()
    chapter=next(c for c in CONFIG["chapters"] if int(c["number"])==a.chapter)
    print(json.dumps(prepare(chapter),ensure_ascii=False,indent=2))
if __name__=="__main__": main()
