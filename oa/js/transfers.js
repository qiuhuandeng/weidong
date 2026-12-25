'use strict';
(() => {
  const { org: O, records: R, read, dataset } = OA;
  const review=OA.transferReview;
  const { now } = O;
  const orders = O.orders;
  const byId = (person) => O.staff().find((p) => p._id === person);
  const applied = (r) => r.stage === '已生效';
  const pending = (r) => ['待生效','待复核','待准备'].includes(r.stage);
  const unfinished = (r) => pending(r) || (applied(r) && r.sync !== '已完成');
  // 只在新一轮提交时接替原计划，旧单和回执按原编号留存。
  const planRef = (x) => x.members ? {id:x.id} : {id:x.id,person:x.person};
  // 任职编号精确到分钟。同一分钟再次变动时自动顺延一个刻度，避免覆盖上一段任职。
  const sameMinute=(p,period,at)=>at===now() && (period?.from===at || p._posts?.[0]?.at===at);
  function nextMinute(at) {
    const d=new Date(Date.parse(at)+60000);
    return new Date(d.getTime()-d.getTimezoneOffset()*60000).toISOString().slice(0,16);
  }
  const find = (id) => Object.values(read('rows.员工档案', {})).flatMap((p) => p?._transfers || []).find((r) => r.id === id)
    || OA.handovers?.order(id);
  const stamp = (at) => at?.replace('T', ' ') || '—';
  const kind = (r) => r.batch ? '组织调整' : r.from.node === r.to.node ? '调岗' :
    r.from.job === r.to.job ? '调部门' : '调部门并调岗';
  const cross = (r) => r.from.co !== r.to.co;
  const label = (x) => O.shortName(O.snapshot(),x.co);
  const jobList = (db, node, current) => {
    const defined = dataset('岗位管理',OA.jobs.map((岗位名称,i) =>
      ({岗位名称,所属部门:OA.depts[i],状态:'启用'}))).all();
    const chain = O.path(db,db.nodes[node]);
    const matching = defined.filter((j) => !j.所属部门 || j.所属部门.split('、').some((d) => chain.some((x) => d === x.name || d === x.id)));
    const enabled = (name) => !defined.some((j) => j.岗位名称 === name && j.状态 === '禁用');
    const names = matching.filter((j) => j.状态 === '启用').map((j) => j.岗位名称);
    // 原型的门店档案共用一组一线岗位，沿用现有在岗岗位并叠加后台配置。
    if (O.storeOf(db,db.nodes[node])) names.push(...['美容师','美容顾问','店长','美容助理'].filter(enabled));
    else if (!matching.length) names.push(...defined.filter((j) => j.状态 === '启用').map((j) => j.岗位名称),'区总');
    for (const p of O.staff(db)) if (p._node===node && p._active && enabled(p.岗位)) names.push(p.岗位);
    if (current && enabled(current) && (!matching.length || names.includes(current))) names.unshift(current);
    return [...new Set(names)];
  };
  // 模拟通讯录的核验回执，与打卡、出差记录相互独立。
  const demo = {
    27: { mode: '复用已有成员', uid: 'DT-B-1027' },
    28: { mode: '邀请待确认' },
    29: { mode: '首次写入失败' },
    30: { mode: '身份冲突' },
    31: { mode: '首班待核对' },
    32: { mode: '原企业移出失败' },
    39: { mode: '待人事入职' },
  };
  function account(p, from, to) {
    if (from.co === to.co) return { mode: '更新部门或岗位', uid: from.uid };
    const past = orders(p).find((r) => applied(r) && (r.to.co === to.co || r.from.co === to.co));
    if (!past && to.co === 'B' && demo[p._id]) return { ...demo[p._id] };
    return { mode: '新增成员' };
  }
  const targetUid = (member, co, number) => member.uid || 'DT-' + co + '-' + number.slice(1);
  function position(db, node, job) {
    const n = db.nodes[node], co = O.corp(db, n);
    return {
      node, corpId:db.corp[co]?.corpId, name: n?.name || '未找到组织', path: O.label(db, n), job, co, corp: O.cname(db, co),
      store: O.storeOf(db,n)?.name || '—',
    };
  }
  function checks(person, at, from, to, snapshot=review.context()) {
    const day=at.slice(0,10), db=O.snapshot(at), p=byId(person);
    const manages = Object.values(db.manager).filter((m) => m.person === person && O.active(m,day))
      .map((m) => db.nodes[m.node]?.name).filter(Boolean);
    const linked = snapshot.accounts.filter((a) => a._staff === p?.集团人员号);
    const available = linked.length === 1 && linked[0].状态 === '启用';
    const current=O.snapshot(), source=current.corp[from.co], target=current.corp[to.co];
    const grants = [
      ...(!source?.enabled || source.corpId!==from.corpId?['原企业状态或标识异常']:[]),
      ...(!target?.enabled || target.corpId!==to.corpId?['目标企业状态或标识异常']:[]),
      ...['通讯录读取','通讯录维护','考勤排班','打卡读取','审批查询'].filter((cap)=> !target?.cap.includes(cap)).map((cap)=>'目标企业缺少'+cap+'权限'),
      ...(from?.co!==to?.co ? ['通讯录读取','通讯录维护','考勤排班','打卡读取','审批查询'].filter((cap)=> !source?.cap.includes(cap)).map((cap)=>'原企业缺少'+cap+'权限') : []),
    ];
    const closed = read('pay.monthly',{}).bills?.['JS-' + day.slice(0,7).replace('-','') + '-' + p?.集团人员号]?.closed;
    const results=review.inspect(p,at,from,to,db,grants,snapshot);
    return {...results,grants,available,closed:!!closed,manages,handoff:results.handoff || manages.length>0};
  }
  // 收尾检查只依赖原任职和两端主体。预览对象不用于提交。
  function preview(p,at,from,to) {
    const period=R.periods(p).find((r)=>r.状态==='在职');
    if (!period || period.co!==from.co) return;
    const source={...from,period:period.id,uid:period.企业用户ID || ''};
    return {person:p._id,at,from:source,to,checks:checks(p._id,at,source,to)};
  }
  // 预览、提交与定时执行使用同一套核对条件，待生效单不提前写入任职。
  function inspect(input, skip = '') {
    const { person, at, node, job } = input;
    const p = byId(person);
    if (!p) return { error: '未找到员工，请重新选择' };
    const active = orders(p).filter((r) => r.id !== skip && pending(r));
    if (!at || !Number.isFinite(new Date(at).getTime())) return { error: '请选择有效的生效时间' };
    if (!skip && at < now()) return {error:'请选择现在或未来的生效时间，历史任职不能倒签'};
    const db = O.snapshot(at);
    const employee = O.present(p, db);
    const latest = p._posts?.[0]?.at;
    if (!p._active || !employee._active || employee.入职时间 !== p.入职时间)
      return { error: '员工在当前或指定生效时点未在职，请核对入离职日期' };
    const period = R.periods(p).find((r) => r.状态 === '在职');
    if (!skip && (employee._node!==node || employee.岗位!==job) && sameMinute(p,period,at))
      return inspect({...input,at:nextMinute(at)});
    if (!period || at < period.from || (latest && at < latest))
      return { error: '生效时间不能早于当前任职' };
    if (!db.nodes[node]?.enabled) return { error: '目标组织在生效时点不可用，请重新选择' };
    const batches = O.batches().filter((b) => !b.event && b.stage !== '已撤销' &&
      (active.some((r)=>r.batch===b.id) || [employee._node,node].some((id)=>O.within(db,db.nodes[id],b.store))));
    const replaces=[...batches,...active.filter((r)=>!r.batch)].map(planRef);
    const from = position(db, employee._node, employee.岗位);
    const to = position(db, node, job);
    if (!db.nodes[from.node]?.enabled || from.co !== period.co)
      return { error: '原任职或所属主体已有变更，请核对组织计划和当前档案' };
    if (!db.corp[from.co]?.enabled || !db.corp[to.co]?.enabled)
      return { error: '原组织或目标组织没有可用的钉钉主体，请先在集团组织架构核对绑定' };
    if (!jobList(db,node,from.job).includes(job))
      return { error:'请从目标部门可用岗位中选择' };
    if (from.node===to.node && from.job===to.job && !orders(p).some(applied)) return {error:'组织和岗位均未变化'};
    from.period = period.id;
    from.uid = period.企业用户ID || '';
    if (!from.uid || from.uid==='待加入') return {error:'原任职缺少钉钉成员身份，请先核对员工档案'};
    to.period = from.co === to.co ? from.period : R.periodId(p, at);
    const member = account(p, from, to);
    if (member.mode === '身份冲突' || R.memberOwner(to.co,targetUid(member,to.co,p.集团人员号),person,at))
      return { conflict: true, error: '目标企业成员与另一份档案关联，已停止调动。请由员工关系核验集团人员号及企业用户 ID' };
    const order = {
      person, at, name: p.姓名, number: p.集团人员号, reason: input.reason, origin: input.origin || '',
      from, to, member, checks: checks(person, at, from, to), hire: p.入职时间,replaces,
    };
    if (order.checks.closed) return {error:'该月已封账，请选择开放薪期，历史差额通过薪酬调整办理'};
    order.immediate = at === now();
    return { order, p };
  }
  const args = (r) => ({
    person: r.person, at: r.at, node: r.to.node, job: r.to.job, reason: r.reason, origin: r.origin,
  });
  const identity = (r) => [r.number,r.hire,r.from,{...r.to,uid:undefined},r.member.mode,r.member.uid];
  const same = (a,b) => JSON.stringify(identity(a)) === JSON.stringify(identity(b));
  function record(r, action, detail) {
    r.log.unshift({ 时间: stamp(now()), 操作人:O.auditAction().actor, 操作: action, 结果: detail });
  }
  const stepNames = ['OA 任职','目标企业成员','打卡与审批','原企业移出','OA 登录','原企业收尾'];
  function step(r, index, status, detail) {
    if (r.steps[index]?.status === status && r.steps[index].detail === detail) return;
    r.steps[index] = { title: stepNames[index], status, detail };
    record(r, stepNames[index], status + ' · ' + detail);
  }
  const complete = (r, i) => r.steps[i]?.status === '已完成';
  const allowed = (c, cap) => c?.enabled && c.cap.includes(cap);
  const reason = (c) => [
    ...(c.grants || []),
    c.missing?.length && '原记录未返回 '+c.missing.join('、'),
    ...(c.faults || []).map((s)=>s.day+' '+s.reason),
    ...(c.waiting || []).map((s)=>s.type+' '+s.id+' 等待原企业审批结果'),
    c.tasks?.length && '待处理审批任务 '+c.tasks.join('、'),
    c.spanning?.length && '原单仍覆盖切换时点 '+c.spanning.map((s)=>s.id).join('、'),
    !c.available && '请核验原 OA 账号关联及启用状态',
  ].filter(Boolean).join('，') || '核对原企业考勤、审批、假期及归档';
  // 一项回执只证明一件事。原记录换版后重做归档，不撤销与它无关的目标企业回执。
  const prompts={
    撤销计划:'撤销本次计划并复核新增授权，保留原企业及原任职。',
    重新检查:'重新读取成员、班次、审批和已收到的回执。未办结或无法核实的事项继续保留。',
    重试同步:'先回查新企业成员，再重试尚未完成的写入。',
    模拟接受邀请:'员工已在钉钉客户端接受团队邀请。回查正式成员、激活状态与所属部门。',
    模拟确认入职:'员工已补齐资料，新企业 HR 已在智能人事确认入职。回查正式在职身份与所属部门。',
    模拟核实考勤:'模拟原企业已核对排班，示例缺卡已补齐，迟到、早退、旷工及请假已核实。原始打卡和审批记录保留。',
    模拟核实审批:'原企业审批管理员已在钉钉核对授权外流程、待我审批和代理任务，确认没有遗漏。',
    模拟核对假期:'两端 HR 已核对余额、冻结和有效期，按集团口径保留权益并核减新企业已有额度。本地只留核对记录，不写入余额。',
    模拟备份完成:'原企业 HR 已另存考勤明细、审批原件及附件，并对照当前版本核实可查。原型仅记录回执与摘要。',
    模拟核实首班:'新企业考勤员已确认考勤组、首班日期和时段，员工已核实地点、设备和打卡资格。',
    模拟核实审批链:'新企业管理员已核对请假、补卡、出差表单可见性、主管和实际审批路径，并确认新身份可登录原 OA 账号。',
    模拟离职回执:'原企业 HR 已完成钉钉离职与交接，回查成员已移出。集团在职状态和 OA 账号保持不变。',
    重新核对离职:'只回查原企业离职记录和通讯录，避免重复办理离职。',
  };
  const balanceNeeded=(c)=>!c.balance || Object.values(c.balance).some(Boolean);
  function required(r) {
    const c=r.checks, policy=c.policy || {};
    return {
      shift:!!c.calendar?.examples.length || !c.latest && !c.faults?.length, scope:!policy.premium,
      leave:balanceNeeded(c), backup:true, first:true, route:true,
    };
  }
  const proofNames={shift:'模拟核实考勤',scope:'模拟核实审批',leave:'模拟核对假期',
    backup:'模拟备份完成',first:'模拟核实首班',route:'模拟核实审批链'};
  const proof=(r,k)=>!!r.receipts?.[k];
  function prepare(r, action = '') {
    const isCross=cross(r), c=r.checks, wasApplied=applied(r);
    r.checkedAt=now();
    const before=r.archive?.versions.length, version=isCross && review.capture(r);
    const newEvidence=before && before!==version;
    const target=O.snapshot().corp[r.to.co], mode=r.member.mode;
    if (action==='模拟接受邀请' && allowed(target,'通讯录维护') && allowed(target,'通讯录读取')) r.member.confirmed=true;
    if (action==='模拟确认入职' && allowed(target,'通讯录维护') && allowed(target,'通讯录读取')) r.member.onboarded=true;
    if (!allowed(target,'通讯录维护') || !allowed(target,'通讯录读取') || target.corpId!==r.to.corpId)
      step(r,1,'待补权限','请目标企业管理员核对通讯录权限和企业标识');
    else if (mode==='邀请待确认' && !r.member.confirmed)
      step(r,1,'待确认','已发团队邀请，员工在钉钉接受后回查成员与部门');
    else if (mode==='待人事入职' && !r.member.onboarded) {
      r.member.tmpUserId ||= 'TMP-'+r.id;
      step(r,1,'待确认入职',label(r.to)+' HR 在智能人事待入职名单确认，临时编号不能打卡');
    } else if (mode==='首次写入失败' && (!r.failed || !complete(r,1) && action!=='重试同步')) {
      r.failed=true;
      step(r,1,'同步失败','写入超时，重试时先核对是否已经加入');
    } else {
      r.to.uid=targetUid(r.member,r.to.co,r.number);
      step(r,1,'已完成',label(r.to)+' · '+(isCross ? r.member.uid?'复用成员':'已加入并激活':'沿用原成员')+' · '+r.to.name+' · '+r.to.uid);
    }
    if (!isCross) {
      step(r,2,'已完成','沿用本企业打卡及审批，原单继续跟踪');
      step(r,4,'已完成','沿用原 OA 账号');
      step(r,5,'已完成','同一企业，无须跨主体交接');
      step(r,3,'已完成','同一企业，无须移出');
    } else {
      if (newEvidence) record(r,'原企业记录更新','已保存第 '+version+' 版，需重新核对归档');
      const need=required(r), policy=c.policy;
      const joined=complete(r,1) && !c.grants.some((s)=>s.startsWith('目标'));
      const keys={
        shift:[c.last,c.cardAccess,version,c.calendar?.examples], scope:[policy.premium,c.approvalAccess,c.slips],
        leave:[c.balance,c.waiting.filter((s)=>s.type==='请假')],
        backup:[version,c.cardAccess,c.approvalAccess],first:[r.to.uid,r.to.node,r.to.job,r.at.slice(0,10)],
        route:[r.to.uid,r.to.node,r.to.job,c.available],
      };
      r.receipts ||= {};
      const allowedProof={
        shift:canReviewAttendance(c),scope:c.approvalAccess && !c.tasks.length && !c.waiting.length,
        leave:!c.balance?.frozen && !c.waiting.some((s)=>s.type==='请假') && c.approvalAccess,
        backup:!review.sourceBlocker(c) && (!need.shift || proof(r,'shift')) && (!need.scope || proof(r,'scope')),
        first:joined && !c.grants.some((s)=>s.startsWith('目标')),route:joined && c.available && !c.grants.some((s)=>s.startsWith('目标')),
      };
      for (const k in keys) {
        const key=JSON.stringify(keys[k]), old=r.receipts[k];
        if (!need[k] || !allowedProof[k] || old && old.key!==key) {
          if (old) record(r,'核验条件变化',proofNames[k].slice(2)+'的原回执已失效');
          delete r.receipts[k];
          continue;
        }
        if (action===proofNames[k] && !(newEvidence && ['backup','scope','shift','leave'].includes(k))) {
          r.receipts[k]={key,at:now(),id:'LOCAL-'+r.id+'-'+k+'-'+r.log.length};
          record(r,proofNames[k].slice(2)+'回执',r.receipts[k].id);
        }
      }
      const open=(k)=>need[k] && !proof(r,k);
      const blocked=review.sourceBlocker(c);
      const todo=blocked || (open('shift')?'待核实考勤':open('scope')?'待核实审批':
        open('leave')?'待核对假期':open('backup')?'待归档':'');
      step(r,4,!c.available?'待核验账号':open('route')?'待核实登录':'已完成',c.available?'沿用 '+r.number+' 的 OA 账号':'请账号管理员核实原 OA 账号关联及启用状态');
      step(r,2,!joined?complete(r,1)?'待补权限':'待执行':open('first')?'待核实首班':open('route')?'待核实审批链':'已完成',
        !joined?'等待正式成员和部门回传':open('first')?'核对考勤组、首班、设备和地点':open('route')?'核对请假、补卡、出差审批权限和主管':'首班、审批路径及 OA 登录已核实');
      step(r,5,todo || '已完成',blocked?reason(c):todo?label(r.from)+' · '+todo:'原企业收尾及历史资料已核对');
      if (!wasApplied) step(r,3,'暂缓移出',policy.exit?'任职生效后按授权办理离职并回查':'任职生效后由原企业 HR 办理离职');
      if (!todo && joined && complete(r,2) && complete(r,4) && !review.blocker(c)) {
        r.verified={at:now(),source:{corpId:r.from.corpId,userId:r.from.uid,period:r.from.period,version},
          target:{corpId:r.to.corpId,userId:r.to.uid,node:r.to.node}};
      } else {
        delete r.verified;
        if (wasApplied) step(r,3,'暂缓移出','核验结果有变化，先复核原单和新企业资格');
      }
    }
    const pendingStep=[1,5,4,2].map((i)=>r.steps[i]).find((s)=>s.status!=='已完成');
    r.sync=pendingStep?.status || '待执行';
    r.stage=pendingStep?'待准备':'待生效';
    if (!wasApplied) step(r,0,'待执行',pendingStep?'原任职不变，等待准备完成':'等待生效时间及同批人员就绪');
    return !pendingStep;
  }
  // 原企业的离职回执只确认本单对应的成员关系，不改变集团账号和在职状态。
  function departure(r, receipt) {
    const approved=r.verified;
    if (!cross(r) || !applied(r) || approved?.source?.userId!==r.from.uid || approved?.source?.corpId!==r.from.corpId ||
        approved?.source?.period!==r.from.period || approved?.target?.userId!==r.to.uid || approved?.target?.corpId!==r.to.corpId ||
        approved?.source?.version!==r.archive?.versions.length || !r.archive?.sealed || review.blocker(r.checks) || ![1,2,4,5].every((i) => complete(r,i)) ||
        !receipt.corpId || receipt.corpId !== r.from.corpId || !receipt.userId ||
        receipt.userId !== r.from.uid || receipt.period !== r.from.period || receipt.order !== r.id)
      return false;
    if (r.departure) return r.departure.eventId === receipt.eventId;
    r.departure = receipt;
    step(r,3,'已完成',r.from.corp + ' · ' + receipt.userId + ' 已移出通讯录，旧身份停止登录，集团账号保留');
    return true;
  }
  function activate(r, action='') {
    r.stage = '已生效';
    step(r,0,'已完成',kind(r) + ' · ' + r.to.name + ' · ' + r.to.job);
    if (cross(r) && complete(r,5) && r.verified) {
      r.archive.sealed ||= now();
      r.exitRoute ||= r.checks.policy?.exit?'auto':'manual';
      const auto=r.exitRoute==='auto' && r.checks.policy?.exit;
      if (!auto && action!=='模拟离职回执' && action!=='重新核对离职')
        step(r,3,'待移出',label(r.from)+' HR 在钉钉智能人事办理离职交接，确认通讯录已移出。待离职仍需跟进');
      else if (r.member.mode==='原企业移出失败' && action!=='重新核对离职') {
        step(r,3,'移出失败','未收到移出结果，请先核对离职记录及通讯录，避免重复办理');
      } else if (!departure(r,{corpId:O.snapshot().corp[r.from.co]?.corpId,userId:r.from.uid,period:r.from.period,order:r.id,
          method:auto?'智能人事授权办理':'原企业 HR 办理',at:now(),eventId:'LOCAL-'+r.id})) step(r,3,'移出失败','原成员身份或回执与原任职不一致，请核实');
    }
    r.sync=r.steps[3].status;
  }
  function sync(r, action) {
    const wasApplied=applied(r);
    const ready=prepare(r,action);
    if (wasApplied) {
      if (ready) activate(r,action);
      else { r.stage='已生效'; step(r,0,'已完成','保留现任职，暂缓移出原企业'); }
    }
  }
  const canReviewAttendance=(c)=>c.cardAccess && !c.faults?.length && !c.missing?.length;
  function actions(r) {
    if (!r.id || !unfinished(r) || r.stage==='待复核') return [];
    const options=['重新检查'];
    if (!cross(r) || !r.checks.policy) return options;
    const c=r.checks, need=required(r);
    const ask=(k,ok)=>{if (need[k] && !proof(r,k) && ok) options.push(proofNames[k]);};
    if (complete(r,1)) {
      const targetOK=!c.grants.some((s)=>s.startsWith('目标'));
      ask('first',targetOK);
      ask('route',targetOK && c.available);
    } else if (r.steps[1].status==='待确认') options.push('模拟接受邀请');
    else if (r.steps[1].status==='待确认入职') options.push('模拟确认入职');
    else if (r.steps[1].status==='同步失败') options.push('重试同步');
    ask('shift',canReviewAttendance(c));
    ask('scope',c.approvalAccess && !c.tasks.length && !c.waiting.length);
    ask('leave',c.approvalAccess && !c.balance?.frozen && !c.waiting.some((s)=>s.type==='请假'));
    ask('backup',!review.sourceBlocker(c) && (!need.shift || proof(r,'shift')) && (!need.scope || proof(r,'scope')));
    if (applied(r) && r.verified && r.sync==='待移出') options.push('模拟离职回执');
    if (applied(r) && r.verified && r.sync==='移出失败') options.push('重新核对离职');
    return options;
  }
  function checkReceipts(r,action,snapshot) {
    const at=r.at>=now()?r.at:now();
    r.checks=checks(r.person,at,r.from,r.to,snapshot);
    if (r.sync==='待移出') r.exitRoute='manual';
    return true;
  }
  // 已办结单保留移出时的凭证。之后原单撤回、修正或延迟到达时只提示复核旧任职。
  function auditSource(r) {
    if (!r.departure || !r.archive) return;
    const check=checks(r.person,r.at,r.from,r.to);
    if (!check.approvalAccess || !check.cardAccess) return '原企业读取范围不足，无法核对移出后的变化。请核对原企业备份。';
    const saved=r.archive.versions.at(-1);
    if (JSON.stringify([saved.cards,saved.slips])!==JSON.stringify([check.cards,check.slips]))
      return '原企业考勤或审批与移出时的留档有差异。请核对原任职明细和结算，原始留档保留。';
  }
  function apply(r, p) {
    activate(r);
    if (r.from.node===r.to.node && r.from.job===r.to.job) return {};
    const first = { at: p.入职时间 + 'T00:00', node: p._node, job: p.岗位 };
    const post = { at: r.at, node: r.to.node, job: r.to.job, reason: r.reason, order: r.id };
    return {
      _home: post.node, 部门: r.to.name, 岗位: post.job,
      _posts: [post, ...(p._posts?.length ? p._posts : [first])],
      _changes: [{ 部门: r.to.name, 岗位: post.job, 日期: r.at.slice(0, 10), 原因: post.reason }, ...(p._changes || [])],
      _log: [{ 操作模块: '任职', 操作内容: kind(r) + ' ' + r.id, 操作时间: stamp(now()), 操作人: OA.people[0] }, ...(p._log || [])],
    };
  }
  // 调动单独立编号，与本次岗位变更一次落盘，避免只写入单据或只修改员工。
  function employeeChange(p, r, patch = {}) {
    const other = (p._transfers || []).filter((x) => x.id !== r.id);
    return { ...patch, _transfers: [r, ...other], 入职时间: p.入职时间, _demoDay: O.demoDays()(p._id) };
  }
  function persist(p,r,patch) {
    return dataset('员工档案', []).change([p],employeeChange(p,r,patch));
  }
  function withdraw(r, replacement) {
    r.stage='已撤销';
    r.sync='已取消';
    if (r.to.uid && cross(r) && !r.member.uid) record(r,'撤回准备','撤回本次新增授权，保留原企业身份');
    for (const s of r.steps) Object.assign(s,{status:'已取消',detail:'未变更原任职'});
    if (replacement) r.replacedBy=replacement;
    record(r,'撤销计划',replacement?'重新演示，由 '+replacement+' 替换':'原任职及企业成员保持不变');
  }
  function ticket(order) {
    const r = {
      ...order, evidence:[...order.checks.slips], id: 'TD-' + O.id().slice(0, 8).toUpperCase(), created: now(),
      stage: '待生效', sync: '待执行', log: [],
      steps: stepNames.map((title) => ({ title, status: '待执行', detail: '等待生效' })),
    };
    record(r, order.origin ? '提交更正' : '提交调动', order.origin || r.reason);
    return r;
  }
  async function submit(preview) {
    O.reloadBatches();
    const data = args(preview);
    if (preview.immediate && data.at < now()) data.at = now();
    const { p, order, error } = inspect(data);
    if (error) return O.problem(error);
    const comparison = preview.immediate ? {...preview,to:{...preview.to,period:order.to.period}} : preview;
    if (!same(order, comparison) || JSON.stringify(order.checks) !== JSON.stringify(preview.checks))
      return O.problem('预览后任职、主体或交接情况已变化，请返回重新预览');
    if (order.origin && !canCorrect(p, order.origin)) return O.problem('原调动单已有后续变更，请刷新核对');
    const r = ticket(order);
    const ready = prepare(r);
    const patch=ready && r.at<=now()?apply(r,p):{};
    if (r.replaces.length) {
      if (!await OA.handovers.saveReplacement(r,employeeChange(p,r,patch))) return false;
    } else if (!persist(p,r,patch)) return false;
    schedule();
    return r;
  }
  function canCorrect(p, id) {
    return !orders(p).find((r) => r.id === id)?.batch && orders(p).find(applied)?.id === id && !orders(p).some(unfinished) && p._active &&
      orders(p).find((r) => r.id === id)?.hire === p.入职时间;
  }
  function processDue() {
    let changed = false;
    for (const r of Object.values(read('rows.员工档案', {})).flatMap((p) => p?._transfers || [])) {
      if (r.stage !== '待生效' || r.at > now()) continue;
      const current = inspect(args(r), r.id);
      const p = current.p || byId(r.person);
      if (!p) continue;
      let patch = {};
      if (current.error || !same(r, current.order)) {
        r.stage = '待复核';
        r.error = current.error || '原任职或目标组织、主体已变化，请撤销原计划后重新发起';
        step(r, 0, '待复核', r.error);
      } else {
        r.checks = current.order.checks;
        if (prepare(r)) patch = apply(r, p);
      }
      changed = persist(p, r, patch) || changed;
    }
    schedule();
    if (changed) refresh();
  }
  function act(id, action) {
    const r = find(id);
    if (!r) return O.problem('调动单已变化，请刷新');
    if (r.batch) return OA.handovers.progress(r.batch, r.id, action);
    const p = byId(r.person);
    if (!p) return O.problem('员工档案已变化，请核对');
    if (action === '撤销计划' && pending(r)) {
      if (r.stage === '待生效' && r.at <= now()) {
        processDue();
        return O.problem('已到生效时间，请核对最新状态');
      }
      withdraw(r);
    } else if (action && actions(r).includes(action)) {
      if (!checkReceipts(r,action)) return false;
      record(r,action,'核对未完成步骤');
      if (applied(r)) sync(r,action);
      else {
        const latest = inspect(args(r),r.id);
        if (latest.error || !same(r,latest.order))
          return O.problem(latest.error || '原任职或组织已变化，请撤销后重新办理');
        const ready = prepare(r,action);
        if (ready && r.at <= now()) {
          if (r.at < now()) {
            const updated = inspect({...args(r),at:now()},r.id);
            if (updated.error || updated.order.to.co !== r.to.co || updated.order.from.co !== r.from.co)
              return O.problem(updated.error || '组织已变化，请重新核对');
            r.plannedAt = r.at;
            Object.assign(r,{at:updated.order.at,checks:updated.order.checks});
            r.to.period=updated.order.to.period;
          }
          if (!persist(p,r,prepare(r) ? apply(r,p) : {})) return false;
          schedule();
          return r;
        }
      }
    } else return O.problem('当前步骤已处理，请核对最新状态');
    if (!persist(p, r)) return false;
    schedule();
    return r;
  }

  let timer;
  function schedule() {
    clearTimeout(timer);
    const next = Object.values(read('rows.员工档案', {})).flatMap((p) => p?._transfers || [])
      .filter((r) => r.stage === '待生效').map((r) => r.at).sort()[0];
    if (next) timer = setTimeout(processDue, Math.min(2147483647, Math.max(1000, Date.parse(next) - Date.now() + 100)));
  }
  function watch(el, fn) {
    if (!el) return;
    el.dataset.transferWatch = '';
    el.onTransferRefresh = fn;
  }
  function refresh() {
    for (const el of document.querySelectorAll('[data-transfer-watch]'))
      if (el.isConnected) el.onTransferRefresh();
  }
  OA.transfers = { orders, byId, find, applied, pending, unfinished, canCorrect, preview, inspect, submit, act, actions, prompts, required, proofNames, kind, stamp, watch, demo,
    planRef,sameMinute,nextMinute,withdraw,ticket, position, checks, auditSource, departure, activate, sync, record, refresh, prepare, checkReceipts, reason, cross, label, jobList, account, targetUid };
  window.addEventListener('storage', (e) => {
    if (e.key?.endsWith('rows.员工档案') || e.key?.endsWith('org.processResults')) {
      schedule();
      refresh();
    }
  });
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) processDue();
  });
  processDue();
})();
