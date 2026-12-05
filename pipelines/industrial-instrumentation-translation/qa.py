from __future__ import annotations

import argparse
import hashlib
import json
import re
from pathlib import Path

from pypdf import PdfReader


ROOT = Path(__file__).resolve().parent
CONFIG = json.loads((ROOT / "config.json").read_text(encoding="utf-8"))


def sha256_text(value: str) -> str:
    return hashlib.sha256(value.encode("utf-8")).hexdigest()


def visible_text(value: str) -> str:
    return re.sub(r"\s+", " ", re.sub(r"<[^>]+>", " ", value)).strip()


def qa_chapter(chapter: dict) -> dict:
    chapter_number = int(chapter["number"])
    chapter_dir = ROOT / "work" / f"chapter-{chapter_number:02d}"
    manifest = json.loads((chapter_dir / "manifest.json").read_text(encoding="utf-8"))
    issues: list[str] = []
    expected_pages = [item["sourcePage"] for item in manifest["pages"]]
    translations: dict[int, str] = {}
    completed_jobs = 0
    for job_dir in sorted((chapter_dir / "jobs").glob("job-*")):
        job = json.loads((job_dir / "job.json").read_text(encoding="utf-8"))
        if job.get("status") != "completed":
            issues.append(f"{job_dir.name} 状态为 {job.get('status')}")
            continue
        completed_jobs += 1
        source_payload = (job_dir / "source-pages.txt").read_text(encoding="utf-8")
        if sha256_text(source_payload) != job["sourceSha256"]:
            issues.append(f"{job_dir.name} 原文哈希不一致")
        translated_path = job_dir / "translated.json"
        if not translated_path.exists():
            issues.append(f"{job_dir.name} 缺少 translated.json")
            continue
        payload = json.loads(translated_path.read_text(encoding="utf-8"))
        for item in payload.get("pages", []):
            source_page = int(item["sourcePage"])
            if source_page in translations:
                issues.append(f"译文页重复：{source_page}")
            translations[source_page] = str(item.get("translatedHtml", ""))
    missing = sorted(set(expected_pages) - set(translations))
    unexpected = sorted(set(translations) - set(expected_pages))
    if missing:
        issues.append(f"缺少译文页：{missing}")
    if unexpected:
        issues.append(f"出现范围外译文页：{unexpected}")
    for record in manifest["pages"]:
        page = record["sourcePage"]
        text = visible_text(translations.get(page, ""))
        if record["characterCount"] > 100 and len(text) < 30:
            issues.append(f"第 {page} 页译文异常短")
        if text and not re.search(r"[\u4e00-\u9fff]", text):
            issues.append(f"第 {page} 页译文没有中文")
    output_path = ROOT / "output" / "pdf" / f"{chapter_number:02d}-{chapter['titleZh']}（中英对照）.pdf"
    output_pages = 0
    if not output_path.exists():
        issues.append("尚未生成章节 PDF")
    else:
        try:
            output_reader = PdfReader(output_path)
            output_pages = len(output_reader.pages)
            if output_pages < len(expected_pages) * 2:
                issues.append(
                    f"成品 PDF 页数过少：{output_pages}，最低应为 {len(expected_pages) * 2}"
                )
            metadata_title = str((output_reader.metadata or {}).get("/Title", ""))
            if chapter["titleZh"] not in metadata_title:
                issues.append("成品 PDF 元数据标题不正确")
        except Exception as error:
            issues.append(f"成品 PDF 无法重新打开：{error}")
    report = {
        "chapter": chapter_number,
        "title": chapter["titleZh"],
        "status": "passed" if not issues else "failed",
        "sourcePages": len(expected_pages),
        "translatedPages": len(translations),
        "completedJobs": completed_jobs,
        "totalJobs": len(manifest["jobs"]),
        "outputPdf": str(output_path),
        "outputPages": output_pages,
        "issues": issues,
    }
    report_path = chapter_dir / "qa-report.json"
    report_path.write_text(
        json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8"
    )
    return report


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--chapter", type=int)
    args = parser.parse_args()
    chapters = CONFIG["chapters"]
    if args.chapter is not None:
        chapters = [item for item in chapters if int(item["number"]) == args.chapter]
    reports = [qa_chapter(chapter) for chapter in chapters]
    print(json.dumps({"reports": reports}, ensure_ascii=False, indent=2))
    if any(report["status"] != "passed" for report in reports):
        raise SystemExit(1)


if __name__ == "__main__":
    main()
