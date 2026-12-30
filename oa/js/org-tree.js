'use strict';
(() => {
  const { $,esc,icon,org:{ nodes,within,path,label,problem } } = OA;
  const glyph = (node) =>
      '<svg viewBox="0 0 20 20" width="16" height="16" stroke="currentColor" fill="none" stroke-width="1.5" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true"><path d="' +
      (!node.parent
          ? 'M3 17V3h9v14m0-10h5v10M2 17h16M6 6h3M6 9h3M6 12h3'
          : 'M2 5h6l2 2h8v9H2z') +
      '"/></svg>';
  // 当前表格和上级选择器共用同一棵树，筛选只裁剪可见分支。
  function flatten(items, opened, visible) {
    const children = new Map();
    for (const n of items) {
      if (visible && !visible.has(n.id)) continue;
      if (!children.has(n.parent)) children.set(n.parent,[]);
      children.get(n.parent).push(n);
    }
    const result = [], stack = (children.get('') || []).map((n) => ({ n, depth:0 }));
    while (stack.length) {
      const { n, depth } = stack.pop(), kids = children.get(n.id) || [];
      result.push({ n, depth, branch:!!kids.length, open:opened.has(n.id) });
      if (opened.has(n.id)) for (let i = kids.length-1; i >= 0; i--) stack.push({ n:kids[i], depth:depth+1 });
    }
    return result;
  }
  const arrow = (r, key) => r.branch
    ? '<button type="button" class="org-arrow" aria-label="' + (r.open ? '收起' : '展开') + esc(r.n.name) +
      '" aria-expanded="' + r.open + '" data-' + key + '="' + esc(r.n.id) + '">' + icon('down') + '</button>'
    : '<span class="org-arrow"></span>';
  const lineage = (db, items) => new Set(items.flatMap((n) => path(db,n).map((p) => p.id)));
  const flip = (set, key) => set.has(key) ? set.delete(key) : set.add(key);
  function parentTitle(db,n) {
    if (!n) return '—';
    const matches=nodes(db).filter((x)=>x.id!==n.id && x.name===n.name);
    if (!matches.length) return n.name;
    const parent=db.nodes[n.parent]?.name;
    const suffix=parent && matches.every((x)=>db.nodes[x.parent]?.name!==parent) ? parent : n.code;
    return n.name+'（'+suffix+'）';
  }
  function parentField(db, parent, name='上级组织') {
    const title = parent ? label(db,parent) : '请选择';
    return '<div class="field"><span class="label required">' + esc(name) + '：</span>' +
      '<div class="control org-parent acc-choice acc-filter is-single"><input type="hidden" name="' + esc(name) + '" value="' + esc(parent?.id || '') + '">' +
      '<input type="search" autocomplete="off" role="combobox" aria-expanded="false" aria-label="搜索' + esc(name) +
      '" placeholder="请选择" title="'+esc(title)+'" value="'+esc(parent ? parentTitle(db,parent) : '')+'">' +
      '<button type="button" class="acc-trigger" tabindex="-1" aria-label="' + esc(name) + '" aria-expanded="false">' + icon('down') + '</button>' +
      '<div class="org-pop acc-pop" hidden>' +
      '<div class="org-options"></div></div></div></div>';
  }
  function parentPicker(f,db,except,onPick,unavailable=()=> '') {
    const box = $('.org-parent',f);
    if (!box) return;
    const trigger = $('.acc-trigger',box), menu = $('.org-pop',box), list = $('.org-options',box),
      input = $('input[type=search]',box), field = $('input[type=hidden]',box);
    const selectable = () => nodes(db).filter((x) => x.enabled && (!except || !within(db,x,except)));
    let items = selectable();
    let expanded;
    function render() {
      const word = input.value.trim().toLowerCase();
      const hits = items.filter((x) => !word || [x.name,x.code].join(' ').toLowerCase().includes(word));
      list.innerHTML = flatten(items,expanded,lineage(db,hits)).map((r) => {
        const reason=unavailable(r.n);
        return '<div class="org-line" style="--depth:' + r.depth + '">' + arrow(r,'branch') +
          '<button type="button" data-parent-id="' + esc(r.n.id) + '" title="' + esc(reason || label(db,r.n)) +
          '" aria-pressed="' + (field.value === r.n.id) + '"'+(reason?' aria-disabled="true"':'')+'>' + glyph(r.n) + esc(r.n.name) + '</button></div>';
      }).join('') || '<p class="note">暂无匹配组织</p>';
    }
    function close() {
      menu.hidden = true;
      trigger.setAttribute('aria-expanded','false');
      input.setAttribute('aria-expanded','false');
      const node=db.nodes[field.value];
      input.value=node?parentTitle(db,node):'';
      input.title=node?label(db,node):'';
      input.placeholder='请选择';
    }
    function open(typing=false){
      if(!menu.hidden)return;
      menu.hidden = false;
      trigger.setAttribute('aria-expanded','true');
      input.setAttribute('aria-expanded','true');
      input.placeholder=db.nodes[field.value]?parentTitle(db,db.nodes[field.value]):'搜索组织名称或编码';
      if(!typing)input.value='';
      expanded = new Set(items.map((x) => x.id));
      render();
      input.focus({ preventScroll:true });
      $('[aria-pressed=true]',list)?.scrollIntoView({block:'nearest'});
    }
    if(trigger){
      trigger.onclick=()=>menu.hidden?open():close();
      input.onclick=()=>open();
      input.onfocus=()=>{if(menu.hidden)input.select();};
      input.onchange=e=>e.stopPropagation();
    }
    input.oninput = () => {
      if(menu?.hidden)return open(true);
      expanded = new Set(items.map((x) => x.id)); render(); list.scrollTop = 0;
    };
    list.onclick = (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      if (b.dataset.branch) {
        flip(expanded,b.dataset.branch);
        render();
        Array.from(list.querySelectorAll('[data-branch]')).find((x) =>
          x.dataset.branch === b.dataset.branch)?.focus({preventScroll:true});
        return;
      }
      const parent = db.nodes[b.dataset.parentId];
      const reason=unavailable(parent);
      if (reason) return problem(reason);
      field.value = parent.id;
      if (!trigger) {
        $('[aria-pressed=true]',list)?.setAttribute('aria-pressed','false');
        b.setAttribute('aria-pressed','true');
        onPick();
        return;
      }
      close();
      input.focus({preventScroll:true});
      onPick();
    };
    box.onkeydown = (e) => {
      if(e.isComposing)return;
      if (menu?.hidden) {
        if(e.key==='ArrowDown'){e.preventDefault();open();}
        return;
      }
      if (trigger && e.key === 'Escape') { e.preventDefault(); close(); input.focus(); }
      if (e.target === input && e.key === 'Enter') {
        e.preventDefault();
        const word = input.value.trim().toLowerCase();
        const matches = Array.from(list.querySelectorAll('[data-parent-id]')).filter((el) => {
          const node = db.nodes[el.dataset.parentId];
          return [node.name,node.code].join(' ').toLowerCase().includes(word);
        });
        const exact = matches.find((el) => db.nodes[el.dataset.parentId].code.toLowerCase() === word);
        if (exact) exact.click();
        else if (matches.length === 1) matches[0].click();
        else if (matches.length) problem('匹配到多个组织，请按上级路径选择或输入组织编码');
        else problem('没有匹配的组织，请更换关键词');
      }
    };
    // 绑定组织时树始终可见，复用弹出选择器的搜索、层级、单选和键盘操作。
    if (!trigger) {
      input.oninput();
      return;
    }
    const host=f.closest('form') || f;
    f.orgListeners?.abort();
    f.orgListeners=new AbortController();
    const {signal}=f.orgListeners;
    host.addEventListener('click',(e) => { if (!e.composedPath().includes(box)) close(); },{signal});
    host.addEventListener('focusin',(e) => { if (!box.contains(e.target)) close(); },{signal});
    return (latest) => {
      db = latest;
      items = selectable();
      const n = items.find((x) => x.id === field.value);
      if (!n) field.value = '';
      close();
    };
  }
  OA.orgTree = { parentField,parentPicker,parentTitle,glyph,arrow,flatten,lineage,flip };
})();
