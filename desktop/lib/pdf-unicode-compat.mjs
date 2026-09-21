import fs from "node:fs";
import path from "node:path";
import Module, { createRequire } from "node:module";

// pdf-parse pins PDF.js 1.10.100. Its CMap decoder combines UTF-16 pairs
// into code points, then incorrectly truncates them with fromCharCode.
// Patch only that conversion in the loaded module, never user text or node_modules.
export function repairPdfCMapDecoder(source) {
  const old = "map[charCode] = String.fromCharCode.apply(String, str);";
  if (source.split(old).length !== 2) throw new Error("PDF Unicode compatibility signature changed");
  return source.replace(old, "map[charCode] = String.fromCodePoint.apply(String, str);");
}

const require = createRequire(import.meta.url);
// Layout inspection needs drawing operators, but Node has no document/font loader.
// Resolve font objects without attempting browser font installation; no rendering
// happens here (original-region rendering remains delegated to Poppler).
const mainPath = require.resolve("pdf-parse/lib/pdf.js/v1.10.100/build/pdf.js");
if (!require.cache[mainPath]) {
  const main = new Module(mainPath);
  main.filename = mainPath;
  main.paths = Module._nodeModulePaths(path.dirname(mainPath));
  const source = fs.readFileSync(mainPath, "utf8");
  const signature = "this.fontLoader.bind([font], fontReady);";
  if (source.split(signature).length !== 2) throw new Error("PDF Node font compatibility signature changed");
  main._compile(source.replace(signature, "if (typeof document === 'undefined') { fontReady(); } else { this.fontLoader.bind([font], fontReady); }"), mainPath);
  main.loaded = true;
  require.cache[mainPath] = main;
}
const workerPath = require.resolve("pdf-parse/lib/pdf.js/v1.10.100/build/pdf.worker.js");
if (!require.cache[workerPath]) {
  const worker = new Module(workerPath);
  worker.filename = workerPath;
  worker.paths = Module._nodeModulePaths(path.dirname(workerPath));
  let source = repairPdfCMapDecoder(fs.readFileSync(workerPath, "utf8"));
  // Synthetic CJK bold is fill + stroke, not necessarily a bold font name.
  const itemSignature = "textContentItem.fontName = font.loadedName;";
  const bidiSignature = "fontName: textChunk.fontName";
  const spacingSignature = "case _util.OPS.setCharSpacing:\n              textState.charSpacing = args[0];";
  for (const signature of [itemSignature,bidiSignature,spacingSignature]) {
    if(source.split(signature).length!==2)throw new Error("PDF text-style compatibility signature changed");
  }
  source=source.replace(itemSignature, itemSignature + "\n        textContentItem.sourceBold = textState.sourceRenderingMode === 2;")
    .replace(bidiSignature,bidiSignature+", sourceBold: textChunk.sourceBold")
    .replace(spacingSignature,"case _util.OPS.setTextRenderingMode:\n              flushTextContentItem();\n              textState.sourceRenderingMode = args[0];\n              break;\n            "+spacingSignature);
  const fontSignature = "fontFamily: font.fallbackName,";
  if (source.split(fontSignature).length !== 2) throw new Error("PDF font metadata signature changed");
  worker._compile(source.replace(fontSignature,
    "fontFamily: font.fallbackName, sourceFontName: font.name, monospace: font.isMonospace,"), workerPath);
  worker.loaded = true;
  require.cache[workerPath] = worker;
}
