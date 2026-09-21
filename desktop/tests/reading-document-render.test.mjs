import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import vm from "node:vm";
import { parseHTML } from "linkedom";
import { buildSingleColumnPdfFlow } from "../public/pdf-reading-flow.js";
import {
  classifyReadableBlock,
  isGroupedReadableListItem,
  isReadableListGroupHeading,
  isReadableShellCommandLine,
  isStructuredPdfHeading,
  joinReadableTextLines,
  matchesReadableChapterHeading,
  normalizeReadableLines,
  parseReadableChapterSummary,
  parseReadableDefinition,
  parseReadableInferredListItem,
  parseReadableNumberedHeading,
  parseReadableResourceLine,
  parsePdfFigureCaption,
  shouldMergePdfPageContinuation,
} from "../public/reading-semantics.js";

const applicationSource = await readFile(new URL("../public/app.js", import.meta.url), "utf8");
const rendererStart = applicationSource.indexOf("function createTextElement");
const rendererEnd = applicationSource.indexOf("const progressiveReadableChunkSize");
assert.ok(rendererStart >= 0 && rendererEnd > rendererStart, "应能定位文档阅读渲染器源码");
const rendererSource = applicationSource.slice(rendererStart, rendererEnd);
const delimiterHelperStart = applicationSource.indexOf("function hasUnclosedStructuredCodeDelimiter");
const delimiterHelperEnd = applicationSource.indexOf("\n}\n", delimiterHelperStart) + 2;
assert.ok(
  delimiterHelperStart >= 0 && delimiterHelperEnd > delimiterHelperStart,
  "应能定位未闭合代码结构辅助函数",
);
const delimiterHelperSource = applicationSource.slice(delimiterHelperStart, delimiterHelperEnd);
const chunkerStart = rendererEnd;
const chunkerEnd = applicationSource.indexOf("function yieldDocumentRendering", chunkerStart);
assert.ok(chunkerEnd > chunkerStart, "应能定位长文档性能分块源码");
const chunkerSource = applicationSource.slice(chunkerStart, chunkerEnd);

function splitReadableFixture(text) {
  const context = vm.createContext({});
  vm.runInContext(
    `${delimiterHelperSource}\n${chunkerSource}\nglobalThis.splitReadableFixture = splitReadableTextIntoChunks;`,
    context,
  );
  return context.splitReadableFixture(text);
}

function createRenderer(selectedDocument = null, readingFlow = () => []) {
  const { document } = parseHTML("<html><body></body></html>");
  const context = vm.createContext({
    document,
    applicationState: { selectedDocument },
    buildSingleColumnPdfFlow: readingFlow,
    classifyReadableBlock,
    isGroupedReadableListItem,
    isReadableListGroupHeading,
    isReadableShellCommandLine,
    isStructuredPdfHeading,
    joinReadableTextLines,
    matchesReadableChapterHeading,
    normalizeReadableLines,
    parseReadableChapterSummary,
    parseReadableDefinition,
    parseReadableInferredListItem,
    parseReadableNumberedHeading,
    parseReadableResourceLine,
    parsePdfFigureCaption,
    shouldMergePdfPageContinuation,
    Intl,
  });
  vm.runInContext(
    `${rendererSource}\nglobalThis.renderReadableFixture = createReadableDocument;\n`
      + "globalThis.parseStructuredPdfFixture = parseStructuredPdfColumn;\n"
      + "globalThis.appendStructuredPdfTextFixture = appendStructuredPdfText;\n"
      + "globalThis.createStructuredPdfPageFixture = createStructuredPdfPage;\n"
      + "globalThis.appendStructuredPdfFootnotesFixture = appendStructuredPdfFootnotes;\n"
      + "globalThis.mergePdfPageCodeContinuationFixture = mergePdfPageCodeContinuation;",
    context,
  );
  return {
    document,
    render: context.renderReadableFixture,
    parseStructuredPdf: context.parseStructuredPdfFixture,
    appendStructuredPdfText: context.appendStructuredPdfTextFixture,
    createStructuredPdfPage: context.createStructuredPdfPageFixture,
    appendStructuredPdfFootnotes: context.appendStructuredPdfFootnotesFixture,
    mergePdfPageCodeContinuation: context.mergePdfPageCodeContinuationFixture,
  };
}

test("代码循环中的 break、调用和后续注释不被拆成正文，保留坐标缩进和空行", () => {
  const { document, appendStructuredPdfText } = createRenderer();
  const surface = document.createElement("section");
  const rows = [
    ["while True:", 68.99, 445.34],
    ["response=client.chat.completions.create(", 89.63, 430.05],
    ['model="example", messages=messages, tools=tools', 110.26, 414.76],
    [")", 89.63, 399.46],
    ["assistant_message=response.choices[0].message", 89.63, 384.17],
    ["# Append response", 89.63, 353.58],
    ["messages.append(assistant_message)", 89.63, 338.29],
    ["# Check final response", 89.63, 307.71],
    ["if not assistant_message.tool_calls:", 89.63, 292.41],
    ["print(assistant_message.content)", 110.26, 277.12],
    ["break", 110.26, 261.83],
    ["# Execute each tool requested by the model", 89.63, 231.24],
    ["for tool_call in assistant_message.tool_calls:", 89.63, 215.95],
    ["result=execute_tool(tool_call.function.name, tool_call.function.arguments)", 110.26, 200.66],
  ];
  appendStructuredPdfText(surface, rows.map(([text, x, y]) => ({ text, x, y, fontSize: 8.54 })).concat([
    { text: "这段代码的核心逻辑只有一个循环和一个判断。", x: 76.62, y: 170, fontSize: 9.96 },
  ]));
  assert.equal(surface.querySelectorAll("pre").length, 1);
  assert.match(surface.querySelector("code").textContent, /\n        print\(assistant_message.content\)\n        break\n\n    # Execute/);
  assert.match(surface.querySelector("code").textContent, /\n    for tool_call/);
  assert.equal(surface.querySelectorAll("p").length, 1);
  assert.match(surface.querySelector("p").textContent, /^这段代码/);
});

test("原书代码、公式、示例分行和段落源字体的端到端回归", { skip: !process.env.ZHIXU_CODE_TEST_PDF }, async () => {
  const { extractPdfReadingStructure } = await import("../lib/extractor.mjs");
  const { pageLayouts } = await extractPdfReadingStructure(await readFile(process.env.ZHIXU_CODE_TEST_PDF));
  const serverSource = (await readFile(new URL("../server.mjs", import.meta.url), "utf8")).replace(/\r\n/g, "\n");
  const start = serverSource.indexOf("function createPdfStructuredPages(");
  const end = serverSource.indexOf("\n}\n", start) + 2;
  const context = vm.createContext({
    createPdfFigureRegions: () => [], createPdfUncaptionedGridRegions: () => [],
    shouldUsePdfPageFacsimile: () => false,
  });
  vm.runInContext(serverSource.slice(start, end) + ";globalThis.selectPages=createPdfStructuredPages", context);
  const pages = context.selectPages(pageLayouts, {});
  const sourceRenderer=createRenderer(null,buildSingleColumnPdfFlow);
  const rag=sourceRenderer.createStructuredPdfPage(88,pages[88]);
  const ragCode=[...rag.querySelectorAll('pre')].find(node=>node.textContent.includes('retriever.search'));
  assert.ok(ragCode?.textContent.includes('# "退款政策'));
  assert.ok(ragCode?.textContent.includes('answer = llm.generate'));
  assert.ok(![...rag.querySelectorAll('p')].some(node=>node.textContent.startsWith('#')));
  const bullets=sourceRenderer.createStructuredPdfPage(38,pages[38]);
  assert.equal(bullets.querySelectorAll('.readable-source-bullets li').length,2);
  assert.ok(bullets.querySelector('.readable-source-bullets strong'));
  const questions=sourceRenderer.createStructuredPdfPage(37,pages[37]);
  assert.ok(![...questions.querySelectorAll('pre')].some(node=>node.textContent.includes('思考题')));
  const conclusions=sourceRenderer.createStructuredPdfPage(51,pages[51]);
  assert.equal(conclusions.querySelectorAll('.readable-inferred-list, .readable-chapter-summary-list').length,0,
    '原书加粗段首不能被推断成不存在的项目符号');
  const sourceBold=pageLayouts[36].structuredText.body.flatMap(line=>line.runs.filter(run=>run.bold).map(run=>line.text.slice(run.start,run.end))).join('');
  assert.ok(sourceBold.includes('决定性的因素'));
  const figureProse=sourceRenderer.createStructuredPdfPage(53,pages[53]);
  assert.ok(figureProse.textContent.includes('图2-6的上半部分展示'));
  assert.ok([...figureProse.querySelectorAll('p')].some(node=>node.textContent.startsWith('注意力热力图')));
  const proseRenderer=createRenderer(null,buildSingleColumnPdfFlow);
  const proseSurface=proseRenderer.document.createElement("section");
  const embeddingLines=pageLayouts[90].structuredText.body;
  proseRenderer.appendStructuredPdfText(proseSurface,embeddingLines.filter(line=>line.y>650&&line.y<745));
  proseRenderer.appendStructuredPdfText(proseSurface,embeddingLines.filter(line=>line.text.startsWith("在稠密嵌入的早期")));
  assert.equal(proseSurface.querySelectorAll("pre").length,0,"行内等宽术语和减号不能把正文变成代码");
  assert.ok(proseSurface.textContent.includes("义越接近"));
  assert.ok(proseSurface.textContent.includes("Word2Vec"));
  const tableRenderer=createRenderer({id:"test-book",title:"测试书"},buildSingleColumnPdfFlow);
  assert.equal(pages[95].figureRegions.filter(region=>region.kind==="table").length,1);
  const tablePage=tableRenderer.createStructuredPdfPage(95,pages[95]);
  assert.equal(tablePage.querySelectorAll("figure.is-table img").length,1);
  assert.ok(!tablePage.textContent.includes("normalized Discounted Cumulative"));
  assert.ok(tablePage.textContent.includes("工业界的报告"));
  assert.ok(tablePage.textContent.includes("实验3-6"));
  const logRenderer = createRenderer(null, buildSingleColumnPdfFlow);
  const logSurface = logRenderer.document.createElement("section");
  logRenderer.appendStructuredPdfText(logSurface, pageLayouts[93].structuredText.body.filter(line=>line.y<520));
  const logPanels = [...logSurface.querySelectorAll("pre")];
  assert.equal(logPanels.length,1,"BM25 日志必须是连续的单一块");
  const logText=logPanels[0].textContent;
  assert.ok(logText.startsWith("查询分词:"));
  assert.ok(logText.endsWith("doc_3 (0.82)"));
  assert.equal(logText.match(/doc_\d: TF=/g)?.length,5);
  assert.ok(!logText.includes("为便于读者"));
  assert.ok(!logText.includes("可以看到"));
  assert.equal(logPanels[0].dataset.plainText,"true");
  assert.ok([...logSurface.querySelectorAll("p")].some(node=>node.textContent.includes("N=10篇文档）上的运行日志")));
  const mathRenderer = createRenderer({id:"test-book",title:"测试书"}, buildSingleColumnPdfFlow);
  for (const [pageNumber, count] of [[92,3],[195,1],[213,2],[225,1],[229,1],[246,1]]) {
    assert.equal(pages[pageNumber].figureRegions.filter(region=>region.kind==="formula").length,count);
    const surface=mathRenderer.createStructuredPdfPage(pageNumber,pages[pageNumber]);
    assert.equal(surface.querySelectorAll("figure.is-formula img").length,count);
    assert.ok(!surface.textContent.includes('\\[√\\]'));
    assert.ok(!surface.textContent.includes('\\[N\\]'));
    assert.ok(pages[pageNumber].figureRegions.every(region=>region.height>=8));
  }
  const typographyRenderer = createRenderer(null, buildSingleColumnPdfFlow);
  assert.ok(pages[81].reasons.includes("source-typography"));
  const memories = typographyRenderer.createStructuredPdfPage(81, pages[81]);
  const memoryCode = [...memories.querySelectorAll("pre code")].find(node => node.textContent.startsWith("Extracted memories:"));
  assert.ok(memoryCode);
  assert.equal(memoryCode.parentElement.dataset.plainText, "true");
  assert.equal(memoryCode.textContent.split("\n").length, 5);
  assert.equal(memoryCode.textContent.match(/^- User/gm).length, 4);
  assert.ok(!memoryCode.textContent.includes("提取结果"));
  const typography = typographyRenderer.document.createElement("section");
  typographyRenderer.appendStructuredPdfText(typography, pages[83].body.filter(line => line.y < 510));
  for (const label of ["Simple Notes", "Enhanced Notes", "JSON Cards", "Advanced JSON Cards"]) {
    const paragraph = [...typography.querySelectorAll("p")].find(node => node.textContent.startsWith(label));
    assert.ok(paragraph, label);
    assert.equal(paragraph.querySelector("strong")?.textContent, label);
  }
  const advanced = [...typography.querySelectorAll("p")].find(node => node.textContent.startsWith("Advanced JSON Cards"));
  assert.ok(advanced.textContent.includes("这背后的核心思想是："));
  assert.ok(advanced.textContent.endsWith("脱离了具体情境就无法正确理解。"));
  assert.ok(![...typography.querySelectorAll("strong")].some(node => node.textContent.includes("想是")));
  assert.equal(typography.textContent.replace(/\s/g, ""), pages[83].body.filter(line => line.y < 510).map(line => line.text).join("").replace(/\s/g, ""));
  const quoteRenderer = createRenderer(null, buildSingleColumnPdfFlow);
  const quote = quoteRenderer.createStructuredPdfPage(39, {
    body: pageLayouts[39].structuredText.body,
    pageHeight: pageLayouts[39].pageHeight,
    figureRegions: [],
  });
  assert.ok(quote.textContent.includes('\\(o_{t}\\in \\mathcal{O}\\)'));
  assert.ok(quote.textContent.includes('o_{t-1}, a_{t-1}, o_{t}'));
  assert.ok([...quote.querySelectorAll('p')].some(node=>[...node.childNodes].some(child=>child.nodeType===3 && child.textContent.includes('\\(o_{t}\\in \\mathcal{O}\\)'))), '完整公式必须留在同一文本节点供 KaTeX 解析');
  assert.equal(quote.querySelectorAll('pre').length, 0, '公式不能误判为代码');
  for (const pageNumber of [46, 47]) {
    assert.ok(pages[pageNumber].reasons.includes("code-layout"));
    const { createStructuredPdfPage } = createRenderer(null, buildSingleColumnPdfFlow);
    const surface = createStructuredPdfPage(pageNumber, pages[pageNumber]);
    assert.equal(surface.querySelectorAll("pre").length, 1, `page ${pageNumber}: ${surface.innerHTML}`);
    const code = surface.querySelector("code").textContent;
    if (pageNumber === 46) {
      assert.match(code, /from openai import OpenAI\n\nclient/);
      assert.match(code, /\n            "name":/);
    } else {
      assert.match(code, /\n        break\n\n    # Execute/);
      assert.match(code, /\n    for tool_call/);
      assert.ok(!code.includes("这段代码的核心逻辑"));
    }
  }
});

test("源字体决定重点标注，换行后的冒号不拆段，等宽示例保持逐行", () => {
  const { document, appendStructuredPdfText } = createRenderer();
  const surface = document.createElement("section");
  const rows = [
    {text:"Example Label这背后的核心思", x:76, y:500, fontSize:10, sourceStyle:true, runs:[{start:0,end:13,bold:true}]},
    {text:"想是：同一条信息要放在上下文理解。", x:56, y:485, fontSize:10, sourceStyle:true, runs:[]},
    {text:"Example output:", x:68, y:455, fontSize:9, monospace:true},
    {text:"- first fact", x:68, y:440, fontSize:9, monospace:true},
    {text:"- second fact", x:68, y:425, fontSize:9, monospace:true},
    {text:"后续正文。", x:76, y:400, fontSize:10, sourceStyle:true, runs:[]},
  ];
  appendStructuredPdfText(surface, rows);
  assert.equal(surface.querySelectorAll("p").length, 2);
  assert.equal(surface.querySelector("p").textContent, rows[0].text + rows[1].text);
  assert.equal(surface.querySelector("strong").textContent, "Example Label");
  assert.equal(surface.querySelectorAll("strong").length, 1);
  assert.equal(surface.querySelector("pre code").textContent, "Example output:\n- first fact\n- second fact");
});

test("PDF 阅读路径、资源链接、命令块和后续正文保持独立语义", () => {
  const { document, render } = createRenderer();
  const surface = document.createElement("main");
  surface.append(render(`
如何阅读本书
本书的各章节相对独立，你可以根据自己的需求选择不同的阅读路径：
如果你是Agent开发者，建议按顺序阅读全书：第一至六章建立完整的Agent构建方法。
如果你时间有限，优先阅读第一章和第二章。
如果你关注模型训练，可以直接阅读第八章。
每章都包含大量的实验和思考题，大部分实验配有完整的可运行代码。
配套代码仓库：https://github.com/bojieli/ai-agent-book
可以使用Git获取全部配套代码：
git clone https://github.com/bojieli/ai-agent-book.git
cd ai-agent-book
不熟悉Git的读者也可以在仓库页面点击Code → Download ZIP下载。
`, { chapterTitle: "如何阅读本书" }));

  const readerPathItems = surface.querySelectorAll("ul.readable-inferred-list.is-reader-path > li");
  assert.equal(readerPathItems.length, 3);
  assert.equal(readerPathItems[0].querySelector("strong")?.textContent, "如果你是Agent开发者，");

  const resource = surface.querySelector("aside.readable-resource-block");
  assert.equal(resource?.querySelector("strong")?.textContent, "配套代码仓库：");
  assert.equal(
    resource?.querySelector("a")?.getAttribute("href"),
    "https://github.com/bojieli/ai-agent-book",
  );

  const codeBlocks = surface.querySelectorAll("pre.readable-inferred-code > code");
  assert.equal(codeBlocks.length, 1);
  assert.equal(codeBlocks[0].textContent, [
    "git clone https://github.com/bojieli/ai-agent-book.git",
    "cd ai-agent-book",
  ].join("\n"));

  const followingParagraph = Array.from(surface.querySelectorAll("p"))
    .find((paragraph) => paragraph.textContent.startsWith("不熟悉Git"));
  assert.ok(followingParagraph);
  assert.equal(followingParagraph.textContent.includes("git clone"), false);
});

test("前置知识中的两组项目符号按组恢复且长标签不丢失", () => {
  const { document, render } = createRenderer();
  const surface = document.createElement("main");
  surface.append(render(`
前置知识
本书面向有一定技术背景的读者，但不要求你是某个特定领域的专家。
必需：阅读全书的基础
Python编程：书中几乎所有实验都基于Python。
LLM的基本使用经验：你应该用过ChatGPT、Claude或类似的产品。
一款AI辅助编程工具：建议安装并熟悉至少一款AI辅助编程工具。
软件工程常识：熟悉命令行操作、Git版本控制和REST API等基本概念。
推荐：提升特定章节的阅读体验
机器学习基础（第八章）：了解训练与推理、损失函数和梯度下降。
基础数学（第2-3、8章）：对线性代数有直观的理解。
Web开发基础（第6章）：了解HTTP、WebSocket和前后端分离架构。
对Transformer架构的基本了解（第2、8章）：有助于理解大语言模型的底层架构。
`, { chapterTitle: "前置知识" }));

  const groupHeadings = Array.from(surface.querySelectorAll("h3.readable-list-group-heading"));
  assert.deepEqual(groupHeadings.map((heading) => heading.textContent), [
    "必需：阅读全书的基础",
    "推荐：提升特定章节的阅读体验",
  ]);
  const lists = surface.querySelectorAll("ul.readable-inferred-list.is-definition");
  assert.equal(lists.length, 2);
  assert.deepEqual(Array.from(lists).map((list) => list.querySelectorAll(":scope > li").length), [4, 4]);
  assert.equal(
    lists[1].lastElementChild?.querySelector("strong")?.textContent,
    "对Transformer架构的基本了解（第2、8章）：",
  );
});

test("图号正文引用不被删除且多级小节号不被提升为列表", () => {
  const { parseStructuredPdf } = createRenderer();
  const parsed = parseStructuredPdf([
    { text: "图1-1同时给出了两个抽象层次。", x: 76.62, y: 479.32, fontSize: 9.96 },
    { text: "页、用户、其他Agent以及物理或仿真世界。", x: 56.69, y: 463.78, fontSize: 9.96 },
    { text: "1.1.1观察空间与动作空间：模型与世界的接口", x: 60.01, y: 138.39, fontSize: 11.96 },
  ]);
  assert.equal(parsed.calloutGroups.length, 0);
  assert.equal(parsed.paragraphs[0], "图1-1同时给出了两个抽象层次。页、用户、其他Agent以及物理或仿真世界。");
  assert.equal(parsed.paragraphs[1], "1.1.1观察空间与动作空间：模型与世界的接口");
});

test("坐标 PDF 的编号列表按原纵坐标保留在引导段与总结段之间", () => {
  const { document, appendStructuredPdfText } = createRenderer();
  const surface = document.createElement("main");
  appendStructuredPdfText(surface, [
    { text: "实验3-8★★：智能体化RAG与非智能体化RAG的对比研究", x: 66.66, y: 472.53, fontSize: 9.96 },
    { text: "agentic-rag项目构建了一个完整的Agent系统。", x: 66.66, y: 456.99, fontSize: 9.96 },
    { text: "RAG则展现出类似专家律师的多轮迭代检索能力：", x: 66.66, y: 332.66, fontSize: 9.96 },
    { text: "1.第一轮检索：Agent分解问题。", x: 78.83, y: 317.11, fontSize: 9.96 },
    { text: "2.思考与评估：观察初步结果。", x: 78.83, y: 301.57, fontSize: 9.96 },
    { text: "3.第二轮检索：构造更精确的二次查询。", x: 78.83, y: 270.49, fontSize: 9.96 },
    { text: "4.最终综合：给出有依据的完整回答。", x: 78.83, y: 254.95, fontSize: 9.96 },
    { text: "这个对比实验有力地证明了智能体化RAG的价值。", x: 66.66, y: 239.4, fontSize: 9.96 },
  ], { allowHeadings: true });

  const children = Array.from(surface.children);
  const listIndex = children.findIndex((element) => element.matches("ol.readable-structured-callouts"));
  const introIndex = children.findIndex((element) => element.textContent.includes("实验3-8"));
  const conclusionIndex = children.findIndex((element) => element.textContent.includes("这个对比实验"));
  assert.ok(introIndex >= 0 && introIndex < listIndex);
  assert.ok(listIndex < conclusionIndex);
  assert.deepEqual(
    Array.from(children[listIndex].querySelectorAll("li")).map((item) => item.textContent),
    [
      "第一轮检索：Agent分解问题。",
      "思考与评估：观察初步结果。",
      "第二轮检索：构造更精确的二次查询。",
      "最终综合：给出有依据的完整回答。",
    ],
  );
});

test("无空格多级小节号渲染为标题而不是数字标注", () => {
  const { document, render } = createRenderer();
  const surface = document.createElement("main");
  surface.append(render(`
上一节正文。

1.1现代Agent = LLM +上下文+工具

现代Agent的最小工程实现可以用一个简洁的公式来表达。

1.1.4上下文：Agent的眼睛

上下文是Agent在每个决策点能看到的全部信息。
`));
  assert.deepEqual(
    Array.from(surface.querySelectorAll("h2")).map((heading) => heading.textContent),
    ["1.1现代Agent = LLM +上下文+工具", "1.1.4上下文：Agent的眼睛"],
  );
  assert.equal(surface.querySelectorAll(".readable-numbered-callout").length, 0);
});

test("PDF 页底脚注单独渲染并保留来源链接", () => {
  const { document, appendStructuredPdfFootnotes } = createRenderer();
  const surface = document.createElement("section");
  appendStructuredPdfFootnotes(surface, [
    { text: "2", y: 86.32 },
    {
      text: "Sutton, Rich. “The Bitter Lesson”, 2019. http://www.incompleteideas.net/IncIdeas/BitterLesson.html",
      y: 83.43,
    },
  ]);
  const footnotes = surface.querySelector("aside.readable-structured-footnotes");
  assert.equal(footnotes?.getAttribute("aria-label"), "原文脚注");
  assert.equal(footnotes?.querySelector("sup")?.textContent, "2");
  assert.equal(
    footnotes?.querySelector("a")?.getAttribute("href"),
    "http://www.incompleteideas.net/IncIdeas/BitterLesson.html",
  );
  assert.equal(surface.querySelectorAll(":scope > p").length, 0);
});

test("坐标 PDF 的工具调用和伪代码按语法信号恢复为代码块", () => {
  const { document, appendStructuredPdfText } = createRenderer();
  const surface = document.createElement("section");
  appendStructuredPdfText(surface, [
    { text: "以下是工具调用流程。", x: 68.99, y: 274.66, fontSize: 9.96 },
    { text: "tools: [{assistant: {", x: 68.99, y: 232.66, fontSize: 8.54 },
    { text: "name: \"get_weather\", tool_calls: [{", x: 79.31, y: 217.37, fontSize: 8.54 },
    { text: "parameters: {function: \"get_weather\",", x: 89.63, y: 202.08, fontSize: 8.54 },
    { text: "}}]", x: 79.31, y: 186.79, fontSize: 8.54 },
    { text: "开发者只需要定义工具。", x: 68.99, y: 140.66, fontSize: 9.96 },
    { text: "trajectory=[user_request]", x: 68.99, y: 97.19, fontSize: 8.54 },
    { text: "repeat:", x: 68.99, y: 66.86, fontSize: 8.54 },
    { text: "decision=Model(context)", x: 89.63, y: 51.56, fontSize: 8.54 },
  ]);

  const codeBlocks = surface.querySelectorAll("pre.readable-structured-code > code");
  assert.equal(codeBlocks.length, 2);
  assert.equal(
    codeBlocks[0].textContent,
    "tools: [{assistant: {\n  name: \"get_weather\", tool_calls: [{\n    parameters: {function: \"get_weather\",\n  }}]",
  );
  assert.equal(
    codeBlocks[1].textContent,
    "trajectory=[user_request]\n\nrepeat:\n    decision=Model(context)",
  );
  assert.deepEqual(
    Array.from(surface.querySelectorAll(":scope > p")).map((paragraph) => paragraph.textContent),
    ["以下是工具调用流程。", "开发者只需要定义工具。"],
  );
});

test("Python import 首行与后续实现保持为完整代码块", () => {
  const { document, render, appendStructuredPdfText } = createRenderer();
  const sourceLines = [
    "from openai import OpenAI",
    "client=OpenAI()",
    "tools=[",
    "{",
    "\"type\": \"function\",",
    "}",
    "]",
  ];
  const flatSurface = document.createElement("section");
  flatSurface.append(render([
    "下面给出最简 Python 实现。",
    ...sourceLines,
    "代码后的说明仍然是正文。",
  ].join("\n")));

  const flatCodeBlocks = flatSurface.querySelectorAll("pre.readable-inferred-code > code");
  assert.equal(flatCodeBlocks.length, 1);
  assert.equal(flatCodeBlocks[0].textContent, sourceLines.join("\n"));
  assert.deepEqual(
    Array.from(flatSurface.querySelectorAll(":scope > p")).map((paragraph) => paragraph.textContent),
    ["下面给出最简 Python 实现。", "代码后的说明仍然是正文。"],
  );

  const structuredSurface = document.createElement("section");
  appendStructuredPdfText(structuredSurface, [
    { text: "下面给出最简 Python 实现。", x: 68, y: 560, fontSize: 10 },
    ...sourceLines.map((text, index) => ({
      text,
      x: text === "{" || text === "}" ? 78 : 68,
      y: 500 - (index * 15),
      fontSize: 8.5,
    })),
    { text: "代码后的说明仍然是正文。", x: 68, y: 340, fontSize: 10 },
  ]);
  const structuredCode = structuredSurface.querySelector("pre.readable-structured-code > code");
  assert.ok(structuredCode);
  assert.match(structuredCode.textContent, /^from openai import OpenAI\nclient=OpenAI\(\)/);
  assert.equal(structuredSurface.querySelectorAll(":scope > p").length, 2);
});

test("坐标 PDF 的结构化轨迹续行不会把同一代码面板拆成正文", () => {
  const { document, appendStructuredPdfText } = createRenderer();
  const surface = document.createElement("section");
  appendStructuredPdfText(surface, [
    { text: "下面再看一次运行后轨迹中保存了什么。它是消息数据的结构示意。", x: 76.62, y: 172.13, fontSize: 9.96 },
    { text: "轨迹= [", x: 68.99, y: 144.9, fontSize: 9.63 },
    { text: "{role: \"user\" , content: \"根据公司季度收入：Q1 2.5M美元，Q2 2.1M欧元，Q3 1.8M英镑，Q4", x: 79.31, y: 129.86, fontSize: 9.63 },
    { text: "↪380M日元，计算公司年度总收入和季度平均收入\" },", x: 70.22, y: 114.32, fontSize: 9.63 },
    { text: "#第一次迭代- LLM看到上述轨迹，生成响应", x: 79.31, y: 83.73, fontSize: 9.63 },
  ]);

  const codeBlocks = surface.querySelectorAll("pre.readable-structured-code > code");
  assert.equal(codeBlocks.length, 1);
  assert.match(codeBlocks[0].textContent, /轨迹= \[/);
  assert.match(codeBlocks[0].textContent, /\{role: \"user\"/);
  assert.match(codeBlocks[0].textContent, /↪380M日元/);
  assert.match(codeBlocks[0].textContent, /#第一次迭代/);
  assert.equal(surface.querySelectorAll(":scope > p").length, 1);
});

test("多行函数调用的裸参数与闭合括号保留在同一代码块并恢复缩进", () => {
  const { document, appendStructuredPdfText } = createRenderer();
  const surface = document.createElement("section");
  appendStructuredPdfText(surface, [
    { text: "后续技术落到每次请求前其实只是一次上下文构造决策。", x: 76.62, y: 441.33, fontSize: 9.96 },
    { text: "stable_prefix=system_message", x: 68.99, y: 398.92, fontSize: 8.54 },
    { text: "stable_tools=core_tool_schemas", x: 68.99, y: 383.87, fontSize: 8.54 },
    { text: "trajectory=load_message_history(session)", x: 68.99, y: 368.58, fontSize: 8.54 },
    { text: "status_message=make_status_message(derive_current_state(trajectory))", x: 68.99, y: 353.29, fontSize: 8.54 },
    { text: "if estimated_tokens(stable_prefix, trajectory, status_message)>budget:", x: 68.99, y: 322.7, fontSize: 8.54 },
    { text: "trajectory=compress_old_evidence(", x: 89.63, y: 307.41, fontSize: 8.54 },
    { text: "trajectory,", x: 110.26, y: 292.12, fontSize: 8.54 },
    { text: "preserve=[decisions, constraints, failures, citations]", x: 110.26, y: 276.82, fontSize: 8.54 },
    { text: ")", x: 89.63, y: 261.53, fontSize: 8.54 },
    { text: "request.messages=[stable_prefix]+trajectory+[status_message]", x: 68.99, y: 230.95, fontSize: 8.54 },
    { text: "request.tools=stable_tools", x: 68.99, y: 215.65, fontSize: 8.54 },
    { text: "response=call_model(request)", x: 68.99, y: 200.36, fontSize: 8.54 },
    { text: "系统提示词和核心工具定义尽量保持稳定。", x: 76.62, y: 173.85, fontSize: 9.63 },
  ]);

  const codeBlocks = surface.querySelectorAll("pre.readable-structured-code > code");
  assert.equal(codeBlocks.length, 1, JSON.stringify(Array.from(codeBlocks).map((block) => block.textContent)));
  assert.match(codeBlocks[0].textContent, /if estimated_tokens/);
  assert.match(codeBlocks[0].textContent, /\n    trajectory=compress_old_evidence\(/);
  assert.match(codeBlocks[0].textContent, /\n        trajectory,/);
  assert.match(codeBlocks[0].textContent, /\n        preserve=/);
  assert.match(codeBlocks[0].textContent, /\n    \)\n/);
  assert.deepEqual(
    Array.from(surface.querySelectorAll(":scope > p")).map((paragraph) => paragraph.textContent),
    ["后续技术落到每次请求前其实只是一次上下文构造决策。", "系统提示词和核心工具定义尽量保持稳定。"],
  );
});

test("Markdown 与 XML 混合提示词保持为单一代码块并恢复层级空格", () => {
  const { document, render } = createRenderer();
  const surface = document.createElement("main");
  surface.append(render([
    "比如一个系统提示词同时用了两者：",
    "#工具使用规范",
    "##文件操作",
    "<file_operation>",
    "-读取文件前必须先检查路径是否存在",
    "-写入文件前必须先备份",
    "</file_operation>",
    "##网络请求",
    "<network_request>",
    "-超时时间设置为30秒",
    "-失败后最多重试3次",
    "</network_request>",
    "Markdown的作用：#、##这些标题让人类一眼看出层次结构。",
    "XML的作用：这些标签提供机器可解析的语义。",
  ].join("\n")));

  const codeBlocks = surface.querySelectorAll("pre.readable-inferred-code > code");
  assert.equal(codeBlocks.length, 1);
  assert.equal(
    codeBlocks[0].textContent,
    [
      "# 工具使用规范",
      "## 文件操作",
      "<file_operation>",
      "- 读取文件前必须先检查路径是否存在",
      "- 写入文件前必须先备份",
      "</file_operation>",
      "## 网络请求",
      "<network_request>",
      "- 超时时间设置为30秒",
      "- 失败后最多重试3次",
      "</network_request>",
    ].join("\n"),
  );
  assert.deepEqual(
    Array.from(surface.querySelectorAll(":scope > p")).map((paragraph) => paragraph.textContent),
    ["比如一个系统提示词同时用了两者："],
  );
  const effectItems = surface.querySelectorAll("ul.readable-inferred-list.is-definition > li");
  assert.equal(effectItems.length, 2);
  assert.equal(effectItems[0].querySelector("strong")?.textContent, "Markdown的作用：");
  assert.equal(effectItems[1].querySelector("strong")?.textContent, "XML的作用：");
});

test("普通提取页中的消息轨迹按连续语法行恢复为单一代码块", () => {
  const { document, render } = createRenderer();
  const surface = document.createElement("main");
  surface.append(render(`
{role: "assistant" ,
reasoning: "需要将所有货币转换为USD..." ,
content: "" , #没有直接回复用户
tool_calls: [
{name: "convert_currency" , args: {amount: 2100000, from: "EUR" , to: "USD" }},
]},
# Agent框架执行工具，添加结果到轨迹
{role: "tool" , content: "EUR->USD: 2282608.7" },
]
注意，轨迹中没有显示系统提示词和工具定义。
`));

  const codeBlocks = surface.querySelectorAll("pre.readable-inferred-code > code");
  assert.equal(codeBlocks.length, 1);
  assert.match(codeBlocks[0].textContent, /reasoning:/);
  assert.match(codeBlocks[0].textContent, /convert_currency/);
  assert.match(codeBlocks[0].textContent, /Agent框架执行工具/);
  assert.equal(surface.querySelector("p")?.textContent, "注意，轨迹中没有显示系统提示词和工具定义。");
});

test("带引号 JSON 键的跨页 API 响应保持为一个完整代码块", () => {
  const { document, render } = createRenderer({
    id: "doc_fixture",
    pdfStructuredPages: {},
    pdfFigures: {},
  });
  const surface = document.createElement("main");
  surface.append(render(`
模型返回工具调用请求（不是最终回复）：
// === Response returned by the API (model decides to call tools) ===
{
"choices": [{
"message":{
"role": "assistant",// Generated by model
"content": null,// No text response
"tool_calls": [// Model requests two tool calls
{
"id": "call_abc123",
"type": "function",
"function":{
"name": "get_current_time",
[[ZHIXU_PDF_PAGE:44]]
"arguments": "{\\\"timezone\\\":\\\"America/Vancouver\\\"}"
}
},
{
"id": "call_def456",
"type": "function",
"function":{
"name": "get_weather",
"arguments": "{\\\"city\\\":\\\"Vancouver\\\",\\\"unit\\\":\\\"celsius\\\"}"
}
}
]
}
}]
}
注意，模型没有直接回答用户的问题。
`));

  const codeBlocks = surface.querySelectorAll("pre.readable-inferred-code > code");
  assert.equal(
    codeBlocks.length,
    1,
    JSON.stringify(Array.from(codeBlocks).map((block) => block.textContent)),
  );
  assert.match(codeBlocks[0].textContent, /Response returned by the API/);
  assert.match(codeBlocks[0].textContent, /call_abc123/);
  assert.match(codeBlocks[0].textContent, /get_current_time/);
  assert.match(codeBlocks[0].textContent, /call_def456/);
  assert.match(codeBlocks[0].textContent, /get_weather/);
  assert.equal(
    Array.from(surface.querySelectorAll("p")).some((paragraph) => /call_(?:abc123|def456)/.test(paragraph.textContent)),
    false,
  );
  assert.equal(surface.querySelector("p:last-child")?.textContent, "注意，模型没有直接回答用户的问题。");
});

test("未闭合代码结构可跨 PDF 空行和多行字符串延续但不会吞掉后续正文", () => {
  const { document, render } = createRenderer();
  const surface = document.createElement("main");
  surface.append(render(`
messages = [
{ role: "assistant", content: "..." },

↪# + Final reply
]
第一段代码后的说明。

messages: [
{ role: "user", content: "<agent_status>
↪framework
Current State: (as a user message)
- phone_call invoked 3 times (3/3 max)
- Current time: 2025-09-14 10:30:45
- TODO: [1] Cancel plan (in_progress)
</agent_status>" }
]
第二段代码后的说明。

state={
trips: [
Trip(destination="Tokyo"),
...
],
}
第三段代码后的说明。
`));

  const codeBlocks = surface.querySelectorAll("pre.readable-inferred-code > code");
  assert.equal(codeBlocks.length, 3);
  assert.match(codeBlocks[0].textContent, /Final reply\n\]$/);
  assert.match(codeBlocks[1].textContent, /Current time: 2025-09-14/);
  assert.match(codeBlocks[1].textContent, /<\/agent_status>" }\n\]$/);
  assert.match(codeBlocks[2].textContent, /\.\.\.\n\],\n}$/);
  assert.deepEqual(
    Array.from(surface.querySelectorAll("p")).map((paragraph) => paragraph.textContent),
    ["第一段代码后的说明。", "第二段代码后的说明。", "第三段代码后的说明。"],
  );
});

test("函数调用中的字符串参数赋值不会掉出代码块", () => {
  const { document, render } = createRenderer();
  const surface = document.createElement("main");
  surface.append(render(`
response=client.chat.completions.create(
model="Qwen3-0.6B", messages=messages, tools=tools
)
assistant_message=response.choices[0].message
这段代码随后进入工具调用判断。
`));

  const codeBlocks = surface.querySelectorAll("pre.readable-inferred-code > code");
  assert.equal(codeBlocks.length, 1);
  assert.match(codeBlocks[0].textContent, /model="Qwen3-0\.6B"/);
  assert.match(codeBlocks[0].textContent, /assistant_message=/);
  assert.equal(surface.querySelector("p")?.textContent, "这段代码随后进入工具调用判断。");
});

test("只有未闭合代码块才能与下一物理页的页首代码合并", () => {
  const { document, mergePdfPageCodeContinuation } = createRenderer();
  const previousPage = document.createElement("section");
  previousPage.className = "readable-structured-page";
  const previousCode = document.createElement("pre");
  previousCode.className = "readable-inferred-code readable-structured-code";
  previousCode.append(document.createElement("code"));
  previousCode.querySelector("code").textContent = "轨迹 = [\n  {role: \"user\"},";
  previousPage.append(previousCode, document.createElement("div"));
  previousPage.lastElementChild.className = "readable-structured-footer";

  const nextPage = document.createElement("section");
  nextPage.className = "readable-structured-page";
  const nextCode = document.createElement("pre");
  nextCode.className = "readable-inferred-code readable-structured-code";
  nextCode.append(document.createElement("code"));
  nextCode.querySelector("code").textContent = "  {role: \"assistant\"}\n]";
  nextPage.append(nextCode, document.createElement("p"));

  assert.equal(mergePdfPageCodeContinuation(previousPage, nextPage), true);
  assert.match(previousCode.textContent, /assistant/);
  assert.equal(nextPage.querySelector("pre"), null);

  const closedCode = document.createElement("pre");
  closedCode.className = "readable-inferred-code";
  closedCode.append(document.createElement("code"));
  closedCode.querySelector("code").textContent = "value = {done: true}";
  const independentCode = document.createElement("pre");
  independentCode.className = "readable-inferred-code";
  independentCode.append(document.createElement("code"));
  independentCode.querySelector("code").textContent = "other = [1, 2]";
  assert.equal(mergePdfPageCodeContinuation(closedCode, independentCode), false);
});

test("连续阅读的相邻性能分块不会重复渲染同一结构化 PDF 页的扁平副本", () => {
  const { document, render } = createRenderer({
    id: "doc_fixture",
    pdfStructuredPages: {
      18: {
        presentationMode: "reflow",
        multiColumn: false,
        pageWidth: 595,
        pageHeight: 842,
        header: [],
        footer: [],
        footnotes: [],
        figures: [],
        figureRegions: [],
        body: [],
      },
    },
    pdfFigures: {},
  });
  const renderedPdfPages = new Set();
  const firstSurface = document.createElement("main");
  firstSurface.append(render(`
[[ZHIXU_PDF_PAGE:18]]
tools: [{assistant: {
name: "get_weather"
`, { renderedPdfPages }));
  const secondSurface = document.createElement("main");
  secondSurface.append(render(`
[[ZHIXU_PDF_PAGE:18]]
tools: [{assistant: {
name: "get_weather"
[[ZHIXU_PDF_PAGE:19]]
下一页正文。
`, { renderedPdfPages }));

  assert.equal(firstSurface.querySelectorAll(".readable-structured-page").length, 1);
  assert.equal(secondSurface.querySelectorAll(".readable-structured-page").length, 0);
  assert.equal(secondSurface.textContent.includes("get_weather"), false);
  assert.equal(secondSurface.textContent.includes("下一页正文。"), true);
});

test("性能分块开头继承上一页标记，即使块内稍后还有下一页标记", () => {
  const chunks = splitReadableFixture([
    "[[ZHIXU_PDF_PAGE:18]]",
    "A".repeat(3500),
    "B".repeat(700),
    "[[ZHIXU_PDF_PAGE:19]]",
    "下一页正文。",
  ].join("\n"));

  assert.equal(chunks.length, 2);
  assert.match(chunks[1], /^\[\[ZHIXU_PDF_PAGE:18\]\]\nB/);
  assert.match(chunks[1], /\[\[ZHIXU_PDF_PAGE:19\]\]/);
});

test("性能分块不会从未闭合的 JSON 或消息数组中间切断", () => {
  const chunks = splitReadableFixture([
    `前置正文。${"文".repeat(3920)}`,
    "messages = [",
    `{ role: "assistant", content: "${"x".repeat(120)}" },`,
    "↪# + Final reply",
    "]",
    "代码后的正常说明。",
  ].join("\n"));

  assert.equal(chunks.length, 2);
  assert.match(chunks[0], /messages = \[/);
  assert.match(chunks[0], /Final reply\n\]$/);
  assert.equal(chunks[1], "代码后的正常说明。");
});

test("双栏代码面板不再冒充布局图片并保留两侧可复制代码", () => {
  const { createStructuredPdfPage } = createRenderer();
  const page = createStructuredPdfPage(18, {
    presentationMode: "reflow",
    multiColumn: true,
    pageWidth: 595.28,
    pageHeight: 841.89,
    header: [],
    footer: [],
    footnotes: [],
    figures: [],
    figureRegions: [{
      regionIndex: 0,
      column: "both",
      kind: "layout-grid",
      caption: "",
      x: 38.69,
      y: 576.86,
      width: 517.89,
      height: 187.34,
    }],
    columns: {
      left: [
        { text: "第一步：声明工具", x: 68.99, y: 247.7, fontSize: 9.63 },
        { text: "tools: [{assistant: {", x: 68.99, y: 232.66, fontSize: 8.54 },
        { text: "name: \"get_weather\", tool_calls: [{", x: 79.31, y: 217.37, fontSize: 8.54 },
        { text: "parameters: {", x: 79.31, y: 202.08, fontSize: 8.54 },
        { text: "city: \"string\"", x: 89.63, y: 186.78, fontSize: 8.54 },
        { text: "}}]", x: 79.31, y: 171.49, fontSize: 8.54 },
      ],
      right: [
        { text: "第二步：模型决定调用", x: 249.18, y: 247.7, fontSize: 9.63 },
        { text: "function: \"get_weather\",", x: 270.17, y: 202.08, fontSize: 8.54 },
        { text: "arguments: {city: \"北京\"}", x: 270.17, y: 186.78, fontSize: 9.63 },
      ],
    },
  });

  const codeTexts = Array.from(page.querySelectorAll("pre.readable-structured-code code"))
    .map((node) => node.textContent);
  assert.equal(page.querySelectorAll("figure").length, 0);
  assert.equal(codeTexts.some((text) => text.includes("第一步：声明工具")), true);
  assert.equal(codeTexts.some((text) => text.includes("第二步：模型决定调用")), true);
  assert.equal(codeTexts.some((text) => text.includes("name: \"get_weather\"")), true);
  assert.equal(codeTexts.some((text) => text.includes("arguments: {city: \"北京\"}")), true);
  assert.equal(
    Array.from(page.querySelectorAll("p")).some((paragraph) => paragraph.textContent.includes("get_weather")),
    false,
  );
  assert.equal(page.querySelectorAll(".readable-structured-column p").length, 0);
});

test("坐标 PDF 的实验说明回退为普通正文且不丢字", () => {
  const { document, appendStructuredPdfText } = createRenderer();
  const surface = document.createElement("section");
  appendStructuredPdfText(surface, [
    { text: "要验证每个组件是否都不可或缺。", x: 68.99, y: 371.1, fontSize: 9.96 },
    { text: "实验1-1★★：上下文的关键作用", x: 66.66, y: 320.35, fontSize: 9.96 },
    { text: "通过系统性的消融实验，我们探索了不同上下文组件对Agent行为的影响。", x: 66.66, y: 304.81, fontSize: 9.96 },
    { text: "实验从上述五个部分中选取了四个组件进行测试。", x: 66.66, y: 289.27, fontSize: 9.96 },
    { text: "实验结果揭示了每个上下文组件的作用。", x: 68.99, y: 240.1, fontSize: 9.96 },
  ]);

  assert.equal(surface.querySelector("aside.readable-structured-text-block"), null);
  assert.match(surface.textContent, /实验1-1★★：上下文的关键作用/);
  assert.match(surface.textContent, /实验从上述五个部分中选取了四个组件进行测试/);
  assert.match(surface.textContent, /实验结果揭示了每个上下文组件的作用/);
});

test("普通 PDF 正文路径不再推断特殊文本块", () => {
  const { document, render } = createRenderer();
  const surface = document.createElement("main");
  surface.append(render(`
实验1-1★★：上下文的关键作用
通过系统性的消融实验，我们探索了不同上下文组件对Agent行为的影响。实验从上述五个部分中选取了四个组件进行测试——
系统提示词作为Agent的基本身份定义不参与消融，因为没有系统提示词，测试没有意义。

实验结果揭示了每个上下文组件的作用。
`));

  assert.equal(surface.querySelector("aside.readable-structured-text-block"), null);
  assert.match(surface.textContent, /实验1-1★★：上下文的关键作用/);
  assert.match(surface.textContent, /测试没有意义/);
  assert.match(surface.textContent, /实验结果揭示了每个上下文组件的作用/);
});

test("长编号结论保持普通字号并保留全部续行", () => {
  const { document, render } = createRenderer();
  const surface = document.createElement("main");
  surface.append(render(`
技术门槛提示：本节涉及Transformer注意力机制和KV Cache的内部原理。
如果你不熟悉这些底层机制，只需记住以下三条核心结论：
1.系统提示词和工具定义一旦确定就不要改。任何改动，哪怕多一个空格，都可能改变token序列，使首个
不同token及其后的缓存无法复用；改动越靠前，延迟和成本影响通常越大。
2.动态信息永远追加到末尾——时间戳、用户状态等变化的内容，作为新消息追加到对话末尾，而不是修改
已有的系统提示词。
3.使用标准API格式，不要自行拼接消息：结构化消息会被Chat Template翻译成固定token序列。
`));

  assert.equal(surface.querySelector("aside.readable-structured-text-block"), null);
  assert.equal(surface.querySelectorAll("h2").length, 0);
  assert.match(surface.textContent, /使首个不同token及其后的缓存无法复用/);
  assert.match(surface.textContent, /已有的系统提示词/);
  assert.match(surface.textContent, /3\.使用标准API格式/);
});

test("扁平 PDF 正文保留段首定义标签的加粗", () => {
  const { document, render } = createRenderer();
  const surface = document.createElement("main");
  surface.append(render(`
Agent =大脑+眼睛+手脚：LLM是大脑，上下文是眼睛，工具是手脚。

扩展眼睛和手脚是最主要的能力杠杆：在模型固定时，重新定义观察空间与动作空间。

眼睛（上下文）是决定性的因素：上下文由静态前缀和动态轨迹构成。

Harness是竞争力所在：真正的差异在于围绕上下文和工具构建的约束、验证与纠正机制。
`));

  assert.deepEqual(
    Array.from(surface.querySelectorAll("strong")).map((node) => node.textContent),
    [
      "Agent =大脑+眼睛+手脚：",
      "扩展眼睛和手脚是最主要的能力杠杆：",
      "眼睛（上下文）是决定性的因素：",
      "Harness是竞争力所在：",
    ],
  );
});
