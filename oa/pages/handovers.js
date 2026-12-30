'use strict';
(() => {
  const {$,org:O,transfers:T,handovers:H,transferUI:U,esc,button,table,info,dialog} = OA;
  const checks=OA.transferChecks;
  function progress(b) {
    if (['已撤销','已完成'].includes(b.stage)) return b.stage;
    return b.members.some(m=>T.canExit(m.order))?'待移出':'进行中';
  }
  const clean = (s) => String(s || '').replaceAll('组织调整','组织迁移').replaceAll('门店交割','组织迁移').replaceAll('交割','调整').replaceAll('随店','涉及').replaceAll('竞拍','归属');
  function historical() {
    const e=O.events().find((x)=>x.id==='ORG-001');
    const db=O.snapshot(e.at),members=O.staff(db).filter((p)=>p._active && O.within(db,db.nodes[p._node],e.node))
      .map((p)=>({person:p._id,number:p.OA编号,name:p.姓名,job:p.岗位,dept:p.部门,from:{co:'B'},to:{co:'A'}}));
    return {id:e.id,name:e.label,store:e.node,at:e.at,event:e,why:e.reason,stage:'已完成',members,visitors:[],
      from:{name:'广州二区',corp:'半角'},to:{name:'广州一区',corp:'贝颜'},log:[]};
  }
  const find=(id)=>id==='ORG-001'?historical():H.find(id);
  const corp=(x)=>x.co?T.label(x):x.corp || '未绑定';
  const pair=(a,b)=>a===b?a:a+' → '+b;
  const shift=(b)=>pair(corp(b.from),corp(b.to));
  const orgName=(b)=>pair(b.name,b.trace?.newName || b.name);
  function header(b) {
    const time=b.event?'组织变更时间':b.moveAfterExit?'发起时间':'计划生效';
    const link=b.change?.link;
    const scope=link?{钉钉部门:link.rows[0].name,同步方向:link.direction}:{上级组织:pair(b.from.name,b.to.name)};
    return '<div class="tools batch-title"><h3>'+esc(orgName(b))+'</h3>'+checks.badge(progress(b))+
      '<small class="muted">'+esc(b.id)+'</small></div>'+
      info({...scope,钉钉主体:shift(b),随迁人数:b.members.filter(changesCompany).length,[time]:T.stamp(b.event?.at || (b.moveAfterExit?b.created:b.at)),迁移原因:clean(b.why)});
  }

  const orderOf=(m)=>m.order || m.input;
  // 按员工实际继承的钉钉主体判断，兼容只有前后主体、没有调动单的历史记录。
  const changesCompany=(m)=>{
    const {from,to}=orderOf(m) || m;
    return from?.co && to?.co && from.co!==to.co;
  };
  function previewRoster(root,b,view,refresh) {
    const people=b.members.filter(m=>m.excluded || changesCompany(m));
    const stays=view.stays ||= {};
    const db=O.snapshot(b.at);
    root.insertAdjacentHTML('beforeend','<div class="tools employee-query"><h3>迁移员工 · 已选 '+
      people.filter(m=>!m.excluded).length+' / '+people.length+' 人</h3>'+
      '<input type="search" aria-label="搜索员工" placeholder="姓名、OA编号或部门" value="'+esc(view.keyword || '')+'"></div>'+
      '<div class="move-grid" data-move-preview></div>');
    const grid=$('[data-move-preview]',root), search=$('input[type=search]',root);
    const redraw=()=>{view.scroll=$('.grid',grid)?.scrollTop; refresh();};
    function draw() {
      const list=people.filter(m=>[m.name,m.number,m.dept].join(' ').toLowerCase().includes(search.value.toLowerCase().trim()));
      const cols='随迁 员工姓名 OA编号 所属部门 岗位 新主体状态'+(people.some(m=>m.excluded)?' 留任部门':'');
      grid.innerHTML=table(cols,list,(m,k,i)=>{
        if (k==='随迁') return '<input type="checkbox" aria-label="随迁 '+esc(m.name)+'" data-move="'+i+'" '+(m.excluded?'':'checked')+'>';
        if (k==='留任部门') {
          if (!m.excluded) return '—';
          const options=O.orgOptions(db,n=>!b.scope.includes(n.id) && O.corp(db,n)===m.from.co);
          return '<select data-stay="'+i+'" aria-label="'+esc(m.name)+'留任部门"><option value="">选择留任部门</option>'+
            options.map(([id,name])=>'<option value="'+esc(id)+'" '+(stays[m.person]===id?'selected':'')+'>'+esc(name)+'</option>').join('')+'</select>';
        }
        if (k==='新主体状态') return m.excluded?'不随迁':m.input?.member.uid?'已加入':'待推送';
        return esc(({员工姓名:m.name,OA编号:m.number,所属部门:m.dept,岗位:m.job})[k]);
      });
      grid.onchange=e=>{
        const d=e.target.dataset;
        if (d.move!=null) {
          const id=list[d.move].person;
          if (e.target.checked) delete stays[id]; else stays[id]='';
        } else if (d.stay!=null) stays[list[d.stay].person]=e.target.value;
        else return;
        redraw();
      };
      $('.grid',grid).scrollTop=view.scroll || 0;
    }
    search.oninput=()=>{view.keyword=search.value;view.scroll=0;draw();};
    search.onkeydown=e=>{if(e.key==='Enter') e.preventDefault();};
    draw();
  }
  function roster(root,b,view,refresh) {
    const orders=b.members.map(m=>m.order).filter(Boolean);
    if (orders.length) OA.transferChecks.roster(root,orders,view,refresh);
    else {
      const rows=b.members.filter(changesCompany);
      if (rows.length) root.insertAdjacentHTML('beforeend',table('姓名 OA编号 部门',rows,(m,k)=>esc(({姓名:m.name,OA编号:m.number,部门:m.dept})[k])));
    }
  }
  function preview(f,change,error='',refresh) {
    const area=$('[data-impact]',f), submit=$('button[type=submit]',f);
    submit.textContent='确认迁移';
    submit.disabled=true;
    area.replaceChildren();
    if (!change && !error) return;
    const key=JSON.stringify([change?.node,change?.patches?.[0]?.[2]?.parent]);
    if (area.dataset.key!==key) area.view={};
    area.dataset.key=key;
    const result=error?{error}:H.plan({...change,stays:area.view?.stays || {}});
    if (result.error) {
      area.innerHTML='<p class="note danger">'+esc(result.error)+'</p>';
      return;
    }
    const {b}=result, cross=b.members.some(m=>m.excluded || changesCompany(m));
    if (b.members.some(m=>m.input && !m.input.member.uid)) submit.textContent='推送入职';
    if (b.issues.length) area.innerHTML='<p class="note danger">'+esc(b.issues.join('；'))+'</p>';
    if (change.rebind) {
      const rows=b.members.filter(changesCompany);
      area.innerHTML+='<h3>随迁员工（'+rows.length+'）</h3>'+(rows.length?
        '<div class="move-grid">'+table('姓名 OA编号 部门 岗位',rows,(m,k)=>esc(({姓名:m.name,OA编号:m.number,部门:m.dept,岗位:m.job})[k]))+'</div>':
        '<p class="note">无需迁移员工，确认后立即换绑。</p>');
    } else if (cross) {
      if (b.groups.length>1) area.insertAdjacentHTML('beforeend',info({目标考勤组:b.groups.map(g=>g.name+(g.error?'（'+g.error+'）':g.create?'（自动创建）':'')).join('、')}));
      previewRoster(area,b,area.view,refresh);
    }
    submit.disabled=!!b.issues.length;
    return b;
  }
  async function submit(b,v,done,f) {
    if (!b || b.issues.length) return O.problem('请先核对迁移内容');
    if (!await OA.transferChecks.confirmPlan(b,f)) return false;
    const saved=await H.submit({...b,change:{...b.change,reason:v.变更原因}});
    if (!saved) return false;
    done(b.store);
    const sent=saved.members.filter(m=>m.order?.member.tmpUserId).length;
    OA.toast(saved.stage==='已完成'?(saved.change.rebind?'已换绑':'组织迁移已完成'):sent?'已推送 '+sent+' 人至新主体待入职':'已生成迁移单');
    if (saved.stage==='已完成' || !f.isConnected) return true;
    const view={};
    const drawer=f.closest('dialog');
    drawer.dataset.transferRef=saved.id;
    drawer.style.setProperty('--width','1120px');
    const title='组织迁移办理';
    drawer.setAttribute('aria-label',title);
    $('.dhead h2',f).textContent=title;
    f.onsubmit=(e)=>e.preventDefault();
    $('.dbody',f).innerHTML='<div data-batch></div>';
    $('.dfoot',f).innerHTML='<div data-batch-actions></div><span></span>'+button('关闭','','data-back');
    $('.dbody',f).scrollTop=0;
    showPlan(f,saved.id,view);
    return false;
  }
  function showPlan(f,id,view={}) {
    const root=$('[data-batch]',f), footer=$('[data-batch-actions]',f);
    f.closest('dialog').dataset.transferRef=id;
    function render() {
      const b=find(id);
      if (!b) return;
      const title=!view.readOnly && (b.members.some(H.pending) || b.stage==='待清理')?'组织迁移办理':'组织迁移详情';
      f.closest('dialog').setAttribute('aria-label',title);
      $('.dhead h2',f).textContent=title;
      const error=b.departmentError || (b.stage==='待复核'?b.issues?.join('；'):'');
      const message=['已撤销','待复核'].includes(b.stage)?'':b.change?.rebind?
        (b.event?'已换绑至「'+b.to.corp+'」，OA 组织层级不变。':'当前仍绑定「'+b.from.corp+'」。全部随迁员工移出后，自动换绑至「'+b.to.corp+'」。'):b.moveAfterExit?(b.event?b.stage==='待准备'?'组织已变更，仍有员工待新主体接收。':'':
        '新主体入职并加入考勤组后，员工可在新主体打卡。全部随迁员工移出原主体后，组织将自动迁至「'+b.to.name+'」。'):b.sample && b.stage==='待准备'?b.sample.join('、')+'。点击「同步」查看接收结果。':b.stage==='待生效'?'接收已就绪，等待计划时间统一切换。':b.stage==='待准备'?
        '新主体接收完成后统一切换任职。':b.event && b.stage!=='已完成'?'已切换任职，未移出人员仍保留原主体成员身份。':'';
      root.innerHTML=header(b)+(error?'<p class="note danger">'+esc(error)+'</p>':'')+
        (message?'<p class="note">'+esc(message)+'</p>':'')+
        (!b.sample && b.event && b.members.some(m=>m.order)?'<div class="tools move-follow">'+button('核对考勤','link','data-follow="每日考勤汇总"')+
          button('核对工资','link','data-follow="薪酬核算"')+'</div>':'');
      for (const x of root.querySelectorAll('[data-follow]')) x.onclick=()=>{
        for (const d of document.querySelectorAll('dialog[open]')) d.close();
        const dates=b.members.filter(m=>m.order && T.applied(m.order)).map(m=>m.order.at);
        OA.navigate(x.dataset.follow,{migration:b.id,month:(dates.sort().at(-1) || b.at).slice(0,7)});
      };
      roster(root,b,view,render);
      footer.innerHTML=view.readOnly?'':H.open(b)?button('撤销迁移','danger','data-cancel-batch'):
        b.stage==='待清理'?button('重新核对原部门','primary','data-cleanup'):'';
    }
    footer.onclick=(e)=>{
      if (e.target.closest('[data-cleanup]')) return OA.confirm('重新核对原部门','仅核对并清理本单已清空的原部门，保留人员办理结果。',async()=>{
        const b=await H.retryCleanup(id);
        if (!b) return false;
        OA.toast(progress(b));
      });
      if (e.target.closest('[data-cancel-batch]')) OA.confirm('撤销迁移','确认撤销本次组织迁移吗？',()=>H.cancel(id),'确认撤销');
    };
    T.watch(root,render);
    render();
  }
  function detail(id,view={}) {
    if (U.returnTo(id)) return;
    const b=find(id);
    if (!b) return O.problem('组织迁移单不存在，请重新查看');
    const title=!view.readOnly && b.members.some(H.pending)?'组织迁移办理':'组织迁移详情';
    dialog(title,'<div data-batch></div>',null,{width:1120,footer:'<div data-batch-actions></div>',init:(f)=>showPlan(f,id,view)});
  }
  function chooseOrganization(done) {
    const db=O.snapshot();
    dialog('选择迁移组织','<section class="org-parent link-select move-source">'+
      '<input type="hidden" name="迁移组织"><label class="link-search">'+OA.icon('search')+
      '<input type="search" aria-label="搜索迁移组织" placeholder="搜索组织名称或编码"></label>'+
      '<div class="org-options" aria-label="选择迁移组织"></div></section>',null,{
      cancel:'取消',init(f,d){
        OA.orgTree.parentPicker(f,db,'',()=>{
          const node=db.nodes[f.elements.迁移组织.value];
          d.close();
          start(node,done);
        },H.adjustmentBlock);
      },
    });
  }
  // 迁移只调整上级。直接绑定仍由主体管理维护，未直接绑定的组织从新上级继承。
  function moveCompany(db,n,up) {
    return n.通讯录 || (up?.id!==n.parent && O.corp(db,up)) || O.corp(db,n);
  }
  function movePatches(db,n,parent,name,extras=[]) {
    const patch={name,parent};
    for (const k in patch) if (patch[k]===n[k]) delete patch[k];
    const patches=[['nodes',n.id,patch]];
    if (parent!==n.parent && !n.通讯录) {
      const inherited=O.corp(db,db.nodes[parent]);
      if (!inherited && O.corp(db,n)) patch.syncParent=O.syncParent(n);
      if (inherited && n.syncParent) patch.syncParent='';
      // 已单独调整 OA 上级的分支仍沿用原绑定来源，不新增直接绑定。
      if (inherited && inherited!==O.corp(db,n)) for (const x of O.nodes(db)) {
        if (!x.syncParent || x.通讯录 || O.within(db,x,n.id) || !O.inBranch(db,db.nodes[x.syncParent],n.id)) continue;
        const owner=O.source(db,x,'通讯录');
        if (owner) patches.push(['nodes',x.id,{syncParent:owner.id}]);
      }
    }
    return Object.keys(patch).length?patches.concat(extras):[];
  }
  function start(n,done,edit={}) {
    const {snapshot,now,corp,cname,label,within,problem}=O;
    const {parentField,parentPicker,parentTitle}=OA.orgTree;
    const {locked,sides}=U, {fields,deptSync:D}=OA;
    const db=snapshot();
    n=db.nodes[n.id];
    if (!n) return problem('该组织已不存在');
    const blocked=OA.handovers.adjustmentBlock(n);
    if (blocked) return problem(blocked);
    const node=n.id, parent=db.nodes[n.parent];
    const mapped=corp(db,n), dept=D.lookup(node);
    const retained=!mapped?[...new Set(D.branchStaff(db,node).map(p=>p._workCo).filter(Boolean))]:[];
    const source=mapped || (retained.length===1?retained[0]:'');
    const existing=dept && dept.co===source ? dept.name+'（ID '+dept.deptId+'）' : mapped?'待同步':'未绑定';
    const store=O.storeOf(db,n);
    const before=locked('上级组织',parentTitle(db,parent),'原上级组织',label(db,parent)) +
      locked('组织名称',n.name,'原组织名称') +
      locked('钉钉主体',retained.length>1?'多个任职主体':O.shortName(db,source)+(retained.length?'（原任职）':''),'原钉钉主体',cname(db,source)) +
      (source?locked('钉钉部门',existing,'原钉钉部门'):'')+
      (store && source?locked('考勤组',OA.transfers.groupFor({node,co:source},db).name,'原考勤组'):'');
    const after=parentField(db,db.nodes[edit.parent] || parent)+
      fields('!组织名称',{组织名称:edit.name || n.name})+
      '<div data-assignment></div>';
    let draft;
    const selectedParent=(f)=>f.elements.上级组织.value;
    dialog('迁移组织',sides(before,after,'迁移前','迁移后')+
      '<p class="note" data-sync-hint hidden></p>'+
      '<div class="form transfer-form migration-reason">'+fields('!变更原因',{变更原因:'组织迁移'})+'</div>'+
      '<div data-impact aria-live="polite"></div>',(v,f)=>{
        if (!draft || draft.change.label!==v.组织名称 || draft.target!==selectedParent(f))
          return problem('请先核对迁移内容');
        return submit(draft,v,done,f);
      },{width:860,ok:'确认迁移',init(f){
        const el=f.elements, assignment=$('[data-assignment]',f), hint=$('[data-sync-hint]',f);
        const show=(change,error)=>{draft=preview(f,change,error,()=>{
          refreshPicker?.(snapshot());
          update();
        });};
        function update() {
          const time=now(), view=snapshot(time), old=view.nodes[node], parentId=selectedParent(f), up=view.nodes[parentId];
          if (!old) return show(null,'该组织已不存在');
          const blocked=OA.handovers.adjustmentBlock(old);
          if (blocked) return show(null,blocked);
          const name=el.组织名称.value.trim();
          const company=moveCompany(view,old,up);
          const below=!company && O.binding(view,old).below.length;
          assignment.innerHTML=locked('钉钉主体',below?'下级分别绑定':O.shortName(view,company),
            '目标钉钉主体',company?cname(view,company):'')+
            (source || company?locked('钉钉部门','','目标钉钉部门'):'');
          if (store && company) {
            const g=T.groupFor({node,co:company},view);
            assignment.insertAdjacentHTML('beforeend',locked('考勤组',g.name+(g.error?'（'+g.error+'）':g.create?'（自动创建）':'（已匹配）'),'目标考勤组'));
          }
          if (el.目标钉钉部门) {
            const path=D.lookup(parentId)?.name || up?.name || '';
            const value=!company?'未绑定':company!==mapped?'新建 · '+path+' / '+name:
              old.dingDept?existing:name+(dept?.deptId?'（ID '+dept.deptId+'）':'');
            el.目标钉钉部门.value=value;
            el.目标钉钉部门.title=value;
          }
          hint.textContent=old.通讯录 && parentId!==old.parent?'保留本级直接绑定。如需更换主体，请在「主体管理」中操作。':
            retained.length?'当前已停止部门同步，员工仍保留原企业任职。':'';
          hint.hidden=!hint.textContent;
          if (!name) return show(null,'请填写组织名称');
          if (parent && !up?.enabled) return show(null,'请选择可用的上级组织');
          if (up && within(view,up,node)) return show(null,'上级不能是当前组织或其下级');
          const patches=movePatches(view,old,parentId,name,edit.extras);
          if (!patches.length) return show(null);
          show({type:'组织调整',node,label:name,at:time,origin:'OA 组织架构',
            reason:el.变更原因.value.trim(),patches});
        }
        const refreshPicker=parentPicker(f,db,node,update);
        el.组织名称.oninput=update;
        update();
      }});
  }

  function listConfig() {
    const fields=['新主体入职','考勤组','审批完结','已移出'];
    function row(b) {
      const people=b.members.filter(changesCompany);
      const orders=people.map(m=>m.order).filter(Boolean);
      const totals=checks.totals(orders.map(checks.state));
      const counts=Object.fromEntries(fields.map(k=>[k,orders.length?totals[k]+' / '+people.length:'—']));
      return {_id:b.id,_from:b.from,_to:b.to,_orders:orders,_active:b.members.some(H.pending) || b.stage==='待清理',
        迁移组织:orgName(b)+(b.batchDemo?'（多人移出示例）':b.sample?'（示例）':''),上级变化:pair(b.from.name,b.to.name),
        主体变化:shift(b),随迁人数:people.length,...counts,状态:progress(b),发起时间:T.stamp(b.created || b.at)};
    }
    return {
      columnKey:'组织迁移办理',
      all:()=>[...O.batches().filter(b=>b.local || b.members.some(m=>m.order)),...H.samples(),historical()]
        .sort((a,b)=>Number(!!b.batchDemo)-Number(!!a.batchDemo) || Number(b.id==='ZZ-DEMO-OPS')-Number(a.id==='ZZ-DEMO-OPS') || T.newestFirst(a,b)).map(row),
      filters:'关键词:text:组织名称或迁移单号 原主体:@+主体 新主体:@+主体 发起时间:range '+checks.phaseFilter,
      alias:{关键词:r=>[r.迁移组织,r._id,r.上级变化,r.主体变化].join(' ')},
      tools:'发起迁移 同步 导出',cols:['迁移组织','上级变化','主体变化','随迁人数',...fields,'状态','发起时间'],
      cell:(r,k)=>{
        if (k==='随迁人数') return r[k]?OA.action(r[k]+' 人','link','人员'):'—';
        if (k==='状态') return checks.badge(r[k]);
      },
      ops:r=>r._active?'办理 详情':'详情',
      actions:{发起迁移:(_,c)=>chooseOrganization(()=>c.run('重置')),
        同步:(_,c)=>checks.sync(c.data.flatMap(r=>r._orders)),
        办理:r=>detail(r._id),人员:r=>detail(r._id),详情:r=>detail(r._id,{readOnly:true}),处理:r=>detail(r._id)},
      ready:c=>T.watch($('.listing',OA.page),c.render),
    };
  }
  OA.handoverUI={start,moveCompany,movePatches,preview,submit,detail,listConfig};
})();
