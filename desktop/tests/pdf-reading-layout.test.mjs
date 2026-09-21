import assert from "node:assert/strict";
import test from "node:test";
import {
  createPdfFigureRegions,
  createPdfUncaptionedGridRegions,
} from "../lib/pdf-reading-layout.mjs";
import { buildSingleColumnPdfFlow } from "../public/pdf-reading-flow.js";

test("单栏书籍中居中架构图使用整幅裁剪并不吞掉上方正文", () => {
  const layout = {
    pageWidth: 595.28,
    pageHeight: 841.89,
    multiColumn: false,
    structuredText: {
      body: [
        { text: "本书的核心公式只有一句话：Agent = LLM + 上下文 + 工具。", x: 76.62, y: 498.11, fontSize: 9.96 },
        { text: "在传达核心直觉：上下文是模型能感知到的一切信息。", x: 56.69, y: 428.77, fontSize: 9.63 },
        { text: "LLM：大脑", x: 267.17, y: 385.88, fontSize: 12.06 },
        { text: "上下文：眼睛 Agent 工具：手脚", x: 113.8, y: 306.31, fontSize: 13.26 },
        { text: "图0-1 Agent = LLM + 上下文 + 工具", x: 216.71, y: 139.45, fontSize: 9.96 },
        { text: "对熟悉强化学习的读者，这三者也可以映射到 RL 的形式化语言。", x: 76.62, y: 103.08, fontSize: 9.96 },
      ],
      columns: { left: [], right: [] },
    },
  };
  const regions = createPdfFigureRegions(layout);
  assert.equal(regions.length, 1);
  assert.equal(regions[0].column, "both");
  assert.ok(regions[0].width > 500);
  assert.ok(regions[0].height > 260);
  assert.ok(regions[0].y > 400 && regions[0].y < 450);
});

test("单栏阅读流保留图前、图、图后顺序并移除图内文字副本", () => {
  const pageData = {
    pageHeight: 842,
    body: [
      { text: "图上方正文", x: 56, y: 500, fontSize: 10 },
      { text: "图内标签", x: 200, y: 300, fontSize: 8 },
      { text: "图下方正文", x: 56, y: 90, fontSize: 10 },
    ],
  };
  const figure = { regionIndex: 0, x: 40, y: 430, width: 510, height: 300 };
  const flow = buildSingleColumnPdfFlow(pageData, [figure]);
  assert.deepEqual(flow.map((block) => block.type), ["text", "figure", "text"]);
  assert.deepEqual(flow[0].lines.map((line) => line.text), ["图上方正文"]);
  assert.deepEqual(flow[2].lines.map((line) => line.text), ["图下方正文"]);
});

test("真双栏页的单栏图仍保持局部宽度", () => {
  const layout = {
    pageWidth: 600,
    pageHeight: 800,
    multiColumn: true,
    structuredText: {
      body: [],
      columns: {
        left: [
          { text: "正文段落需要保持在左栏中阅读。", x: 40, y: 650, fontSize: 9 },
          { text: "图 2.1 左栏示意图", x: 80, y: 300, fontSize: 9 },
        ],
        right: [{ text: "右栏独立正文", x: 330, y: 650, fontSize: 9 }],
      },
    },
  };
  const regions = createPdfFigureRegions(layout);
  assert.equal(regions.length, 1);
  assert.equal(regions[0].column, "left");
  assert.ok(regions[0].width < 300);
});

test("运行页眉不会进入局部架构图裁剪区", () => {
  const layout = {
    pageWidth: 595.28,
    pageHeight: 841.89,
    multiColumn: false,
    structuredText: {
      header: [
        { text: "1.1 现代 Agent = LLM + 上下文 + 工具", x: 359.4, y: 785.21, fontSize: 9.96 },
      ],
      body: [
        { text: "Agent（智能体）", x: 83.47, y: 728.3, fontSize: 10.71 },
        { text: "Harness（模型运行与交互层）", x: 123.87, y: 707.34, fontSize: 10.71 },
        { text: "循环 · 状态管理 · 权限 · 验证 · 纠正", x: 131.12, y: 563.72, fontSize: 7.23 },
        { text: "图1-1 Agent与Environment的闭环交互，以及Agent内部的Model–Harness结构", x: 128.4, y: 517.58, fontSize: 9.96 },
        { text: "图1-1同时给出了两个抽象层次。外层是Agent与Environment的交互关系。", x: 76.62, y: 479.32, fontSize: 9.96 },
      ],
      columns: { left: [], right: [] },
    },
  };
  const [region] = createPdfFigureRegions(layout);
  assert.equal(createPdfFigureRegions(layout).length, 1, "正文中的图号引用不能生成第二个裁图区");
  assert.ok(region.y >= 65, `裁剪顶边应位于页眉下方，实际为 ${region.y}`);
  assert.ok(region.y + region.height < 350);
  assert.ok(region.height > 220);
});

test("图号后无空格的消融实验图仍生成局部裁图区", () => {
  const layout = {
    pageWidth: 595.28,
    pageHeight: 841.89,
    multiColumn: false,
    structuredText: {
      header: [
        { text: "1.1现代Agent = LLM +上下文+工具", x: 359.4, y: 785.21, fontSize: 9.96 },
      ],
      body: [
        { text: "系统指令 工具定义 思考过程 历史记录 工具结果 结果", x: 138.21, y: 750.28, fontSize: 7.61 },
        { text: "完整基线 ✓ ✓ ✓ ✓ ✓ ✓ 正常工作", x: 90.91, y: 722.71, fontSize: 9.51 },
        { text: "无工具定义 ✓ ✗ ✓ ✓ ✓ ✗ 无法调用工具", x: 83.3, y: 688.47, fontSize: 9.51 },
        { text: "图1-3实验1-1——上下文消融实验设计", x: 228.67, y: 534.84, fontSize: 9.96 },
        { text: "实验结果揭示了每个上下文组件的作用，也揭示了它们并不同等重要。", x: 66.66, y: 503.76, fontSize: 9.96 },
      ],
      columns: { left: [], right: [] },
    },
  };
  const regions = createPdfFigureRegions(layout);
  assert.equal(regions.length, 1);
  assert.equal(regions[0].caption, "图1-3实验1-1——上下文消融实验设计");
  assert.ok(regions[0].y > 50 && regions[0].y < 120);
  assert.ok(regions[0].height > 220);
});

test("靠左的长图内标签不会被误判为正文而截掉图的上半部分", () => {
  const layout = {
    pageWidth: 595.28,
    pageHeight: 841.89,
    multiColumn: false,
    structuredText: {
      header: [
        { text: "2.2 Agent如何调用大模型：理解API的上下文结构", x: 313.01, y: 785.21, fontSize: 9.96 },
      ],
      body: [
        { text: "静态前缀（每一轮都不变）", x: 83.47, y: 734.68, fontSize: 8.57 },
        { text: "System Prompt（系统提示词）Tool Definitions（工具定义）", x: 138.7, y: 713.66, fontSize: 7.5 },
        { text: "对话历史 / 轨迹（随交互不断增长→）", x: 83.47, y: 669.35, fontSize: 8.57 },
        { text: "user assistant user...", x: 119.01, y: 645.74, fontSize: 7.5 },
        { text: "“静态前缀 + 轨迹”结构：前缀不能动（利于 KV Cache），轨迹可压缩", x: 182.8, y: 603.34, fontSize: 7.5 },
        { text: "图2-4 Agent每次调用模型时的上下文构成", x: 220.25, y: 587.19, fontSize: 9.96 },
        { text: "上半部分在整个对话过程中保持不变，下半部分随着交互不断增长。", x: 76.62, y: 548.93, fontSize: 9.96 },
      ],
      columns: { left: [], right: [] },
    },
  };
  const regions = createPdfFigureRegions(layout);
  assert.equal(regions.length, 1);
  const [region] = regions;
  assert.ok(region.y < 110, "裁剪顶边应覆盖完整图示，实际为 " + region.y);
  assert.ok(region.height > 160, "裁剪高度应覆盖完整图示，实际为 " + region.height);
  assert.ok(region.y + region.height < 285, "裁剪底边不应吞掉图后正文");
});

test("图2-6裁剪区不吞掉题注后的第一行完整正文", () => {
  const layout = {
    pageWidth: 595.28,
    pageHeight: 841.89,
    multiColumn: false,
    structuredText: {
      header: [{ text: "2.3 KV Cache友好的上下文设计", x: 395.71, y: 785.21, fontSize: 9.96 }],
      body: [
        { text: "简单来说，每个新词都在问前面哪些词跟我最相关。", x: 66.66, y: 757.22, fontSize: 9.63 },
        { text: "① 怎么样对前文每个词的注意力权重", x: 141.44, y: 644.44, fontSize: 7.44 },
        { text: "北京 的 天气 怎么样", x: 176.33, y: 625.16, fontSize: 9.31 },
        { text: "② 注意力热力图：每个词只能看自己与前文", x: 141.44, y: 567.21, fontSize: 7.44 },
        { text: "图2-6注意力机制的直观理解", x: 248.71, y: 388.24, fontSize: 9.96 },
        { text: "图2-6的上半部分展示了怎么样对前面每个词的匹配结果：与天气的匹配度最高。", x: 66.66, y: 357.16, fontSize: 9.96 },
        { text: "联（0.35），与的几乎无关（0.05）。", x: 66.66, y: 341.62, fontSize: 9.96 },
      ],
      columns: { left: [], right: [] },
    },
  };
  const regions = createPdfFigureRegions(layout);
  assert.equal(regions.length, 1);
  const flow = buildSingleColumnPdfFlow({
    pageHeight: layout.pageHeight,
    body: layout.structuredText.body,
  }, regions);
  const visibleText = flow
    .filter((block) => block.type === "text")
    .flatMap((block) => block.lines.map((line) => line.text));
  assert.equal(visibleText.includes(layout.structuredText.body[5].text), true);
  assert.equal(visibleText.includes(layout.structuredText.body[6].text), true);
});

test("图3-2的四个并列卡片标题保留在图片内且图后正文仍可阅读", () => {
  const layout = {
    pageWidth: 595.28,
    pageHeight: 841.89,
    multiColumn: false,
    structuredText: {
      header: [{ text: "3.1 用户记忆系统", x: 430.13, y: 785.21, fontSize: 9.96 }],
      body: [
        {
          text: "Simple Notes Enhanced Notes JSON Cards Advanced JSON Cards",
          x: 91.78,
          y: 739.91,
          fontSize: 9.43,
          clusterCount: 4,
        },
        { text: "用户邮箱：john@x.com", x: 81.84, y: 698.79, fontSize: 7.33, clusterCount: 3 },
        { text: "✓ 原子事实 · O(1) ✓ 整段叙事 ✓ 三层结构化 ✓ 消歧 · 知识管理", x: 87.87, y: 663.36, fontSize: 8.38, clusterCount: 4 },
        { text: "简单性 表达力", x: 93.36, y: 587.21, fontSize: 8.38, clusterCount: 2 },
        { text: "图3-2四种记忆策略对比", x: 253.98, y: 542.72, fontSize: 9.96, clusterCount: 1 },
        {
          text: "Simple Notes体现极简主义设计，每条记忆是一个最小的、不可再分的事实。",
          x: 76.62,
          y: 504.47,
          fontSize: 9.96,
          clusterCount: 1,
        },
      ],
      columns: { left: [], right: [] },
    },
  };
  const [region] = createPdfFigureRegions(layout);
  assert.ok(region.y < 95, `裁剪顶边应覆盖四个卡片标题，实际为 ${region.y}`);
  assert.ok(region.height > 210, `裁剪高度应覆盖完整对照图，实际为 ${region.height}`);
  const flow = buildSingleColumnPdfFlow({
    pageHeight: layout.pageHeight,
    body: layout.structuredText.body,
  }, [region]);
  const visibleText = flow
    .filter((block) => block.type === "text")
    .flatMap((block) => block.lines.map((line) => line.text));
  assert.equal(visibleText.includes(layout.structuredText.body[0].text), false);
  assert.equal(visibleText.includes(layout.structuredText.body[5].text), true);
});

test("图4-2的层级标题和工具卡片保留在图片内", () => {
  const layout = {
    pageWidth: 595.28,
    pageHeight: 841.89,
    multiColumn: false,
    structuredText: {
      body: [
        { text: "Tool即属此类。两者的共同点都是Agent声明缺口、系统按需注入。", x: 56.33, y: 427.6, fontSize: 9.96, clusterCount: 1 },
        { text: "Agent: 我需要查询 GitHub 仓库的贡献者统计", x: 207.1, y: 388.71, fontSize: 8.49, clusterCount: 1 },
        { text: "第一层：服务器匹配（语义相似度）", x: 93.42, y: 306.4, fontSize: 10.61, clusterCount: 1 },
        { text: "第二层：工具匹配（GitHub 服务器内 26 个工具）", x: 93.42, y: 234.79, fontSize: 10.61, clusterCount: 1 },
        { text: "search_repositories list_contributors get_repo_stats create_issue get_commit_history", x: 82.81, y: 216.9, fontSize: 5.83, clusterCount: 5 },
        { text: "图4-2层次化工具匹配（服务器级→工具级两层语义搜索）", x: 196.42, y: 136.01, fontSize: 9.96, clusterCount: 1 },
        { text: "层次化匹配与降级。高效匹配的关键在于工具组织本身具有层次结构。", x: 76.62, y: 97.76, fontSize: 9.96, clusterCount: 1 },
      ],
      columns: { left: [], right: [] },
    },
  };
  const [region] = createPdfFigureRegions(layout);
  const topUserCoordinate = layout.pageHeight - region.y;
  assert.ok(topUserCoordinate > 388.71, `裁剪顶边应覆盖完整两层路由图，实际为 ${topUserCoordinate}`);
  assert.ok(region.y + region.height < layout.pageHeight - 97.76, "裁剪底边不应吞掉图后正文");
});

test("无题注表格和并排代码面板保留为局部视觉区域", () => {
  const layout = {
    pageWidth: 595.28,
    pageHeight: 841.89,
    multiColumn: false,
    structuredText: {
      body: [
        { text: "工具调用的流程如下。", x: 76.62, y: 275, fontSize: 9.96, clusterCount: 1 },
        { text: "第一步：声明工具 第二步：模型决定调用", x: 68.99, y: 248, fontSize: 9.63, clusterCount: 2 },
        { text: "tools: [{ assistant: {", x: 68.99, y: 233, fontSize: 8.54, clusterCount: 2 },
        { text: "name: get_weather tool_calls: [{", x: 79.31, y: 217, fontSize: 8.54, clusterCount: 2 },
        { text: "parameters function", x: 79.31, y: 202, fontSize: 8.54, clusterCount: 2 },
        { text: "city: string arguments: 北京", x: 89.63, y: 187, fontSize: 9.63, clusterCount: 2 },
        { text: "}} ]", x: 79.31, y: 171, fontSize: 8.54, clusterCount: 2 },
        { text: "}] }", x: 68.99, y: 156, fontSize: 8.54, clusterCount: 2 },
        { text: "第三步：结果 第四步：回复", x: 68.99, y: 126, fontSize: 9.63, clusterCount: 2 },
        { text: "tool assistant", x: 68.99, y: 110, fontSize: 8.54, clusterCount: 2 },
        { text: "tool_call_id content", x: 79.31, y: 95, fontSize: 9.63, clusterCount: 2 },
      ],
    },
  };
  const regions = createPdfUncaptionedGridRegions(layout);
  assert.equal(regions.length, 1);
  assert.equal(regions[0].kind, "layout-grid");
  assert.ok(regions[0].height > 170);
});
