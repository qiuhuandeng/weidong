'use strict';
(() => {
  const {$,org:O,transfers:T,handovers:H,transferUI:U,esc,button,table,info,dialog,status} = OA;
  const count = (b) => b.members.filter((m) => m.order?.sync === '已完成' || !m.order && !!b.event && !m.issue).length;
  const progress = (b) => b.stage==='待清理' ? '待清理原部门' : b.stage === '已撤销' || b.stage === '待复核' || b.stage === '待生效' ? b.stage :
    b.event ? count(b) === b.members.length ? '已完成' : '已生效 · '+(b.members.length-count(b))+' 人待移出' :
    b.stage === '待准备' ? '待准备 · ' + b.members.filter((m)=>m.order?.stage==='待准备').length + ' 人' : b.stage;
  const clean = (s) => String(s || '').replaceAll('门店交割','组织调整').replaceAll('交割','调整').replaceAll('随店','涉及').replaceAll('竞拍','归属');
  function historical() {
    const e=O.events().find((x)=>x.id==='ORG-001');
    const db=O.snapshot(e.at),members=O.staff(db).filter((p)=>p._active && O.within(db,db.nodes[p._node],e.node))
      .map((p)=>({person:p._id,number:p.集团人员号,name:p.姓名,job:p.岗位,dept:p.部门,from:{co:'B'},to:{co:'A'}}));
    return {id:e.id,name:e.label,store:e.node,at:e.at,event:e,why:e.reason,stage:'已完成',members,visitors:[],
      from:{name:'广州二区',corp:'半角'},to:{name:'广州一区',corp:'贝颜'},log:[]};
  }
  const find=(id)=>id==='ORG-001'?historical():H.find(id);
  const corp=(x)=>x.co?O.shortName(O.snapshot(),x.co):x.corp || '未绑定';
  const pair=(a,b)=>a===b?a:a+' → '+b;
  const shift=(b)=>pair(corp(b.from),corp(b.to));
  const orgName=(b)=>pair(b.name,b.trace?.newName || b.name);
  function header(b) {
    const time=b.event?'生效时间':'计划生效';
    return '<div class="tools batch-title"><h3>'+esc(orgName(b))+'</h3>'+status(b.stage==='待准备'?'待办理':progress(b))+
      '<small class="muted">'+esc(b.id)+'</small></div>'+
      info({上级组织:pair(b.from.name,b.to.name),钉钉主体:shift(b),[time]:T.stamp(b.at),调整原因:clean(b.why)});
  }

  const orderOf=(m)=>m.order || m.input;
  // 按员工实际继承的钉钉主体判断，兼容只有前后主体、没有调动单的历史记录。
  const changesCompany=(m)=>{
    const {from,to}=orderOf(m) || m;
    return from?.co && to?.co && from.co!==to.co;
  };
  function employeeRows(b) {
    return b.members.filter(changesCompany).map((m)=>{
      const r=orderOf(m), cancelled=b.stage==='已撤销';
      const results=r?.checks?.faults && !cancelled?OA.transferChecks.checks(r):[];
      const bad=results.length?results.some((x)=>x.bad):!!(!cancelled && m.issue);
      const state=cancelled?'已撤销':bad?'异常':results.length?'正常':(r || b.id==='ORG-001')?'无历史检查结果':'沿用任职';
      return {m,r,results,bad,员工姓名:m.name,人员号:m.number,所属部门:m.dept || b.name,岗位:m.job,
        检查结果:state,办理进度:m.order?U.progress(m.order):state};
    });
  }
  function batchOptions(box,b,list) {
    if (!box) return;
    const allowed=new Set([...Object.values(T.proofNames),'模拟离职回执']);
    const choices=new Map();
    for (const {r,results} of list) if (results.length) for (const a of T.actions(r)) {
      if (!allowed.has(a)) continue;
      if (!choices.has(a)) choices.set(a,[]);
      choices.get(a).push(r.id);
    }
    box.hidden=!choices.size;
    box.replaceChildren(new Option('批量办理',''),...[...choices].map(([a,ids])=>new Option(a+'（'+ids.length+' 人）',a)));
    box.onchange=()=>{
      const a=box.value, ids=choices.get(a);
      box.value='';
      if (!ids) return;
      OA.confirm(a,'仅核对当前名单中符合条件的 '+ids.length+' 人。'+T.prompts[a],async()=>{
        if (!await H.refreshBatch(b.id,a,ids)) return false;
        OA.toast('已更新办理结果');
      });
    };
  }
  function roster(root,b,view,refresh) {
    const rows=employeeRows(b), total=rows.length, abnormal=rows.filter((x)=>x.bad).length;
    if (!total) return;
    const el=document.createElement('div');
    el.dataset.employees='';
    root.append(el);
    const hasChecks=rows.some((x)=>x.results.length), closed=['已完成','已撤销','待复核','待清理'].includes(b.stage);
    const search=total>4, canCheck=hasChecks && !closed;
    const showProgress=b.id && canCheck && b.stage!=='待生效';
    if (!abnormal) view.only=false;
    if (!search) view.keyword='';
    const extra=b.visitors?.length?'，已排除 '+b.visitors.length+' 名来访人员':'';
    const title=hasChecks?'原企业收尾检查':'涉及员工';
    el.innerHTML='<div class="tools employee-query"><h3 class="push">'+title+'（'+total+' 人'+extra+'）</h3>'+
      (search?'<input type="search" aria-label="搜索员工" placeholder="姓名、人员号或部门" value="'+esc(view.keyword || '')+'">':'')+
      (total>1 && abnormal?'<label><input type="checkbox" data-abnormal '+(view.only?'checked':'')+'>仅看异常（'+abnormal+'）</label>':'')+
      (b.id && total>1 && canCheck?'<select data-bulk aria-label="批量办理"></select>':'')+
      (canCheck?button('重新检查','link','data-recheck'):'')+'</div><div data-roster></div>';
    const grid=$('[data-roster]',el), input=$('input[type=search]',el), toggle=$('[data-abnormal]',el);
    const re=$('[data-recheck]',el);
    if (re) re.onclick=async()=>{
      if (b.id) { if (!await H.refreshBatch(b.id,'重新检查')) return; }
      else refresh();
      OA.toast('已重新检查');
    };
    const cols='员工姓名 人员号 所属部门 岗位 '+(hasChecks || abnormal?'检查结果 ':'')+(showProgress?'办理进度 ':'')+'操作';
    function draw(focus=false) {
      const key=(view.keyword || '').trim().toLowerCase();
      const list=rows.filter((x)=>(!view.only || x.bad) &&
        [x.员工姓名,x.人员号,x.所属部门].join(' ').toLowerCase().includes(key));
      batchOptions($('[data-bulk]',el),b,list);
      grid.innerHTML=table(cols,list,(x,k,i)=>{
        if (k==='检查结果') return status(x[k]);
        if (k==='办理进度') {
          return OA.transferChecks.progressControl(x.r,x[k]) || esc(x[k]);
        }
        if (k==='操作') {
          const open=view.person===x.m.person;
          return button(open?'收起':'查看','link roster-toggle','data-person="'+i+'" aria-expanded="'+open+'"','down');
        }
        return esc(x[k] || '—');
      });
      const wrapper=$('.grid',grid);
      OA.transferChecks.bindProgress(grid,refresh);
      let expanded;
      grid.querySelectorAll('[data-person]').forEach((btn)=>{
        const x=list[btn.dataset.person], tr=btn.closest('tr');
        btn.onclick=()=>{
          view.person=view.person===x.m.person?'':x.m.person;
          view.scroll=wrapper.scrollTop;
          draw(true);
        };
        if (view.person!==x.m.person) return;
        tr.classList.add('showing-checks');
        const detail=tr.parentNode.insertRow(tr.sectionRowIndex+1), cell=detail.insertCell();
        cell.colSpan=tr.cells.length;
        cell.className='employee-results';
        if (x.results.length) OA.transferChecks.renderChecks(cell,x.r,x.results,refresh);
        else cell.innerHTML=info({调整前:x.m.from?.path || b.from.path || b.from.name,
          调整后:x.m.to?.path || b.to.path || b.to.name,钉钉主体:pair(corp(x.m.from||b.from),corp(x.m.to||b.to)),
          结果:x.m.issue || x.检查结果});
        expanded=tr;
      });
      wrapper.scrollTop=view.scroll || 0;
      if (focus && expanded) {
        expanded.nextElementSibling.scrollIntoView({block:'nearest'});
        expanded.scrollIntoView({block:'nearest'});
      }
      wrapper.onscroll=()=>{view.scroll=wrapper.scrollTop;};
    }
    function filter() {
      view.keyword=input?.value || '';
      view.only=!!toggle?.checked;
      view.person='';
      view.scroll=0;
      draw();
    }
    if (input) {
      input.oninput=filter;
      input.onkeydown=(e)=>{if(e.key==='Enter'){e.preventDefault();filter();}};
    }
    if (toggle) toggle.onchange=filter;
    draw();
  }
  function preview(f,change,error='',refresh) {
    const area=$('[data-impact]',f), submit=$('button[type=submit]',f);
    submit.textContent='确认调整';
    submit.disabled=true;
    area.replaceChildren();
    if (!change && !error) return;
    const result=error?{error}:H.plan(change);
    if (result.error) {
      area.innerHTML='<p class="note danger">'+esc(result.error)+'</p>';
      return;
    }
    const {b}=result, cross=b.members.some(changesCompany);
    const scope=JSON.stringify([b.target,b.to.co,b.members.map((m)=>m.person)]);
    if (area.dataset.scope!==scope) area.view={};
    area.dataset.scope=scope;
    if (cross || !b.immediate) submit.textContent='提交调整计划';
    else if (b.departments.length) submit.textContent='确认跨主体调整';
    if (b.at!==change.at) f.elements.生效时间.value=b.at;
    if (b.issues.length) area.innerHTML='<p class="note danger">'+esc(b.issues.join('；'))+'</p>';
    if (cross) {
      roster(area,b,area.view,refresh);
      area.insertAdjacentHTML('beforeend','<p class="note">全员就绪后统一生效。生效前按原安排打卡和审批，OA 账号保留。</p>');
    }
    submit.disabled=!!b.issues.length;
    return b;
  }
  async function submit(b,v,done,f) {
    if (!b || b.issues.length) return O.problem('请先核对调整内容');
    const saved=await H.submit({...b,change:{...b.change,reason:v.变更原因}});
    if (!saved) return false;
    done(b.store);
    OA.toast(saved.stage==='已完成'?'组织调整已完成':'调整计划已提交');
    if (saved.stage==='已完成' || !f.isConnected) return true;
    // 提交后沿用原抽屉、员工和筛选。旧表单退出提交状态，不能二次创建计划。
    const view=$('[data-impact]',f).view || {};
    const drawer=f.closest('dialog');
    drawer.dataset.transferRef=saved.id;
    drawer.setAttribute('aria-label','组织调整详情');
    $('.dhead h2',f).textContent='组织调整详情';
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
      const error=b.departmentError || (b.stage==='待复核'?b.issues?.join('；'):'');
      root.innerHTML=header(b)+(error?'<p class="note danger">'+esc(error)+'</p>':'');
      roster(root,b,view,render);
      footer.innerHTML=H.open(b)?button('撤销调整','danger','data-cancel-batch'):
        b.stage==='待清理'?button('重新核对原部门','primary','data-cleanup'):'';
    }
    footer.onclick=(e)=>{
      if (e.target.closest('[data-cleanup]')) return OA.confirm('重新核对原部门','仅核对并清理本单已清空的原部门，保留人员办理结果。',async()=>{
        const b=await H.retryCleanup(id);
        if (!b) return false;
        OA.toast(progress(b));
      });
      if (e.target.closest('[data-cancel-batch]')) OA.confirm('撤销调整','撤销整批计划并复核已准备的成员与授权？原组织和员工任职保持不变。',()=>H.cancel(id),'确认撤销');
    };
    T.watch(root,render);
    render();
  }
  function detail(id) {
    if (U.returnTo(id)) return;
    if (!find(id)) return O.problem('组织调整单不存在，请重新查看');
    dialog('组织调整详情','<div data-batch></div>',null,{width:860,footer:'<div data-batch-actions></div>',init:(f)=>showPlan(f,id)});
  }
  function listConfig() {
    return {
      columnKey:'组织调整',
      // 调动记录只列有员工任职变化的调整单。纯组织操作及同步事件归组织日志。
      all:()=>[...O.batches().filter((b)=>b.members.some((m)=>m.order)),historical()].sort((a,b)=> (b.created || b.at).localeCompare(a.created || a.at)).map((b)=>({_id:b.id,组织名称:orgName(b),上级变化:pair(b.from.name,b.to.name),
        钉钉主体:shift(b),影响人数:b.members.filter(changesCompany).length,生效时间:T.stamp(b.at),办理进度:progress(b),待处理:['已完成','已撤销','待生效'].includes(progress(b))?'否':'是'})),
      filters:'关键词:text:组织名称或调整单号 生效时间:range 待处理:是|否',
      alias:{关键词:(r)=>r.组织名称+' '+r._id+' '+r.上级变化},
      tools:'导出',cols:'组织名称 上级变化 钉钉主体 影响人数 生效时间 办理进度',
      cell:(r,k)=>k==='影响人数'?OA.action(r[k]+' 人','link','人员'):k==='办理进度'?status(r[k]):undefined,
      ops:(r)=>r.待处理==='是'?'处理':'详情',
      actions:{人员:(r)=>detail(r._id),详情:(r)=>detail(r._id),处理:(r)=>detail(r._id)},
      ready:(c)=>T.watch($('.listing',OA.page),c.render),
    };
  }
  OA.handoverUI={preview,submit,detail,listConfig};
})();
