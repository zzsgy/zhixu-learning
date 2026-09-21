import test from 'node:test';
import assert from 'node:assert/strict';
import {assignPdfSourceBlocks,inspectPdfSourceRegions} from '../lib/pdf-source-regions.mjs';
test('source panel retains Chinese comments while leaving adjacent prose outside',()=>{
 const lines=[{x:20,y:80,text:'query = search()',runs:[{monospace:true}]},{x:20,y:65,text:'# 很长的中文注释',runs:[{monospace:false}]},{x:20,y:50,text:'return result',runs:[{monospace:true}]},{x:20,y:20,text:'之后是正文',runs:[{monospace:false}]}];
 const blocks=assignPdfSourceBlocks(lines,{panels:[{x:10,y:10,width:180,height:50}]},100);
 assert.equal(blocks.length,1);assert.ok(lines.slice(0,3).every(l=>l.sourceBlock));assert.ok(!lines[3].sourceBlock);
});
test('small clipped circles become bullet evidence, not code panels',()=>{
 const OPS={constructPath:1,rectangle:2,clip:3,endPath:4};
 const result=inspectPdfSourceRegions({fnArray:[1,3,4],argsArray:[[[2],[10,60,4,4]],[],[]]},OPS,200,100);
 assert.equal(result.panels.length,0);assert.equal(result.bullets.length,1);
 const lines=[{x:22,y:59,fontSize:10,runs:[]}];assignPdfSourceBlocks(lines,result,100);assert.equal(lines[0].sourceBullet,true);
});
