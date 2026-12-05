from __future__ import annotations

import argparse
import hashlib
import json
import re
import shutil
import subprocess
from pathlib import Path


ROOT = Path(__file__).resolve().parent
CONFIG_PATH = ROOT / "config.json"
WORK_ROOT = ROOT / "work"


def load_config() -> dict:
    return json.loads(CONFIG_PATH.read_text(encoding="utf-8"))


def sha256_text(value: str) -> str:
    return hashlib.sha256(value.encode("utf-8")).hexdigest()


def count_words(value: str) -> int:
    return len(re.findall(r"\b[A-Za-z]+(?:[-'][A-Za-z]+)*\b", value))


def extract_pages(source_pdf: Path, start_page: int, end_page: int) -> list[str]:
    pdftotext = shutil.which("pdftotext")
    if not pdftotext:
        raise RuntimeError("未找到 pdftotext，请安装 Poppler 或把它加入 PATH。")
    result = subprocess.run(
        [
            pdftotext,
            "-f",
            str(start_page),
            "-l",
            str(end_page),
            "-layout",
            "-enc",
            "UTF-8",
            str(source_pdf),
            "-",
        ],
        check=True,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
    )
    text = result.stdout.decode("utf-8", errors="replace")
    pages = text.split("\f")
    if pages and not pages[-1].strip():
        pages.pop()
    expected = end_page - start_page + 1
    if len(pages) != expected:
        raise RuntimeError(f"提取页数异常：预期 {expected} 页，实际 {len(pages)} 页。")
    return [page.rstrip() + "\n" for page in pages]


def create_jobs(page_records: list[dict], max_words: int) -> list[list[dict]]:
    jobs: list[list[dict]] = []
    current: list[dict] = []
    current_words = 0
    for record in page_records:
        page_words = int(record["wordCount"])
        if current and current_words + page_words > max_words:
            jobs.append(current)
            current = []
            current_words = 0
        current.append(record)
        current_words += page_words
    if current:
        jobs.append(current)
    return jobs


def prepare_chapter(config: dict, chapter: dict, force: bool = False) -> dict:
    source_pdf = Path(config["sourcePdf"])
    if not source_pdf.is_file():
        raise FileNotFoundError(f"找不到原书：{source_pdf}")
    chapter_key = f"chapter-{int(chapter['number']):02d}"
    chapter_dir = WORK_ROOT / chapter_key
    pages_dir = chapter_dir / "pages"
    jobs_dir = chapter_dir / "jobs"
    manifest_path = chapter_dir / "manifest.json"
    if manifest_path.exists() and not force:
        return json.loads(manifest_path.read_text(encoding="utf-8"))
    if force and chapter_dir.exists():
        shutil.rmtree(chapter_dir)
    pages_dir.mkdir(parents=True, exist_ok=True)
    jobs_dir.mkdir(parents=True, exist_ok=True)
    page_texts = extract_pages(
        source_pdf, int(chapter["startPage"]), int(chapter["endPage"])
    )
    page_records: list[dict] = []
    for offset, page_text in enumerate(page_texts):
        source_page = int(chapter["startPage"]) + offset
        page_path = pages_dir / f"page-{source_page:04d}.txt"
        page_path.write_text(page_text, encoding="utf-8")
        page_records.append(
            {
                "sourcePage": source_page,
                "textFile": page_path.relative_to(chapter_dir).as_posix(),
                "wordCount": count_words(page_text),
                "characterCount": len(page_text),
                "sha256": sha256_text(page_text),
            }
        )
    jobs = create_jobs(page_records, int(config["maxWordsPerJob"]))
    job_records: list[dict] = []
    for index, records in enumerate(jobs, start=1):
        job_id = f"job-{index:03d}"
        job_dir = jobs_dir / job_id
        job_dir.mkdir(parents=True, exist_ok=True)
        source_parts = []
        for record in records:
            text = (chapter_dir / record["textFile"]).read_text(encoding="utf-8")
            source_parts.append(
                f"\n=== SOURCE_PDF_PAGE {record['sourcePage']} ===\n{text}"
            )
        source_payload = "".join(source_parts).lstrip()
        (job_dir / "source-pages.txt").write_text(source_payload, encoding="utf-8")
        job_record = {
            "id": job_id,
            "status": "pending",
            "pages": [record["sourcePage"] for record in records],
            "wordCount": sum(record["wordCount"] for record in records),
            "sourceSha256": sha256_text(source_payload),
        }
        (job_dir / "job.json").write_text(
            json.dumps(job_record, ensure_ascii=False, indent=2), encoding="utf-8"
        )
        job_records.append(job_record)
    manifest = {
        "schemaVersion": 1,
        "chapter": chapter,
        "sourcePdf": str(source_pdf),
        "sourceTitle": config["sourceTitle"],
        "sourceAuthor": config["sourceAuthor"],
        "sourceLicense": config["sourceLicense"],
        "preparedPageCount": len(page_records),
        "preparedWordCount": sum(record["wordCount"] for record in page_records),
        "pages": page_records,
        "jobs": job_records,
    }
    manifest_path.write_text(
        json.dumps(manifest, ensure_ascii=False, indent=2), encoding="utf-8"
    )
    return manifest


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--chapter", type=int)
    parser.add_argument("--force", action="store_true")
    args = parser.parse_args()
    config = load_config()
    chapters = config["chapters"]
    if args.chapter is not None:
        chapters = [item for item in chapters if int(item["number"]) == args.chapter]
        if not chapters:
            raise SystemExit(f"配置中没有第 {args.chapter} 章。")
    summaries = []
    for chapter in chapters:
        manifest = prepare_chapter(config, chapter, args.force)
        summaries.append(
            {
                "chapter": chapter["number"],
                "pages": manifest["preparedPageCount"],
                "words": manifest["preparedWordCount"],
                "jobs": len(manifest["jobs"]),
            }
        )
    print(json.dumps({"prepared": summaries}, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
