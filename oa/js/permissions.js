'use strict';
(() => {
  const {$,$$,esc,button,split,toast,org:O,orgTree:T,choicePicker:picker}=OA;
  const parts = value => String(value || '').split('、').filter(Boolean);
  const companies = db => Object.values(db.corp).map(x=>({id:x.id,name:O.shortName(db,x.id),title:x.name}));
  const options = values => values.map(name=>({id:name,name}));
  // 部门选项按当前组织快照生成，路径仅用于展示。不同分支的重名部门可独立选择。
  function departments(db,cos=[],showCompany=true) {
    const all=O.nodes(db).filter(n=>n.enabled);
    const allowed=all.filter(n=>!cos.length || cos.includes(O.corp(db,n)));
    const visible=T.lineage(db,allowed);
    return all.filter(n=>visible.has(n.id)).map(n=>{
      const co=O.corp(db,n);
      return {id:n.id,name:n.name,parent:n.parent,code:n.code,title:O.label(db,n),
        suffix:showCompany && co?'（'+O.shortName(db,co)+'）':'',selectable:!cos.length || cos.includes(co)};
    });
  }
  const pickField=(name,required=false)=>'<div class="field"><span class="label'+(required?' required':'')+'">'+
    esc(name)+'：</span><div class="control" data-choice="'+esc(name)+'"></div></div>';

  // 页面权限依据本地菜单，账号管理细化到“列表”下各操作；旧版按页保存的选项继续读取。
  function functionTree() {
    const group=(name,children)=>({name,children});
    const actions={
      账号管理:'状态 更新 删除 超管 权限 提交 编辑 新增 全匹配姓名搜索 调动',
      部门管理:'查看 添加 编辑 迁移 启用 禁用 操作日志',
      主体管理:'查看 添加 编辑 绑定 解绑 同步',
      合同管理:'查看 更新合同信息 导出',
      员工档案:'查看 编辑 导入 导出 调动',角色管理:'查看 新增 编辑 删除 状态',调动管理:'查看 发起调动 发起迁移 移出原主体 撤销 导出',
    };
    const block=['菜单管理','角色管理','账号管理','部门管理','岗位管理'];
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
      const node={...x,parent,i:nodes.length,key:(parent?parent.key+'/':'')+OA.permissionKey(x.name),depth:parent?parent.depth+1:0};
      nodes.push(node);
      node.kids=(x.children||[]).map(child=>build(child,node));
      node.leaves=node.kids.length?node.kids.flatMap(k=>k.leaves):[node.key];
      const previous=x.menu==='调动管理'?'调动记录':OA.permissionKey(x.menu);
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

  function dataScope(panel,db,saved,includeCompany) {
    const categories=[{id:'招聘',name:'招聘'},{id:'人事',name:'人事'},{id:'考勤',name:'考勤'},
      ...['招聘需求','候选人'].map(name=>({id:name,name,parent:'招聘'})),
      ...['在职员工','离职员工'].map(name=>({id:name,name,parent:'人事'})),
      ...['假勤审批','打卡记录'].map(name=>({id:name,name,parent:'考勤'}))];
    const lists={
      搜索日期:options(split('本月 上月 前两个月 前三个月 半年 一年 不限制日期')),
      ...(includeCompany?{主体:companies(db)}:{}),部门:[],分类:categories,
      渠道:options(split('W D 全国 A 线下渠道 其他 小程序 微信')),
      信息归属:options(split('仅自身 含下属 不限于自身')),报表归属:options(split('仅自身 不限于自身')),
    };
    const keys=Object.keys(lists);
    panel.innerHTML='<div class="form acc-scope">'+keys.map(k=>pickField(k)).join('')+'</div>';
    const slot=k=>$('[data-choice="'+k+'"]',panel);
    function fillDept(cos,first=false) {
      const current=first?parts(saved.部门):parts($('input[type=hidden]',slot('部门')).value);
      const items=departments(db,cos,includeCompany), next=current.filter(k=>items.some(x=>x.id===k && x.selectable));
      picker(slot('部门'),'部门',items,next.join('、'),{placeholder:'请输入'});
      if(!first && current.length>next.length) toast('已移除不在所选主体内的部门');
    }
    for (const k of keys) if(k!=='部门') picker(slot(k),k,lists[k],saved[k],{
      placeholder:k==='分类'?'请输入':'请选择',onChange:k==='主体'?cos=>fillDept(cos):undefined,
    });
    fillDept(includeCompany?parts(saved.主体):[],true);
    return ()=>Object.fromEntries(keys.map(k=>[k,$('input[type=hidden]',slot(k)).value]));
  }

  function panels(tabs) {
    return OA.tabBar(tabs,tabs[0],'access')+
      tabs.map((t,i)=>'<section role="tabpanel" aria-label="'+t+'" '+(i?'hidden':'')+'></section>').join('');
  }
  function mount(f,r,{includeCompany=false}={}) {
    const access=r?._access||{},legacy=r?._permissions;
    const sections=$$('[role=tabpanel]',f),buttons=$$('[data-access]',f);
    const panel=name=>sections.find(el=>el.getAttribute('aria-label')===name);
    const pages=permissionTree(panel('页面功能权限'),functionTree(),access.pages,legacy,'页面功能权限');
    const scope=dataScope(panel('数据权限'),O.snapshot(),access.scope||{},includeCompany);
    const forms=permissionTree(panel('表单权限'),formTree(),access.forms,legacy,'表单权限');
    buttons.forEach((b,i)=>b.onclick=()=>{
      sections.forEach((el,j)=>{el.hidden=i!==j;buttons[j].setAttribute('aria-selected',i===j);});
    });
    return ()=>({pages:pages(),scope:scope(),forms:forms()});
  }
  OA.permissions={companies,departments,pickField,parts,panels,mount};
})();
