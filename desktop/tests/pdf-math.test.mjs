import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import katex from "katex";
import { preparePdfMathItems, detectPdfMathRegions } from "../lib/pdf-math.mjs";
import { repairPdfCMapDecoder } from "../lib/pdf-unicode-compat.mjs";
import { extractPdfReadingStructure, joinPdfTextItems } from "../lib/extractor.mjs";

const item = (str, x, y, size = 10, fontName = "math") => ({ str, transform: [size,0,0,size,x,y], width: [...str].length * size * .5, fontName });

test("display fractions preserve the whole source band without adjacent prose or code", () => {
  const items=[item("上文",30,145),item("𝑁",100,120),item("IDF = ln",40,113,10,"body"),item("DF(𝑡)",90,105),item("下文",30,80)];
  const regions=detectPdfMathRegions(items,600,800);
  assert.equal(regions.length,1);
  assert.ok(regions[0].y>800-145);
  assert.ok(regions[0].y+regions[0].height<800-80);
  assert.equal(regions[0].kind,"formula");
  assert.equal(detectPdfMathRegions(items.map(x=>({...x,pdfStyle:{monospace:true}})),600,800).length,0);
});

test("an offset inline radical keeps its prose line but not the preceding line", () => {
  const regions=detectPdfMathRegions([item("上一行",30,145),item("√",90,117),item("误差按1/n缩小。",30,110)],600,800);
  assert.equal(regions.length,1);
  assert.ok(regions[0].y>800-145);
  assert.ok(regions[0].y+regions[0].height>800-110);
});

test("CMap uses full Unicode code points, without replacing valid Korean", () => {
  const source = repairPdfCMapDecoder("map[charCode] = String.fromCharCode.apply(String, str);");
  const decode = new Function("str", `const map={}; const charCode=0; ${source} return map[0]`);
  assert.equal(decode([0x1d461,0xd461,0x4e2d]), "𝑡푡中");
});

test("PDF math restores inline subscripts and preserves prose", () => {
  const result = preparePdfMathItems([item("observation",0,100,10,"body"),item("𝑜",60,100),item("𝑡",65,97.5,7),item("∈ 𝒪",71,100),item("from",91,100,10,"body")]);
  assert.equal(result.length,3);
  assert.equal(result[1].str,"\\(o_{t}\\in \\mathcal{O}\\)");
  assert.match(joinPdfTextItems(result), /observation \\\(o_/);
  assert.match(katex.renderToString("o_{t}\\in \\mathcal{O}", {throwOnError:true}), /<math/);
});

test("display math and superscripts are separate from inline math", () => {
  assert.equal(preparePdfMathItems([item("𝑥",0,100),item("2",5,104,7)])[0].str,"\\[x^{2}\\]");
});

test("ordinary text, Korean and code strings are not reclassified as math", () => {
  const normal=[item("푡",0,100),item('print("𝑡")',10,100)];
  assert.deepEqual(preparePdfMathItems(normal),normal);
});

test("Roman operator subscripts stay beside their anchor instead of becoming a prose line", () => {
  const rows = [item("正文",0,100,10,"body"),item("IDF",30,100,10,"roman"),item("BM25",45,97.5,7,"small-roman"),item("加了下标，是因",62,100,10,"body")];
  const result=preparePdfMathItems(rows);
  assert.equal(result.length,3);
  assert.equal(result[1].str,"\\(\\mathrm{IDF}_{\\mathrm{BM25}}\\)");
  assert.equal(result[1].transform[5],100);
  assert.deepEqual(preparePdfMathItems(rows.map(row=>({...row,pdfStyle:{monospace:true}}))),rows.map(row=>({...row,pdfStyle:{monospace:true}})));
});

test("real ReAct PDF quote restores all five formulas and no orphan subscript row", {skip:!process.env.ZHIXU_CODE_TEST_PDF}, async () => {
  const result=await extractPdfReadingStructure(fs.readFileSync(process.env.ZHIXU_CODE_TEST_PDF));
  const lines=result.pageLayouts[39].structuredText.body.filter(line=>line.y>295&&line.y<334);
  assert.equal(lines.length,3);
  const text=lines.map(line=>line.text).join(" ");
  assert.doesNotMatch(text, /[\ud400-\ud7ff]/u);
  const formulas=[...text.matchAll(/\\\((.*?)\\\)/g)].map(match=>match[1]);
  assert.deepEqual(formulas,["t","o_{t}\\in \\mathcal{O}","a_{t}\\in \\mathcal{A}","π(a_{t}\\mid c_{t})","c_{t}= (o_{1}, a_{1}, ... , o_{t-1}, a_{t-1}, o_{t})"]);
  for(const formula of formulas) assert.match(katex.renderToString(formula,{throwOnError:true}),/<math/);
});
