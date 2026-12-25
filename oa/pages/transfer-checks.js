'use strict';
(() => {
  const {org:O,transfers:T,$,button,esc,status,toast}=OA;
  const categories={card:'考勤记录',slip:'审批事项',leave:'假期余额'};
  const manual='待人工核实', wait='等待同步', ok='已核验', todo='待处理';
  const join=(list)=>[...new Set(list.filter(Boolean))].join('、');
  const stamp=(d)=>d?.replace('T',' ').slice(5);
  const proof=(r,k)=>r.receipts?.[k] || (!r.receipts && r.verified);
  const has=(r,i)=>r.steps?.[i]?.status==='已完成';
  const adjust=(r)=>T.label(r.from)+' → '+T.label(r.to);
  const missing=(c,side)=>join((c.grants||[]).filter((s)=>s.startsWith(side)));
  const unreturned=(s,c)=>c.waiting.find((a)=>a.type==='补卡' && a.day===s.day &&
    (!a.direction || s.reason.includes(a.direction)));
  function lines(r) {
    const c=r.checks, old=T.label(r.from), next=T.label(r.to), rows=[];
    const add=(key,state,text,owner,help,actions=[],slip)=>rows.push({key,state,text,owner,help,r,actions,slip});
    const need=T.required(r), after=!!r.id, done=!!r.departure;
    const policy=c.policy || {};
    const known=(k)=>!need[k] || proof(r,k);
    const tasks=c.tasks || [], faults=c.faults || [], spans=c.spanning || [];
    const primary=faults.filter((s)=>!unreturned(s,c));
    if (!c.cardAccess) add('card',manual,'排班或打卡不可读',old+' 管理员','补齐考勤排班和打卡读取授权，重新检查。');
    for (const s of primary) {
      const active=s.active || s.upcoming;
      const help=active?(s.trip?'按已批出差安排，':'')+'继续在「'+s.place+'」打卡，'+stamp(s.end)+' 班后回查下班卡。':
        s.reviewable?'考勤员在 OA 考勤明细核对重叠班段，保留实际出勤。':
        s.reason==='考勤待同步' || c.slips?.some((a)=>a.type==='补卡' && a.day===s.day && a.state==='已通过')?
        '在原企业钉钉核对考勤回写。收到有效卡点后再检查。':'在原企业钉钉核对班次。确有缺卡时由员工申请补卡，等审批和打卡回写。';
      add('card',active || s.reason==='考勤待同步'?wait:todo,s.day.slice(5)+' '+s.reason+(s.first?' · '+s.first+' 上班':''),
        active?'员工本人':old+' 考勤员',help);
    }
    if (c.cardAccess && !primary.length) {
      const s=c.latest;
      if (faults.length) add('card',wait,faults[0].reason+' · 关联补卡审批','原企业考勤员','在「原企业审批」跟进同一张补卡单，等打卡结果回写。');
      else if (!known('shift')) add('card',manual,'待核实考勤',old+' 考勤员','在原企业核对排班、上下班卡、补卡回写及请假记录。',[T.proofNames.shift]);
      else add('card',ok,s?'末班已核对':'已核实无未完班次',old+' 考勤员',s?s.day+' 上班 '+s.first+'，'+(s.cross?'次日':'')+'下班 '+s.last+'。':'已收到排班核实回执。');
    }
    if (!c.approvalAccess) add('slip',manual,'无审批查询权限',old+' 管理员','补齐模板和审批查询范围后重新检查。');
    for (const a of [...c.waiting,...spans]) {
      const span=spans.includes(a);
      add('slip',todo,a.type+' '+a.id+(span?' 跨生效时间':' 审批中'),span?'员工与 HR':'申请人及审批人',
        span?'在「'+old+'」核对原单，等 '+stamp(a.until)+' 结束，或调整原单及切换时间。':
        '在「'+old+'」钉钉 OA 审批跟进原单，等待终态。'+(a.type==='补卡'?'通过后还要等有效卡点。':''),[],a.id);
    }
    if (c.approvalAccess && !c.waiting.length && !spans.length)
      add('slip',known('scope')?ok:manual,known('scope')?'已核对原申请':'已读范围内无未结申请',old+' 审批管理员',
        known('scope')?'已核对原申请及生效时点。':'在钉钉后台核实其他模板、本人待办及代理，未开放高级待办明细。',['模拟核实审批']);
    for (const task of tasks) add('slip',todo,policy.premium?'待我审批 '+task:'有审批待办','员工与审批管理员',
      '在「'+old+'」待我审批处理，或由管理员按权限转交并回查。'+(policy.premium?'':'明细需在钉钉核实。'),[],task);
    const b=c.balance;
    add('leave',known('leave')?ok:b?.frozen?wait:manual,b?'年假 '+b.annual+' 天 · 调休 '+b.flex+' 小时'+(b.frozen?' · 冻结 '+b.frozen+' 小时':''):'余额需线下核对','两端 HR',
      (b?'新企业已有年假 '+b.existing+' 天。':'未开放完整余额查询。')+(known('leave')?'已核对，无重复发放。':
        b?.frozen?'等待原请假终态，解除冻结后再核对。':'在两端钉钉核实余额、有效期及承接差额，OA 不自动写入假期。'),['模拟核对假期']);
    const mode=r.member.mode, joined=has(r,1), target=missing(c,'目标');
    if (target || !c.available) add('entry',manual,target || 'OA 账号异常',next+' 管理员',
      target?'在钉钉核实应用授权及可见范围后重新检查。':'核对唯一账号关联与启用状态。');
    if (!joined) {
      if (mode==='邀请待确认') add('entry',todo,after?'等待接受邀请':'需员工确认加入','员工本人',
        (after?'已发出邀请（40103）。':'收到邀请后，')+'在钉钉客户端「团队邀请」接受「'+next+'」，等激活及部门回传。',['模拟接受邀请']);
      else if (mode==='待人事入职') add('entry',todo,'待 HR 确认入职',next+' HR',
        '员工按通知补资料，HR 在钉钉智能人事「待入职」确认。'+(r.member.tmpUserId?'临时编号 '+r.member.tmpUserId+' 不能打卡。':'等正式成员回传。'),['模拟确认入职']);
      else if (r.steps?.[1]?.status==='同步失败') add('entry',todo,'写入超时',next+' 管理员','先回查成员，再重试未完成的写入。',['重试同步']);
      else add('entry',wait,r.member.uid?'可复用已有成员':'可创建新成员','OA 自动办理','提交后核对「'+next+'」成员、激活与「'+r.to.name+'」部门，再核实首班、审批路径和 OA 登录。');
    } else {
      if (!known('first')) add('entry',manual,'首班与打卡资格',next+' 考勤员','在钉钉核对「'+r.to.name+'」考勤组、首班排班、设备与地点。',['模拟核实首班']);
      if (!known('route')) add('entry',manual,'审批链与登录',next+' 管理员','核对请假、补卡、出差表单及实际主管路径，并验证新身份登录原 OA 账号。',['模拟核实审批链']);
      if (known('first') && known('route') && !target && c.available) add('entry',ok,'已具备工作条件',next+' 管理员',r.steps[1].detail+'，已核实首班、审批和 OA 登录。');
    }
    const source=missing(c,'原'), lost=c.missing?.length;
    const paused=OA.transferReview.sourceBlocker(c) || !known('shift') || !known('scope');
    add('backup',lost || source?todo:known('backup')?ok:paused?wait:manual,source || (lost?'记录未返回 '+join(c.missing):
      known('backup')?'已核实归档':after?'已留存第 '+r.archive?.versions.length+' 版摘要':'待留存原任职资料'),old+' HR',
      lost || source?'保留原版本，核对权限与原件，禁止移出。':known('backup')?'原企业原件和附件已另行备份。':
      (paused?'先核清考勤和审批。':'')+'在原企业备份原始打卡、排班、审批原件及附件，按原任职核对。',['模拟备份完成']);
    if (T.applied(r)) add('exit',done?ok:!r.verified?wait:todo,done?'已移出':r.steps[3].status,policy.exit?'OA 回查':old+' HR',
      done?(r.departure.method || '原企业')+' · '+r.departure.eventId+'，原成员已移出，集团仍在职。':(policy.restriction?policy.restriction+'。':'')+r.steps[3].detail,
      ['模拟离职回执','重新核对离职']);
    return rows;
  }
  // 只计算原企业未完事项。已通过但覆盖切换时点的申请不计入审批中。
  function checks(r) {
    const c=r.checks, need=T.required(r), allowed=new Set(T.actions(r));
    const known=(key)=>!need[key] || proof(r,key);
    const result=(key,bad,text,metrics,action)=>({key,bad:!!bad,text,metrics,
      actions:allowed.has(T.proofNames[action])?[T.proofNames[action]]:[]});
    const missingCards=(c.missing || []).filter((id)=>r.archive?.versions.some((v)=>v.cards.some((x)=>x.work===id))).length;
    const missingSlips=(c.missing?.length || 0)-missingCards;
    const faults=c.faults || [], verified=known('shift');
    const report=c.cardAccess?OA.transferReview.attendance(c,verified,r.person):null;
    const totals=report && [
      ['应出勤',report.due,'天'],['缺卡',report.missing,'次',report.missing>0],
      ['迟到',report.late,'次'],['早退',report.early,'次'],['旷工',report.absent,'天'],['请假',report.leave,'次'],
    ];
    const cardText=!report?'无排班或打卡查询权限':missingCards?missingCards+' 个班段的原记录未返回':
      !c.latest && !verified?'末班待核实':'';
    const card=result('card',!report || missingCards || faults.length || !verified,cardText,totals,'shift');
    card.report=report;

    const count=(items)=>new Set((items || []).map((a)=>a.id || a)).size;
    const waiting=count(c.waiting), tasks=count(c.tasks), spans=count(c.spanning);
    const limited=!known('scope');
    const numbers=[
      ['本人发起未完成',waiting,'单',waiting>0],
      ['待本人审批',tasks,'单',tasks>0],
    ];
    if (spans) numbers.push(['跨生效时间',spans,'单',true]);
    if (missingSlips) numbers.push(['未返回',missingSlips,'单',true]);
    const slip=result('slip',!c.approvalAccess || limited || waiting || tasks || spans || missingSlips,
      c.approvalAccess?limited?'仅统计可查范围，待核实':'':'无审批查询权限',c.approvalAccess?numbers:null,'scope');

    const b=c.balance, amounts=b?[['年假',b.annual,'天'],['调休',b.flex,'小时']]:[];
    if (b?.frozen) amounts.push(['冻结',b.frozen,'小时',true]);
    const leaveText=!b?(known('leave')?'余额已核实':'未获取余额，需核实'):known('leave')?'':'待核对';
    const leave=result('leave',!known('leave'),leaveText,amounts,'leave');
    return [card,slip,leave];
  }
  function details({text,metrics}) {
    const parts=(metrics || []).map(([name,value,unit,alert])=>
      '<span class="check-stat">'+esc(name)+' <b'+(alert?' class="danger"':'')+'>'+esc(value)+'</b> '+esc(unit)+'</span>');
    if (text) parts.push('<span>'+esc(text)+'</span>');
    return parts.join('');
  }
  function attendanceTable(report) {
    if (!report?.rows.length) return '';
    const {range,rows}=report;
    const period=range?range.start+' 至 '+range.end+' · 仅列异常、补卡和请假':'';
    const punch=(value)=>value==='缺卡'?'<span class="danger">缺卡</span>':esc(value || '—');
    const list=OA.table('日期 班次 上班卡 下班卡 考勤情况 处理状态',rows,(s,k)=>{
      if (k==='日期') {
        const date=range && s.day>=range.start && s.day<=range.end?s.day.slice(5):s.day;
        return s.raw?button(date,'link','data-card-day="'+esc(s.day)+'" title="查看当日打卡明细"'):esc(date);
      }
      if (k==='班次') return esc(s.shift);
      if (k==='上班卡') return punch(s.first);
      if (k==='下班卡') return punch(s.last);
      if (k==='考勤情况') return esc(s.issue);
      return s.urgent?'<span class="check-warn">'+esc(s.result)+'</span>':esc(s.result);
    });
    return '<details open class="attendance-breakdown"><summary>考勤明细<small>'+esc(period)+
      (range && rows.some((s)=>s.day<range.start)?' · 另列期前未结班次':'')+'</small></summary>'+list+'</details>';
  }
  function renderChecks(el,r,results,refresh) {
    const editing=r?.id && T.unfinished(r) && r.stage!=='待复核';
    el.innerHTML=results.map(({key,text,metrics,bad,actions})=>{
      const controls=editing?actions.map((a)=>button(a,'link','data-one="'+esc(a)+'"')).join('')+
        OA.transferUI.receiptButton(r,key):'';
      const result=status(bad?'异常':'正常');
      return '<div class="check-row" data-check="'+key+'"><span>'+categories[key]+'</span>'+result+
        '<div class="check-facts">'+details({text,metrics})+'</div>'+
        '<div class="row-actions">'+controls+'</div></div>';
    }).join('')+attendanceTable(results.find((x)=>x.key==='card')?.report);
    el.querySelectorAll('[data-one]').forEach((btn)=>btn.onclick=()=>OA.transferUI.handle(r.id,btn.dataset.one,refresh));
    el.querySelectorAll('[data-receipt]').forEach((btn)=>btn.onclick=()=>OA.transferUI.syncSample(r.id,refresh));
    el.querySelectorAll('[data-card-day]').forEach((btn)=>btn.onclick=()=>{
      const row=OA.records.daily().find((x)=>x._staff===r.person && x.考勤日期===btn.dataset.cardDay);
      if (row) OA.records.detail(row); else O.problem('考勤明细已变化，请重新检查');
    });
  }
  // 提交后按当前办理进度提供一个可用动作，不在原企业检查里重复列接收和归档。
  const progressActions={
    待确认:'模拟接受邀请',待确认入职:'模拟确认入职',同步失败:'重试同步',
    待归档:'模拟备份完成',待核实登录:'模拟核实审批链',待核实审批链:'模拟核实审批链',待核实首班:'模拟核实首班',
    待移出:'模拟离职回执',移出失败:'重新核对离职',
  };
  function progressControl(r,label) {
    const action=progressActions[r?.sync];
    if (!action || !T.actions(r).includes(action)) return '';
    if (label && r.sync==='待核实登录') label='待核实审批链';
    return button(label || action,'link progress-action','data-progress-id="'+esc(r.id)+'" data-action-name="'+esc(action)+'" title="'+esc(action)+'"');
  }
  function bindProgress(root,refresh) {
    root.querySelectorAll('[data-progress-id]').forEach((b)=>b.onclick=()=>OA.transferUI.handle(b.dataset.progressId,b.dataset.actionName,refresh));
  }
  function mount(root,r,refresh) {
    const active=r.checks.faults?.find((s)=>s.active || s.upcoming);
    const old=T.label(r.from), dest=T.label(r.to);
    const place=active?'按原排班在「'+active.place+'」打卡，'+stamp(active.end)+' 班后复查。':'切换前保留「'+old+'」打卡和审批资格。';
    const exit=r.checks.policy?.exit?'生效后按授权办理原企业离职。':'生效后由原企业 HR 在钉钉办理离职。';
    const message=r.departure?'已移出原企业，保留 OA 账号和原任职资料。':T.applied(r)?
      '已切换至「'+dest+'」。'+r.steps[3].detail:place+exit+'OA 账号不变。';
    const recheck=!r.id || T.actions(r).includes('重新检查');
    root.innerHTML='<section class="transfer-review'+(r.departure?' review-finished':'')+'">'+
      '<div class="review-head"><strong>跨主体调动　'+esc(adjust(r))+'</strong><small>本地模拟</small>'+
      progressControl(r)+(recheck?button('重新检查','link','data-recheck'):'')+'</div><p>'+esc(message)+'</p><div data-checks></div></section>';
    bindProgress(root,refresh);
    renderChecks($('[data-checks]',root),r,checks(r),refresh);
    if (recheck) $('[data-recheck]',root).onclick=async()=>{
      if (r.id && !await T.act(r.id,'重新检查')) return;
      refresh();toast('已重新检查');
    };
  }
  OA.transferChecks={lines,checks,renderChecks,progressControl,bindProgress,mount};
})();
