'use strict';
(() => {
  const { $, $$, esc, icon, toast, read, write } = OA;
  const split = (s) =>
    Array.isArray(s)
      ? s
      : String(s || '')
          .split(' ')
          .filter(Boolean);
  const people = split(
    '林知夏 陈文静 张雨桐 李欣怡 黄明宇 刘佳 周晓宁 郑雪 王思远 杨清 许晨 方晓琳 何子轩 苏小曼 程可心 徐航 吴倩 白露 宋涵 蔡雯 韩彬 林淼 梁茜 董舒 唐清扬 郭晓彤'
  );
  const depts = split(
    '软件业务部 人力资源部 贝颜事业部 推广部 品牌中心 财务部 营销中心 广州分公司 市场中心 产品组 技术组 招聘一组'
  );
  const jobs = split(
    '产品经理 招聘专员 美容顾问 推广专员 设计师 财务专员 销售顾问 店长 市场专员 产品助理 前端工程师 招聘主管'
  );
  const choices = {
    部门: depts,
    人员: people,
    岗位: [...jobs, '区总', '美容师'],
    状态: '启用 禁用',
    是否: '是 否',
    员工状态: '试用 在职 转正 离职',
    薪酬方案: '总部标准 门店标准 市场标准',
    绩效方案: '门店绩效 市场提成 总部绩效',
    核对状态: '未发送 未查看 待核对 已核对',
    业务系统: '微动 业务中台 微动老师岗位',
    角色: '管理员 人事专员 业务主管 财务专员 员工',
    招聘组: '招聘一组 招聘二组 总部招聘组 市场招聘组 营销招聘组',
    招聘大区: '银育区 招聘三区 招聘四区',
    招聘渠道: 'BOSS直聘 智联招聘 内推 线下招聘 其他',
    面试结果: '合适 不合适 待定 未面试 通过 未到面 待面试',
    面试状态: '已投递 已邀约 已面试 待入职 未入职',
    未入职原因: '个人原因 薪资原因 岗位不匹配 其他',
    在职状态: '在职 试用 转正 离职 未入职',
    审批状态: '已完成 审批中 已撤销 已拒绝',
    考勤组: '总部考勤组 门店考勤组 市场考勤组',
    班次: '常规班 早班 晚班 休息',
    假期类型: '福利假 上月余休 年假 正常休息 事假 病假 婚假 丧假 加班调休',
    钱包状态: '未开通 已开通 已冻结',
    合同状态: '已签署 待生效 即将到期 已过期 未签署 未上传',
    登记表状态: '未填写 已填写 已提交',
    四要素验证: '未验证 已通过 未通过 已跳过',
  };
  function date(offset = 0) {
    const d = new Date();
    d.setDate(d.getDate() + offset);
    return ymd(d);
  }
  function ymd(d) {
    return [d.getFullYear(), pad(d.getMonth() + 1), pad(d.getDate())].join('-');
  }
  const pad = (n) => String(n).padStart(2, '0'),
    month = (n = 0) => {
      let d = new Date();
      return ymd(new Date(d.getFullYear(), d.getMonth() + n, 1)).slice(0, 7);
    };
  function button(name, cls = '', data = '', symbol = '') {
    return (
      '<button type="button" class="' +
      (cls.includes('link') || cls.includes('icon') ? '' : 'btn ') +
      cls +
      '" ' +
      data +
      '>' +
      (symbol ? icon(symbol) : '') +
      esc(name) +
      '</button>'
    );
  }
  const action = (n, cls = 'link', key = n) => button(n, cls, 'data-act="' + esc(key) + '"');
  const tabBar = (items, active, key = 'tab') =>
    '<div class="tabs" role="tablist">' +
    split(items)
      .map(
        (n) =>
          '<button type="button" role="tab" aria-selected="' +
          (active === n) +
          '" data-' +
          key +
          '="' +
          esc(n) +
          '">' +
          esc(n) +
          '</button>'
      )
      .join('') +
    '</div>';
  const opts = (arr, val, ph = '请选择') =>
    (ph ? '<option value="">' + esc(ph) + '</option>' : '') +
    split(arr)
      .map((x) => '<option ' + (String(val) === String(x) ? 'selected' : '') + '>' + esc(x) + '</option>')
      .join('');
  const select = (name, arr, val, ph) =>
    '<select name="' + esc(name) + '" aria-label="' + esc(name) + '">' + opts(arr, val, ph) + '</select>';
  function parse(f) {
    let [label, type, placeholder] = f.replace(/^!/, '').split(':');
    type = type || (choices[label] ? label : 'text');
    return { label, type, placeholder, required: f.startsWith('!') };
  }
  const field = (spec, obj = {}, query = false) => {
    const { label, type, placeholder, required } = parse(spec);
    const val = obj[label] ?? '',
      n = esc(label),
      v = esc(val),
      attr = ' name="' + n + '" aria-label="' + n + '" ' + (required ? 'required' : '');
    let control = '',
      wide = '',
      arr = choices[type] || (!type.startsWith('~') && type.includes('|') ? type.split('|') : null);
    if (arr)
      control = select(label, arr, val, placeholder).replace('<select', '<select ' + (required ? 'required' : ''));
    else if (type === 'range' || type === 'quick') {
      control =
        '<div class="range"><input type="date" name="' +
        n +
        '" aria-label="' +
        n +
        '开始" value="' +
        v +
        '">至<input type="date" name="' +
        n +
        '止" aria-label="' +
        n +
        '结束" value="' +
        esc(obj[label + '止']) +
        '"></div>';
      if (type === 'quick') {
        const options = '上月 昨天 今天 本周 本月';
        control +=
          '<div class="quick">' +
          split(options)
            .map((x) => button(x, 'link', 'data-date="' + x + '"'))
            .join('') +
          '</div><select class="quick-select" aria-label="快捷日期">' +
          opts(options, '', '快捷日期') +
          '</select>';
      }
    } else if (type === 'area') {
      wide = ' full';
      control = '<textarea rows="3"' + attr + ' placeholder="请输入' + n + '">' + v + '</textarea>';
    } else if (type === 'check')
      control =
        '<label class="check"><input type="checkbox" ' +
        attr +
        ' value="是" ' +
        (val === '是' ? 'checked' : '') +
        '>' +
        esc(placeholder || label) +
        '</label>';
    else if (type === 'file') control = '<input type="file"' + attr + '>';
    else if (type === 'view') control = '<output>' + esc(val === '' ? '—' : val) + '</output>';
    else if (type.startsWith('@'))
      control =
        '<div class="picker"><input readonly ' +
        attr +
        ' placeholder="' +
        esc(placeholder || '请选择' + label) +
        '" value="' +
        v +
        '">' +
        button('选择', 'link', 'data-pick="' + esc(type.slice(1)) + '"') +
        button('清空', 'link', 'data-clear') +
        '</div>';
    else if (type.startsWith('~')) {
      wide = ' full';
      const items = type.substring(1).split('|');
      control = items
        .map(
          (o, i) =>
            '<label class="check"><input type="radio" ' +
            attr +
            ' value="' +
            esc(o) +
            '" ' +
            ((val ? val === o : !i) ? 'checked' : '') +
            '>' +
            esc(o) +
            '</label>'
        )
        .join('');
    } else {
      const inputType = type === 'money' ? 'number' : type;
      control =
        '<input type="' +
        inputType +
        '" ' +
        attr +
        ' value="' +
        v +
        '" ' +
        (inputType === 'number' ? 'step="any" ' : '') +
        'placeholder="' +
        esc(placeholder || '请输入' + label) +
        '">';
    }
    return (
      '<div class="field' +
      wide +
      '"><span class="label' +
      (required ? ' required' : '') +
      '">' +
      n +
      '：</span><div class="control ' +
      (query && (type === 'range' || type === 'quick') ? 'dates ' + type + 'Group' : '') +
      '">' +
      control +
      '</div></div>'
    );
  };
  const fields = (specs, obj = {}, query = false) =>
    split(specs)
      .map((f) => (f.startsWith('#') ? '<h3 class="full">' + esc(f.slice(1)) + '</h3>' : field(f, obj, query)))
      .join('');
  const values = (form) =>
    Object.fromEntries(Array.from(new FormData(form), ([k, v]) => [k, typeof v === 'string' ? v.trim() : v.name]));
  function fit(root) {
    for (let form of $$('.filters', root)) {
      const labels = $$('.label', form);
      form.style.setProperty('--label', 'max-content');
      form.style.setProperty(
        '--label',
        Math.ceil(Math.max(0, ...labels.map((l) => l.getBoundingClientRect().width))) + 'px'
      );
    }
  }
  function table(cols, rows, cell = (r, c) => esc(r[c] ?? '—')) {
    cols = split(cols);
    return (
      '<div class="grid"><table><thead><tr>' +
      cols.map((c) => '<th>' + esc(c) + '</th>').join('') +
      '</tr></thead><tbody>' +
      (rows.length
        ? rows
            .map((r, i) => '<tr>' + cols.map((c, j) => '<td>' + cell(r, c, i, j) + '</td>').join('') + '</tr>')
            .join('')
        : '<tr><td class="empty" colspan="' + cols.length + '">暂无符合条件的数据</td></tr>') +
      '</tbody></table></div>'
    );
  }
  const info = (r, cols = Object.keys(r)) =>
    '<dl>' +
    split(cols)
      .filter((c) => !c.startsWith('_') && c !== '密码')
      .map((c) => '<dt>' + esc(c) + '</dt><dd>' + esc(r[c] ?? '—') + '</dd>')
      .join('') +
    '</dl>';
  function dialog(title, content, save, options = {}) {
    const { width = 560, ok = '确定', init, modal = false, footer = '', cancel = save ? '取消' : '关闭' } = options;
    const d = document.createElement('dialog'),
      focus = document.activeElement;
    d.className = modal ? 'modal' : 'drawer';
    d.style.setProperty('--width', width + 'px');
    d.setAttribute('aria-label', title);
    d.innerHTML =
      '<form autocomplete="off"><div class="dhead"><h2>' +
      esc(title) +
      '</h2>' +
      button('', 'icon', 'aria-label="关闭" data-back', 'close') +
      '</div><div class="dbody">' +
      content +
      '</div><div class="dfoot">' +
      footer +
      '<span></span>' +
      button(cancel, '', 'data-back') +
      (save ? '<button class="btn primary" type="submit">' + esc(ok) + '</button>' : '') +
      '</div></form>';
    document.body.append(d);
    const form = $('form', d);
    d.addEventListener(
      'close',
      () => {
        d.remove();
        if (focus?.isConnected) focus.focus({ preventScroll: true });
      },
      { once: true }
    );
    let outside = false;
    // 只记录按下位置。事件属性返回 false 会取消下拉展开、光标定位等浏览器默认行为。
    d.addEventListener('pointerdown', (e) => {
      outside = e.target === d;
    });
    d.onclick = (e) => {
      if ((outside && e.target === d) || e.target.closest('[data-back]')) d.close();
    };
    form.onsubmit = async (e) => {
      e.preventDefault();
      if (form.hasAttribute('aria-busy')) return;
      for (let el of $$('[required]', form)) {
        if (!el.disabled && !el.value.trim()) {
          toast('请填写' + el.name, true);
          el.focus();
          return;
        }
      }
      if (!save) return;
      let result=save(values(form),form,d);
      if (result?.then) {
        const submit=$('button[type=submit]',form);
        form.setAttribute('aria-busy','true');
        if (submit) submit.disabled=true;
        try { result=await result; }
        catch (err) { toast('保存失败，'+err.message,true); return; }
        finally {
          form.removeAttribute('aria-busy');
          if (submit) submit.disabled=false;
        }
      }
      if (result!==false && d.open) d.close();
    };
    mountSinglePickers(form);
    d.showModal();
    init?.(form, d);
    fit(d);
    return d;
  }
  const edit = (title, specs, obj, save, options = {}) =>
    dialog(
      title,
      '<div class="form ' +
        (options.width >= 860 ? 'double' : '') +
        '">' +
        fields(specs, obj) +
        '</div>' +
        (options.after || ''),
      save,
      options
    );
  const confirm = (title, msg, save, ok = '确定') =>
    dialog(title, '<p class="prompt">' + esc(msg) + '</p>', save, { width: 424, modal: true, ok });
  // 筛选与表单共用选项、级联和定位逻辑，只有列表多选收起为首项和余数。
  function departmentItems(){
    const db=OA.org.snapshot(), labels=OA.org.departmentChoices(db);
    const id=n=>labels.has(n.name)?n.name:n.name+'（'+n.code+'）';
    return OA.org.nodes(db).filter(n=>n.enabled).map(n=>({
      id:id(n),name:id(n),code:n.code,title:labels.get(id(n)),parent:db.nodes[n.parent] && id(db.nodes[n.parent])
    }));
  }
  function mountSinglePickers(root) {
    for(const b of $$('.picker [data-pick="人员"],.picker [data-pick="岗位"],.picker [data-pick="部门"],.picker [data-pick="部门树"]',root)){
      const host=b.closest('.picker'), field=$('input',host), key=b.dataset.pick;
      const tree=key==='部门树';
      let items;
      if(key==='部门'||tree)items=departmentItems();
      else if(key==='人员'){
        items=OA.directory().map(p=>({id:p.name,name:p.name,code:'P'+p.id,title:p.name+' · '+p.dept}));
      }else items=split(choices[key]).map(name=>({id:name,name}));
      choicePicker(host,field.name,items,field.value,{multi:false,tree,clearable:true,required:field.required,placeholder:tree?'请选择部门':field.placeholder});
    }
  }
  function choicePicker(host,name,items,initial,opts={}) {
    const multi=opts.multi!==false, selected=new Set((multi?String(initial || '').split('、'):[initial]).filter(Boolean));
    const tree=!multi && opts.tree;
    const compact=!tree && (!multi || !!host.closest('.filters'));
    const byId=new Map(items.map(n=>[n.id,n])), children=new Map();
    for (const n of items) {
      const parent=byId.has(n.parent)?n.parent:'';
      if (!children.has(parent)) children.set(parent,[]);
      children.get(parent).push(n);
    }
    const finder='<input type="search" autocomplete="off" aria-label="搜索'+esc(name)+'" placeholder="搜索'+esc(name)+'">';
    host.innerHTML='<div class="acc-choice'+(compact?' acc-filter':'')+'"><input type="hidden" name="'+esc(name)+'">'+
      '<div class="acc-values"></div>'+(compact?finder:'')+
      (compact||tree?button('','icon acc-clear','aria-label="清空'+esc(name)+'"','close'):'')+
      '<button type="button" class="acc-trigger" aria-expanded="false" aria-label="'+esc(name)+'">'+icon('down')+'</button>'+
      '<div popover="'+(multi?'auto':'manual')+'" class="acc-pop" aria-label="'+esc(name)+'选项">'+
      (compact?'':finder)+'<div class="acc-levels"></div></div></div>';
    const box=$('.acc-choice',host), trigger=$('.acc-trigger',box), value=$('input[type=hidden]',box),
      display=$('.acc-values',box), pop=$('.acc-pop',box), search=$('input[type=search]',box), levels=$('.acc-levels',pop);
    let path=[], observer, pressedOpen=false;
    const clear=$('.acc-clear',box);
    function syncSingle(opened=pop.matches(':popover-open')){
      const item=byId.get(value.value), text=item?.name || value.value;
      selected.clear();
      if(value.value) selected.add(value.value);
      if(tree){
        display.textContent=text || opts.placeholder || '请选择';
        display.title=item?.title || text;
        display.classList.toggle('acc-placeholder',!text);
        if(!opened)search.value='';
      }else{
        search.value=opened?'':text;
        search.placeholder=(opened && text) || opts.placeholder || '请选择';
        search.title=item?.title || text;
      }
      search.disabled=trigger.disabled=value.disabled || value.readOnly;
      clear.hidden=!opts.clearable || !text || search.disabled;
      search.setAttribute('aria-expanded',String(opened));
    }
    function paint() {
      value.value=[...selected].join('、');
      if(!multi)return syncSingle();
      const keys=[...selected];
      if(compact){
        trigger.hidden=!!keys.length;
        $('.acc-clear',box).hidden=!keys.length;
        search.placeholder=keys.length?'':opts.placeholder || '全部';
        display.hidden=!keys.length;
      }
      display.innerHTML=selected.size?(compact?keys.slice(0,1):keys).map(k=>{
        const n=byId.get(k), text=n?.name || k;
        return '<span class="acc-value" title="'+esc(n?.title || text)+'"><span>'+esc(text)+'</span>'+
          (multi?button('','icon','aria-label="移除'+esc(text)+'" data-remove="'+esc(k)+'"','close'):'')+'</span>';
      }).join(''):'<span class="acc-placeholder">'+esc(opts.placeholder || '请选择')+'</span>';
      if(compact && keys.length>1){
        const rest=keys.slice(1).map(k=>byId.get(k)?.name || k).join('、');
        display.insertAdjacentHTML('beforeend','<span class="acc-count" title="'+esc(rest)+'">+ '+(keys.length-1)+'</span>');
      }
    }
    function place() {
      const r=box.getBoundingClientRect();
      const below=innerHeight-r.bottom, above=r.top, up=below<300 && above>below;
      const columns=tree?3:Math.min(3,levels.childElementCount);
      const width=compact && levels.childElementCount===1?r.width:
        Math.min(innerWidth-24,Math.max(r.width,columns*216+2));
      const left=Math.max(12,Math.min(r.left,innerWidth-width-12)), gap=compact?10:5;
      pop.classList.toggle('opens-up',up);
      pop.style.setProperty('--tip',r.left+r.width/2-left+'px');
      levels.style.setProperty('--columns',Math.min(levels.childElementCount,Math.max(1,Math.floor((width-2)/207))));
      Object.assign(pop.style,{width:width+'px',left:left+'px',
        top:up?'auto':r.bottom+gap+'px',bottom:up?innerHeight-r.top+gap+'px':'auto',
        maxHeight:Math.max(100,(up?above:below)-16)+'px'});
    }
    function draw(reset=false) {
      const word=search.value.trim().toLowerCase();
      const matches=items.filter(n=>n.selectable!==false && [n.name,n.code,n.title,n.suffix].some(x=>x?.toLowerCase().includes(word)));
      const groups=word?[matches]:['',...path].map(k=>children.get(k)||[]);
      const previous=reset?[]:$$('.acc-level',levels).map(el=>el.scrollTop);
      levels.innerHTML=groups.map((group,i)=>'<div class="acc-level">'+(group.map(n=>{
        const k=esc(n.id), expand=!word && children.has(n.id), checked=selected.has(n.id);
        const text=n.name+(n.suffix || '')+(word && byId.has(n.parent)?' · '+byId.get(n.parent).name:'');
        if(compact) {
          const branch='data-expand="'+k+'" data-level="'+i+'" aria-expanded="'+(path[i]===n.id)+'"';
          const choice=n.selectable===false?branch:'data-value="'+k+'" aria-pressed="'+checked+'"';
          return '<div class="acc-option'+(path[i]===n.id?' current':'')+'" title="'+esc(n.title || n.name)+'">'+
            '<button type="button" '+choice+'><span>'+esc(text)+'</span></button>'+
            (expand?'<button type="button" class="acc-branch" '+branch+' aria-label="展开'+esc(n.name)+'">'+icon('down')+'</button>':'')+'</div>';
        }
        return '<div class="acc-option'+(path[i]===n.id?' current':'')+'" title="'+esc(n.title || n.name)+'">'+
          (n.selectable===false?'<span class="acc-spacer"></span>':'<input type="'+(multi?'checkbox':'radio')+'" aria-label="'+esc(n.name)+'" data-value="'+k+'" '+(checked?'checked':'')+'>')+
          '<button type="button" '+(expand?'data-expand="'+k+'" data-level="'+i+'" aria-expanded="'+(path[i]===n.id)+'"':'data-value="'+k+'"')+
          '><span>'+esc(text)+'</span>'+(expand?icon('down'):'')+'</button></div>';
      }).join('') || '<div class="acc-empty">'+(word?'未找到匹配项':'暂无可选项')+'</div>')+'</div>').join('');
      $$('.acc-level',levels).forEach((el,i)=>{el.scrollTop=previous[i] || 0;});
      place();
      levels.scrollLeft=levels.scrollWidth;
    }
    function change(k) {
      const before=value.value;
      if (!multi || k==null) selected.clear();
      if (k!=null) {
        if (selected.has(k)) selected.delete(k); else selected.add(k);
      }
      if(compact) search.value='';
      paint();
      if (pop.matches(':popover-open')) {
        if (!multi) {
          pop.hidePopover();
          (tree?trigger:search).focus({preventScroll:true});
          if(!tree)search.select();
        }
        else {draw();search.focus({preventScroll:true});}
      }
      opts.onChange?.([...selected]);
      if(!multi && before!==value.value)value.dispatchEvent(new Event('change',{bubbles:true}));
    }
    function open(keepText=false) {
      if (pop.matches(':popover-open')) return pop.hidePopover();
      path=[];
      for(let n=byId.get([...selected][0]);n && byId.has(n.parent);n=byId.get(n.parent)) path.unshift(n.parent);
      if(tree){
        // 首次打开即展示层级，只有点击单选圆点或末级名称才提交。
        if(children.has(value.value) && value.value)path.push(value.value);
        while(path.length<2){
          const next=children.get(path.at(-1)||'')?.find(n=>children.has(n.id));
          if(!next)break;
          path.push(next.id);
        }
      }
      if(!keepText) search.value='';
      const typed=search.value;
      pop.showPopover({source:compact?search:trigger});
      if(!multi)search.value=typed;
      draw(true);
      search.focus({preventScroll:true});
      if(!multi && !keepText)$(tree?'input:checked':'[aria-pressed=true]',levels)?.scrollIntoView({block:'nearest'});
    }
    // 原生弹层会在 click 之前自动收起，点击触发器第二次时不能立刻重开。
    box.onpointerdown=e=>{pressedOpen=pop.matches(':popover-open');};
    box.onclick=e=>{
      if (e.composedPath().includes(pop) || search.disabled) return;
      if(!multi && e.target===search && pop.matches(':popover-open'))return;
      const remove=e.target.closest('[data-remove]');
      if (e.target.closest('.acc-clear')) change(null);
      else if (remove) change(remove.dataset.remove);
      else if(e.detail && pressedOpen) pop.hidePopover();
      else open();
    };
    pop.onbeforetoggle=e=>{
      const opened=e.newState==='open';
      trigger.setAttribute('aria-expanded',String(opened));
      if(!multi)syncSingle(opened);
      else if(compact && !opened) search.value='';
      observer?.abort();
      if (!opened) return;
      observer=new AbortController();
      const signal=observer.signal;
      // 在输入框内移动光标不应触发原生弹层的外部点击收起。
      if(!multi){
        const outside=e=>{if(!e.composedPath().includes(box))pop.hidePopover();};
        document.addEventListener('pointerdown',outside,{signal,capture:true});
        document.addEventListener('focusin',outside,{signal,capture:true});
        box.closest('dialog')?.addEventListener('close',()=>pop.hidePopover(),{signal});
      }
      window.addEventListener('resize',place,{signal});
      box.closest('.drawer')?.addEventListener('animationend',place,{signal,once:true});
      document.addEventListener('scroll',e=>{
        if (!pop.contains(e.target) && box.isConnected) place();
      },{capture:true,signal});
      box.closest('dialog')?.addEventListener('close',()=>observer.abort(),{signal});
    };
    search.oninput=()=>{
      if(compact && !pop.matches(':popover-open')) return open(true);
      if(!tree)path=[];
      draw(true);
    };
    search.onkeydown=e=>{
      if(e.isComposing) return;
      if(compact && e.key==='ArrowDown' && !pop.matches(':popover-open')){
        e.preventDefault();open();return;
      }
      if(!pop.matches(':popover-open')) return;
      if(!multi && e.key==='Escape'){e.preventDefault();pop.hidePopover();if(tree)trigger.focus();return;}
      if(!multi && e.key==='Tab'){pop.hidePopover();return;}
      if(!multi && ['ArrowDown','ArrowUp','Enter'].includes(e.key)){
        e.preventDefault();
        const hits=$$(tree?'input[data-value]':'button[data-value]',levels);
        const active=hits.findIndex(b=>b.classList.contains('highlight'));
        if(e.key==='Enter'){
          if(active>=0 || hits.length===1)change(hits[Math.max(0,active)].dataset.value);
          return;
        }
        if(!hits.length)return;
        const next=e.key==='ArrowDown'?(active+1)%hits.length:active<=0?hits.length-1:active-1;
        hits[active]?.classList.remove('highlight');
        hits[next].classList.add('highlight');
        hits[next].scrollIntoView({block:'nearest'});
        return;
      }
      if(e.key==='Enter' || e.key==='ArrowDown') {
        e.preventDefault();
        const hits=$$(compact?'button[data-value]':'input[data-value]',levels);
        if(e.key==='Enter' && hits.length===1) change(hits[0].dataset.value);
        else if(hits.length) hits[0].focus();
      }
    };
    levels.onclick=e=>{
      const el=e.target.closest('[data-expand],[data-value]');
      if(!el)return;
      if(el.dataset.expand) {
        path=path.slice(0,+el.dataset.level);
        path.push(el.dataset.expand);
        draw();
        $$('.acc-level',levels).at(-1).scrollTop=0;
        if(!multi)search.focus({preventScroll:true});
      } else change(el.dataset.value);
    };
    if(!multi){
      box.classList.add('is-single');
      box.classList.toggle('acc-tree',!!tree);
      display.hidden=!tree;
      value.required=!!opts.required;
      search.setAttribute('role','combobox');
      search.setAttribute('aria-autocomplete','list');
      search.onfocus=()=>{if(!pop.matches(':popover-open'))search.select();};
      search.onchange=e=>e.stopPropagation();
      if(!tree)trigger.tabIndex=-1;
    }
    paint();
    // 关联需求等业务会直接回填或锁定表单的原始值。
    if(!multi)new MutationObserver(()=>syncSingle()).observe(value,{attributes:true,attributeFilter:['value','disabled','readonly']});
  }

  function picker(title, list, value, save, multiple = true, labels) {
    const selected = new Set(
      String(value || '')
        .split('、')
        .filter(Boolean)
    );
    list = split(list);
    return dialog(
      '选择' + title,
      '<div class="tools"><input placeholder="搜索' +
        esc(title) +
        '" aria-label="搜索">' +
        button('搜索', 'primary', 'data-find') +
        button('重置', '', 'data-reset') +
        '</div><div class="picklist"></div><p class="picked"></p>',
      (_, f) => save(Array.from(selected).join('、'), f),
      {
        width: 860,
        init(f) {
          const search = $('input', f);
          const render = () => {
            const visible = list.filter((x) => (labels?.get(x) || x).includes(search.value.trim()));
            $('.picklist', f).innerHTML =
              visible
                .map(
                  (x) =>
                    '<label><input type="' +
                    (multiple ? 'checkbox' : 'radio') +
                    '" name="option" value="' +
                    esc(x) +
                    '" ' +
                    (selected.has(x) ? 'checked' : '') +
                    '>' +
                    esc(labels?.get(x) || x) +
                    '</label>'
                )
                .join('') || '<p>暂无符合条件的数据</p>';
            $('.picked', f).textContent = '已选择 ' + selected.size + ' 项　' + [...selected].join('、');
          };
          search.oninput = render;
          search.onkeydown = (e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              render();
            }
          };
          $('[data-find]', f).onclick = render;
          $('[data-reset]', f).onclick = () => {
            search.value = '';
            render();
          };
          $('.picklist', f).onchange = (e) => {
            if (!multiple) selected.clear();
            if (e.target.checked) selected.add(e.target.value);
            else selected.delete(e.target.value);
            render();
          };
          render();
        },
      }
    );
  }
  function batchPeople(items,done) {
    dialog('批量选择','<div class="form">'+
      fields('批量输入:~ID|名称',{批量输入:'名称'})+
      '<textarea name="关键词" required rows="8" maxlength="500" placeholder="按所选方式输入员工姓名或 OA 编号，每行一人，最多 100 人"></textarea>'+
      '<small class="muted" data-limit></small></div>',v=>{
        const lines=[...new Set(v.关键词.split(/\r?\n/).map(x=>x.trim()).filter(Boolean))];
        if(lines.length>100) return OA.org.problem('最多支持100个关键字');
        const matches=lines.map(x=>{
          if(v.批量输入==='ID')return items.find(p=>p.id===x || 'P'+p.id===x.toUpperCase());
          const names=items.filter(p=>p.name===x || p.original===x);
          return names.length===1?names[0]:null;
        });
        if(matches.some(x=>!x))return OA.org.problem('未匹配或姓名重复，请核对 OA 编号：'+lines.filter((_,i)=>!matches[i]).join('、'));
        done(matches);
      },{init(form){
        const el=$('textarea',form);
        el.oninput=()=>$('[data-limit]',form).textContent=el.value.length+' / 500';
        el.oninput();
      }});
  }
  function scopePicker(input) {
    const chosen = new Set(input.value.split('、').filter(Boolean));
    const items = OA.directory();
    dialog(
      '选择部门或人员',
      '<p class="note">提示：如果只对下属部门或人员独立设置，则其上级部门不要选择。</p>' +
        '<div class="scope-columns"><section><div class="tools"><b class="push">选择人员</b>' +
        button('批量选择', '', 'data-batch') +
        '</div><input type="search" placeholder="搜索部门、姓名或 ID" aria-label="搜索部门或人员"><div data-tree></div></section>' +
        '<section><div class="tools"><b class="push" data-count></b>' +
        button('清空', 'link', 'data-empty') +
        '</div><div data-picked></div></section></div>',
      () => {
        input.value = [...chosen].join('、');
        input.dispatchEvent(new Event('change', { bubbles: true }));
      },
      {
        width: 860,
        init(f) {
          const tree = $('[data-tree]', f),
            search = $('input[type=search]', f);
          const check = (n) =>
            '<label class="check"><input type="checkbox" value="' +
            esc(n) +
            '" ' +
            (chosen.has(n) ? 'checked' : '') +
            '>' +
            esc(n) +
            '</label>';
          function draw() {
            const q = search.value.trim();
            tree.innerHTML =
              Array.from(OA.org.departmentChoices().keys())
                .map((d) => {
                  const rows = items.filter((x) => x.dept === d && [x.name, x.dept, x.id].some((z) => z.includes(q)));
                  return !rows.length && !d.includes(q)
                    ? ''
                    : '<details ' +
                        (q ? 'open' : '') +
                        '><summary>' +
                        check(d) +
                        '</summary>' +
                        rows.map((x) => check(x.name)).join('') +
                        '</details>';
                })
                .join('') || '<p class="muted">暂无符合条件的数据</p>';
            selected();
          }
          function selected() {
            $('[data-count]', f).textContent = '已选（' + chosen.size + '）';
            $('[data-picked]', f).innerHTML = [...chosen]
              .map((n) => button(n + ' ×', 'link', 'data-remove="' + esc(n) + '"'))
              .join('');
            $$('input', tree).forEach((el) => (el.checked = chosen.has(el.value)));
          }
          tree.onchange = (e) => {
            const el = e.target;
            if (el.type !== 'checkbox') return;
            if (el.checked) chosen.add(el.value);
            else chosen.delete(el.value);
            selected();
          };
          search.oninput = draw;
          search.onkeydown = (e) => {
            if (e.key === 'Enter') e.preventDefault();
          };
          $('[data-empty]', f).onclick = () => {
            chosen.clear();
            selected();
          };
          $('[data-picked]', f).onclick = (e) => {
            if (e.target.dataset.remove) {
              chosen.delete(e.target.dataset.remove);
              selected();
            }
          };
          $('[data-batch]', f).onclick = () => batchPeople(items, matches=>{
            matches.forEach(p=>chosen.add(p.name));
            selected();
          });
          draw();
        },
      }
    );
  }
  document.addEventListener('change', (e) => {
    if (!e.target.matches('.quick-select') || !e.target.value) return;
    const area = e.target.closest('.dates');
    $$('[data-date]', area)
      .find((b) => b.dataset.date === e.target.value)
      ?.click();
    e.target.value = '';
  });
  document.addEventListener('click', (e) => {
    if (e.target.matches('.picker input[readonly]')) {
      e.target.nextElementSibling.click();
      return;
    }
    const b = e.target.closest('[data-pick],[data-clear],[data-date]');
    if (!b) return;
    const p = b.closest('.control'),
      input = $('input', p);
    if (b.hasAttribute('data-clear')) {
      input.value = '';
      input.dispatchEvent(new Event('change', { bubbles: true }));
    } else if (b.dataset.pick) {
      const key = b.dataset.pick.replace(/^\+/, '');
      if (key === '范围') return scopePicker(input);
      const departments = key === '部门' ? OA.org.departmentChoices() : null;
      picker(
        input.name,
        departments
          ? [...departments.keys()]
          : key === '人员'
            ? OA.directory().map((x) => x.name)
            : choices[key] || people,
        input.value,
        (v) => {
          input.value = v;
          input.dispatchEvent(new Event('change', { bubbles: true }));
        },
        b.dataset.pick.startsWith('+'),
        departments
      );
    } else {
      const dt = new Date(),
        m = dt.getMonth(),
        y = dt.getFullYear(),
        k = b.dataset.date;
      const [a, z] = {
        上月: [ymd(new Date(y, m - 1, 1)), ymd(new Date(y, m, 0))],
        昨天: [date(-1), date(-1)],
        今天: [date(), date()],
        本周: [date(-((dt.getDay() + 6) % 7)), date(6 - ((dt.getDay() + 6) % 7))],
        本月: [ymd(new Date(y, m, 1)), ymd(new Date(y, m + 1, 0))],
      }[k];
      input.value = a;
      $$('input', p)[1].value = z;
    }
  });
  function download(title, cols, rows) {
    const quote = (x) => {
      const v = String(x ?? '');
      return '"' + (/^[=+@-]/.test(v) && !Number.isFinite(Number(v)) ? "'" : '') + v.replaceAll('"', '""') + '"';
    };
    const csv = [cols, ...rows.map((r, i) => cols.map((c) => (c === '序号' ? i + 1 : r[c])))]
      .map((a) => a.map(quote).join(','))
      .join('\r\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob(['\ufeff', csv], { type: 'text/csv;charset=utf-8' }));
    a.download = title + '.csv';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
  Object.assign(OA, {
    split,
    people,
    depts,
    jobs,
    choices,
    date,
    ymd,
    month,
    pad,
    button,
    action,
    tabBar,
    opts,
    select,
    parse,
    fields,
    field,
    values,
    fit,
    table,
    info,
    dialog,
    edit,
    confirm,
    picker,
    choicePicker,
    departmentItems,
    mountSinglePickers,
    batchPeople,
    download,
  });
})();
