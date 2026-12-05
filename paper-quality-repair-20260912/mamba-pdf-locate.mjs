import fs from 'node:fs';
const text=fs.readFileSync(new URL('./mamba-layout.txt',import.meta.url),'utf8');
const lines=text.split('\n');let page=1;
for(let i=0;i<lines.length;i++){
 const n=lines[i].match(/^\s{5,}(\d{1,2})\s*$/);if(n)page=Number(n[1])+1;
 if(/extra ablations|SC09 Model Ablations|Memory benchmark|Ablations: Selective parameters|Scaling Law Model Sizes|YouTubeMix length scaling/.test(lines[i]))console.log('PAGE',page,'LINE',i+1,lines[i].trim());
}
