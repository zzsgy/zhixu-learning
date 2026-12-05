/** 同一个笔记输入节点在伴读侧栏与宽幅编辑区之间移动，不复制正文或保存状态。 */
export function mountReadingNotes({ document: doc, getTitle }) {
  const input = doc.getElementById('reading-note-input');
  const section = input.closest('.reading-notes-section');
  const panel = doc.getElementById('reading-tools-panel');
  const make = (tag, className, text) => { const el=doc.createElement(tag); el.className=className; el.textContent=text || ''; return el; };
  const button = (text, action) => { const el=make('button','note-action',text);el.type='button';el.addEventListener('click',action);return el; };
  panel.prepend(section);
  section.classList.add('note-companion');
  section.querySelector('header > span')?.remove();
  const source=make('p','note-source');
  section.querySelector('header').after(source);
  input.setAttribute('aria-label','当前资料的笔记');
  input.placeholder='记录你的理解、疑问和下一步行动。\n可用 # 标题组织长笔记。';
  const anchor=doc.createComment('note-sidebar-position');
  section.before(anchor);
  const dialog=make('dialog','note-studio');
  dialog.setAttribute('aria-label','展开研究笔记');
  const top=make('header','note-studio-header');
  top.append(make('strong','','研究笔记'),button('收起，继续阅读',close));
  const layout=make('div','note-studio-layout');
  const outline=make('nav','note-outline');outline.setAttribute('aria-label','笔记大纲');
  const editor=make('div','note-studio-editor');
  layout.append(outline,editor);dialog.append(top,layout);doc.body.append(dialog);
  const expand=button('展开整理 ↗',open);
  section.querySelector('header').append(expand);
  const template=button('插入整理提纲',()=>{
    if(input.value.trim()) return;
    input.value='# 核心问题\n\n# 我的理解\n\n# 证据与局限\n\n# 下一步行动\n';
    input.dispatchEvent(new doc.defaultView.Event('input',{bubbles:true}));input.focus();
  });
  input.before(template);
  function renderOutline() {
    template.hidden=!!input.value.trim();
    outline.replaceChildren(make('strong','','本文大纲'));
    let offset=0,count=0;
    for(const line of input.value.split('\n')) {
      if(/^#{1,3}\s+\S/.test(line)) {
        const position=offset;
        const entry=button(line.replace(/^#+\s+/,''),()=>{input.focus();input.setSelectionRange(position,position+line.length);});
        outline.append(entry);count++;
      }
      offset+=line.length+1;
    }
    if(!count) outline.append(make('p','','用 # 标题生成大纲；原有笔记可以直接继续编辑。'));
  }
  function refresh() { source.textContent=`当前资料 · ${getTitle() || '阅读内容'}`;renderOutline(); }
  function open() {
    if(dialog.open)return;
    refresh();editor.append(section);expand.hidden=true;
    dialog.showModal();input.focus();
  }
  function restore() {
    anchor.after(section);expand.hidden=false;
  }
  function close() { if(dialog.open)dialog.close();restore(); }
  dialog.addEventListener('close',restore);
  input.addEventListener('input',renderOutline);
  refresh();
  return {open,close,refresh};
}
