/** Recover simple linear PDF formulas from mathematical fonts and baselines.
 * No OCR guesses, text-wide Hangul replacement, or executable HTML is used.
 * Complex two-dimensional notation is not reconstructed by this helper.
 */
export function detectPdfMathRegions(items, pageWidth, pageHeight) {
  // Display equations are spatial objects. Keep their original glyphs and rules
  // rather than inventing a linear reading order for fractions and limits.
  const rows = new Map();
  for (const item of items) {
    if (!String(item.str || "").trim()) continue;
    const y = Number(item.transform?.[5]);
    if (!Number.isFinite(y) || y < 35 || y > pageHeight - 35) continue;
    const key = Math.round(y);
    if (!rows.has(key)) rows.set(key, []);
    rows.get(key).push(item);
  }
  const bands = [];
  let band = [];
  const flush = () => { if (band.length) bands.push(band.flat()); band = []; };
  let lastY = Infinity;
  for (const [y, row] of [...rows].sort((a,b) => b[0]-a[0])) {
    const text = row.map(item => item.str).join("");
    const prose = /[\u3400-\u9fff]|[A-Za-z]{12}|[!?。；：]/u.test(text);
    if (prose || row.some(item => item.pdfStyle?.monospace)) { flush(); lastY=y; continue; }
    if (lastY-y > 20) flush();
    band.push(row); lastY=y;
  }
  flush();
  const formulaBands = bands.filter(group => {
    const text = group.map(item => item.str).join("");
    return /[=≈≃≤≥∝]/u.test(text) && /[\u{1d400}-\u{1d7ff}∑∫√]/u.test(text)
      && !/[A-Za-z]+\s+[A-Za-z]+\s+[A-Za-z]+/.test(text);
  });
  // A radical can sit above the baseline even inside a prose line. Preserve
  // that entire source line so its text and radical cannot be reordered.
  for (const [y, row] of rows) {
    if (!row.some(item => item.str.includes("√"))) continue;
    const proseRow = [...rows].find(([otherY, other]) => otherY < y && y-otherY < 10
      && other.some(item => /[\u3400-\u9fff]/u.test(item.str)));
    if (proseRow) {
      const preceding = [...rows].find(([otherY]) => otherY > y && otherY-y < 14);
      formulaBands.push([...row, ...proseRow[1], ...(preceding?.[1] || [])]);
    }
  }
  return formulaBands.map(group => {
    const left = Math.max(0, Math.min(...group.map(item=>Number(item.transform[4])))-4);
    const right = Math.min(pageWidth, Math.max(...group.map(item=>Number(item.transform[4])+Number(item.width || 0)))+4);
    const top = Math.max(0, pageHeight-Math.max(...group.map(item=>Number(item.transform[5])+Math.abs(Number(item.transform[0]))))-4);
    const bottom = Math.min(pageHeight, pageHeight-Math.min(...group.map(item=>Number(item.transform[5])-Math.abs(Number(item.transform[0]))*.3))+4);
    return {x:left,y:top,width:right-left,height:bottom-top,column:"both",kind:"formula"};
  });
}

export function preparePdfMathItems(items) {
  const fonts = new Set(items.filter(item => /[\u{1d400}-\u{1d7ff}]/u.test(item.str || "")).map(item => item.fontName));
  for (const item of items) {
    if (/[A-Za-z]{4}|[\u3400-\u9fff]/u.test(item.str || "")) fonts.delete(item.fontName);
  }
  const size = item => Math.abs(Number(item.transform?.[0]) || 0);
  const prepared = items.map(item => ({ ...item, math: fonts.has(item.fontName), baseline: Number(item.transform?.[5]), script: "" }));
  // Roman operator labels can have a different-font subscript (IDF_BM25).
  // Require a short uppercase anchor and a tightly adjacent, smaller baseline.
  // Code fonts and detached footnote numbers are deliberately excluded.
  for (const item of prepared.filter(item => !item.math && /^[A-Za-z][A-Za-z0-9]{0,7}$/.test(item.str || "") && !item.pdfStyle?.monospace)) {
    const anchor = prepared.find(other => other !== item && /^[A-Z]{2,8}$/.test(other.str || "")
      && !other.pdfStyle?.monospace && size(other) >= size(item) * 1.18
      && other.baseline - item.baseline > size(other) * .12
      && other.baseline - item.baseline < size(other) * .5
      && Math.abs(Number(item.transform[4]) - Number(other.transform[4]) - Number(other.width)) < size(other) * .15);
    if (anchor) {
      anchor.math = true; anchor.romanMath = true;
      item.math = true; item.romanMath = true; item.script = "_"; item.baseline = anchor.baseline;
    }
  }
  if (!prepared.some(item => item.math)) return items;
  for (const item of prepared.filter(item => item.math)) {
    if (item.script) continue;
    const anchor = prepared.filter(other => other !== item && other.fontName === item.fontName
      && size(other) >= size(item) * 1.18
      && Math.abs(other.baseline - item.baseline) > size(other) * .12
      && Math.abs(other.baseline - item.baseline) < size(other) * .65
      && Number(item.transform[4]) >= Number(other.transform[4])
      && Number(item.transform[4]) - (Number(other.transform[4]) + Number(other.width)) < size(other) * .8)
      .sort((a, b) => Number(b.transform[4]) - Number(a.transform[4]))[0];
    if (anchor) {
      item.script = item.baseline < anchor.baseline ? "_" : "^";
      item.baseline = anchor.baseline;
    }
  }
  const rows = new Map();
  for (const item of prepared) {
    const key = Math.round(item.baseline);
    if (!rows.has(key)) rows.set(key, []);
    rows.get(key).push(item);
  }
  const output = [];
  for (const row of rows.values()) {
    row.sort((a, b) => Number(a.transform[4]) - Number(b.transform[4]));
    let run = [];
    const flush = () => {
      if (!run.length) return;
      const first = run[0];
      const tex = run.map(item => {
        const value = item.romanMath ? `\\mathrm{${mathTextToTex(item.str)}}` : mathTextToTex(item.str);
        return item.script ? `${item.script}{${value}}` : value;
      }).join("");
      const display = row.every(item => item.math);
      output.push({ ...first, str: display ? `\\[${tex}\\]` : `\\(${tex}\\)`,
        transform: [...first.transform.slice(0, 5), first.baseline],
        width: Math.max(...run.map(item => Number(item.transform[4]) + Number(item.width))) - Number(first.transform[4]),
        pdfMath: true });
      run = [];
    };
    for (const item of row) {
      if (item.math) run.push(item);
      else { flush(); output.push(item); }
    }
    flush();
  }
  return output;
}

export function mathTextToTex(text) {
  return [...String(text || "")].map(character => {
    const cp = character.codePointAt(0);
    const basic = character.normalize("NFKC");
    if (cp >= 0x1d49c && cp <= 0x1d4cf) return `\\mathcal{${basic}}`;
    if (cp >= 0x1d538 && cp <= 0x1d56b) return `\\mathbb{${basic}}`;
    if (cp >= 0x1d400 && cp <= 0x1d7ff) return basic;
    return ({ "∈": "\\in ", "∣": "\\mid ", "−": "-", "…": "\\ldots ", "{": "\\{", "}": "\\}", "\\": "\\backslash ", "%": "\\%", "#": "\\#", "&": "\\&" })[character] || character;
  }).join("").replace(/\s+/g, " ");
}
