/**
 * PDF 阅读页的图区识别。
 *
 * 这里只处理坐标和文本特征，不读取文件或修改数据，便于用真实页面特征做回归测试。
 */
import {
  parsePdfFigureCaption,
  parseReadableNumberedHeading,
} from "../public/reading-semantics.js";

/**
 * 识别图表上方已回到正文段落的第一行。
 *
 * 正文通常从页面左边距附近开始，字号与题注相当，且文本足够长。
 * 图内标签多为居中/缩进短行，不应提前终止裁剪区。
 */
function looksLikeBodyLine(line, pageWidth, captionFontSize) {
  const text = String(line?.text || "").replace(/\s+/g, " ").trim();
  const x = Number(line?.x);
  const fontSize = Number(line?.fontSize);
  const clusterCount = Math.max(1, Number(line?.clusterCount) || 1);
  if (!text || !Number.isFinite(x) || !Number.isFinite(fontSize)) return false;
  // A compact mathematical header inside a drawn diagram panel is part of
  // the figure, even when its Latin glyphs use the surrounding body font size.
  if (line.sourceBlock && /[Σ∑]/.test(text) && /=/.test(text) && !/[。！？]/.test(text)) return false;
  return x <= pageWidth * 0.17
    /**
     * 图内分组标题常与正文一样靠左，也可能超过 18 个字，但字号通常明显小于
     * 题注/正文。阈值过低会把这类标签误当成图前正文，最终只裁到图的下半截。
     */
    && fontSize >= Math.max(8.8, captionFontSize * 0.9)
    && [...text].length >= 18
    /**
     * 同一视觉行存在多个彼此分离的文字簇时，通常是流程图节点、卡片标题或
     * 对照图的多列标签。它们即使字号和左边距接近正文，也不能作为裁图顶边。
     */
    && clusterCount === 1
    /** 流程图中的“第一层/第二层”等长分区标题仍是图内标签。 */
    && !/^第(?:[一二三四五六七八九十]+|\d+)层[：:]/.test(text)
    && !/(?:[✓✔√✗×△○●]\s*){2,}/.test(text)
    && !parsePdfFigureCaption(text);
}

/**
 * 根据 PDF 文字坐标生成可安全裁剪的局部图区。
 *
 * 单栏页的图默认按跨栏处理；双栏页只在图例同时覆盖两栏时扩展。
 * 这避免把整页居中架构图错剪成左半幅，也不会把图上方的正文一起裁入。
 *
 * @param {Record<string, unknown>} layout PDF.js 页级版面特征。
 * @returns {Array<Record<string, unknown>>} 从页面左上角计算的裁剪区。
 */
export function createPdfFigureRegions(layout) {
  const pageWidth = Number(layout?.pageWidth) || 0;
  const pageHeight = Number(layout?.pageHeight) || 0;
  if (pageWidth < 100 || pageHeight < 100) return [];
  const isMultiColumn = Boolean(layout?.multiColumn);
  const bodyLines = Array.isArray(layout?.structuredText?.body)
    ? layout.structuredText.body
    : [];
  const headerLines = Array.isArray(layout?.structuredText?.header)
    ? layout.structuredText.header
    : [];
  const columnEntries = ["left", "right"].map((column) => ({
    column,
    lines: Array.isArray(layout?.structuredText?.columns?.[column])
      ? layout.structuredText.columns[column]
      : [],
  }));
  const captionGroups = isMultiColumn
    ? columnEntries
    : [{ column: "both", lines: bodyLines }];
  const regions = [];

  for (const { column: columnName, lines } of captionGroups) {
    const captions = lines
      .filter((line) => parsePdfFigureCaption(String(line?.text || "").trim()))
      .sort((left, right) => Number(right.y) - Number(left.y));
    captions.forEach((caption, captionIndex) => {
      const previousCaption = captions[captionIndex - 1];
      const pageTopUserCoordinate = captionIndex === 0
        ? pageHeight * 0.948
        : Number(previousCaption.y) - Math.max(18, Number(previousCaption.fontSize) * 2.6);
      /**
       * 运行页眉虽已从 HTML 正文移出，但仍真实存在于 PDF 页面上。
       * 图区顶边必须落在页眉下方，否则按坐标裁图时仍会把页眉和分隔线截进去。
       */
      const headerBoundary = headerLines
        .filter((line) => Number(line?.y) > Number(caption.y))
        .map((line) => (
          Number(line.y) - Math.max(16, (Number(line.fontSize) || 9) * 1.8)
        ))
        .filter(Number.isFinite)
        .reduce((boundary, candidate) => Math.min(boundary, candidate), pageTopUserCoordinate);
      const defaultTopUserCoordinate = Math.min(pageTopUserCoordinate, headerBoundary);
      /**
       * 题注之后只保留一行字高的安全边距。旧值 2.2 倍字高会越过题注后的
       * 第一行正文；重排层因此把完整正文行当作图内标签过滤掉。
       */
      const bottomUserCoordinate = Number(caption.y)
        - Math.max(8, Number(caption.fontSize) * 1.05);
      const candidateLines = isMultiColumn
        ? columnEntries.flatMap(({ column, lines: candidateLines }) => (
          candidateLines.map((line) => ({ ...line, column }))
        ))
        : bodyLines.map((line) => ({ ...line, column: "both" }));
      const nearbyLines = candidateLines
        .filter((line) => (
          Number(line.y) > Number(caption.y) + 8
          && Number(line.y) < defaultTopUserCoordinate
        ))
        .sort((left, right) => Number(left.y) - Number(right.y));
      const numericLabels = nearbyLines.filter((line) => (
        /^(?:\d{1,2}(?:\s+|$)){1,12}$/.test(String(line.text || "").trim())
      ));
      const labelColumns = new Set(numericLabels.map((line) => line.column));
      /** 单栏页的图必须使用整行；真双栏页仍依据两侧图例判断。 */
      const spansBothColumns = !isMultiColumn || labelColumns.size > 1;
      const relevantLines = spansBothColumns
        ? nearbyLines
        : nearbyLines.filter((line) => line.column === columnName);
      const nearestBodyLine = relevantLines.find((line) => (
        looksLikeBodyLine(line, pageWidth, Number(caption.fontSize) || 9)
      ));
      const topUserCoordinate = Math.min(
        defaultTopUserCoordinate,
        nearestBodyLine
          ? Number(nearestBodyLine.y)
            - Math.max(16, Number(nearestBodyLine.fontSize) * 1.8)
          : defaultTopUserCoordinate,
      );
      const x = spansBothColumns
        ? pageWidth * 0.065
        : (columnName === "left" ? pageWidth * 0.065 : pageWidth * 0.5);
      const width = pageWidth * (spansBothColumns ? 0.87 : 0.435);
      const height = topUserCoordinate - bottomUserCoordinate;
      if (height < 45) return;
      regions.push({
        regionIndex: regions.length,
        column: spansBothColumns ? "both" : columnName,
        caption: String(caption.text || "").replace(/\s+/g, " ").trim(),
        x: Number(x.toFixed(2)),
        y: Number((pageHeight - topUserCoordinate).toFixed(2)),
        width: Number(width.toFixed(2)),
        height: Number(height.toFixed(2)),
      });
    });
  }
  return regions;
}

/**
 * 识别没有“表 x-x”题注、但明显依赖二维对齐关系的表格或并排代码面板。
 *
 * 这类版面若扁平化，列内容会按同一文本行首尾拼接，产生无法阅读的伪正文。
 * 只有连续多行都出现相互分离的文字簇时才保留局部原版裁图；普通段落、标题和
 * 零散的两列标签不会触发。
 *
 * @param {Record<string, unknown>} layout PDF.js 页级版面特征。
 * @param {Array<Record<string, unknown>>} occupiedRegions 已识别的图框。
 * @returns {Array<Record<string, unknown>>} 从页面左上角计算的局部视觉区域。
 */
export function createPdfUncaptionedGridRegions(layout, occupiedRegions = []) {
  const pageWidth = Number(layout?.pageWidth) || 0;
  const pageHeight = Number(layout?.pageHeight) || 0;
  if (pageWidth < 100 || pageHeight < 100 || layout?.multiColumn) return [];
  const lines = [...(layout?.structuredText?.body || [])]
    .filter((line) => Number.isFinite(Number(line?.y)))
    .sort((left, right) => Number(right.y) - Number(left.y));
  const groups = [];
  let activeGroup = null;

  function finishGroup() {
    if (!activeGroup) return;
    const multiClusterLines = activeGroup.lines.filter(
      (line) => Number(line?.clusterCount) >= 2,
    );
    const topLine = activeGroup.lines[0];
    const bottomLine = activeGroup.lines.at(-1);
    const verticalSpan = Number(topLine.y) - Number(bottomLine.y);
    const ruledTable = (layout.sourceRegions?.rules || []).filter(rule =>
      rule.baseline >= Number(bottomLine.y) - 12 && rule.baseline <= Number(topLine.y) + 30
    ).length >= 2;
    if (
      (activeGroup.lines.length >= 5 && multiClusterLines.length >= 4 && verticalSpan >= 45
       || ruledTable && activeGroup.lines.length >= 3 && multiClusterLines.length >= 3 && verticalSpan >= 28)
    ) {
      groups.push(activeGroup.lines);
    }
    activeGroup = null;
  }

  for (const line of lines) {
    const text = String(line?.text || "").replace(/\s+/g, " ").trim();
    const clusterCount = Number(line?.clusterCount) || 0;
    const isStructuralHeading = Boolean(
      parseReadableNumberedHeading(text) || parsePdfFigureCaption(text),
    );
    const isMultiClusterLine = clusterCount >= 2 && !isStructuralHeading;
    const previousLine = activeGroup?.lines.at(-1);
    const verticalGap = previousLine
      ? Number(previousLine.y) - Number(line.y)
      : Infinity;
    const isIndentedContinuation = Boolean(
      previousLine
      && clusterCount === 1
      && Number(line.x) >= pageWidth * 0.19
      && [...text].length <= 54
    );
    if (isMultiClusterLine) {
      if (!activeGroup || verticalGap > 36) {
        finishGroup();
        activeGroup = { lines: [line], continuationCount: 0 };
      } else {
        activeGroup.lines.push(line);
        activeGroup.continuationCount = 0;
      }
      continue;
    }
    if (
      activeGroup
      && verticalGap <= 25
      && isIndentedContinuation
      && activeGroup.continuationCount < 2
    ) {
      activeGroup.lines.push(line);
      activeGroup.continuationCount += 1;
      continue;
    }
    finishGroup();
  }
  finishGroup();

  return groups.flatMap((group) => {
    const topLine = group[0];
    const bottomLine = group.at(-1);
    const topUserCoordinate = Math.min(
      pageHeight * 0.94,
      Number(topLine.y) + Math.max(12, Number(topLine.fontSize) * 1.8),
    );
    const bottomUserCoordinate = Math.max(
      pageHeight * 0.06,
      Number(bottomLine.y) - Math.max(14, Number(bottomLine.fontSize) * 1.8),
    );
    const region = {
      regionIndex: 0,
      column: "both",
      kind: "layout-grid",
      caption: "",
      x: Number((pageWidth * 0.065).toFixed(2)),
      y: Number((pageHeight - topUserCoordinate).toFixed(2)),
      width: Number((pageWidth * 0.87).toFixed(2)),
      height: Number((topUserCoordinate - bottomUserCoordinate).toFixed(2)),
    };
    if (region.height < 55) return [];
    const overlapsExistingRegion = (Array.isArray(occupiedRegions) ? occupiedRegions : []).some(
      (occupied) => {
        const overlapTop = Math.max(region.y, Number(occupied?.y) || 0);
        const overlapBottom = Math.min(
          region.y + region.height,
          (Number(occupied?.y) || 0) + (Number(occupied?.height) || 0),
        );
        const overlapHeight = Math.max(0, overlapBottom - overlapTop);
        return overlapHeight >= Math.min(region.height, Number(occupied?.height) || 0) * 0.25;
      },
    );
    return overlapsExistingRegion ? [] : [region];
  });
}
