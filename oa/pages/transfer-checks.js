'use strict';
(() => {
  const {transfers:T,$,button,esc,status}=OA;
  const joined=r=>r.steps?.[1]?.status==='已完成';
  const ready=r=>joined(r) && r.group?.joined && r.steps[2]?.status==='已完成' && r.steps[4]?.status==='已完成';
  const entry=r=>joined(r)?'已加入':r.member?.onboarded?'待员工加入':'待确认到岗';
  function exitState(r) {
    if (r.departure) return '已移出';
    if (['已撤销','待复核'].includes(r.stage)) return r.stage;
    if (!joined(r)) return entry(r);
    if (!r.group?.joined) return '待入组';
    if (!T.applied(r)) return '任职未切换';
    if (T.canExit(r)) return '可移出';
    if (r.checks.waiting?.length || r.checks.tasks?.length) return '待审批办结';
    return r.sync;
  }
  function report(r) {
    if (r.departure || r.stage==='已撤销') return {state:r.departure?'已移出':'已撤销'};
    const approvals=T.approvalSummary([r]);
    const checks=T.exitChecks(r,approvals);
    const row=(title,issues)=>({title,state:issues.length?'异常':'正常',issues});
    const target=[
      row('入职生效',[...checks.新主体入职,...checks.任职生效]),
      row('加入考勤组',checks.考勤组),
    ];
    const source=[row('未办结审批',checks.原主体审批)];
    if (checks.原主体交接) source.push(row('交接',checks.原主体交接));
    const failed=[...target,...source].some(row=>row.state==='异常');
    const state=failed?'异常':'正常';
    return {state,target,source,approvals};
  }
  const approvalCounts=groups=>groups.map(g=>'<span>'+esc(g.label)+'</span>').join('');
  function showChecks(root,r,result=report(r)) {
    const {groups,total}=result.approvals;
    const facts={入职生效:T.stamp(r.at)+' 已生效',加入考勤组:r.group?.name || '已入组',未办结审批:'0 条'};
    const summary=total?'<div class="approval-breakdown"><strong>共 '+total+' 条</strong>'+approvalCounts(groups)+'</div>':'';
    function section(label,position,rows) {
      return '<section class="exit-company"><div class="exit-company-name"><strong>'+label+'</strong>'+
        '<span>'+esc(T.label(position))+'</span></div><div>'+rows.map(({title,issues,state})=>
          '<div class="check-row check-item"><span>'+title+'</span>'+status(state)+'<div>'+
          (title==='未办结审批' && summary?summary:esc(issues.length?issues.join('、'):facts[title]))+'</div></div>').join('')+'</div></section>';
    }
    root.innerHTML=section('新主体',r.to,result.target)+section('原主体',r.from,result.source);
  }
  function mount(root,r) {
    if (!r.id) {
      const g=T.demoGroup(r.to);
      root.innerHTML=OA.info({目标考勤组:g.name,接收方式:r.member?.uid?'复用已加入的成员':'推送至钉钉智能人事待入职'});
      return;
    }
    if (T.exitOpen(r)) return showChecks(root,r);
    const approvals=T.approvalSummary([r]);
    root.innerHTML=OA.info({新主体入职:entry(r),加入考勤组:r.group?.joined?r.group.name:'待入组',
      原主体未办结审批:approvals.missing?'待同步':approvals.text || '无',移出状态:exitState(r)});
  }
  // 整批与单人共用移出名单。全选仅作用于当前筛选结果中尚未移出的员工。
  function roster(root,orders,view,refresh) {
    const open=orders.some(T.exitOpen), multiple=orders.length>1;
    const phases=['全部','正常','异常','已移出'];
    const reports=new Map(orders.map(r=>[r,report(r)]));
    const phase=r=>reports.get(r).state;
    const receiving=orders.filter(r=>r.stage==='待准备' || T.applied(r) && !r.group?.joined);
    const pending=receiving.length?receiving:orders.filter(r=>T.applied(r) && phase(r)==='异常');
    const tabs=phases.filter(k=>k==='全部' || orders.some(r=>phase(r)===k));
    if (!tabs.includes(view.filter)) view.filter='全部';
    const board=document.createElement('section');
    board.className='move-board';
    root.append(board);
    board.innerHTML=(multiple && open?'<div class="roster-filter">'+tabs.map((k,i)=>
      button(k+' '+(i?orders.filter(r=>phase(r)===k).length:orders.length),'link','data-phase="'+i+'"')).join('')+'</div>':'')+
      '<div class="tools employee-query">'+(multiple?'<input type="search" aria-label="搜索员工" placeholder="姓名、OA编号或部门" value="'+esc(view.query || '')+'">':'')+
      '<span class="push"></span>'+
      (pending.length ? button('重新同步','','data-resync title="本地演示将更新钉钉回执"'):'')+
      (open?button(multiple?'批量移出':'移出','primary','data-out'):'')+'</div>'+
      '<div class="approval-summary" data-approval-summary title="按当前名单统计，同一主体的相同审批单号只计一次" hidden></div><div class="move-grid" data-people></div>';
    const grid=$('[data-people]',board), search=$('input[type=search]',board), out=$('[data-out]',board);
    const selected=view.selected ||= new Set();
    const resync=$('[data-resync]',board);
    if (resync) resync.onclick=async()=>{
      resync.disabled=true;
      try {
        const r=pending[0];
        const saved=r.batch ? await OA.handovers.refreshBatch(r.batch,'重新检查',pending.map(x=>x.id)) : await T.act(r.id,'重新检查');
        if (saved) {refresh();OA.toast('已更新钉钉回执（本地演示）');}
      } finally {resync.disabled=false;}
    };
    function draw() {
      const q=(view.query || '').trim().toLowerCase();
      const list=orders.filter(r=>(view.filter==='全部'||phase(r)===view.filter) &&
        [r.name,r.number,r.from.name,r.to.name].join(' ').toLowerCase().includes(q));
      for (const el of board.querySelectorAll('[data-phase]')) el.setAttribute('aria-pressed',String(tabs[el.dataset.phase]===view.filter));
      const summary=$('[data-approval-summary]',board);
      const approvals=T.approvalSummary(list.filter(r=>!r.departure));
      summary.hidden=!approvals.total && !approvals.missing;
      summary.innerHTML='<strong>原主体未办结审批'+(approvals.total?' · '+approvals.total+' 条':'')+'</strong>'+
        approvalCounts(approvals.groups)+
        (approvals.missing?'<span>有审批状态待同步</span>':'');
      const cols=(open && multiple?'选择 ':'')+'员工 所属部门 岗位 状态';
      grid.innerHTML=OA.table(cols,list,(r,k,i)=>{
        if (k==='选择') return '<input type="checkbox" data-select="'+i+'" aria-label="选择'+esc(r.name)+'" '+(T.exitOpen(r)?'':'disabled')+'>';
        if (k==='员工') return button(r.name,'link','data-person="'+i+'"')+'<small class="move-meta">'+esc(r.number)+'</small>';
        if (k==='所属部门') return esc(r.from.name);
        if (k==='岗位') return esc(r.from.job);
        if (k==='状态') {
          const result=phase(r);
          if (r.departure || r.stage==='已撤销') return status(result);
          return button(result,'link roster-toggle exit-check','data-expand="'+i+'" data-result="'+result+
            '" aria-expanded="false" aria-label="'+esc(r.name)+' · '+result+'，查看检查明细"','down');
        }
      });
      const wrap=$('.grid',grid);
      function expand(el,focus) {
        const r=list[el.dataset.expand], row=el.closest('tr');
        const prev=$('[data-expand][aria-expanded=true]',grid);
        if (prev) {
          prev.setAttribute('aria-expanded','false');
          prev.closest('tr').classList.remove('showing-checks');
          $('[data-check-detail]',grid).remove();
        }
        view.expanded=prev===el?'':r.id;
        if (prev!==el) {
          el.setAttribute('aria-expanded','true');
          row.classList.add('showing-checks');
          const detail=row.parentNode.insertRow(row.sectionRowIndex+1), cell=detail.insertCell();
          detail.dataset.checkDetail='';
          cell.colSpan=row.cells.length;
          cell.className='employee-results';
          showChecks(cell,r,reports.get(r));
        }
        if (focus) {
          const top=row.offsetTop-$('thead',grid).offsetHeight;
          const bottom=(prev===el?row:row.nextElementSibling).getBoundingClientRect().bottom-wrap.getBoundingClientRect().bottom;
          if (bottom>0 || top<wrap.scrollTop) wrap.scrollTop=Math.min(top,wrap.scrollTop+Math.max(bottom,0));
        }
      }
      for (const el of grid.querySelectorAll('[data-expand]')) {
        el.onclick=()=>expand(el,true);
        if (list[el.dataset.expand].id===view.expanded) expand(el,false);
      }
      wrap.scrollTop=view.scroll || 0;
      wrap.onscroll=()=>{view.scroll=wrap.scrollTop;};
      for (const el of grid.querySelectorAll('[data-person]'))
        el.onclick=()=>OA.transferUI.detail(list[el.dataset.person].id,refresh);
      if (!open) return;
      if (!multiple) {
        out.onclick=()=>OA.transferUI.confirmExit(orders,refresh);
        return;
      }
      const boxes=[...grid.querySelectorAll('[data-select]:enabled')];
      const row=el=>list[el.dataset.select];
      const checked=()=>boxes.filter(el=>el.checked).map(row);
      const th=$('th',grid);
      th.innerHTML='<input type="checkbox" aria-label="全选未移出的员工">';
      const toggle=$('input',th);
      function update() {
        const rows=checked();
        selected.clear();
        for (const r of rows) selected.add(r.id);
        toggle.disabled=!boxes.length;
        toggle.checked=!!rows.length && rows.length===boxes.length;
        toggle.indeterminate=!!rows.length && !toggle.checked;
        out.disabled=!rows.length;
        out.textContent=rows.length?'批量移出（'+rows.length+'）':'批量移出';
      }
      for (const el of boxes) {
        el.checked=selected.has(row(el).id);
        el.onchange=update;
      }
      toggle.onchange=()=>{
        for (const el of boxes) el.checked=toggle.checked;
        update();
      };
      update();
      out.onclick=()=>OA.transferUI.confirmExit(checked(),refresh);
    }
    function filter() {selected.clear();view.scroll=0;draw();}
    for (const el of board.querySelectorAll('[data-phase]')) el.onclick=()=>{view.filter=tabs[el.dataset.phase];filter();};
    if (search) {
      search.oninput=()=>{view.query=search.value;filter();};
      search.onkeydown=e=>{if (e.key==='Enter') e.preventDefault();};
    }
    draw();
  }
  function crossOrders(plan) {
    const orders=Array.isArray(plan)?plan:plan.members?plan.members.map((m)=>m.order || m.input):[plan];
    return orders.filter((r)=>r && T.cross(r) && !r.departure);
  }
  async function confirmPlan(plan,form) {
    const orders=crossOrders(plan), group=!!plan.members, multiple=Array.isArray(plan);
    if (!orders.length && !plan.departments?.length) return true;
    const first=multiple?plan[0]:plan;
    const renamed=group && plan.trace?.newName && plan.trace.newName!==plan.name;
    const scope=orders.length===1?orders[0].name+'（1 人）':orders.length+' 人';
    const target=group?plan.name+(renamed?' → '+plan.trace.newName:''):multiple?
      plan.length+' 人（跨主体 '+orders.length+' 人）':plan.name+'（'+plan.number+'）';
    const link=plan.change?.link;
    const destination=link?'关联「'+link.rows[0].name+'」 · '+(link.direction===OA.deptSync.IN?'以钉钉为准':'以 OA 为准'):
      first.from.name+' → '+first.to.name;
    const field=(label,value)=>'<div><span>'+label+'</span><strong>'+esc(value)+'</strong></div>';
    const companies=side=>orders.length?[...new Set(orders.map(r=>T.label(r[side])))].join('、'):T.label(first[side]);
    const hires=orders.filter(r=>!r.member?.uid).length;
    const push=plan.moveAfterExit && hires>0;
    const retained=group?plan.members.filter(m=>m.retained):[];
    const existing=orders.length-hires;
    const guide=!orders.length?'仅调整部门，不办理员工入离职。':!hires?'员工已加入新主体，沿用现有成员身份。':
      '推送 '+hires+' 人至钉钉待入职'+(existing?'，另有 '+existing+' 人已加入':'')+'。HR 确认到岗后，员工确认加入。';
    const text='<div class="plan-route"><strong>'+esc(companies('from'))+'</strong><span aria-hidden="true">→</span>'+
      '<strong>'+esc(companies('to'))+'</strong></div>'+
      '<div class="plan-confirm">'+field(group?'迁移组织':'调动员工',target)+
      (group?field('涉及员工',scope):field('目标部门',first.to.name))+
      (group && plan.local?field('新上级组织',plan.to.name):field('生效时间',T.stamp(first.at)))+'</div>'+
      (retained.length?'<p class="ding-guide">原主体留任　'+retained.map(m=>esc(m.name+' → '+m.to.name)).join('、')+'</p>':'')+
      (link || !orders.length?'<p class="ding-guide">'+esc(destination)+'</p>':'')+
      (link && !orders.length?'<p class="ding-guide">'+esc(OA.deptSync.bindingSummary(link))+'</p>':'')+
      '<p class="ding-guide">'+guide+(plan.moveAfterExit?'全部随迁员工移出原主体后，组织自动变更。':'')+'</p>';
    return new Promise((resolve)=>{
      let confirmed=false;
      const modal=OA.dialog(push?'确认推送入职':group?'确认跨主体迁移':'确认跨主体调动',text,()=>{confirmed=true;},{
        modal:true,width:568,ok:push?'确认推送':group && plan.local?'确认迁移':'确认提交',cancel:'返回修改',
        footer:'<small class="muted plan-local">本地演示，不会推送至钉钉</small>',
      });
      modal.addEventListener('close',()=>resolve(confirmed && form.isConnected && !!form.closest('dialog[open]')),{once:true});
    });
  }
  OA.transferChecks={ready,exitState,mount,roster,confirmPlan};
})();
