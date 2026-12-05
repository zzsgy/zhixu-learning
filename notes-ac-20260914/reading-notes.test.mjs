import test from 'node:test';
import assert from 'node:assert/strict';
import {parseHTML} from 'linkedom';
import {mountReadingNotes} from '../public/reading-notes.js';
function fixture(text='旧笔记内容') {
 const {document,Event}=parseHTML('<html><body><div id="reading-tools-panel"><div>阅读设置</div><section class="reading-notes-section"><header><span>03</span><h3>我的笔记</h3></header><textarea id="reading-note-input"></textarea><small id="reading-note-status">已保存</small></section></div></body></html>');
 const create=document.createElement.bind(document);
 document.createElement=(tag)=>{const el=create(tag);if(tag==='dialog'){el.showModal=()=>{el.open=true;};el.close=()=>{el.open=false;el.dispatchEvent(new Event('close'));};}return el;};
 const input=document.getElementById('reading-note-input');input.value=text;
 let title='论文 A';const editor=mountReadingNotes({document,getTitle:()=>title});
 return {document,Event,input,editor,setTitle(value){title=value;}};
}
test('伴读笔记置顶，展开与收起共用原输入节点及保存状态',()=>{
 const f=fixture();let inputs=0;f.input.addEventListener('input',()=>inputs++);
 assert.equal(f.document.getElementById('reading-tools-panel').firstElementChild.classList.contains('note-companion'),true);
 f.editor.open();assert(f.input.closest('dialog'));f.input.value='编辑后的笔记';f.input.dispatchEvent(new f.Event('input'));f.editor.close();
 assert(!f.input.closest('dialog'));assert.equal(f.input.value,'编辑后的笔记');assert.equal(inputs,1);assert.equal(f.document.querySelectorAll('#reading-note-input').length,1);
 assert.equal(f.document.getElementById('reading-note-status').textContent,'已保存');
});
test('已有笔记不被模板覆盖，空笔记可插入提纲并触发保存事件',()=>{
 const f=fixture();const template=[...f.document.querySelectorAll('button')].find(b=>b.textContent==='插入整理提纲');
 assert(template.hidden);template.click();assert.equal(f.input.value,'旧笔记内容');
 f.input.value='';f.editor.refresh();let inputs=0;f.input.addEventListener('input',()=>inputs++);template.click();assert.match(f.input.value,/# 核心问题/);assert.equal(inputs,1);assert(template.hidden);
 assert.equal(f.document.querySelectorAll('.note-outline button').length,4);
});
test('大纲标题按纯文本渲染，Esc 关闭及切换资料后返回原位',()=>{
 const f=fixture('# <img src=x onerror=alert(1)>');f.editor.open();assert.equal(f.document.querySelector('.note-outline img'),null);
 f.document.querySelector('dialog').close();assert(!f.input.closest('dialog'));
 f.editor.open();f.editor.close();f.input.value='另一篇笔记';f.setTitle('文章 B');f.editor.refresh();assert.match(f.document.querySelector('.note-source').textContent,/文章 B/);assert.equal(f.input.value,'另一篇笔记');
});
