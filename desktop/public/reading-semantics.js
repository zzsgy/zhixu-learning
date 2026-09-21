/**
 * 判断文本块是否具有真正的数据清单结构。
 *
 * 英文字母本身不是数据特征；普通英文论文段落不能仅因拉丁字母占比高而被套用数据卡片。
 * 只有同时出现多组数值，并具有百分比、字段分隔、单位或很高的数字密度时才成立。
 *
 * @param {string} value 待判断文本。
 * @returns {boolean} 是否为高密度数据块。
 */
export function isDenseDataBlock(value) {
  const text = String(value || "").replace(/\s+/g, " ").trim();
  if (text.length < 90) return false;
  const numericTokens = text.match(/[-+]?\d+(?:[.,]\d+)?%?/g) || [];
  if (numericTokens.length < 6) return false;
  const numericCharacters = (text.match(/[\d%+−-]/g) || []).length;
  const numericRatio = numericCharacters / text.length;
  const percentCount = (text.match(/\d(?:[.,]\d+)?%/g) || []).length;
  const fieldSeparatorCount = (text.match(/[：:；;|｜]/g) || []).length;
  const unitCount = (text.match(/\b(?:ms|s|MB|GB|TB|Hz|kHz|MHz|GHz|req\/s|tokens?\/s)\b/gi) || []).length;
  return numericRatio >= 0.18
    || percentCount >= 2
    || fieldSeparatorCount >= 3
    || unitCount >= 3;
}

/**
 * 清理长文档阅读页的行级提取噪声。
 *
 * PDF 常把项目符号和正文拆成相邻两行；这里仅合并孤立项目符号与紧随其后的
 * 非结构行，不吞并普通段落，也不改写页码、表格等知序内部标记。
 *
 * @param {string} value 提取后的文档正文。
 * @returns {string[]} 保留自然空行的规范行。
 */
export function normalizeReadableLines(value) {
  const sourceLines = String(value || "")
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .map((line) => line.replace(/[ \t]+/g, " ").trim());
  const normalizedLines = [];
  for (let index = 0; index < sourceLines.length; index += 1) {
    const line = sourceLines[index];
    const isolatedBullet = line.match(/^([•●▪◦])$/);
    const nextLine = sourceLines[index + 1] || "";
    if (
      isolatedBullet
      && nextLine
      && !/^\[\[ZHIXU_[A-Z_]+:/.test(nextLine)
    ) {
      normalizedLines.push(`${isolatedBullet[1]} ${nextLine}`);
      index += 1;
      continue;
    }
    normalizedLines.push(line.replace(/^([•●▪◦])(?=\S)/, "$1 "));
  }
  return normalizedLines;
}

/**
 * 连接由 PDF 强制换行拆开的自然语言正文。
 *
 * 英文标点后的新文字项需要补空格，而行尾连字符应原样连到下一行。
 * 中文行连接不主动插入空格。
 *
 * @param {string[]} lines 同一自然段的行。
 * @returns {string} 规范后的自然段。
 */
export function joinReadableTextLines(lines) {
  return (Array.isArray(lines) ? lines : []).reduce((combinedText, currentValue) => {
    const currentLine = String(currentValue || "").trim();
    if (!currentLine) return combinedText;
    if (!combinedText) return currentLine;
    const previousEndsWithHyphen = /[-‐‑‒–]$/.test(combinedText);
    const needsLatinSpace = !previousEndsWithHyphen
      && /[A-Za-z0-9,.;:!?%)\]]$/.test(combinedText)
      && /^[A-Za-z0-9([]/.test(currentLine);
    return `${combinedText}${needsLatinSpace ? " " : ""}${currentLine}`;
  }, "").trim();
}

/**
 * 用互斥优先级确定一个正文块的展示类型。
 *
 * @param {string} value 正文块。
 * @param {{ heading?: boolean }} options 已由上下文确认的标题信号。
 * @returns {"list" | "heading" | "data" | "paragraph"} 唯一展示类型。
 */
export function classifyReadableBlock(value, options = {}) {
  const text = String(value || "").trim();
  if (/^[•●▪◦]\s*\S/.test(text)) return "list";
  if (options.heading) return "heading";
  if (isDenseDataBlock(text)) return "data";
  return "paragraph";
}

/** 将 PDF 提取标题和目录标题规范成可比较的键。 */
export function normalizeReadableHeadingKey(value) {
  return String(value || "")
    .normalize("NFKC")
    .replace(/\s*[（(]\d+\s*\/\s*\d+[）)]\s*$/, "")
    .replace(/\s+/g, "")
    .replace(/[：:]/g, ":")
    .trim();
}

/** 判断页首短行是否就是当前章节的权威目录标题。 */
export function matchesReadableChapterHeading(line, chapterTitle) {
  const lineKey = normalizeReadableHeadingKey(line);
  const chapterKey = normalizeReadableHeadingKey(chapterTitle);
  return Boolean(lineKey && chapterKey && lineKey === chapterKey);
}

/**
 * 用 PDF 原始字号判断坐标重建页中的短段是否是真正小标题。
 *
 * 单凭“短且无句号”会把跨页续句、图前半句误排成标题；字号必须相对
 * 本页正文显著增大，且候选不能是完整句子。
 *
 * @param {{ text?: string, lines?: Array<{ fontSize?: number }> }} paragraph 坐标段落。
 * @param {number} bodyFontSize 本页正文的中位字号。
 * @returns {boolean} 是否应显示为结构化小标题。
 */
export function isStructuredPdfHeading(paragraph, bodyFontSize) {
  const text = String(paragraph?.text || "").replace(/\s+/g, " ").trim();
  const lines = Array.isArray(paragraph?.lines) ? paragraph.lines : [];
  const fontSizes = lines
    .map((line) => Number(line?.fontSize))
    .filter((fontSize) => Number.isFinite(fontSize) && fontSize > 0);
  const maximumFontSize = fontSizes.length > 0 ? Math.max(...fontSizes) : 0;
  const baselineFontSize = Number(bodyFontSize) || 0;
  if (!text || text.length > 100 || lines.length > 2) return false;
  if (/[。！？；.!?;]$/.test(text)) return false;
  if (baselineFontSize <= 0 || maximumFontSize <= 0) return false;
  return maximumFontSize >= Math.max(baselineFontSize + 1.4, baselineFontSize * 1.16);
}

/**
 * 只把真正的“术语：解释”拆成定义强调，排除句中承接语。
 *
 * @param {string} value 候选段落。
 * @returns {{ label: string, body: string } | null} 定义标签和正文。
 */
export function parseReadableDefinition(value) {
  const text = String(value || "").trim();
  const match = text.match(/^([^：]{1,48}：)(.*)$/);
  if (!match) return null;
  const labelText = match[1].slice(0, -1).trim();
  const labelWithoutParenthetical = labelText.replace(/[（(][^）)]*[）)]/g, "");
  const isKnowledgePrerequisiteLabel = /^对.{2,36}(?:了解|理解)(?:[（(][^）)]*[）)])?$/.test(labelText);
  if (
    /[，。！？；、]/.test(labelWithoutParenthetical)
    || (
      /^(?:在|这个|这种|这些|也就是说|换言之|具体来说|更直观地说|因此|其中|例如|比如|同时|但是|如果|当|为了|通过|从|对|本书|我们)/.test(labelText)
      && !isKnowledgePrerequisiteLabel
    )
    || /(?:包括|包含|提出|说明|介绍|讨论|讲解|围绕|意味着|认为|需要|可以|能够|分为|显示|表明)/.test(labelText)
  ) {
    return null;
  }
  return { label: match[1], body: match[2] };
}

/**
 * 识别 PDF 图注，同时排除“图 1-1 同时给出……”这类正文引用。
 *
 * 有些中文 PDF 会把图号和标题紧密排在一起，例如
 * “图1-3实验1-1——上下文消融实验设计”；不能要求图号后一定存在空格。
 * 但无空格时若紧接“如、所示、同时、说明”等叙述词，则仍应视为正文。
 *
 * @param {string} value 候选行。
 * @returns {{ number: string, title: string, text: string } | null} 图注结构。
 */
export function parsePdfFigureCaption(value) {
  const text = String(value || "").replace(/\s+/g, " ").trim();
  const match = text.match(
    /^(?:图\s*(\d+(?:\s*[-－—.]\s*\d+|(?:\.\d+)+)?)|figure\s*(\d+(?:\.\d+)*))(.*)$/i,
  );
  if (!match) return null;
  const number = String(match[1] || match[2] || "").replace(/\s+/g, "");
  const rawSuffix = String(match[3] || "");
  const hasExplicitSeparator = /^(?:\s+|[：:])/.test(rawSuffix);
  const title = rawSuffix.replace(/^\s*[：:]?\s*/, "").trim();
  if (
    title
    && !hasExplicitSeparator
    && /^(?:的|如|中|内|[上下](?:方|半|面|部)|所示|同时|给出|展示|显示|说明|表明|可见|描绘|描述|呈现|对应|用于|是|为|可知|可以看出)/.test(title)
  ) {
    return null;
  }
  return {
    number,
    title,
    text: `图 ${number}${title ? ` ${title}` : ""}`,
  };
}

/**
 * 解析技术文档中的阿拉伯数字章节号，并兼容 PDF 丢失章节号后空格的情况。
 *
 * 多级编号（如 1.1、1.1.4）可以直接连接中英文标题；单级编号仍要求空格、
 * 顿号或句点分隔，避免把普通数值误当章节。
 *
 * @param {string} value 候选标题。
 * @returns {{ numberPath: string, title: string, level: number } | null} 标题结构。
 */
export function parseReadableNumberedHeading(value) {
  const text = String(value || "").replace(/[ \t]+/g, " ").trim();
  if (!text || text.length > 100 || /[。！？；.!?;]$/.test(text)) return null;
  const multilevel = text.match(
    /^(\d{1,3}(?:\.\d{1,3}){1,3})(?:\s+|(?=[\u3400-\u9fffA-Za-z]))(.{1,80})$/,
  );
  const singleLevel = multilevel
    ? null
    : text.match(/^(\d{1,3})(?:[、.]\s*|\s+)(.{1,36})$/);
  const match = multilevel || singleLevel;
  if (!match) return null;
  const title = match[2].trim();
  if (singleLevel && /[。！？；.!?;]/.test(title)) return null;
  if (/^(?:字节|位|个|项|条|行|列|次|页|年|月|日|秒|毫秒|KB|MB|GB|%|℃|°C)/i.test(title)) {
    return null;
  }
  if (/^[<>=≤≥]/.test(title) || /^[\d.,+\-×÷%°℃\s]+$/.test(title)) return null;
  if (/^(?:bar|psi|kpa|mpa|pa|mm|cm|m|kg|g|s|ms|hz|rpm)(?:\s|$)/i.test(title)) return null;
  return {
    numberPath: match[1],
    title,
    level: match[1].split(".").length,
  };
}

/**
 * 识别“资源名称：URL”这类在原稿中单独成框的外部资源提示。
 *
 * 标签必须含有明确的资源名词，避免把正文中的普通“来源：……”或引用说明
 * 误排成卡片。URL 必须独占标签后的剩余内容。
 *
 * @param {string} value 候选文本。
 * @returns {{ label: string, url: string } | null} 资源标签和地址。
 */
export function parseReadableResourceLine(value) {
  const text = String(value || "").replace(/\s+/g, " ").trim();
  const match = text.match(/^((?:(?:配套)?(?:代码|源码)?仓库|源码|代码|项目|官网|网站|文档|链接|地址|主页|视频|论文|数据集|repository|source|website|documentation|docs?|link|homepage|paper|dataset)[：:])\s*(https?:\/\/[^\s<>“”，。；！？、]+)$/i);
  if (!match) return null;
  const url = match[2].replace(/[）)\]}]+$/, "");
  if (!url) return null;
  return { label: match[1], url };
}

/**
 * 识别可安全恢复为代码块的高置信 Shell 命令行。
 *
 * 只匹配以命令开头、长度受控且不含中文句号的独立行；正文中顺带提到
 * git、curl 或 rm 不会命中。
 *
 * @param {string} value 候选文本。
 * @returns {boolean} 是否为独立 Shell 命令。
 */
export function isReadableShellCommandLine(value) {
  const text = String(value || "").trim();
  if (!text || text.length > 260 || /[。！？；]/.test(text)) return false;
  const command = text.replace(/^(?:\$|#|PS>)\s*/, "");
  return /^(?:git\s+(?:clone|checkout|switch|pull|fetch|status|add|commit|push|log|diff|branch|remote)\b|gh\s+(?:repo|issue|pr|auth|api)\b|cd(?:\s+|$)|(?:npm|pnpm|yarn)\s+(?:install|i|add|run|test|start|build|dev|exec|dlx)\b|(?:pip|pip3)\s+install\b|(?:python|python3|node|deno|bun)\s+(?:-[\w-]+|[^\s]+\.(?:py|mjs|cjs|js|ts))\b|docker\s+(?:run|build|pull|push|compose|exec)\b|(?:curl|wget)\s+[-\w]|(?:uv|poetry|conda|cargo|go)\s+(?:run|build|test|install|add|sync|init|create|activate)\b)/i.test(command);
}

/**
 * 从原稿丢失圆点的条目中恢复稳定的标签和正文。
 *
 * reader-path 对应“如果你是……，……”类阅读路径；definition 对应相邻出现的
 * “术语：说明”条目。单个候选还需由 isGroupedReadableListItem 做邻项确认。
 *
 * @param {string} value 候选文本。
 * @returns {{ kind: "reader-path" | "definition", label: string, body: string } | null} 条目信息。
 */
export function parseReadableInferredListItem(value) {
  const text = String(value || "").replace(/^[•●▪◦]\s*/, "").trim();
  if (/\.{4,}\s*(?:\d+|[IVXLCDM]+)$/i.test(text)) return null;
  const readerPath = text.match(/^(如果你[^，,。！？；]{1,42}[，,])\s*(\S[\s\S]*)$/);
  if (readerPath) {
    return { kind: "reader-path", label: readerPath[1], body: readerPath[2] };
  }
  if (parseReadableResourceLine(text)) return null;
  const definition = parseReadableDefinition(text);
  if (!definition || definition.body.trim().length < 8) return null;
  const labelText = definition.label.slice(0, -1).trim();
  if (/^(?:第[一二三四五六七八九十百\d]+[章节部分]|\d+(?:\.\d+){0,3}\s*\S)/.test(labelText)) {
    return null;
  }
  if (/^(?:必需|推荐|可选|注意|提示|说明|小结|前置知识|阅读建议|如何阅读)/.test(labelText)) {
    return null;
  }
  return { kind: "definition", ...definition };
}

/**
 * 要求同类候选在有限行距内重复出现，才恢复丢失的项目符号。
 *
 * 该约束把规则作用于“列表”而不是某个指定句子，也阻止孤立的“如果你……”
 * 条件句或单个定义段落被误排为项目列表。
 *
 * @param {string[]} lines 当前章节的规范文本行。
 * @param {number} index 当前行索引。
 * @param {number} maximumDistance 最大邻项行距。
 * @returns {boolean} 当前候选是否属于一组列表。
 */
export function isGroupedReadableListItem(lines, index, maximumDistance = 8) {
  const sourceLines = Array.isArray(lines) ? lines : [];
  const current = parseReadableInferredListItem(sourceLines[index]);
  if (!current) return false;
  const hasItemBoundary = (candidateIndex) => {
    const previousLine = String(sourceLines[candidateIndex - 1] || "").trim();
    return candidateIndex === 0
      || !previousLine
      || /^\[\[ZHIXU_(?:PDF_PAGE|PDF_TABLE):/.test(previousLine)
      || /^<\/[A-Za-z][\w.-]*\s*>$/.test(previousLine)
      || /[。！？；.!?;：:]$/.test(previousLine)
      || isReadableListGroupHeading(previousLine);
  };
  if (!hasItemBoundary(index)) return false;
  let matchingItemCount = 1;
  for (const direction of [-1, 1]) {
    for (let distance = 1; distance <= maximumDistance; distance += 1) {
      const candidateIndex = index + (direction * distance);
      if (candidateIndex < 0 || candidateIndex >= sourceLines.length) break;
      const candidateLine = String(sourceLines[candidateIndex] || "").trim();
      if (/^\[\[ZHIXU_(?:PDF_PAGE|PDF_TABLE):/.test(candidateLine)) break;
      const candidate = parseReadableInferredListItem(candidateLine);
      if (candidate?.kind === current.kind && hasItemBoundary(candidateIndex)) {
        matchingItemCount += 1;
      }
    }
  }
  /**
   * “A 的作用 / B 的作用”天然是并列解释项，原稿常只有两项；普通术语定义仍需
   * 三项才恢复列表，避免把相邻的两个普通定义段落过度格式化。
   */
  const requiredItemCount = current.kind === "definition"
    ? (/(?:的)?作用[：:]$/.test(current.label) ? 2 : 3)
    : 2;
  return matchingItemCount >= requiredItemCount;
}

/** 识别位于语义列表前、用于分组的短标题。 */
export function isReadableListGroupHeading(value) {
  const text = String(value || "").trim();
  return /^(?:必需|推荐|可选|基础|进阶|适合|面向)[：:].{2,30}$/.test(text)
    && !/[。！？；.!?;]$/.test(text);
}

/**
 * 识别“第一章（标题）说明……”这类从 PDF 项目符号清单中提取出的章节摘要。
 *
 * 某些 PDF 字体把圆点作为独立字形，文本提取只能得到章节文字。章节序号和
 * 括号标题同时出现是比缩进更稳定的结构信号，可据此恢复丢失的列表语义。
 *
 * @param {string} value 候选条目。
 * @returns {{ label: string, body: string } | null} 章节标签和条目正文。
 */
export function parseReadableChapterSummary(value) {
  const text = String(value || "").replace(/^[•●▪◦]\s*/, "").trim();
  const match = text.match(/^(第\s*[一二三四五六七八九十百\d]+\s*章\s*[（(][^）)]{1,80}[）)])\s*(\S[\s\S]*)$/);
  if (!match) return null;
  return { label: match[1], body: match[2] };
}

/**
 * 判断结构化 PDF 页首正文是否应接到上一物理页的未完句之后。
 * 坐标缩进信号由调用方确认；这里负责排除已经完整收束的句子。
 */
export function shouldMergePdfPageContinuation(previousValue, nextValue) {
  const previousText = String(previousValue || "").trim();
  const nextText = String(nextValue || "").trim();
  if (!previousText || !nextText) return false;
  return !/[。！？；.!?;：:]$/.test(previousText);
}

/**
 * 把因性能分块产生的“(1/4)…(4/4)”合并为一个目录入口。
 * 正文仍保留所有分块，只精简导航噪声。
 */
export function createDocumentChapterTocEntries(chapters, maximumEntries = 500) {
  const entries = [];
  (Array.isArray(chapters) ? chapters : []).slice(0, maximumEntries)
    .forEach((chapter, chapterIndex) => {
      const rawTitle = String(chapter?.title || "").trim();
      const chunkMatch = rawTitle.match(/^(.*?)\s*（(\d+)\s*\/\s*(\d+)）$/);
      const title = (chunkMatch?.[1] || rawTitle).trim();
      const chunkIndex = Number(chunkMatch?.[2] || 1);
      const chunkCount = Number(chunkMatch?.[3] || 1);
      const previous = entries.at(-1);
      if (
        chunkMatch
        && chunkIndex > 1
        && previous
        && previous.title === title
        && previous.chunkCount === chunkCount
      ) {
        previous.endIndex = chapterIndex;
        return;
      }
      entries.push({
        title,
        startIndex: chapterIndex,
        endIndex: chapterIndex,
        chunkCount,
      });
    });
  return entries;
}
