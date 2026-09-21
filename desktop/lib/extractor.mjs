/**
 * 上传文档正文提取模块。
 *
 * 支持 PDF、Word、Excel、PowerPoint、纯文本、Markdown、HTML、JSON 和 CSV。
 */
import path from "node:path";
import "./pdf-unicode-compat.mjs";
import { preparePdfMathItems, detectPdfMathRegions } from "./pdf-math.mjs";
import { inspectPdfSourceRegions, assignPdfSourceBlocks } from "./pdf-source-regions.mjs";
import { createRequire } from "node:module";
import JSZip from "jszip";
import mammoth from "mammoth";
// 直接导入解析实现，避免 pdf-parse 包入口在非打包环境中执行自带示例文件。
import pdfParse from "pdf-parse/lib/pdf-parse.js";

/** require 用于复用 pdf-parse 随包提供的 PDF.js 读取原生书签。 */
const require = createRequire(import.meta.url);
/** pdfJs 是与正文提取器版本一致的 PDF.js，避免再引入一套解析依赖。 */
const pdfJs = require("pdf-parse/lib/pdf.js/v1.10.100/build/pdf.js");
pdfJs.disableWorker = true;

/** 文本类扩展名集合。 */
const textExtensions = new Set([
  ".txt",
  ".md",
  ".markdown",
  ".csv",
  ".tsv",
  ".json",
  ".xml",
  ".yaml",
  ".yml",
  ".log",
  ".sql",
  ".js",
  ".jsx",
  ".ts",
  ".tsx",
  ".py",
  ".java",
  ".kt",
  ".go",
  ".rs",
  ".c",
  ".cpp",
  ".h",
  ".hpp",
  ".css",
  ".scss",
  ".sh",
  ".ps1",
]);

/**
 * 解码常见 HTML/XML 实体并移除标签。
 *
 * @param {string} markup HTML 或 XML 文本。
 * @returns {string} 可检索的纯文本。
 */
function stripMarkup(markup) {
  return markup
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, " ")
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;|&#160;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&#(\d+);/g, (_match, code) =>
      String.fromCodePoint(Number.parseInt(code, 10)),
    );
}

/**
 * 规范化文档正文中的空白，保留自然段。
 *
 * @param {string} value 原始提取文本。
 * @returns {string} 清理后的正文。
 */
function normalizeExtractedText(value) {
  return value
    .replace(/\u0000/g, "")
    .replace(/\r\n?/g, "\n")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/**
 * 判断 PDF 是否提取到了数量充足、但 Unicode 映射明显损坏的伪文字层。
 *
 * 这类 PDF 页面渲染正常，却会把中文映射成控制字符、私用区字形及大量
 * CJK 扩展字。检测使用多个高置信度信号，避免因少量图标或生僻字误触发 OCR。
 *
 * @param {string} value PDF.js 提取的文字。
 * @returns {boolean} 是否应放弃原文字层并改用 OCR。
 */
export function isPdfTextLayerCorrupted(value) {
  /** text 去除知序页码标记，避免标记字符稀释异常比例。 */
  const text = String(value || "").replace(/\[\[ZHIXU_PDF_PAGE:\d+\]\]/g, "");
  /** characters 只统计非空白字符。 */
  const characters = [...text].filter((character) => !/\s/u.test(character));
  if (characters.length < 80) return false;
  let controlCount = 0;
  let privateUseCount = 0;
  let replacementCount = 0;
  let extensionACount = 0;
  let exoticScriptCount = 0;
  for (const character of characters) {
    const codePoint = character.codePointAt(0) || 0;
    if ((codePoint <= 0x1f && ![0x09, 0x0a, 0x0d].includes(codePoint))
      || (codePoint >= 0x7f && codePoint <= 0x9f)) controlCount += 1;
    if ((codePoint >= 0xe000 && codePoint <= 0xf8ff)
      || (codePoint >= 0xf0000 && codePoint <= 0xffffd)
      || (codePoint >= 0x100000 && codePoint <= 0x10fffd)) privateUseCount += 1;
    if (codePoint === 0xfffd) replacementCount += 1;
    if (codePoint >= 0x3400 && codePoint <= 0x4dbf) extensionACount += 1;
    if ((codePoint >= 0x0530 && codePoint <= 0x058f)
      || (codePoint >= 0x10a0 && codePoint <= 0x10ff)
      || (codePoint >= 0x1200 && codePoint <= 0x137f)
      || (codePoint >= 0x2d30 && codePoint <= 0x2d7f)
      || (codePoint >= 0x2f00 && codePoint <= 0x2fdf)) exoticScriptCount += 1;
  }
  const total = characters.length;
  const severeCount = controlCount + privateUseCount + replacementCount;
  if (replacementCount >= 3) return true;
  if (controlCount >= 8 && controlCount / total >= 0.005) return true;
  if (privateUseCount >= 50 && privateUseCount / total >= 0.03) return true;
  return severeCount >= 24
    && severeCount / total >= 0.012
    && extensionACount + exoticScriptCount >= 80
    && (extensionACount + exoticScriptCount) / total >= 0.08;
}

/**
 * 按 pdf-parse 的原始版面顺序提取单页文字。
 *
 * @param {object} pageData PDF.js 单页对象。
 * @returns {Promise<string>} 保留行边界的页面正文。
 */
async function renderPdfPageText(pageData) {
  const textContent = await pageData.getTextContent({
    normalizeWhitespace: false,
    disableCombineTextItems: false,
  });
  return groupPdfTextRows(textContent.items)
    .map((row) => joinPdfTextItems(row.items))
    .filter(Boolean)
    .join("\n");
}

/**
 * 按坐标连接同一视觉行的 PDF.js 文字项。
 *
 * 某些 PDF 把逗号前后的英文拆成不同文字项；直接拼接会产生 `actions,while`。
 * 本函数只在可见水平间距或英文标点边界明确时补空格，不改中文连续文字。
 *
 * @param {Array<Record<string, unknown>>} items 同一视觉行的文字项。
 * @returns {string} 恢复后的单行文本。
 */
export function joinPdfTextItems(items) {
  const sortedItems = [...(Array.isArray(items) ? items : [])].sort(
    (left, right) => Number(left.transform?.[4]) - Number(right.transform?.[4]),
  );
  let text = "";
  let previousItem = null;
  for (const item of sortedItems) {
    const itemText = String(item.str || "");
    if (!itemText) continue;
    if (!previousItem) {
      text = itemText;
      previousItem = item;
      continue;
    }
    const previousText = String(previousItem.str || "");
    const previousRight = Number(previousItem.transform?.[4]) + (Number(previousItem.width) || 0);
    const currentX = Number(item.transform?.[4]);
    const fontSize = Math.max(
      1,
      Math.abs(Number(previousItem.transform?.[3]) || Number(previousItem.height) || 0),
      Math.abs(Number(item.transform?.[3]) || Number(item.height) || 0),
    );
    const horizontalGap = Number.isFinite(previousRight) && Number.isFinite(currentX)
      ? currentX - previousRight
      : 0;
    const hasExistingSpace = /\s$/.test(text) || /^\s/.test(itemText);
    const punctuationBoundary = /[,.;:!?)]$/.test(previousText)
      && /^[A-Za-z0-9([“"‘']/.test(itemText);
    const wordGap = /[A-Za-z0-9]$/.test(previousText)
      && /^[A-Za-z0-9]/.test(itemText)
      && horizontalGap >= Math.max(0.7, fontSize * 0.1);
    const mathGap = (item.pdfMath && /[A-Za-z0-9]$/.test(previousText)
      || previousItem.pdfMath && /^[A-Za-z0-9]/.test(itemText))
      && horizontalGap >= Math.max(0.7, fontSize * 0.1);
    const codeGap = previousItem.pdfStyle?.monospace && item.pdfStyle?.monospace && horizontalGap >= fontSize * .3;
    if (!hasExistingSpace && codeGap) text += " ".repeat(Math.min(12, Math.max(1, Math.round(horizontalGap / (fontSize * .6)))));
    else if (!hasExistingSpace && (punctuationBoundary || wordGap || mathGap)) text += " ";
    text += itemText;
    previousItem = item;
  }
  return text.replace(/\s+/g, " ").trim();
}

/**
 * 判断视觉行是否落在常见 PDF 页眉或页脚边距内。
 *
 * @param {number} rowY PDF 用户坐标中的行位置。
 * @param {number} pageHeight 页面高度。
 * @returns {boolean} 是否为阅读正文之外的页边距行。
 */
export function isPdfRunningMarginRow(rowY, pageHeight) {
  const y = Number(rowY);
  const height = Number(pageHeight);
  if (!Number.isFinite(y) || !Number.isFinite(height) || height < 100) return false;
  return y >= height * 0.945 || y <= height * 0.055;
}

/**
 * 判断位于页面顶部、但略低于传统 5% 页眉边界的运行页眉。
 *
 * 该规则同时供扁平正文和坐标重建正文使用，防止同一页在两条渲染路径中
 * 得到不同结果。仅接纳高位、短且窄的章节名或“目录”标签。
 *
 * @param {{ row?: Record<string, unknown>, pageWidth?: number, pageHeight?: number }} input 页面行。
 * @returns {boolean} 是否为运行页眉。
 */
export function isPdfTextRunningHeaderRow({ row, pageWidth, pageHeight }) {
  const safePageWidth = Math.max(1, Number(pageWidth) || 1);
  const safePageHeight = Math.max(1, Number(pageHeight) || 1);
  const rowY = Number(row?.y);
  if (!Number.isFinite(rowY)) return false;
  const normalizedText = String(row?.text || "").replace(/\s+/g, " ").trim();
  if (
    rowY >= safePageHeight * 0.925
    && /^(?:目录|contents)$/i.test(normalizedText.replace(/\s+/g, ""))
  ) {
    return true;
  }
  const items = Array.isArray(row?.items) ? row.items : [];
  const leftCoordinates = items
    .map((item) => Number(item.transform?.[4]))
    .filter(Number.isFinite);
  const rightCoordinates = items
    .map((item) => Number(item.transform?.[4]) + (Number(item.width) || 0))
    .filter(Number.isFinite);
  const visualWidth = leftCoordinates.length > 0 && rightCoordinates.length > 0
    ? Math.max(...rightCoordinates) - Math.min(...leftCoordinates)
    : 0;
  return rowY >= safePageHeight * 0.92
    && normalizedText.length >= 2
    && normalizedText.length <= 72
    && visualWidth > 0
    && visualWidth <= safePageWidth * 0.48
    && /^(?:\d+(?:\.\d+)+|第[一二三四五六七八九十百\d]+章)\s*\S/.test(normalizedText);
}

/**
 * 将 PDF.js 文字项按视觉行归组，供复杂表格区域识别使用。
 *
 * @param {Array<Record<string, unknown>>} items PDF.js 文字项。
 * @returns {Array<Record<string, unknown>>} 从页面顶部到底部排列的文字行。
 */
function groupPdfTextRows(items) {
  const rows = new Map();
  for (const item of preparePdfMathItems(items)) {
    const text = String(item.str || "");
    const x = Number(item.transform?.[4]);
    const y = Number(item.transform?.[5]);
    if (!text.trim() || !Number.isFinite(x) || !Number.isFinite(y)) continue;
    const rowKey = Math.round(y);
    if (!rows.has(rowKey)) rows.set(rowKey, []);
    rows.get(rowKey).push(item);
  }
  return [...rows.entries()]
    .map(([rowKey, rowItems]) => {
      const sortedItems = rowItems.sort(
        (left, right) => Number(left.transform?.[4]) - Number(right.transform?.[4]),
      );
      return {
        y: Number(rowKey),
        items: sortedItems,
        text: joinPdfTextItems(sortedItems),
      };
    })
    .sort((left, right) => right.y - left.y);
}

/**
 * 根据文字坐标识别不适合扁平重排的多栏和编号标注版面。
 *
 * 这里只记录页级结构信号；是否使用原页保真模式还会在服务端结合内嵌图片数量判断。
 *
 * @param {{ pageWidth: number, pageHeight: number, rows: Array<Record<string, unknown>>, pageText: string }} input 页面结构。
 * @returns {{ pageWidth: number, pageHeight: number, textRowCount: number, splitRowCount: number, strongSplitRowCount: number, continuousWideRowCount: number, shortRowCount: number, multiColumn: boolean, numberedCalloutCount: number, isolatedNumberCount: number }} 页级版面特征。
 */
export function detectPdfPageLayoutComplexity({ pageWidth, pageHeight, rows, pageText }) {
  const safePageWidth = Math.max(1, Number(pageWidth) || 1);
  const safeRows = Array.isArray(rows) ? rows : [];
  let splitRowCount = 0;
  let strongSplitRowCount = 0;
  let continuousWideRowCount = 0;
  let shortRowCount = 0;
  let leftColumnRowCount = 0;
  let rightColumnRowCount = 0;
  for (const row of safeRows) {
    const items = [...(row.items || [])].sort(
      (left, right) => Number(left.transform?.[4]) - Number(right.transform?.[4]),
    );
    if (items.length === 0) continue;
    const firstX = Number(items[0].transform?.[4]) || 0;
    const lastItem = items.at(-1);
    const lastRight = (Number(lastItem.transform?.[4]) || 0) + (Number(lastItem.width) || 0);
    const compactTextLength = [...String(row.text || "").replace(/\s+/g, "")].length;
    if (compactTextLength > 0 && compactTextLength <= 24) shortRowCount += 1;
    if (firstX < safePageWidth * 0.42 && lastRight < safePageWidth * 0.61) {
      leftColumnRowCount += 1;
    }
    if (firstX > safePageWidth * 0.39) rightColumnRowCount += 1;
    let previousRight = firstX + (Number(items[0].width) || 0);
    let rowHasSplit = false;
    let rowHasStrongSplit = false;
    for (const item of items.slice(1)) {
      const itemX = Number(item.transform?.[4]) || 0;
      const gap = itemX - previousRight;
      if (
        gap >= safePageWidth * 0.1
        && previousRight < safePageWidth * 0.66
        && itemX > safePageWidth * 0.34
      ) {
        rowHasSplit = true;
        rowHasStrongSplit = previousRight - firstX >= safePageWidth * 0.22
          && lastRight - itemX >= safePageWidth * 0.22;
        break;
      }
      previousRight = Math.max(previousRight, itemX + (Number(item.width) || 0));
    }
    if (rowHasSplit) splitRowCount += 1;
    if (rowHasStrongSplit) strongSplitRowCount += 1;
    if (
      !rowHasSplit
      && firstX < safePageWidth * 0.25
      && lastRight > safePageWidth * 0.75
    ) {
      continuousWideRowCount += 1;
    }
  }
  const textLines = String(pageText || "").replace(/\r\n?/g, "\n").split("\n");
  const numberedCalloutCount = textLines.filter(
    (line) => /^\s*\d{1,2}(?:[、)]|\.(?!\d))\s*\S/.test(line),
  ).length;
  const isolatedNumberCount = textLines.filter((line) => /^\s*\d{1,2}\s*$/.test(line)).length;
  /**
   * 真双栏需要两侧都有足够宽的连续阅读流。单栏正文横跨页面、宽表格的短单元格
   * 以及居中流程图也会在中线两侧产生文字，但不能据此把整页拆成左右栏。
   */
  const hasTwoColumnFlow = strongSplitRowCount >= 3
    || (leftColumnRowCount >= 5 && rightColumnRowCount >= 5);
  const hasWideSingleColumnFlow = continuousWideRowCount >= 2;
  const looksLikeSparseTableOrDiagram = safeRows.length <= 50
    && shortRowCount >= Math.max(12, Math.ceil(safeRows.length * 0.55));
  return {
    pageWidth: Number(safePageWidth.toFixed(2)),
    pageHeight: Number((Number(pageHeight) || 0).toFixed(2)),
    textRowCount: safeRows.length,
    splitRowCount,
    strongSplitRowCount,
    continuousWideRowCount,
    shortRowCount,
    multiColumn: hasTwoColumnFlow && !hasWideSingleColumnFlow && !looksLikeSparseTableOrDiagram,
    numberedCalloutCount,
    isolatedNumberCount,
  };
}

/**
 * 把复杂 PDF 页的坐标文字拆成可重排、可复制的页眉、左右栏和页脚。
 *
 * 这里只保留文字及相对顺序；插图仍由服务端从 PDF 内嵌资源中提取，不把整页栅格化。
 *
 * @param {{ pageWidth: number, pageHeight: number, rows: Array<Record<string, unknown>> }} input 页面结构。
 * @returns {{ header: Array<Record<string, unknown>>, body: Array<Record<string, unknown>>, columns: { left: Array<Record<string, unknown>>, right: Array<Record<string, unknown>> }, footnotes: Array<Record<string, unknown>>, footer: Array<Record<string, unknown>> }} 结构化文字栏。
 */
export function createPdfStructuredTextColumns({ pageWidth, pageHeight, rows }) {
  const safePageWidth = Math.max(1, Number(pageWidth) || 1);
  const safePageHeight = Math.max(1, Number(pageHeight) || 1);
  const middleX = safePageWidth / 2;
  /**
   * body 保留整行文字，供“单栏正文 + 跨栏插图”按原始纵向位置重排。
   * columns 仍为真正的双栏文档保留左右阅读顺序。
   */
  const result = {
    header: [],
    body: [],
    columns: { left: [], right: [] },
    footnotes: [],
    footer: [],
  };

  function createLine(items) {
    const sortedItems = [...items].sort(
      (left, right) => Number(left.transform?.[4]) - Number(right.transform?.[4]),
    );
    const text = joinPdfTextItems(sortedItems);
    if (!text) return null;
    const styled = sortedItems.every(item => item.pdfStyle);
    const runs = styled ? sortedItems.map((item, index) => {
      const end = joinPdfTextItems(sortedItems.slice(0, index + 1)).length;
      return { start: end - String(item.str || "").replace(/\s+/g, " ").trim().length,
        end, bold: item.pdfStyle.bold, italic: item.pdfStyle.italic,
        monospace: item.pdfStyle.monospace, fontSize: Math.abs(Number(item.transform?.[0]) || 0) };
    }) : undefined;
    const clusterStarts = [];
    let previousRight = -Infinity;
    for (const item of sortedItems) {
      const itemX = Number(item.transform?.[4]) || 0;
      const itemWidth = Math.max(0, Number(item.width) || 0);
      const itemFontSize = Math.max(
        1,
        Math.abs(Number(item.transform?.[3]) || Number(item.height) || 0),
      );
      if (itemX > previousRight + Math.max(12, itemFontSize * 1.15)) {
        clusterStarts.push(Number(itemX.toFixed(2)));
      }
      previousRight = Math.max(previousRight, itemX + itemWidth);
    }
    return {
      text,
      x: Number((Number(sortedItems[0].transform?.[4]) || 0).toFixed(2)),
      y: Number((Number(sortedItems[0].transform?.[5]) || 0).toFixed(2)),
      fontSize: Number(Math.max(
        1,
        ...sortedItems.map((item) => Math.abs(Number(item.transform?.[3]) || Number(item.height) || 0)),
      ).toFixed(2)),
      ...(styled ? { runs, sourceStyle: true,
        // Standalone code-font evidence must dominate the line. Mixed CJK code
        // belongs to its source-drawn panel; inline paths must not classify prose.
        monospace: sortedItems.some(item => item.pdfStyle.monospace && /[A-Za-z0-9_{}\[\]#]/.test(item.str || ""))
          && sortedItems.filter(item => item.pdfStyle.monospace).reduce((sum,item)=>sum+String(item.str || "").replace(/\s/g, "").length,0)
            >= sortedItems.reduce((sum,item)=>sum+String(item.str || "").replace(/\s/g, "").length,0) * 0.85
          && sortedItems.every(item => item.pdfStyle.monospace
            || !/[\x21-\x7e]/.test(item.str || "")) } : {}),
      clusterCount: clusterStarts.length,
      clusterStarts,
    };
  }

  const safeRows = Array.isArray(rows) ? rows : [];
  const bodyFontSizes = safeRows
    .filter((row) => {
      const rowY = Number(row?.y);
      return Number.isFinite(rowY)
        && rowY >= safePageHeight * 0.2
        && rowY <= safePageHeight * 0.9;
    })
    .flatMap((row) => row.items || [])
    .map((item) => Math.abs(Number(item.transform?.[3]) || Number(item.height) || 0))
    .filter((fontSize) => Number.isFinite(fontSize) && fontSize >= 6 && fontSize <= 18)
    .sort((left, right) => left - right);
  const bodyFontSize = bodyFontSizes.length > 0
    ? bodyFontSizes[Math.floor(bodyFontSizes.length / 2)]
    : 10;
  /**
   * 脚注序号通常位于页底左侧，字号显著小于正文；其下一行才是脚注内容。
   * 只凭“页底小字”会误伤图注和表格，因此同时要求孤立序号、左边距、字号和
   * 紧邻的较小文字行四个信号成立。
   */
  const footnoteStarts = [];
  for (const [rowIndex, row] of safeRows.entries()) {
    const line = createLine(row.items || []);
    if (!line || !/^(?:\d{1,3}|[*†‡])$/.test(line.text)) continue;
    if (
      line.y < safePageHeight * 0.055
      || line.y > safePageHeight * 0.22
      || line.x > safePageWidth * 0.14
      || line.fontSize > bodyFontSize * 0.82
    ) continue;
    const nextLine = safeRows.slice(rowIndex + 1, rowIndex + 4)
      .map((candidate) => createLine(candidate.items || []))
      .find((candidate) => (
        candidate
        && line.y - candidate.y >= 0
        && line.y - candidate.y <= Math.max(10, bodyFontSize)
        && candidate.y > safePageHeight * 0.055
        && candidate.x <= safePageWidth * 0.18
        && candidate.fontSize <= bodyFontSize * 0.92
        && candidate.text.length >= 12
      ));
    if (nextLine) footnoteStarts.push({ marker: line.text, y: line.y });
  }
  const footnoteTop = footnoteStarts.length > 0
    ? Math.max(...footnoteStarts.map((footnote) => footnote.y))
    : null;
  const footnoteMarkers = new Set(footnoteStarts.map((footnote) => footnote.marker));

  for (const row of safeRows) {
    const rowY = Number(row.y) || 0;
    const rowItems = Array.isArray(row.items) ? row.items : [];
    if (
      rowY >= safePageHeight * 0.955
      || isPdfTextRunningHeaderRow({ row, pageWidth: safePageWidth, pageHeight: safePageHeight })
    ) {
      const line = createLine(rowItems);
      if (line) result.header.push(line);
      continue;
    }
    if (rowY <= safePageHeight * 0.055) {
      const line = createLine(rowItems);
      if (line) result.footer.push(line);
      continue;
    }
    if (
      Number.isFinite(footnoteTop)
      && rowY <= footnoteTop + 1
      && rowY > safePageHeight * 0.055
    ) {
      const line = createLine(rowItems);
      if (line) result.footnotes.push(line);
      continue;
    }
    /**
     * PDF 常把正文中的上标引用号拆成独立坐标字形。页底存在同号脚注时，
     * 从正文流中删除该漂浮字形，避免出现“领域2 Sutton”一类串行错误。
     */
    const bodyRowItems = rowItems.filter((item) => {
      const itemText = String(item.str || "").trim();
      const itemX = Number(item.transform?.[4]) || 0;
      const itemFontSize = Math.abs(Number(item.transform?.[3]) || Number(item.height) || 0);
      return !(
        footnoteMarkers.has(itemText)
        && itemX > safePageWidth * 0.14
        && itemFontSize <= bodyFontSize * 0.82
      );
    });
    const bodyLine = createLine(bodyRowItems);
    if (bodyLine) result.body.push(bodyLine);
    const leftItems = bodyRowItems.filter((item) => {
      const x = Number(item.transform?.[4]) || 0;
      return x + (Number(item.width) || 0) / 2 < middleX;
    }).filter((item) => {
      const itemText = String(item.str || "").trim();
      const itemX = Number(item.transform?.[4]) || 0;
      /** 删除爆炸图引线旁的孤立数字，但保留右侧“10. 阀体”一类清单文字项。 */
      return !(
        /^\d{1,2}$/.test(itemText)
        && itemX < safePageWidth * 0.24
        && rowY > safePageHeight * 0.65
      );
    });
    const rightItems = bodyRowItems.filter((item) => {
      const x = Number(item.transform?.[4]) || 0;
      return x + (Number(item.width) || 0) / 2 >= middleX;
    });
    for (const [columnName, items] of [["left", leftItems], ["right", rightItems]]) {
      const line = createLine(items);
      if (!line) continue;
      result.columns[columnName].push(line);
    }
  }
  return result;
}

/**
 * 识别带“表 3-8”一类题注的 PDF 表格，并计算只包含表格的裁剪区域。
 *
 * @param {object} pageData PDF.js 单页对象。
 * @param {Array<Record<string, unknown>>} items PDF.js 文字项。
 * @returns {Array<Record<string, unknown>>} 本页可安全裁剪的表格区域。
 */
function detectPdfTableRegions(pageData, items) {
  const viewport = pageData.getViewport(1);
  const rows = groupPdfTextRows(items);
  const regions = [];
  for (let captionIndex = 0; captionIndex < rows.length; captionIndex += 1) {
    const captionRow = rows[captionIndex];
    if (!/^(?:表|table)\s*\d+\s*[-－—.]\s*\d+/i.test(captionRow.text)) continue;
    let endIndex = Math.min(rows.length - 1, captionIndex + 28);
    for (let index = captionIndex + 4; index < endIndex; index += 1) {
      const gap = rows[index].y - rows[index + 1].y;
      if (gap >= 22) {
        endIndex = index;
        break;
      }
    }
    const tableRows = rows.slice(captionIndex, endIndex + 1);
    const hasColumnHeader = tableRows.slice(1, 9).some((row) => {
      let clusterCount = 0;
      let previousRight = -Infinity;
      for (const item of row.items) {
        const x = Number(item.transform?.[4]);
        const width = Math.max(0, Number(item.width) || 0);
        if (x > previousRight + 14) clusterCount += 1;
        previousRight = Math.max(previousRight, x + width);
      }
      return clusterCount >= 2;
    });
    if (tableRows.length < 5 || !hasColumnHeader) continue;
    const tableItems = tableRows.flatMap((row) => row.items);
    const left = Math.max(0, Math.min(...tableItems.map((item) => Number(item.transform?.[4]))) - 10);
    const right = Math.min(
      viewport.width,
      Math.max(...tableItems.map((item) => Number(item.transform?.[4]) + (Number(item.width) || 0))) + 10,
    );
    const topUserCoordinate = Math.min(
      viewport.height,
      Math.max(...tableItems.map((item) => Number(item.transform?.[5]) + (Number(item.height) || 0))) + 10,
    );
    const bottomUserCoordinate = Math.max(
      0,
      Math.min(...tableItems.map((item) => Number(item.transform?.[5]))) - 18,
    );
    if (right - left < 180 || topUserCoordinate - bottomUserCoordinate < 55) continue;
    regions.push({
      tableIndex: regions.length,
      caption: captionRow.text,
      x: Number(left.toFixed(2)),
      y: Number((viewport.height - topUserCoordinate).toFixed(2)),
      width: Number((right - left).toFixed(2)),
      height: Number((topUserCoordinate - bottomUserCoordinate).toFixed(2)),
      pageWidth: Number(viewport.width.toFixed(2)),
      pageHeight: Number(viewport.height.toFixed(2)),
      sourceTop: bottomUserCoordinate,
      sourceBottom: topUserCoordinate,
    });
  }
  return regions;
}

/**
 * 生成单页阅读正文，并用安全标记替换已识别的复杂表格文字碎片。
 *
 * @param {object} pageData PDF.js 单页对象。
 * @param {number} pageNumber 从 1 开始的物理页码。
 * @returns {Promise<{ text: string, tables: Array<Record<string, unknown>>, layout: Record<string, unknown> }>} 单页正文、表格和版面元数据。
 */
async function renderPdfPageReadingData(pageData, pageNumber) {
  const textContent = await pageData.getTextContent({
    normalizeWhitespace: false,
    disableCombineTextItems: false,
  });
  const tables = detectPdfTableRegions(pageData, textContent.items);
  for (const item of textContent.items) {
    const style = textContent.styles[item.fontName] || {};
    item.pdfStyle = {
      bold: Boolean(item.sourceBold) || /bold|black|heavy|demi|semibold/i.test(style.sourceFontName || ""),
      italic: /italic|oblique/i.test(style.sourceFontName || ""),
      monospace: Boolean(style.monospace) || /mono|courier|consolas|typewriter/i.test(style.sourceFontName || ""),
    };
  }
  const viewport = pageData.getViewport(1);
  const textRows = groupPdfTextRows(textContent.items);
  const insertedTables = new Set();
  const outputLines = [];
  for (const row of textRows) {
    if (
      isPdfRunningMarginRow(row.y, viewport.height)
      || isPdfTextRunningHeaderRow({
        row,
        pageWidth: viewport.width,
        pageHeight: viewport.height,
      })
    ) continue;
    const rowItems = [];
    for (const item of row.items || []) {
      const itemX = Number(item.transform?.[4]);
      const itemY = Number(item.transform?.[5]);
      const itemCenterX = itemX + (Number(item.width) || 0) / 2;
      const table = tables.find((candidate) => (
        itemY >= candidate.sourceTop
        && itemY <= candidate.sourceBottom
        && itemCenterX >= candidate.x
        && itemCenterX <= candidate.x + candidate.width
      ));
      if (table) {
        if (!insertedTables.has(table.tableIndex)) {
          outputLines.push(`[[ZHIXU_PDF_TABLE:${pageNumber}:${table.tableIndex}]]`);
          insertedTables.add(table.tableIndex);
        }
        continue;
      }
      rowItems.push(item);
    }
    const rowText = joinPdfTextItems(rowItems);
    if (rowText) outputLines.push(rowText);
  }
  const text = outputLines.join("\n");
  const layout = detectPdfPageLayoutComplexity({
    pageWidth: viewport.width,
    pageHeight: viewport.height,
    rows: textRows,
    pageText: text,
  });
  layout.tableRegions = tables.map(({sourceTop, sourceBottom, ...region}) => ({...region, kind: "table", column: "both"}));
  layout.mathRegions = detectPdfMathRegions(textContent.items, viewport.width, viewport.height);
  layout.structuredText = createPdfStructuredTextColumns({
    pageWidth: viewport.width,
    pageHeight: viewport.height,
    rows: textRows,
  });
  try {
    const operators=await pageData.getOperatorList();
    layout.sourceRegions=inspectPdfSourceRegions(operators,pdfJs.OPS,viewport.width,viewport.height);
    layout.sourceBlocks=assignPdfSourceBlocks(layout.structuredText.body,layout.sourceRegions,viewport.height);
  } catch (error) {
    // Extraction can continue without source boxes, but expose degraded evidence.
    layout.sourceLayoutWarning=String(error?.message || error);
  }
  return {
    text,
    tables: tables.map(({ sourceTop, sourceBottom, ...table }) => table),
    layout,
  };
}

/**
 * 为 PDF 阅读页生成带物理页码标记的正文。
 *
 * 标记只用于当前阅读响应，不写入搜索索引和摘要。
 *
 * @param {Buffer} buffer PDF 文件二进制内容。
 * @returns {Promise<string>} 含页码标记的完整正文。
 */
export async function extractPdfTextWithPageMarkers(buffer) {
  const readingStructure = await extractPdfReadingStructure(buffer);
  return readingStructure.markedText;
}

/**
 * 读取 PDF 内嵌书签并解析到真实物理页码。
 *
 * @param {Buffer} buffer PDF 文件二进制内容。
 * @returns {Promise<Array<{ title: string, level: number, pageNumber: number }>>} 展平后的原生书签。
 */
async function extractPdfOutline(buffer) {
  /** pdfDocument 是只用于读取目录目的地的轻量 PDF.js 文档。 */
  const pdfDocument = await pdfJs.getDocument(buffer);
  try {
    /** outline 是 PDF 作者写入文件的原生层级书签。 */
    const outline = await pdfDocument.getOutline() || [];
    const flattenedOutline = [];
    /** appendItems 保留原始书签顺序和层级。 */
    async function appendItems(items, level) {
      for (const item of items || []) {
        const title = String(item.title || "").replace(/\s+/g, " ").trim();
        let destination = item.dest;
        if (typeof destination === "string") {
          destination = await pdfDocument.getDestination(destination);
        }
        let pageNumber = 0;
        if (Array.isArray(destination) && destination[0] != null) {
          pageNumber = Number.isInteger(destination[0])
            ? destination[0] + 1
            : await pdfDocument.getPageIndex(destination[0]) + 1;
        }
        if (title && Number.isInteger(pageNumber) && pageNumber > 0) {
          flattenedOutline.push({ title, level, pageNumber });
        }
        if (item.items?.length) await appendItems(item.items, level + 1);
      }
    }
    await appendItems(outline, 0);
    return flattenedOutline;
  } finally {
    await pdfDocument.destroy();
  }
}

/**
 * 为 PDF 阅读页同时生成逐页正文、真实页码标记和复杂表格裁剪信息。
 *
 * @param {Buffer} buffer PDF 文件二进制内容。
 * @returns {Promise<{ markedText: string, tablesByPage: Record<string, Array<Record<string, unknown>>>, pageLayouts: Record<string, Record<string, unknown>>, outline: Array<{ title: string, level: number, pageNumber: number }> }>} 阅读结构。
 */
export async function extractPdfReadingStructure(buffer) {
  let pageNumber = 0;
  const tablesByPage = {};
  const pageLayouts = {};
  /** outlinePromise 与逐页正文提取并行读取原生书签，失败时仍可回退到正文标题识别。 */
  const outlinePromise = extractPdfOutline(buffer).catch(() => []);
  const result = await pdfParse(buffer, {
    pagerender: async (pageData) => {
      pageNumber += 1;
      const pageDataResult = await renderPdfPageReadingData(pageData, pageNumber);
      if (pageDataResult.tables.length > 0) tablesByPage[pageNumber] = pageDataResult.tables;
      pageLayouts[pageNumber] = pageDataResult.layout;
      return `[[ZHIXU_PDF_PAGE:${pageNumber}]]\n${pageDataResult.text}`;
    },
  });
  return {
    markedText: normalizeExtractedText(result.text),
    tablesByPage,
    pageLayouts,
    outline: await outlinePromise,
  };
}

/**
 * 从 PowerPoint 压缩包中的幻灯片 XML 提取文字。
 *
 * @param {Buffer} buffer PPTX 文件二进制内容。
 * @returns {Promise<string>} 按幻灯片顺序组合的正文。
 */
async function extractPowerPointText(buffer) {
  /** archive 是 PPTX 对应的 ZIP 文档结构。 */
  const archive = await JSZip.loadAsync(buffer);
  /** slidePaths 是按数字顺序排列的幻灯片 XML 路径。 */
  const slidePaths = Object.keys(archive.files)
    .filter((name) => /^ppt\/slides\/slide\d+\.xml$/.test(name))
    .sort((left, right) => {
      /** leftNumber 是左侧幻灯片序号。 */
      const leftNumber = Number.parseInt(left.match(/\d+/)?.[0] ?? "0", 10);
      /** rightNumber 是右侧幻灯片序号。 */
      const rightNumber = Number.parseInt(right.match(/\d+/)?.[0] ?? "0", 10);
      return leftNumber - rightNumber;
    });
  /** slides 是所有幻灯片的纯文本列表。 */
  const slides = [];
  for (const [index, slidePath] of slidePaths.entries()) {
    /** slideXml 是单页幻灯片 XML。 */
    const slideXml = await archive.file(slidePath)?.async("text");
    if (!slideXml) continue;
    /** textRuns 是该幻灯片所有文本节点。 */
    const textRuns = [...slideXml.matchAll(/<a:t>([\s\S]*?)<\/a:t>/g)].map(
      (match) => stripMarkup(match[1]),
    );
    slides.push(`第 ${index + 1} 页\n${textRuns.join(" ")}`);
  }
  return slides.join("\n\n");
}

/**
 * 从 Office XML 节点中提取全部文本节点。
 *
 * @param {string} xml XML 文本。
 * @returns {string[]} 已解码的文本节点。
 */
function extractXmlTextNodes(xml) {
  return [...xml.matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)].map((match) =>
    stripMarkup(match[1]),
  );
}

/**
 * 从 XLSX 压缩包提取共享字符串与单元格值。
 *
 * @param {Buffer} buffer XLSX 文件二进制内容。
 * @returns {Promise<string>} 按工作表组合的文本。
 */
async function extractSpreadsheetText(buffer) {
  /** archive 是 XLSX 对应的 ZIP 文档结构。 */
  const archive = await JSZip.loadAsync(buffer);
  /** sharedStringsXml 是可选的共享字符串 XML。 */
  const sharedStringsXml = await archive
    .file("xl/sharedStrings.xml")
    ?.async("text");
  /** sharedStrings 是按索引排列的共享字符串。 */
  const sharedStrings = sharedStringsXml
    ? [...sharedStringsXml.matchAll(/<si>([\s\S]*?)<\/si>/g)].map((match) =>
        extractXmlTextNodes(match[1]).join(""),
      )
    : [];
  /** worksheetPaths 是按名称排列的工作表 XML 路径。 */
  const worksheetPaths = Object.keys(archive.files)
    .filter((name) => /^xl\/worksheets\/sheet\d+\.xml$/.test(name))
    .sort((left, right) => left.localeCompare(right, "zh-CN", { numeric: true }));
  /** worksheets 是所有工作表的纯文本。 */
  const worksheets = [];
  for (const [index, worksheetPath] of worksheetPaths.entries()) {
    /** worksheetXml 是当前工作表的 XML 内容。 */
    const worksheetXml = await archive.file(worksheetPath)?.async("text");
    if (!worksheetXml) continue;
    /** rows 是当前工作表的行文本。 */
    const rows = [...worksheetXml.matchAll(/<row(?:\s[^>]*)?>([\s\S]*?)<\/row>/g)].map(
      (rowMatch) => {
        /** cells 是当前行的单元格文本。 */
        const cells = [...rowMatch[1].matchAll(/<c([^>]*)>([\s\S]*?)<\/c>/g)].map(
          (cellMatch) => {
            /** attributes 是单元格 XML 属性。 */
            const attributes = cellMatch[1];
            /** body 是单元格 XML 正文。 */
            const body = cellMatch[2];
            /** value 是单元格底层值。 */
            const value = body.match(/<v>([\s\S]*?)<\/v>/)?.[1] ?? "";
            if (/\bt="s"/.test(attributes)) {
              /** sharedIndex 是共享字符串表索引。 */
              const sharedIndex = Number.parseInt(value, 10);
              return sharedStrings[sharedIndex] ?? "";
            }
            if (/\bt="inlineStr"/.test(attributes)) {
              return extractXmlTextNodes(body).join("");
            }
            return stripMarkup(value);
          },
        );
        return cells.join("\t");
      },
    );
    worksheets.push(`工作表 ${index + 1}\n${rows.join("\n")}`);
  }
  return worksheets.join("\n\n");
}

/**
 * 根据扩展名提取文档正文。
 *
 * @param {{ buffer: Buffer, originalName: string, mimeType: string }} input 文件信息。
 * @returns {Promise<{ text: string, status: string }>} 提取结果。
 */
export async function extractDocumentText(input) {
  /** extension 是统一为小写的文件扩展名。 */
  const extension = path.extname(input.originalName).toLowerCase();
  try {
    if (textExtensions.has(extension)) {
      return {
        text: normalizeExtractedText(input.buffer.toString("utf8")),
        status: "complete",
      };
    }
    if (extension === ".html" || extension === ".htm") {
      return {
        text: normalizeExtractedText(stripMarkup(input.buffer.toString("utf8"))),
        status: "complete",
      };
    }
    if (extension === ".pdf") {
      /** result 是 pdf-parse 返回的文本与页数信息。 */
      const result = await pdfParse(input.buffer);
      return {
        text: normalizeExtractedText(result.text),
        status: result.text.trim() ? "complete" : "empty",
      };
    }
    if (extension === ".docx") {
      /** result 是 mammoth 返回的 Word 纯文本。 */
      const result = await mammoth.extractRawText({ buffer: input.buffer });
      return {
        text: normalizeExtractedText(result.value),
        status: result.value.trim() ? "complete" : "empty",
      };
    }
    if (extension === ".xlsx") {
      /** spreadsheetText 是工作簿所有单元格的组合文本。 */
      const spreadsheetText = await extractSpreadsheetText(input.buffer);
      return {
        text: normalizeExtractedText(spreadsheetText),
        status: spreadsheetText.trim() ? "complete" : "empty",
      };
    }
    if (extension === ".pptx") {
      /** presentationText 是所有幻灯片文本。 */
      const presentationText = await extractPowerPointText(input.buffer);
      return {
        text: normalizeExtractedText(presentationText),
        status: presentationText.trim() ? "complete" : "empty",
      };
    }
    return { text: "", status: "unsupported" };
  } catch (error) {
    /** errorName 是适合记录在状态中的安全错误名称。 */
    const errorName =
      error instanceof Error ? error.name.toLowerCase() : "unknown";
    return { text: "", status: `failed:${errorName}` };
  }
}

/**
 * 将 Word 文档转换为保留标题、段落、列表、表格和图片结构的 HTML。
 *
 * 返回内容仍会在浏览器端经过标签白名单重建，避免直接注入原始 HTML。
 *
 * @param {Buffer} buffer DOCX 文件二进制内容。
 * @returns {Promise<string>} Mammoth 转换后的结构化 HTML。
 */
export async function extractWordHtml(buffer) {
  /** result 是 Mammoth 根据 Word 原始语义结构生成的 HTML。 */
  const result = await mammoth.convertToHtml({ buffer });
  return result.value;
}

/**
 * 从文档正文生成简短摘要。
 *
 * @param {string} text 已提取正文。
 * @param {string} fallbackName 无正文时使用的文件名。
 * @returns {string} 不超过 220 字符的简介。
 */
export function createDocumentSummary(text, fallbackName) {
  /** normalizedText 是合并连续空白后的单行正文。 */
  const normalizedText = text.replace(/\s+/g, " ").trim();
  if (!normalizedText) return `已保存原始文件：${fallbackName}`;
  return `${normalizedText.slice(0, 220)}${normalizedText.length > 220 ? "…" : ""}`;
}
