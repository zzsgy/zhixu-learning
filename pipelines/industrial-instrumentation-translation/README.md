# 工业仪表课程翻译流水线

本流水线把原教材中选定的 15 个章节制作成独立的中英对照 PDF。每个原书物理页原样保留，随后插入该页对应的中文译文页，因此原版图片、图表、公式和版式不会因翻译重排而丢失。

## 阶段

1. `prepare.py`：按章节逐页提取文字，保留原书 PDF 页码，按完整页边界生成 Codex 任务。
2. `translate-worker.mjs`：调用本机已登录的 Codex CLI，输出逐页中文语义 HTML；支持中断后继续。
3. `build_pdf.py`：把原版页和相应中文译页交替合并，生成章节 PDF。
4. `qa.py`：核对页码覆盖、任务完整性、原版页数量、译文数量、PDF 可打开性与文本可提取性。
5. 上传阶段只接受 QA 状态为 `passed` 的章节。

## 版权与署名

原作：Tony R. Kuphaldt，*Lessons In Industrial Instrumentation, version 2.33*。
原书使用 Creative Commons Attribution 4.0 International（CC BY 4.0）许可。译本会在封面和每个中文译页保留原作者、书名、译制方式和许可信息。

## 运行

```powershell
python prepare.py
node translate-worker.mjs --chapter 7
python build_pdf.py --chapter 7
python qa.py --chapter 7
```

省略 `--chapter` 会处理全部尚未完成的章节。翻译任务、日志和中间文件保存在 `work/`，最终 PDF 位于 `output/pdf/`。
