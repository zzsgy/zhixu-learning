import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { createRequire } from 'node:module';
const require = createRequire('C:/Users/1、、、/Documents/Codex/2026-07-23/new-chat/web/desktop/package.json');
const { parseHTML } = require('linkedom');
const dir = path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Z]:)/,'$1'));
const out = decodeURIComponent(dir);
const db = new DatabaseSync('D:/ZhixuData/data/zhixu.db', {readOnly:true});
const tables = db.prepare("SELECT name,sql FROM sqlite_schema WHERE type='table' AND name NOT LIKE '%_fts%' AND name NOT LIKE 'document_search%'").all();
fs.writeFileSync(path.join(out,'schema.json'), JSON.stringify(tables,null,2));
const papers = db.prepare('SELECT * FROM papers ORDER BY title').all();
const summaries = [];
for (const p of papers) {
  const pdir = path.join(out,p.id); fs.mkdirSync(pdir,{recursive:true});
  fs.writeFileSync(path.join(pdir,'record.json'),JSON.stringify(p,null,2));
  fs.writeFileSync(path.join(pdir,'source.html'),p.source_html);
  fs.writeFileSync(path.join(pdir,'translation.html'),p.full_translation_html);
  const assets = ['source','translation'].map(kind=>{
    const html=kind==='source'?p.source_html:p.full_translation_html;
    const {document}=parseHTML(`<main>${html}</main>`);
    const formulas = [...html.matchAll(/\$\$[\s\S]+?\$\$|\\\[[\s\S]+?\\\]|\\\([\s\S]+?\\\)|\$(?!\s)(?:\\.|[^$\r\n])+?\$/g)].map(m=>({value:m[0],context:html.slice(Math.max(0,m.index-180),m.index+m[0].length+180)}));
    const scripts = [...document.querySelectorAll('sub,sup')].map(e=>({tag:e.tagName,value:e.textContent,html:e.outerHTML,context:e.parentNode.outerHTML.slice(0,1000)}));
    const headings=[...document.querySelectorAll('h1,h2,h3,h4,h5,h6')].map(e=>e.textContent);
    const images=[...document.querySelectorAll('img')].map(e=>({src:e.getAttribute('src'),alt:e.getAttribute('alt')}));
    fs.writeFileSync(path.join(pdir,`${kind}-assets.json`),JSON.stringify({formulas,scripts,headings,images},null,2));
    return {kind,headings,images:images.length,formulas:formulas.length,scripts:scripts.length};
  });
  const refs={};
  for(const t of tables){
    const cols=db.prepare(`PRAGMA table_info("${t.name}")`).all().map(c=>c.name);
    for(const column of ['target_id','primary_target_id','selected_paper_id']) if(cols.includes(column)){
      const rows=db.prepare(`SELECT * FROM "${t.name}" WHERE "${column}" = ?`).all(p.id);
      if(rows.length)refs[t.name]=rows;
    }
  }
  fs.writeFileSync(path.join(pdir,'relations.json'),JSON.stringify(refs,null,2));
  const pdfPath=path.join('D:/ZhixuData/data/papers',`${p.id}.pdf`);
  const hash=fs.existsSync(pdfPath)?crypto.createHash('sha256').update(fs.readFileSync(pdfPath)).digest('hex'):null;
  summaries.push({id:p.id,title:p.title,fidelity:p.full_translation_fidelity,source:JSON.parse(p.source_structure_json),translation:JSON.parse(p.full_translation_structure_json),pdfHash:hash,relationCounts:Object.fromEntries(Object.entries(refs).map(([k,v])=>[k,v.length])),assets});
}
fs.writeFileSync(path.join(out,'inventory.json'),JSON.stringify(summaries,null,2));
console.log(JSON.stringify(summaries.map(p=>({...p,assets:p.assets.map(a=>({...a,headings:a.headings.length}))})),null,2));
db.close();
