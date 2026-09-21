import assert from "node:assert/strict";
import test from "node:test";
import {
  classifyReadableBlock,
  createDocumentChapterTocEntries,
  isDenseDataBlock,
  isGroupedReadableListItem,
  isReadableListGroupHeading,
  isReadableShellCommandLine,
  isStructuredPdfHeading,
  joinReadableTextLines,
  matchesReadableChapterHeading,
  normalizeReadableLines,
  parsePdfFigureCaption,
  parseReadableChapterSummary,
  parseReadableDefinition,
  parseReadableInferredListItem,
  parseReadableNumberedHeading,
  parseReadableResourceLine,
  shouldMergePdfPageContinuation,
} from "../public/reading-semantics.js";

test("紧凑图注可识别且图号正文引用不会冒充图注", () => {
  assert.deepEqual(parsePdfFigureCaption("图1-3实验1-1——上下文消融实验设计"), {
    number: "1-3",
    title: "实验1-1——上下文消融实验设计",
    text: "图 1-3 实验1-1——上下文消融实验设计",
  });
  assert.deepEqual(parsePdfFigureCaption("图1-1 Agent 与 Environment 的闭环交互"), {
    number: "1-1",
    title: "Agent 与 Environment 的闭环交互",
    text: "图 1-1 Agent 与 Environment 的闭环交互",
  });
  assert.equal(parsePdfFigureCaption("图1-1同时给出了两个抽象层次。"), null);
  assert.equal(parsePdfFigureCaption("图1-3所示，五组对照实验包括完整基线。"), null);
});

test("PDF 丢失空格的多级小节号仍解析为标题", () => {
  assert.deepEqual(parseReadableNumberedHeading("1.1现代Agent = LLM +上下文+工具"), {
    numberPath: "1.1",
    title: "现代Agent = LLM +上下文+工具",
    level: 2,
  });
  assert.deepEqual(parseReadableNumberedHeading("1.1.4上下文：Agent的眼睛"), {
    numberPath: "1.1.4",
    title: "上下文：Agent的眼睛",
    level: 3,
  });
  assert.equal(parseReadableNumberedHeading("4 字节"), null);
  assert.equal(
    parseReadableNumberedHeading("1.系统提示词和工具定义一旦确定就不要改。任何改动都可能改变token序列"),
    null,
  );
});

test("普通英文论文段落不会被误判为数据框", () => {
  const paragraph = "(S1) RSI for Science. Scientific discovery involves open-ended exploration, costly experiments, and feedback that may not clearly identify the source of failure. We examine how accumulated evidence can improve scientific hypothesis modules and experimental agents.";
  assert.equal(isDenseDataBlock(paragraph), false);
});

test("包含多组指标和值的文本仍可显示为数据块", () => {
  const metrics = "模型评估：准确率 92.4%；召回率 88.1%；F1 90.2%；首字延迟 125 ms；平均延迟 240 ms；吞吐量 320 tokens/s；测试样本 1200 条；失败样本 18 条。";
  assert.equal(isDenseDataBlock(metrics), true);
});

test("只有少量章节编号的长正文不会成为数据块", () => {
  const prose = "第 1 阶段完成资料收集，然后进入第 2 阶段的方案讨论。本段虽然包含少量编号，但仍然是连续的自然语言说明，不应该因为篇幅较长就变成带背景色和左侧竖线的数据卡片，以免破坏正文连续阅读。";
  assert.equal(isDenseDataBlock(prose), false);
});

test("孤立项目符号与下一行合并且四类展示互斥", () => {
  const lines = normalizeReadableLines("•\n(S2) RSI for Embodied Intelligence.\n\n普通正文");
  assert.deepEqual(lines, ["• (S2) RSI for Embodied Intelligence.", "", "普通正文"]);
  assert.equal(classifyReadableBlock(lines[0], { heading: true }), "list");
  assert.equal(classifyReadableBlock("2 Background", { heading: true }), "heading");
  assert.equal(classifyReadableBlock("普通正文"), "paragraph");
});

test("英文换行在标点后补空格且保留连字符复合词", () => {
  assert.equal(
    joinReadableTextLines(["their own actions,", "while failures may arise"]),
    "their own actions, while failures may arise",
  );
  assert.equal(
    joinReadableTextLines(["experience-", "acquisition autonomy"]),
    "experience-acquisition autonomy",
  );
});

test("权威目录标题可从页首恢复且忽略性能分块后缀", () => {
  assert.equal(matchesReadableChapterHeading("引言", "引言"), true);
  assert.equal(matchesReadableChapterHeading(
    "1.1 现代 Agent = LLM + 上下文 + 工具",
    "1.1 现代 Agent = LLM + 上下文 + 工具（1/4）",
  ), true);
  assert.equal(matchesReadableChapterHeading("目录", "引言"), false);
});

test("超长章节的多个性能分块只产生一个目录入口", () => {
  assert.deepEqual(createDocumentChapterTocEntries([
    { title: "引言" },
    { title: "1.1 现代 Agent（1/4）" },
    { title: "1.1 现代 Agent（2/4）" },
    { title: "1.1 现代 Agent（3/4）" },
    { title: "1.1 现代 Agent（4/4）" },
    { title: "1.2 Harness 工程" },
  ]), [
    { title: "引言", startIndex: 0, endIndex: 0, chunkCount: 1 },
    { title: "1.1 现代 Agent", startIndex: 1, endIndex: 4, chunkCount: 4 },
    { title: "1.2 Harness 工程", startIndex: 5, endIndex: 5, chunkCount: 1 },
  ]);
});

test("结构化 PDF 标题必须具有明显字号信号，短续句仍是正文", () => {
  assert.equal(isStructuredPdfHeading({
    text: "全书结构",
    lines: [{ fontSize: 13.86 }],
  }, 9.63), true);
  assert.equal(isStructuredPdfHeading({
    text: "在传达核心直觉：上下文是模型能感知到的一切信息。）",
    lines: [{ fontSize: 9.63 }],
  }, 9.63), false);
  assert.equal(isStructuredPdfHeading({
    text: "第一章（AI Agent入门）从多个真实产品出发，建立对Agent的直观理解。",
    lines: [{ fontSize: 9.96 }, { fontSize: 9.63 }],
  }, 9.63), false);
});

test("定义强调只作用于术语标签，不拆断冒号前的承接句", () => {
  assert.deepEqual(parseReadableDefinition(
    "记忆流（Memory Stream）：按重要性、时近性和相关性检索经验。",
  ), {
    label: "记忆流（Memory Stream）：",
    body: "按重要性、时近性和相关性检索经验。",
  });
  assert.equal(parseReadableDefinition(
    "在传达核心直觉：上下文是模型能感知到的一切信息。",
  ), null);
  assert.equal(parseReadableDefinition(
    "本书的核心公式只有一句话：Agent = LLM + 上下文 + 工具。",
  ), null);
  assert.equal(parseReadableDefinition(
    "升Agent能力”包括第七至十章：先用评估建立可度量的反馈。",
  ), null);
});

test("PDF 丢失项目符号后仍可从章节摘要结构恢复列表项", () => {
  assert.deepEqual(parseReadableChapterSummary(
    "第一章（AI Agent入门）从多个真实Agent产品出发，建立直观理解。",
  ), {
    label: "第一章（AI Agent入门）",
    body: "从多个真实Agent产品出发，建立直观理解。",
  });
  assert.deepEqual(parseReadableChapterSummary(
    "• 第十章（多Agent协作）从单体能力扩展到系统级协同。",
  ), {
    label: "第十章（多Agent协作）",
    body: "从单体能力扩展到系统级协同。",
  });
  assert.equal(parseReadableChapterSummary("第二部分“如何提升Agent能力”包括第七至十章"), null);
});

test("PDF 物理分页只合并未结束的句子", () => {
  assert.equal(shouldMergePdfPageContinuation(
    "完成长时间通话、复杂表单操作和多轮邮件往来；同",
    "时还必须保证关键数字准确、操作可控。",
  ), true);
  assert.equal(shouldMergePdfPageContinuation(
    "上一段已经完整结束。",
    "下一段重新开始。",
  ), false);
});

test("资源链接只在明确资源标签和独占 URL 时恢复为资源块", () => {
  assert.deepEqual(parseReadableResourceLine(
    "配套代码仓库：https://github.com/bojieli/ai-agent-book",
  ), {
    label: "配套代码仓库：",
    url: "https://github.com/bojieli/ai-agent-book",
  });
  assert.equal(parseReadableResourceLine("来源：李博杰等人的课程讲义"), null);
  assert.equal(parseReadableResourceLine("访问 https://example.com 可查看说明"), null);
});

test("独立 Shell 命令恢复为代码行而正文中的命令名不会误命中", () => {
  assert.equal(isReadableShellCommandLine(
    "git clone https://github.com/bojieli/ai-agent-book.git",
  ), true);
  assert.equal(isReadableShellCommandLine("cd ai-agent-book"), true);
  assert.equal(isReadableShellCommandLine("$ npm run build"), true);
  assert.equal(isReadableShellCommandLine("Python 沙箱执行"), false);
  assert.equal(isReadableShellCommandLine("不熟悉 Git 的读者可以点击 Code 下载。"), false);
  assert.equal(isReadableShellCommandLine("正文会介绍 curl 和 rm 等命令。"), false);
});

test("丢失圆点的阅读路径按相邻同类条目恢复，孤立条件句仍是正文", () => {
  const lines = [
    "如果你是 Agent 开发者，建议按顺序阅读全书。",
    "第一至六章建立完整的 Agent 构建方法。",
    "如果你时间有限，优先阅读第一章和第二章。",
    "如果你关注模型训练，可以直接阅读第八章。",
  ];
  assert.deepEqual(parseReadableInferredListItem(lines[0]), {
    kind: "reader-path",
    label: "如果你是 Agent 开发者，",
    body: "建议按顺序阅读全书。",
  });
  assert.equal(isGroupedReadableListItem(lines, 0), true);
  assert.equal(isGroupedReadableListItem(lines, 2), true);
  assert.equal(isGroupedReadableListItem(["如果你愿意，我们稍后继续讨论。"], 0), false);
});

test("相邻术语说明可恢复为列表且资源提示与小标题不会混入", () => {
  const lines = [
    "Python 编程：能够阅读并修改基础 Python 代码。",
    "需要理解变量、函数与模块。",
    "LLM 的基本使用经验：至少使用过一种对话式大模型。",
    "一款 AI 辅助编程工具：推荐使用熟悉的工具完成实验。",
  ];
  assert.deepEqual(parseReadableInferredListItem(lines[0]), {
    kind: "definition",
    label: "Python 编程：",
    body: "能够阅读并修改基础 Python 代码。",
  });
  assert.equal(isGroupedReadableListItem(lines, 0), true);
  assert.equal(isGroupedReadableListItem(lines, 2), true);
  assert.equal(parseReadableInferredListItem("推荐：提升特定章节的阅读体验"), null);
  assert.equal(isReadableListGroupHeading("推荐：提升特定章节的阅读体验"), true);
  assert.equal(isReadableListGroupHeading("本书推荐读者继续阅读。"), false);
  const pairedEffects = [
    "</network_request>",
    "Markdown的作用：标题让人类看出层次结构。",
    "XML的作用：标签提供机器可解析的精确语义。",
  ];
  assert.equal(isGroupedReadableListItem(pairedEffects, 1), true);
  assert.equal(isGroupedReadableListItem(pairedEffects, 2), true);
  assert.deepEqual(parseReadableInferredListItem(
    "基础数学（第2-3、8章）：对线性代数有直观的理解。",
  ), {
    kind: "definition",
    label: "基础数学（第2-3、8章）：",
    body: "对线性代数有直观的理解。",
  });
  assert.deepEqual(parseReadableInferredListItem(
    "对Transformer架构的基本了解（第2、8章）：有助于理解大语言模型的底层架构。",
  ), {
    kind: "definition",
    label: "对Transformer架构的基本了解（第2、8章）：",
    body: "有助于理解大语言模型的底层架构。",
  });
  assert.equal(parseReadableInferredListItem(
    "配套代码仓库：https://github.com/bojieli/ai-agent-book",
  ), null);
  assert.equal(parseReadableInferredListItem(
    "2.4.1语气与风格：系统提示词的人格. . . . . . . . .51",
  ), null);
});
