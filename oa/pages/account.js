'use strict';
(() => {
  const { $, $$, esc, button, icon, dialog, fields, page, toast, split, org:O, orgTree:T } = OA;
  const parts = value => String(value || '').split('、').filter(Boolean);
  const unique = arr => [...new Set(arr.filter(Boolean))];
  const tag = (db,co) => co && db.corp[co]
    ? '<span class="org-tag" data-brand="'+esc(co)+'" title="'+esc(O.cname(db,co))+'">'+esc(O.shortName(db,co))+'</span>' : '';
  const companies = db => Object.values(db.corp).map(x=>({id:x.id,name:O.shortName(db,x.id),title:x.name}));
  const options = values => values.map(name=>({id:name,name}));
  function roles() {
    const base=split(OA.choices.角色).map(角色名称=>({角色名称,状态:'启用'}));
    return unique([...OA.dataset('角色管理',base).all().filter(r=>r.状态==='启用').map(r=>r.角色名称),
      ...split('招聘总监 报税专员 人力专员 资金主管 HRBP-查看工资权限 薪酬专员 招聘专员 招聘主管 招聘经理 普通管理员')]);
  }
  // 账号只按集团人员号关联档案。独立账号保存自己的主体和部门，不生成入职记录。
  function accounts(db=O.snapshot()) {
    const team=O.staff(db), rows=O.accountRows(team);
    return rows.map(a=>{
      const people=team.filter(x=>x.集团人员号===a._staff);
      const p=people.length===1 && rows.filter(x=>x._staff===a._staff).length===1 && people[0];
      const current=p && OA.records.periods(p).find(x=>x.状态==='在职');
      const co=p ? current?.co || p._workCo : a._co;
      const node=db.nodes[p?p._node:a._node];
      return {...a,_person:p?._id,_active:Boolean(p?._active),_co:co || '',_node:node?.id,
        _path:node?O.label(db,node):'',集团人员号:p?.集团人员号 || '',姓名:p?.姓名 || a.姓名,
        手机号:a.手机号 || a.手机 || p?.手机号 || '',主体:O.shortName(db,co),所属部门:node?.name || a.所属部门 || '',
        岗位:p?.岗位,入职日期:p?.入职时间 || a.入职日期,钉钉ID:current?.企业用户ID || a.钉钉ID || '',
        员工状态:p ? p._active?'在职':'离职' : '待关联'};
    });
  }
  // 部门选项按当前组织快照生成，路径仅用于展示。不同分支的重名部门可独立选择。
  function departments(db,cos=[]) {
    const all=O.nodes(db).filter(n=>n.enabled);
    const allowed=all.filter(n=>!cos.length || cos.includes(O.corp(db,n)));
    const visible=T.lineage(db,allowed);
    return all.filter(n=>visible.has(n.id)).map(n=>{
      const co=O.corp(db,n);
      return {id:n.id,name:n.name,parent:n.parent,code:n.code,title:O.label(db,n),
        suffix:co?'（'+O.shortName(db,co)+'）':'',selectable:!cos.length || cos.includes(co)};
    });
  }
  const pickField=(name,required=false)=>'<div class="field"><span class="label'+(required?' required':'')+'">'+
    esc(name)+'：</span><div class="control" data-choice="'+esc(name)+'"></div></div>';
  // 账号筛选、级联选部门、数据权限使用同一种选择器，值始终保存在所属表单中。
  function picker(host,name,items,initial,opts={}) {
    const multi=opts.multi!==false, selected=new Set(parts(initial));
    const byId=new Map(items.map(n=>[n.id,n])), children=new Map();
    for (const n of items) {
      const parent=byId.has(n.parent)?n.parent:'';
      if (!children.has(parent)) children.set(parent,[]);
      children.get(parent).push(n);
    }
    host.innerHTML='<div class="acc-choice"><input type="hidden" name="'+esc(name)+'">'+
      '<div class="acc-values"></div><button type="button" class="acc-trigger" aria-expanded="false" aria-label="'+esc(name)+'">'+icon('down')+'</button>'+
      '<div popover="auto" class="acc-pop" aria-label="'+esc(name)+'选项">'+
      '<input type="search" placeholder="搜索'+esc(name)+'" aria-label="搜索'+esc(name)+'"><div class="acc-levels"></div></div></div>';
    const box=$('.acc-choice',host), trigger=$('.acc-trigger',box), value=$('input[type=hidden]',box),
      display=$('.acc-values',box), pop=$('.acc-pop',box), search=$('input[type=search]',pop), levels=$('.acc-levels',pop);
    let path=[], observer, pressedOpen=false;
    function paint() {
      value.value=[...selected].join('、');
      display.innerHTML=selected.size?[...selected].map(k=>{
        const n=byId.get(k), text=n?.name || k;
        return '<span class="acc-value" title="'+esc(n?.title || text)+'">'+esc(text)+
          (multi?button('','icon','aria-label="移除'+esc(text)+'" data-remove="'+esc(k)+'"','close'):'')+'</span>';
      }).join(''):'<span class="acc-placeholder">'+esc(opts.placeholder || '请选择')+'</span>';
      box.classList.toggle('is-single',!multi);
    }
    function place() {
      const r=box.getBoundingClientRect();
      const below=innerHeight-r.bottom, above=r.top, up=below<300 && above>below;
      const width=Math.min(innerWidth-24,Math.max(r.width,Math.min(3,levels.childElementCount)*216+2));
      levels.style.setProperty('--columns',Math.min(levels.childElementCount,Math.max(1,Math.floor((width-2)/207))));
      Object.assign(pop.style,{width:width+'px',left:Math.max(12,Math.min(r.left,innerWidth-width-12))+'px',
        top:up?'auto':r.bottom+5+'px',bottom:up?innerHeight-r.top+5+'px':'auto',
        maxHeight:Math.max(100,(up?above:below)-16)+'px'});
    }
    function draw(reset=false) {
      const word=search.value.trim().toLowerCase();
      const matches=items.filter(n=>n.selectable!==false && [n.name,n.code,n.title].some(x=>x?.toLowerCase().includes(word)));
      const groups=word?[matches]:['',...path].map(k=>children.get(k)||[]);
      const previous=reset?[]:$$('.acc-level',levels).map(el=>el.scrollTop);
      levels.innerHTML=groups.map((group,i)=>'<div class="acc-level">'+(group.map(n=>{
        const k=esc(n.id), expand=!word && children.has(n.id), checked=selected.has(n.id);
        const text=n.name+(n.suffix || '')+(word && byId.has(n.parent)?' · '+byId.get(n.parent).name:'');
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
      if (!multi) selected.clear();
      if (selected.has(k)) selected.delete(k); else selected.add(k);
      paint();
      if (pop.matches(':popover-open')) {
        if (!multi) {pop.hidePopover();trigger.focus({preventScroll:true});}
        else {draw();search.focus({preventScroll:true});}
      }
      opts.onChange?.([...selected]);
    }
    function open() {
      if (pop.matches(':popover-open')) return pop.hidePopover();
      path=[];
      for(let n=byId.get([...selected][0]);n && byId.has(n.parent);n=byId.get(n.parent)) path.unshift(n.parent);
      search.value='';
      pop.showPopover({source:trigger});
      draw(true);
      search.focus({preventScroll:true});
    }
    // 原生弹层会在 click 之前自动收起，点击触发器第二次时不能立刻重开。
    box.onpointerdown=e=>{pressedOpen=pop.matches(':popover-open');};
    box.onclick=e=>{
      if (e.composedPath().includes(pop)) return;
      const remove=e.target.closest('[data-remove]');
      if (remove) change(remove.dataset.remove);
      else if(e.detail && pressedOpen) pop.hidePopover();
      else open();
    };
    pop.onbeforetoggle=e=>{
      const opened=e.newState==='open';
      trigger.setAttribute('aria-expanded',String(opened));
      observer?.abort();
      if (!opened) return;
      observer=new AbortController();
      const signal=observer.signal;
      window.addEventListener('resize',place,{signal});
      document.addEventListener('scroll',e=>{
        if (!pop.contains(e.target) && box.isConnected) place();
      },{capture:true,signal});
      box.closest('dialog')?.addEventListener('close',()=>observer.abort(),{signal});
    };
    search.oninput=()=>{path=[];draw(true);};
    search.onkeydown=e=>{
      if(e.key==='Enter') {
        e.preventDefault();
        const hits=$$('input[data-value]',levels);
        if(hits.length===1) change(hits[0].dataset.value);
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
      } else change(el.dataset.value);
    };
    paint();
  }

  function avatar(f,src) {
    const el=$('[data-avatar]',f), input=$('input[type=file]',el), view=$('[data-preview]',el);
    let busy=false;
    function paint() {
      view.innerHTML=src?'<img alt="账号头像" src="'+esc(src)+'">':icon('plus');
      view.setAttribute('aria-label',src?'预览头像':'上传头像');
      $('[data-picture-actions]',el).hidden=!src;
    }
    view.onclick=()=>{
      if(!src) return input.click();
      dialog('查看头像','<img class="acc-photo" src="'+esc(src)+'" alt="头像">',null,{width:360,modal:true});
    };
    $('[data-replace]',el).onclick=()=>input.click();
    $('[data-erase]',el).onclick=()=>{src='';paint();};
    input.onchange=async()=>{
      const file=input.files[0];
      if(!file)return;
      input.value='';
      if (!['image/png','image/jpeg','image/webp'].includes(file.type)) return toast('请选择 JPG、PNG 或 WebP 图片',true);
      busy=true;
      view.disabled=true;
      try {
        const bitmap=await createImageBitmap(file);
        const size=Math.min(bitmap.width,bitmap.height), canvas=document.createElement('canvas');
        canvas.height=canvas.width=Math.min(size,160);
        canvas.getContext('2d').drawImage(bitmap,(bitmap.width-size)/2,(bitmap.height-size)/2,size,size,0,0,canvas.width,canvas.height);
        bitmap.close();
        src=canvas.toDataURL('image/webp',.84);
        paint();
      } catch {toast('无法读取图片，请重新选择',true);}
      finally {busy=false;view.disabled=false;}
    };
    paint();
    return ()=>busy?null:src;
  }
  function accountForm(r,c) {
    const db=O.snapshot(), staff=O.staff(db);
    const team=staff.filter(p=>p._active && !c.data.some(x=>x._staff===p.集团人员号 && x._id!==r?._id));
    const linked=staff.find(p=>p._id===r?._person);
    const canLink=!linked && team.length;
    const form='<div class="form double acc-form">'+
      (canLink?'<div class="full">'+O.select('关联员工',team.map(p=>[p.集团人员号,p.姓名+' · '+p.集团人员号+' · '+p.部门]),'','暂不关联',false)+'</div>':'')+
      fields('!姓名:text:请输入员工姓名 密码:password:请输入密码 !手机:tel:请输入手机号 工作机:tel:请输入手机号',{...r,手机:r?.手机号})+
      '<div class="acc-job" data-job></div><div class="field acc-avatar" data-avatar><span class="label">头像：</span>'+
      '<div><input type="file" accept="image/jpeg,image/png,image/webp" hidden>'+
      button('','acc-upload','data-preview')+'<div class="hstack" data-picture-actions>'+
      button('更换','link','data-replace')+button('移除','link danger','data-erase')+'</div></div></div></div>';
    let photo;
    dialog(r?'修改账号':'新增账号',form,(v,f)=>{
      const staffId=linked?.集团人员号 || v.关联员工 || '';
      const person=staffId && O.staff().find(x=>x.集团人员号===staffId);
      if(staffId && (!person || accounts().some(x=>x._staff===staffId && x._id!==r?._id)))
        return O.problem('员工关联已变化，请重新核对');
      if(!person && !v.部门) {
        $('.acc-trigger',f).focus();
        return O.problem('请选择部门');
      }
      const src=photo();
      if (src===null) return O.problem('正在读取头像，请稍候');
      const co=person?person._workCo:v.主体, node=person?person._node:v.部门;
      if (!person) {
        const latest=O.snapshot(), n=latest.nodes[node];
        if (!n?.enabled || !latest.corp[co]?.enabled || O.corp(latest,n)!==co)
          return O.problem('部门与主体不匹配，请重新选择');
      }
      const patch={...(!r?{ID:Math.max(1000,...c.data.map(x=>+x.ID||0))+1,状态:'启用',所属角色:'员工'}:{}),
        姓名:person?.姓名 || v.姓名,手机:v.手机,手机号:v.手机,工作机:v.工作机,_staff:staffId,
        _co:co,_node:node,入职日期:person?.入职时间 || v.入职日期,_avatar:src};
      return c.save(r,patch,v.密码?'账号已保存，演示密码不留存':'账号已保存');
    },{modal:true,width:720,init(f,d){
      d.classList.add('acc-editor');
      const el=f.elements, job=$('[data-job]',f);
      el.密码.autocomplete='new-password';
      photo=avatar(f,r?._avatar || '');
      function render(p) {
        el.姓名.readOnly=!!p;
        if(p) {
          job.innerHTML=fields('主体:view',{主体:O.shortName(O.snapshot(),p._workCo)})+
            '<div class="field"><span class="label">部门：</span><div class="control">'+
            '<output title="'+esc(p.组织路径)+'">'+esc(p.部门)+'</output>'+
            (p._active && linked?button('调动','link','data-transfer-account'):'')+'</div></div>'+
            fields('岗位:view 入职日期:view',{岗位:p.岗位,入职日期:p.入职时间});
          const transfer=$('[data-transfer-account]',job);
          if(transfer) transfer.onclick=()=>OA.transferUI.start(p._id,()=>{
            c.render();
            if(d.open) render(O.staff().find(x=>x._id===p._id));
          });
          return;
        }
        job.innerHTML=O.select('主体',O.corpOptions(db,true),r?._co || '','请选择主体')+
          pickField('部门',true)+fields('!入职日期:date',r||{});
        const corp=el.主体;
        if(r?._co) {
          corp.disabled=true;
          corp.removeAttribute('required');
          corp.insertAdjacentHTML('afterend','<input type="hidden" name="主体" value="'+esc(r._co)+'">');
        }
        const fill=(id='')=>{
          const opts=departments(db,corp.value?[corp.value]:O.corpOptions(db).map(([key])=>key));
          picker($('[data-choice="部门"]',job),'部门',opts,id,{multi:false,placeholder:'请选择部门',
            onChange:([id])=>{corp.value=O.corp(db,db.nodes[id]);}});
        };
        corp.onchange=()=>fill();
        fill(r?._node);
      }
      render(linked);
      if(canLink) el.关联员工.onchange=()=>{
        const p=team.find(x=>x.集团人员号===el.关联员工.value);
        el.姓名.value=p?.姓名 || r?.姓名 || '';
        el.手机.value=p?.手机号 || r?.手机号 || '';
        render(p);
      };
    }});
  }

  // 页面权限依据本地菜单，账号管理细化到“列表”下各操作；旧版按页保存的选项继续读取。
  function functionTree() {
    const group=(name,children)=>({name,children});
    const actions={
      账号管理:'状态 更新 删除 超管 权限 提交 编辑 新增 全匹配姓名搜索 调动',
      集团组织架构:'查看 添加 编辑 迁移 启用 禁用 操作日志',
      钉钉主体管理:'查看 添加 编辑 绑定 解绑 同步',
      员工档案:'查看 编辑 导入 导出 调动',角色管理:'查看 新增 编辑 删除 状态',调动管理:'查看 发起调动 发起迁移 移出原主体 撤销 导出',
    };
    const block=['菜单管理','角色管理','账号管理','集团组织架构','岗位管理'];
    function entry(name) {
      return group(name,[group('列表',split(actions[name] || '查看 新增 编辑 删除 导入 导出').map(action=>({name:action,menu:name})))]);
    }
    return [...OA.groups.slice(1)].sort(([a],[b])=>Number(b==='系统')-Number(a==='系统')).map(([name])=>{
      const menus=Object.values(OA.routes).filter(x=>x.group===name).map(x=>x.name);
      return group(name,name==='系统'?[group('权限设置',block.map(entry)),...menus.filter(x=>!block.includes(x)).map(entry)]:menus.map(entry));
    });
  }
  function formTree() {
    return ['员工档案','入职管理','薪酬核算','假勤审批'].map(name=>({name,children:split(({
      员工档案:'基本信息 工作信息 薪资信息 劳动合同 社保信息',入职管理:'基本信息 工作信息 入职资料',
      薪酬核算:'基本工资 绩效工资 奖金 扣款 实发工资',假勤审批:'请假 出差 加班 补卡',
    })[name]).map(field=>({name:field,menu:name}))}));
  }
  function permissionTree(host,items,initial,legacy,tab) {
    const nodes=[], selected=new Set(initial?.map(key=>key.replace('/调动记录/','/调动管理/'))), opened=new Set();
    function build(x,parent) {
      const node={...x,parent,i:nodes.length,key:(parent?parent.key+'/':'')+x.name,depth:parent?parent.depth+1:0};
      nodes.push(node);
      node.kids=(x.children||[]).map(child=>build(child,node));
      node.leaves=node.kids.length?node.kids.flatMap(k=>k.leaves):[node.key];
      const previous=x.menu==='调动管理'?'调动记录':x.menu;
      if(!initial && x.menu && (legacy?.[x.menu+tab] ?? legacy?.[previous+tab])?.[x.name]==='是') selected.add(node.key);
      return node;
    }
    items.forEach(n=>build(n,null));
    host.innerHTML='<div class="tools acc-find"><input type="search" placeholder="请输入" aria-label="查找'+tab+'">'+
      button('查找','primary','data-find')+button('定位','primary','data-locate disabled')+
      '<span class="muted" aria-live="polite"></span></div><div class="acc-rights"></div>';
    const input=$('input',host), find=$('[data-find]',host), locate=$('[data-locate]',host),
      note=$('.acc-find span',host), tree=$('.acc-rights',host);
    let hits=[],pos=-1;
    function render() {
      const top=tree.scrollTop;
      const results=[];
      function row(n) {
        const count=n.leaves.filter(k=>selected.has(k)).length;
        results.push('<div class="org-line acc-right'+(hits[pos]===n?' located':'')+'" style="--depth:'+n.depth+'">'+
          T.arrow({branch:n.kids.length,open:opened.has(n.i),n:{id:n.i,name:n.name}},'branch')+
          '<label class="check"><input type="checkbox" data-right="'+n.i+'" '+(count===n.leaves.length?'checked':'')+
          (count && count<n.leaves.length?' data-partial':'')+'><span'+(hits.includes(n)?' class="danger"':'')+'>'+esc(n.name)+'</span></label></div>');
        if(opened.has(n.i)) n.kids.forEach(row);
      }
      nodes.filter(n=>!n.parent).forEach(row);
      tree.innerHTML=results.join('');
      $$('[data-partial]',tree).forEach(el=>{el.indeterminate=true;});
      tree.scrollTop=top;
    }
    const focus=(i,attr)=>$('['+attr+'="'+i+'"]',tree)?.focus({preventScroll:true});
    tree.onclick=e=>{
      const b=e.target.closest('[data-branch]');
      if(!b)return;
      T.flip(opened,+b.dataset.branch);
      render();
      focus(b.dataset.branch,'data-branch');
    };
    tree.onchange=e=>{
      const el=e.target, node=nodes[+el.dataset.right];
      node.leaves.forEach(key=>el.checked?selected.add(key):selected.delete(key));
      render();
      focus(node.i,'data-right');
    };
    function reveal() {
      for(let n=hits[pos].parent;n;n=n.parent) opened.add(n.i);
      render();
      $('.located',tree).scrollIntoView({block:'nearest'});
      note.textContent=(pos+1)+' / '+hits.length;
    }
    input.oninput=()=>{
      pos=-1;hits=[];locate.disabled=true;note.textContent='';render();
    };
    find.onclick=()=>{
      const q=input.value.trim().toLowerCase();
      if(!q) {input.focus();note.textContent='请输入查找内容';return;}
      hits=nodes.filter(x=>x.name.toLowerCase().includes(q));
      locate.disabled=!hits.length;
      if(!hits.length) {note.textContent='未找到匹配项';return;}
      pos=0;
      reveal();
    };
    locate.onclick=()=>{pos=(pos+1)%hits.length;reveal();};
    input.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();(hits.length?locate:find).click();}};
    render();
    return ()=>[...selected];
  }

  function dataScope(panel,db,saved) {
    const categories=[{id:'招聘',name:'招聘'},{id:'人事',name:'人事'},{id:'考勤',name:'考勤'},
      ...['招聘需求','候选人'].map(name=>({id:name,name,parent:'招聘'})),
      ...['在职员工','离职员工'].map(name=>({id:name,name,parent:'人事'})),
      ...['假勤审批','打卡记录'].map(name=>({id:name,name,parent:'考勤'}))];
    const lists={
      搜索日期:options(split('本月 上月 前两个月 前三个月 半年 一年 不限制日期')),
      主体:companies(db),部门:[],分类:categories,
      渠道:options(split('W D 全国 A 线下渠道 其他 小程序 微信')),
      信息归属:options(split('仅自身 含下属 不限于自身')),报表归属:options(split('仅自身 不限于自身')),
    };
    const keys=Object.keys(lists);
    panel.innerHTML='<div class="form acc-scope">'+keys.map(k=>pickField(k)).join('')+'</div>';
    const slot=k=>$('[data-choice="'+k+'"]',panel);
    function fillDept(cos,first=false) {
      const current=first?parts(saved.部门):parts($('input[type=hidden]',slot('部门')).value);
      const items=departments(db,cos), next=current.filter(k=>items.some(x=>x.id===k && x.selectable));
      picker(slot('部门'),'部门',items,next.join('、'),{placeholder:'请输入'});
      if(!first && current.length>next.length) toast('已移除不在所选主体内的部门');
    }
    for (const k of keys) if(k!=='部门') picker(slot(k),k,lists[k],saved[k],{
      placeholder:k==='分类'?'请输入':'请选择',onChange:k==='主体'?cos=>fillDept(cos):undefined,
    });
    fillDept(parts(saved.主体),true);
    return ()=>Object.fromEntries(keys.map(k=>[k,$('input[type=hidden]',slot(k)).value]));
  }
  function permissions(r,c) {
    const tabs=['所属角色','页面功能权限','数据权限','表单权限'], access=r._access || {}, assigned=parts(r.所属角色);
    let collectPages, collectForms, collectData;
    const body=OA.tabBar(tabs,tabs[0],'access')+
      tabs.map((t,i)=>'<section role="tabpanel" aria-label="'+t+'" '+(i?'hidden':'')+'></section>').join('');
    dialog('编辑'+r.姓名+'的权限',body,(v,f)=>{
      const selected=$$('[data-role]:checked',f).map(el=>el.value);
      return c.save(r,{所属角色:selected.join('、'),_access:{pages:collectPages(),forms:collectForms(),scope:collectData()}},'权限已保存');
    },{width:1052,init(f,d){
      d.classList.add('acc-permissions');
      const panels=$$('[role=tabpanel]',f), buttons=$$('[data-access]',f);
      panels[0].innerHTML='<div class="acc-roles">'+unique([...roles(),...assigned]).map(name=>
        '<label class="check"><input type="checkbox" data-role value="'+esc(name)+'" '+(assigned.includes(name)?'checked':'')+'>'+esc(name)+'</label>'
      ).join('')+'</div>';
      collectPages=permissionTree(panels[1],functionTree(),access.pages,r._permissions,tabs[1]);
      collectData=dataScope(panels[2],O.snapshot(),access.scope || {});
      collectForms=permissionTree(panels[3],formTree(),access.forms,r._permissions,tabs[3]);
      buttons.forEach((b,i)=>b.onclick=()=>{
        panels.forEach((el,j)=>{el.hidden=i!==j;buttons[j].setAttribute('aria-selected',i===j);});
      });
    }});
  }
  function filters(c,db) {
    const form=$('.filters',page), tools=$('.tools',form);
    $('.conditions',form).append(tools);
    tools.prepend($('[data-act="重置"]',tools));
    $$('svg',tools).forEach(s=>s.remove());
    const role=form.elements.角色.closest('.control'), corp=form.elements.主体.closest('.control');
    const choices=unique([...roles(),...c.data.flatMap(r=>parts(r.所属角色))]);
    role.innerHTML=OA.select('角色',choices,c.q.角色);
    picker(corp,'主体',companies(db),c.q.主体,{onChange:cos=>{
      const org=db.nodes[c.dept], co=O.corp(db,org);
      if(co && !cos.includes(co)) {
        c.dept='';
        $('.acc-nav [aria-pressed=true]',page)?.setAttribute('aria-pressed','false');
      }
    }});
    form.onsubmit=()=>{$('.listing .grid',page).scrollTop=0;};
    const jump=$('[data-jump]',page);
    jump.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();jump.blur();}};
  }
  function sidebar(c,db) {
    const tree=$('.account-page > .tree',page), all=O.nodes(db);
    tree.classList.remove('tree');
    tree.classList.add('acc-nav');
    const opened=c.branches ||= new Set(all.filter(n=>O.path(db,n).length<=2 || n.id==='SOUTH').map(n=>n.id));
    tree.innerHTML='<input type="search" placeholder="搜索部门" aria-label="部门搜索"><div class="acc-orgs"></div>';
    const input=$('input',tree), list=$('.acc-orgs',tree);
    input.value=c.treeQuery || '';
    function render(){
      const q=input.value.trim().toLowerCase(), top=list.scrollTop;
      const visible=q?T.lineage(db,all.filter(n=>[n.name,n.code,n.通讯录 && O.shortName(db,n.通讯录)].some(x=>x?.toLowerCase().includes(q)))):null;
      const rows=T.flatten(all,q?new Set(all.map(n=>n.id)):opened,visible);
      list.innerHTML=rows.map(row=>{
        const n=row.n;
        return '<div class="org-line" style="--depth:'+row.depth+'">'+T.arrow(row,'branch')+
          '<button type="button" data-unit="'+esc(n.id)+'" aria-pressed="'+(c.dept===n.id)+'" title="'+esc(O.label(db,n))+'">'+
          esc(n.name)+tag(db,n.通讯录)+'</button></div>';
      }).join('')||'<div class="acc-empty">未找到部门</div>';
      list.scrollTop=top;
    }
    input.oninput=()=>{c.treeQuery=input.value;render();};
    list.onclick=e=>{
      const b=e.target.closest('button');
      if(!b)return;
      if (b.dataset.branch) {
        if(input.value) {
          c.treeQuery=input.value='';
          O.path(db,db.nodes[b.dataset.branch]).forEach(n=>opened.add(n.id));
        }
        T.flip(opened,b.dataset.branch);
        render();return;
      }
      const id=b.dataset.unit, co=O.corp(db,db.nodes[id]);
      c.dept=c.dept===id?'':id;
      c.q={...OA.values($('.filters',page)),主体:c.dept?co:''};
      c.treeScroll=list.scrollTop;
      c.reset();
      $('.listing .grid',page).scrollTop=0;
    };
    list.onscroll=()=>{c.treeScroll=list.scrollTop;};
    render();
    list.scrollTop=c.treeScroll || 0;
  }
  function superUser(r,c) {
    const text=r._admin?'取消超管':'设置超管';
    OA.confirm(text,'确定'+(r._admin?'取消':'授予')+'「'+r.姓名+'」的超级管理员权限吗？',()=>
      c.save(r,{_admin:!r._admin},r._admin?'已取消超管':'已设置超管'));
  }
  function moreActions(c) {
    const grid=$('.listing .grid',page);
    let left,top;
    $$('[data-act="更多"]',grid).forEach((trigger,i)=>{
      const r=c.rows[i], menu=document.createElement('div');
      menu.className='acc-more-menu';
      menu.popover='auto';
      menu.innerHTML=(r._active?OA.action('调动'):'')+
        OA.action(r._admin?'取消超管':'设置超管')+OA.action('删除','link danger');
      trigger.closest('td').append(menu);
      trigger.insertAdjacentHTML('beforeend',icon('down'));
      trigger.popoverTargetElement=menu;
      // 由原生弹层处理开合，菜单内各项仍复用当前账号行的操作。
      trigger.onclick=e=>e.stopPropagation();
      menu.onbeforetoggle=e=>{
        if(e.newState!=='open')return;
        left=grid.scrollLeft;
        top=grid.scrollTop;
        const rect=trigger.getBoundingClientRect();
        const above=innerHeight-rect.bottom<menu.childElementCount*32+20;
        Object.assign(menu.style,{
          right:Math.max(8,Math.min(innerWidth-rect.right,innerWidth-120))+'px',
          top:above?'auto':rect.bottom+5+'px',
          bottom:above?innerHeight-rect.top+5+'px':'auto',
        });
      };
      menu.onclick=e=>{
        if (!e.target.closest('button')) return;
        menu.hidePopover();
        trigger.focus({preventScroll:true});
      };
    });
    grid.addEventListener('scroll',()=>{
      if (grid.scrollTop!==top || grid.scrollLeft!==left) $('.acc-more-menu:popover-open',grid)?.hidePopover();
    });
  }
  OA.register('账号管理',()=>{
    let db;
    return {
      all:()=>accounts(db=O.snapshot()),tree:true,size:20,
      filter:(r,c)=>!c.dept || O.within(db,db.nodes[r._node],c.dept),
      filters:'关键字:text:关键字搜索 钉钉ID:text:搜索 角色:@+角色 员工状态:在职|离职|待关联 状态:全部|正常|禁用 主体:@+主体',
      alias:{角色:'所属角色',主体:r=>r._co,状态:r=>r.状态==='启用'?'正常':r.状态,
        关键字:r=>[r.姓名,r.ID,r.手机号,r.工作机,r.集团人员号,r._path,r.岗位,r.主体].join(' ')},
      search:'查看',cols:'序号 ID 姓名 手机号 主体 所属部门 所属角色 入职日期 钉钉ID 员工状态 状态',
      minWidths:{序号:42,ID:46,姓名:56,手机号:90,主体:76,所属部门:78,所属角色:68,入职日期:84,钉钉ID:80,员工状态:66,状态:52},
      tools:'添加账号',switches:'状态',
      ops:'编辑 权限 更多',
      disabled:(r,a)=>r._admin && a==='权限',
      cell(r,k) {
        if (k==='手机号') return esc((r.手机号 || '—').replace(/^(\d{3})\d{4}(\d{4})$/,'$1****$2'));
        if (k==='主体') return tag(db,r._co) || '—';
        if (k==='所属部门') return '<span title="'+esc([r._path,r.岗位].filter(Boolean).join(' · '))+'">'+esc(r[k] || '—')+'</span>';
        if (k==='所属角色') return '<div class="acc-role-cell">'+esc(r[k] || '—')+'</div>';
        if (k==='员工状态') return '<span class="org-tag" data-brand="'+({在职:'B',离职:'D'}[r[k]] || 'A')+'">'+esc(r[k])+'</span>';
      },
      ready(c) {
        $('.split',page).classList.add('account-page');
        filters(c,db); sidebar(c,db); moreActions(c);
        OA.transfers.watch($('.listing',page),c.render);
      },
      actions:{
        添加账号:accountForm,编辑:accountForm,权限:permissions,设置超管:superUser,取消超管:superUser,
        调动:(r,c)=>OA.transferUI.start(r._person,c.render),
        删除:(r,c)=>OA.confirm('删除账号','确定删除「'+r.姓名+'」的账号吗？员工档案和任职记录将保留。',()=>c.save(r,null,'账号已删除'),'删除'),
        切换:(r,c)=>{
          const action=r.状态==='启用'?'禁用':'启用';
          OA.confirm(action+'账号','确定'+action+'「'+r.姓名+'」的账号吗？',()=>c.save(r,{状态:action},'账号已'+action));
        },
        重置:(_,c)=>{
          c.treeQuery=c.dept='';c.treeScroll=0;c.q={};c.branches=null;
          $('.listing .grid',page).scrollTop=0;c.reset();
        },
      },
    };
  });
})();
