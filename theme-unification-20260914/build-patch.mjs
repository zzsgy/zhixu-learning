import fs from 'node:fs';
const path = 'C:/Users/1、、、/Documents/ChatGPT/知序/theme-unification-20260914/styles.css';
const original = fs.readFileSync(path,'utf8');
const start = original.indexOf(':root[data-reading-theme="immersive"] body.is-reading-page {');
const end = original.indexOf('@media (min-width: 1280px)',start);
if(start<0||end<0)throw Error('Reading styles missing');
const old = original.slice(start,end).replaceAll('\r\n','\n');
const colors = {'#0f0f1a':'var(--paper)','#11111d':'var(--sidebar-bg)','#2a2518':'var(--quote-bg)','#e0ddd7':'var(--ink)','#191928':'var(--quote-bg)','#16162a':'var(--paper-raised)','#76c9b2':'var(--cyan-strong)','#3a3a4a':'var(--line-dark)','#c9c5bf':'var(--ink)','#5ba3e8':'var(--cyan-strong)','#c9a227':'var(--amber)','#b8b4a8':'var(--ink-soft)','#292938':'var(--line)','#8a8678':'var(--ink-soft)','#f4efe6':'var(--paper)','#25231f':'var(--ink)'};
let next = old.replace(/([^{}]+)\{([^{}]*)\}/g,(_,selector,body)=>{
  if(selector.includes('body.is-reading-page')&&body.includes('--ink:')) {
    const mode=selector.includes('"immersive"')?'dark':'light';
    return selector.replace(':root[',`:root[data-theme="${mode}"][`)+'{'+body+'}';
  }
  body=body.replace(/^\s*--[\w-]+:[^;]+;/gm,'');
  for(const [color,variable] of Object.entries(colors))body=body.replaceAll(color,variable);
  return selector+'{'+body+'}';
});
next += `/* Brightness belongs to the global theme; reading styles retain their layout. */
:root[data-theme="light"] { color-scheme: light; }
:root[data-theme="light"][data-reading-theme="immersive"] body.is-reading-page {
  --paper: #f3f6fa; --paper-raised: #fcfdff;
  --ink: #283442; --ink-soft: #617185;
  --line: #dce3ec; --line-dark: #b8c5d5;
  --quote-bg: #e8eef6; --card-bg: #fcfdff;
  --cyan-strong: #326b9f; --amber: #987424;
  --sidebar-bg: #e9eef5; --sidebar-ink: #283442;
  --sidebar-muted: #617185; --sidebar-line: #cdd7e3;
  background-color: var(--paper); color: var(--ink);
}
:root[data-theme="dark"][data-reading-theme="paper"] body.is-reading-page {
  --paper: #211f1b; --paper-raised: #2c2923;
  --ink: #e8e0d3; --ink-soft: #b7ac99;
  --line: #403a30; --line-dark: #625744;
  --quote-bg: #383125; --card-bg: #2c2923;
  --cyan-strong: #b9caac; --amber: #d9b974;
  --sidebar-bg: #27231d; --sidebar-ink: #e8e0d3;
  --sidebar-muted: #b7ac99; --sidebar-line: #403a30;
  --reading-code-bg: #181612; --reading-code-panel: #25211b;
  --reading-code-border: #625744; --reading-code-ink: #ece3d3;
  --reading-code-muted: #b7ac99;
  background-color: var(--paper); color: var(--ink);
}
.reading-theme-hint { margin: 9px 0 0; color: var(--ink-soft); font-size: 11px; line-height: 1.6; }

`;
console.log(JSON.stringify('*** Begin Patch\n*** Update File: '+path+'\n@@\n'+old.trimEnd().split('\n').map(l=>'-'+l).join('\n')+'\n'+next.trimEnd().split('\n').map(l=>'+'+l).join('\n')+'\n*** End Patch'));
