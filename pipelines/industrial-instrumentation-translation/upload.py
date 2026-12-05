from __future__ import annotations

import argparse
import json
import mimetypes
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path


ROOT = Path(__file__).resolve().parent
CONFIG = json.loads((ROOT / "config.json").read_text(encoding="utf-8"))
BASE_URL = "http://127.0.0.1:47821"


def request_json(path: str) -> dict | list:
    with urllib.request.urlopen(f"{BASE_URL}{path}", timeout=15) as response:
        return json.loads(response.read().decode("utf-8"))


def upload_chapter(chapter: dict) -> dict:
    chapter_number = int(chapter["number"])
    chapter_dir = ROOT / "work" / f"chapter-{chapter_number:02d}"
    qa_path = chapter_dir / "qa-report.json"
    if not qa_path.exists():
        raise RuntimeError(f"第 {chapter_number} 章没有 QA 报告。")
    qa = json.loads(qa_path.read_text(encoding="utf-8"))
    if qa.get("status") != "passed":
        raise RuntimeError(f"第 {chapter_number} 章 QA 未通过，拒绝上传。")
    pdf_path = Path(qa["outputPdf"])
    if not pdf_path.is_file():
        raise FileNotFoundError(pdf_path)
    folders_payload = request_json("/api/folders")
    folders = folders_payload.get("folders", folders_payload) if isinstance(folders_payload, dict) else folders_payload
    folder = next(
        (item for item in folders if item.get("id") == CONFIG["targetFolderId"]), None
    )
    if not folder:
        raise RuntimeError("目标知识库文件夹不存在，拒绝自动改存其他目录。")
    data = pdf_path.read_bytes()
    request = urllib.request.Request(
        f"{BASE_URL}/api/documents",
        data=data,
        method="POST",
        headers={
            "Content-Type": mimetypes.guess_type(pdf_path.name)[0] or "application/pdf",
            "X-File-Name": urllib.parse.quote(pdf_path.name, safe=""),
            "X-Target-Folder-Id": CONFIG["targetFolderId"],
        },
    )
    try:
        with urllib.request.urlopen(request, timeout=600) as response:
            payload = json.loads(response.read().decode("utf-8"))
            receipt = {
                "status": "uploaded",
                "httpStatus": response.status,
                "folderId": CONFIG["targetFolderId"],
                "folderPath": CONFIG["targetFolderPath"],
                "document": payload.get("document", {}),
            }
    except urllib.error.HTTPError as error:
        body = error.read().decode("utf-8", errors="replace")
        payload = json.loads(body) if body.strip().startswith("{") else {"message": body}
        if error.code == 409 and payload.get("code") == "DUPLICATE_DOCUMENT":
            receipt = {
                "status": "duplicate",
                "httpStatus": error.code,
                "folderId": CONFIG["targetFolderId"],
                "folderPath": CONFIG["targetFolderPath"],
                "duplicate": payload.get("duplicate", {}),
            }
        else:
            raise RuntimeError(
                f"知序上传失败（HTTP {error.code}）：{payload.get('message', body)}"
            ) from error
    receipt_path = chapter_dir / "upload-receipt.json"
    receipt_path.write_text(
        json.dumps(receipt, ensure_ascii=False, indent=2), encoding="utf-8"
    )
    return receipt


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--chapter", type=int, required=True)
    args = parser.parse_args()
    chapter = next(
        (item for item in CONFIG["chapters"] if int(item["number"]) == args.chapter),
        None,
    )
    if not chapter:
        raise SystemExit(f"配置中没有第 {args.chapter} 章。")
    print(json.dumps(upload_chapter(chapter), ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
