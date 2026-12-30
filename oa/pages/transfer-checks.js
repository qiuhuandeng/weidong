'use strict';
(() => {
  const {transfers:T,$,button,esc}=OA;
  const columns=['新主体入职','考勤组','原主体审批','原主体移出'];
  const milestones={'新主体入职':'已入职','考勤组':'已加入','审批完结':'已完结','已移出':'已移出'};
  const tones={'进行中':'#d9952b','待移出':'var(--blue)','已完成':'#57b032','已撤销':'var(--muted)'};
  const phases=Object.keys(tones);
  const phaseFilter='状态:'+phases.join('|')+':全部';
  const badge=value=>'<span class="status" style="--tone:'+tones[value]+'">'+esc(value)+'</span>';
  const isError=s=>/失败|异常|待复核|待补权限|待核实/.test(s);
  const failed=s=>columns.some(k=>isError(s[k]));
  function action(r,s,fallback='') {
    if (!r || !T.unfinished(r) || r.stage==='待复核' || r.departure) return '';
    if (T.canExit(r)) return '移出';
    return failed(s)?'重试':fallback;
  }
  function state(r) {
    if (r.stage==='已撤销') return {状态:'已撤销'};
    if (!T.cross(r)) return {考勤组:r.group?.error?'加入失败':T.applied(r)?'已加入':'待加入',
      状态:T.applied(r)?'已完成':'进行中'};
    const joined=r.steps[1].status==='已完成' && !!r.to.uid;
    const entry=joined?'已入职':r.steps[1].status==='同步失败'?'推送失败':
      r.steps[1].status==='待补权限'?'待补权限':'待入职';
    const group=!joined?'—':T.received(r)?'已加入':r.group?.error?'加入失败':'待加入';
    const a=T.approvalSummary([r]);
    const approval=a.missing?'查询异常':a.total?a.total+'条未完结':'已完结';
    const eligible=T.canExit(r);
    const exit=r.departure?'已移出':r.sync==='移出失败'?'移出失败':eligible?'待移出':
      r.stage==='待复核'?'待复核':T.received(r) && approval==='已完结' && T.applied(r)?'待核实':'—';
    return {新主体入职:entry,考勤组:group,原主体审批:approval,原主体移出:exit,
      状态:r.departure?'已完成':eligible?'待移出':'进行中'};
  }
  function totals(rows) {
    return Object.fromEntries(Object.keys(milestones).map((k,i)=>[k,rows.filter(s=>s[columns[i]]===milestones[k]).length]));
  }
  function cell(s,k,attr) {
    const value=s[k];
    if (!value || value==='—') return '—';
    const click=['待入职','已入职','已加入'].includes(value) || k==='原主体审批' || isError(value) && k==='考勤组';
    const tone=isError(value)?'var(--red)':value.startsWith('已')?'#379348':'#bf790c';
    const props='style="--tone:'+tone+'"';
    return click && attr ? button(value,'link status',attr+' '+props+' title="查看'+k+'详情"') :
      '<span class="status" '+props+'>'+esc(value)+'</span>';
  }
  function inspect(r,k) {
    if (k==='新主体入职') return OA.dialog('新主体入职',OA.info({员工:r.name,OA编号:r.number,
      新主体:T.label(r.to),入职进度:r.to.uid?'已入职':r.member?.onboarded?'待员工确认':'待 HR 确认',
      钉钉ID:r.to.uid || '—',部门:r.to.name,岗位:r.to.job,接收方式:r.member?.uid?'复用已有成员':'推送入职'}),null);
    if (k==='考勤组') return OA.dialog('考勤组详情',OA.info({员工:r.name,钉钉主体:T.label(r.to),考勤组:r.group?.name,
      考勤组ID:r.group?.id,加入时间:T.stamp(r.groupAt),状态:r.group?.error || state(r).考勤组}),null);
    const a=T.approvalSummary([r]);
    const items=a.groups.flatMap(g=>g.items).map(s=>({
      审批类型:s.type,审批编号:s.id,员工身份:s.role==='本人审批'?'待本人审批':'本人发起',
      发起时间:s.initiated || '—',当前审批人:s.approver || (s.role==='本人审批'?r.name:'—'),状态:s.state || '审批中'
    }));
    OA.dialog('原主体审批核对',OA.info({员工:r.name,原主体:T.label(r.from)})+
      (r.missingApprovals?.length?'<p class="note danger">以下审批缺少回执，请核对后同步。'+esc(r.missingApprovals.join('、'))+'</p>':
      a.missing?'<p class="note danger">审批查询异常，请核对原主体权限并重新同步。</p>':
      !items.length?'<p class="note">本人发起和待本人审批的事项均已完结。</p>':'')+
      (items.length?OA.table('审批类型 审批编号 员工身份 发起时间 当前审批人 状态',items):''),null,{width:860});
  }
  async function sync(orders,done,retry=false) {
    const targets=orders.filter(r=>r && T.unfinished(r) && !r.departure && r.stage!=='待复核');
    if (!targets.length) return OA.org.problem('没有需要同步的人员');
    const n=await T.processOrders(targets,retry && targets[0].steps[1].status==='同步失败'?'重试同步':'重新检查');
    done?.();
    if (n) OA.toast('已同步 '+n+' 人的钉钉回执（本地演示）');
  }
  function preview(root,r) {
    const g=T.groupFor(r.to);
    root.innerHTML=OA.info({目标考勤组:g.name,接收方式:r.member?.uid?'复用已有成员':'推送至钉钉待入职'})+
      (g.error?'<p class="note danger">'+esc(g.error)+'</p>':'');
  }
  function progress(s,r) {
    const reasons=r?{
      新主体入职:r.steps?.[1]?.detail,
      考勤组:r.group?.error,
      原主体审批:r.missingApprovals?.length?'审批回执不完整，请核对后同步':'请核对原主体审批查询权限',
      原主体移出:r.error || (r.sync==='移出失败'?r.steps?.[3]?.detail:'请核对任职和主体信息')
    }:{};
    const table=OA.table(columns,[s],(_,k)=>{
      const reason=isError(s[k]) && reasons[k];
      return cell(s,k,r?'data-step="'+k+'"':'')+(reason?'<small class="danger">'+esc(reason)+'</small>':'');
    });
    return '<h3>办理进度</h3><div data-current>'+table+
      (s.新主体入职==='待入职'?'<p class="note">'+(r?.member?.onboarded?'等待员工在钉钉确认加入。':'等待 HR 在新主体钉钉确认入职。')+'</p>':'')+
      (r?.error && !isError(s.原主体移出)?'<p class="danger">'+esc(r.error)+'</p>':'')+'</div>';
  }
  function roster(root,orders,view,refresh) {
    const rows=orders.map(r=>({order:r,...state(r)}));
    const counts=totals(rows), names=Object.keys(counts);
    const active=!view.readOnly && orders.some(r=>T.exitOpen(r));
    const board=document.createElement('section');
    board.className='move-board';
    root.append(board);
    board.innerHTML='<div class="stats">'+names.map((n,i)=>
      '<button type="button" data-count-step="'+i+'"><span>'+n+'</span><b>'+counts[n]+' / '+rows.length+'</b></button>').join('')+'</div>'+
      '<div class="tools employee-query"><input type="search" aria-label="搜索员工" placeholder="姓名、OA编号或部门" value="'+esc(view.query||'')+'">'+
      '<select aria-label="办理状态">'+OA.opts(phases,view.filter,'全部状态')+'</select>'+
      button('搜索','','data-search')+button('重置','','data-reset')+'<span class="push"></span>'+
      (active?button('同步','','data-resync')+button('批量移出','primary','data-out disabled'):'')+
      '</div><div class="move-grid" data-people></div>';
    const grid=$('[data-people]',board), query=$('input[type=search]',board), filter=$('select',board);
    const out=$('[data-out]',board), reload=$('[data-resync]',board);
    const selected=view.selected ||= new Set();
    function draw() {
      const word=(view.query || '').trim().toLowerCase();
      const list=rows.filter(s=>(!view.filter || s.状态===view.filter) &&
        (view.step==null || s[columns[view.step]]===milestones[names[view.step]]) &&
        [s.order.name,s.order.number,s.order.from.name,s.order.to.name].join(' ').toLowerCase().includes(word));
      for (const b of board.querySelectorAll('[data-count-step]'))
        b.classList.toggle('active',view.step===Number(b.dataset.countStep));
      grid.innerHTML=OA.table([...(active?['选择']:[]),'员工','所属部门','岗位',...columns,'状态','操作'],list,(s,k,i)=>{
        const r=s.order;
        if (k==='选择') return '<input type="checkbox" data-select="'+i+'" aria-label="选择'+esc(r.name)+'" '+(T.canExit(r)?'':'disabled')+'>';
        if (k==='员工') return button(r.name,'link','data-person="'+i+'"')+'<small class="move-meta">'+esc(r.number)+'</small>';
        if (k==='所属部门') return esc(r.from.name);
        if (k==='岗位') return esc(r.from.job);
        if (k==='状态') return badge(s.状态);
        if (k==='操作') {
          const op=active && action(r,s);
          if (op==='移出') return button(op,'link','data-remove="'+i+'"');
          if (op==='重试') return button(op,'link','data-retry="'+i+'"');
          return button('详情','link','data-person="'+i+'"');
        }
        return cell(s,k,'data-row="'+i+'" data-step="'+k+'"');
      });
      grid.onclick=e=>{
        const d=e.target.closest('button')?.dataset;
        if (!d) return;
        if (d.step) return inspect(list[d.row].order,d.step);
        if (d.person!=null) return OA.transferUI.detail(list[d.person].order.id,refresh);
        if (d.retry!=null) return sync([list[d.retry].order],refresh,true);
        if (d.remove!=null) return OA.transferUI.confirmExit([list[d.remove].order],refresh);
      };
      const wrap=$('.grid',grid);
      wrap.scrollTop=view.scroll || 0;
      wrap.onscroll=()=>{view.scroll=wrap.scrollTop;};
      if (!active) return;
      reload.onclick=()=>sync(orders,refresh);
      const boxes=[...grid.querySelectorAll('[data-select]:enabled')];
      const row=el=>list[el.dataset.select].order;
      const checked=()=>boxes.filter(el=>el.checked).map(row);
      $('th',grid).innerHTML='<input type="checkbox" aria-label="全选可移出的员工">';
      const toggle=$('thead input',grid);
      function update() {
        const choices=checked();
        selected.clear();
        for (const r of choices) selected.add(r.id);
        toggle.disabled=!boxes.length;
        toggle.checked=!!choices.length && choices.length===boxes.length;
        toggle.indeterminate=!!choices.length && !toggle.checked;
        out.disabled=!choices.length;
        out.textContent=choices.length?'批量移出（'+choices.length+'）':'批量移出';
      }
      for (const box of boxes) {box.checked=selected.has(row(box).id);box.onchange=update;}
      toggle.onchange=()=>{for (const box of boxes) box.checked=toggle.checked;update();};
      update();
      out.onclick=()=>OA.transferUI.confirmExit(checked(),refresh);
    }
    function apply() {
      view.query=query.value; view.filter=filter.value; selected.clear(); view.scroll=0; draw();
    }
    query.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();apply();}};
    $('[data-search]',board).onclick=apply;
    $('[data-reset]',board).onclick=()=>{view.step=null;query.value=filter.value='';apply();};
    for (const b of board.querySelectorAll('[data-count-step]')) b.onclick=()=>{
      const step=Number(b.dataset.countStep);
      view.step=view.step===step?null:step;
      query.value=filter.value=''; apply();
    };
    draw();
  }
  function crossOrders(plan) {
    const orders=Array.isArray(plan)?plan:plan.members?plan.members.map((m)=>m.order || m.input):[plan];
    return orders.filter((r)=>r && T.cross(r) && !r.departure);
  }
  async function confirmPlan(plan,form) {
    const orders=crossOrders(plan), group=!!plan.members, multiple=Array.isArray(plan);
    const rebind=plan.change?.rebind;
    if (!orders.length && (rebind || !plan.departments?.length)) return true;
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
    const push=hires>0;
    const retained=group?plan.members.filter(m=>m.retained):[];
    const existing=orders.length-hires;
    const guide=!orders.length?'仅调整部门，不办理员工入离职。':!hires?'员工已加入新主体，沿用现有成员身份。':
      '将 '+hires+' 人的 OA 档案推送至新主体钉钉待入职'+(existing?'，另有 '+existing+' 人已加入':'')+'。HR 和员工依次在钉钉确认后，OA 获取新钉钉 ID 并自动加入考勤组。';
    const text='<div class="plan-route"><strong>'+esc(companies('from'))+'</strong><span aria-hidden="true">→</span>'+
      '<strong>'+esc(companies('to'))+'</strong></div>'+
      '<div class="plan-confirm">'+field(group?'迁移组织':'调动员工',target)+
      (group?field('涉及员工',scope):field('目标部门',first.to.name))+
      (group && plan.local?field(rebind?'上级组织（不变）':'新上级组织',plan.to.name):field('生效时间',T.stamp(first.at)))+'</div>'+
      (retained.length?'<p class="ding-guide">原主体留任　'+retained.map(m=>esc(m.name+' → '+m.to.name)).join('、')+'</p>':'')+
      (link || !orders.length?'<p class="ding-guide">'+esc(destination)+'</p>':'')+
      (link && !orders.length?'<p class="ding-guide">'+esc(OA.deptSync.bindingSummary(link))+'</p>':'')+
      '<p class="ding-guide">'+guide+(rebind?'全部随迁员工移出原主体后自动换绑，OA 组织层级不变。':plan.moveAfterExit?'全部随迁员工移出原主体后，组织自动变更。':'')+'</p>';
    return new Promise((resolve)=>{
      let confirmed=false;
      const modal=OA.dialog(push?'确认推送入职':group?'确认跨主体迁移':'确认跨主体调动',text,()=>{confirmed=true;},{
        modal:true,width:568,ok:push?'确认推送':group && plan.local?'确认迁移':'确认提交',cancel:'返回修改',
        footer:'<small class="muted plan-local">本地演示，刷新后还原，不会推送至钉钉</small>',
      });
      modal.addEventListener('close',()=>resolve(confirmed && form.isConnected && !!form.closest('dialog[open]')),{once:true});
    });
  }
  OA.transferChecks={state,action,badge,totals,columns,phaseFilter,cell,inspect,sync,preview,progress,roster,confirmPlan};
})();
