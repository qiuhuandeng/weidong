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
  // 任职编号精确到分钟。同一分钟再次变动时自动顺延一个刻度，避免覆盖上一段任职。
  const sameMinute=(p,period,at)=>at===now() && (period?.from===at || p._posts?.[0]?.at===at);
  function nextMinute(at) {
    const d=new Date(Date.parse(at)+60000);
    return new Date(d.getTime()-d.getTimezoneOffset()*60000).toISOString().slice(0,16);
  }
  const employeeOrders=()=>Object.values(O.staffPatches()).flatMap(p=>p?._transfers || []);
  const find = (id) => (!id?.startsWith('TD-DEMO-') && employeeOrders().find((r) => r.id === id))
    || OA.handovers?.order(id);
  const stamp = (at) => at?.replace('T', ' ') || '—';
  const kind = (r) => r.batch ? '组织调整' :
    r.from.node === r.to.node && cross(r) ? '跨主体调动' : r.from.node === r.to.node ? '调岗' :
    r.from.job === r.to.job ? '调部门' : '调部门并调岗';
  const cross = (r) => r.from.co !== r.to.co;
  const label = (x) => x.demo?x.corp:O.shortName(O.snapshot(),x.co);
  // 岗位全集团共享，调动时允许保留本人原岗位。
  const jobList = (db,node,current) => OA.positions.names(current);
  // 模拟通讯录的核验回执，与打卡、出差记录相互独立。
  const demo = {
    28: { mode: '邀请待确认' },
    29: { mode: '首次写入失败' },
    30: { mode: '身份冲突' },
    31: { mode: '首班待核对' },
    32: { mode: '原企业移出失败' },
    39: { mode: '待人事入职' },
  };
  function sourceIdentity(from,p,period,local) {
    from.period=period?.id;
    from.uid=period?.企业用户ID;
    if (local) {
      from.period ||= R.periodId(p,(p.入职时间 || O.sampleDay)+'T00:00');
      if (!from.uid || from.uid==='待加入') from.uid='LOCAL-'+from.co+'-'+p._id;
    }
  }
  function account(p, from, to, at=now(),local=false) {
    if (from.co === to.co) return { mode: '更新部门或岗位', uid: from.uid };
    const uid=R.identityAt(R.memberships(p),to.co,at);
    if (local) {
      const member=uid ? {mode:'复用已有成员',uid} : {mode:'新增成员'};
      if (R.memberOwner(to.co,targetUid(member,to.co,p.OA编号),p._id,at))
        return {mode:'新增成员',localUid:'LOCAL-'+to.co+'-'+p._id};
      return member;
    }
    const past = orders(p).find((r) => applied(r) && (r.to.co === to.co || r.from.co === to.co));
    if (!past && to.co==='B' && demo[p._id]) {
      const sample=demo[p._id];
      if (sample.mode==='身份冲突' && read('org.memberChecks',{})[to.corpId+'/'+p.OA编号])
        return {mode:'新增成员'};
      return {...sample,...(uid?{uid}:{})};
    }
    if (uid) return {mode:'复用已有成员',uid};
    if (!past && to.co==='A' && p._id==='51') return {mode:'首次写入失败'};
    return { mode: '新增成员' };
  }
  const targetUid = (member, co, number) => member.uid || member.localUid || 'DT-' + co + '-' + number.slice(1);
  function position(db, node, job, co = O.corp(db, db.nodes[node])) {
    const n = db.nodes[node];
    return {
      node, corpId:db.corp[co]?.corpId, name: n?.name || '未找到组织', path: O.label(db, n), job, co, corp: O.cname(db, co),
      store: O.storeOf(db,n)?.name || '—',
    };
  }
  // 主体管理的两条演示路径使用已办结的审批示例，入职、入组和移出仍按步骤展示。
  function bindingExample(to) {
    return {demo:true,group:groupFor(to),checks:{approvalAccess:true,cardAccess:true,available:true,
      grants:[],faults:[],cards:[],slips:[],tasks:[],waiting:[],manages:[]}};
  }
  function checks(person, at, from, to, snapshot=review.context(),local=false) {
    const day=at.slice(0,10), db=O.snapshot(at), p=byId(person);
    const manages = Object.values(db.manager).filter((m) => m.person === person && O.active(m,day))
      .map((m) => db.nodes[m.node]?.name).filter(Boolean);
    const linked = snapshot.accounts.filter((a) => a._staff === p?.OA编号);
    const available = linked.length === 1 && linked[0].状态 === '启用';
    const current=O.snapshot(), source=current.corp[from.co], target=current.corp[to.co];
    const grants = local ? [] : [
      ...(!source?.enabled || source.corpId!==from.corpId?['原企业状态或标识异常']:[]),
      ...(!target?.enabled || target.corpId!==to.corpId?['目标企业状态或标识异常']:[]),
      ...['通讯录读取','通讯录维护','考勤排班','打卡读取','审批查询'].filter((cap)=> !target?.cap.includes(cap)).map((cap)=>'目标企业缺少'+cap+'权限'),
      ...(from?.co!==to?.co ? ['通讯录读取','通讯录维护','考勤排班','打卡读取','审批查询'].filter((cap)=> !source?.cap.includes(cap)).map((cap)=>'原企业缺少'+cap+'权限') : []),
    ];
    const closed = !local && read('pay.monthly',{}).bills?.['JS-' + day.slice(0,7).replace('-','') + '-' + p?.OA编号]?.closed;
    if (local && from.co!==to.co && !allowed(source,'审批查询')) grants.push('原企业缺少审批查询权限');
    const results=review.inspect(p,at,from,to,db,grants,snapshot);
    return {...results,grants,available:local || available,closed:!!closed,manages,handoff:results.handoff || manages.length>0};
  }
  // 收尾检查只依赖原任职和两端主体。预览对象不用于提交。
  function preview(p,at,from,to) {
    const period=R.periods(p).find((r)=>r.状态==='在职');
    if (!period || period.co!==from.co) return;
    const source={...from,period:period.id,uid:period.企业用户ID || ''};
    return {person:p._id,at,from:source,to,checks:checks(p._id,at,source,to)};
  }
  // 从表单发起的新单独立演示。旧单到期复核时沿用原核对条件。
  function inspect(input, skip = '') {
    const { person, at, node, job } = input;
    const p = byId(person);
    if (!p) return { error: '未找到员工，请重新选择' };
    if (!at || !Number.isFinite(new Date(at).getTime())) return { error: '请选择有效的生效时间' };
    if (!skip && at < now()) return {error:'请选择现在或未来的生效时间，历史任职不能倒签'};
    const db = O.snapshot(at);
    const employee = O.present(p, db);
    const local = !skip;
    if (!p._active || !local && (!employee._active || employee.入职时间 !== p.入职时间))
      return { error: '员工在当前或指定生效时点未在职，请核对入离职日期' };
    const period = R.periods(p).find((r) => r.状态 === '在职');
    const currentGrade=employee.岗位级别 || '';
    const targetPlan=OA.positions.standard(job,node,at.slice(0,10),db);
    const grade=OA.positions.gradeFor(targetPlan,input.grade ?? (employee.岗位===job?currentGrade:''));
    const targetCo=O.corp(db,db.nodes[node]) || (local || node===employee._node ? employee._workCo : '');
    if (!skip && (employee._node!==node || employee.岗位!==job || currentGrade!==grade || employee._workCo!==targetCo) && sameMinute(p,period,at))
      return inspect({...input,at:nextMinute(at)});
    if (!local && (!period || at < period.from || p._posts?.[0]?.at > at))
      return { error: '生效时间不能早于当前任职' };
    if (!db.nodes[node]?.enabled) return { error: '目标组织在生效时点不可用，请重新选择' };
    const from = position(db, employee._node, employee.岗位,employee._workCo);
    const to = position(db, node, job,targetCo);
    from.grade=currentGrade;
    to.grade=grade;
    if (!local && (!db.nodes[from.node]?.enabled || from.co !== period.co))
      return { error: '原任职或所属主体已有变更，请核对组织计划和当前档案' };
    if (!local && (!db.corp[from.co]?.enabled || !db.corp[to.co]?.enabled))
      return { error: '原组织或目标组织没有可用的钉钉主体，请先在主体管理核对绑定' };
    if (!job || !local && !jobList(db,node,from.job).includes(job))
      return { error:'请选择已启用的岗位' };
    if (from.co===to.co && from.node===to.node && from.job===to.job && from.grade===to.grade) return {error:'组织、岗位和级别均未变化'};
    sourceIdentity(from,p,period,local);
    if (!local && (!from.uid || from.uid==='待加入')) return {error:'原任职缺少钉钉成员身份，请先核对员工档案'};
    to.period = from.co === to.co ? from.period : R.periodId(p, at);
    const member = account(p, from, to, at,local);
    if (!local && (member.mode === '身份冲突' || R.memberOwner(to.co,targetUid(member,to.co,p.OA编号),person,at)))
      return { conflict: true, sample:member.mode==='身份冲突', error: '目标企业成员与另一份档案关联，已停止调动。请由员工关系核验OA编号及企业用户 ID' };
    const order = {
      person, at, name: p.姓名, number: p.OA编号, reason: input.reason, origin: input.origin || '',
      local, from, to, member, hire: p.入职时间,
      ...(input.bindingDemo && local ? bindingExample(to) : {checks:checks(person,at,from,to,undefined,local)}),
    };
    const groupError=!local && to.co===from.co && to.node!==from.node && groupFor(to).error;
    if (groupError) return {error:groupError};
    if (order.checks.closed) return {error:'该月已封账，请选择开放薪期，历史差额通过薪酬调整办理'};
    order.immediate = at === now();
    return { order, p };
  }
  const args = (r) => ({
    person: r.person, at: r.at, node: r.to.node, job: r.to.job, grade:r.to.grade, reason: r.reason, origin: r.origin,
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
    模拟确认入职:'新主体 HR 已在智能人事确认到岗。随后等待员工本人加入并激活。',
    模拟核实考勤:'模拟原企业已核对排班，示例缺卡已补齐，迟到、早退、旷工及请假已核实。原始打卡和审批记录保留。',
    模拟核实审批:'原企业审批管理员已在钉钉核对授权外流程、待我审批和代理任务，确认没有遗漏。',
    模拟核对假期:'两端 HR 已核对余额、冻结和有效期，按集团口径保留权益并核减新企业已有额度。本地只留核对记录，不写入余额。',
    模拟备份完成:'原企业 HR 已另存考勤明细、审批原件及附件，并对照当前版本核实可查。原型仅记录回执与摘要。',
    模拟核实首班:'新企业考勤员已确认考勤组、首班日期和时段，员工已核实地点、设备和打卡资格。',
    模拟核实审批链:'新企业管理员已核对请假、补卡、出差表单可见性、主管和实际审批路径，并确认新身份可登录原 OA 账号。',
    模拟正常打卡:'模拟收到新主体正式成员的有效打卡回执。仅供核验，不向工资或考勤写入虚构工时。',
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
  // 常规组按主体和门店编号定位。支援组及同名的未关联组不能用作迁入目标。
  function groupFor(pos,db=O.snapshot(),groups=read('attendance.support',null)?.groups || {}) {
    const store=O.storeOf(db,db.nodes[pos.node]);
    if (!store) return {name:pos.name+' · 部门考勤',id:pos.co+'/dept/'+pos.node};
    const key=pos.co+'-G-'+store.id;
    const matches=Object.values(groups).filter(g=>g.co===pos.co && g.用途==='常规考勤' && g.storeId===store.id);
    const g=matches[0], name=g?.考勤组名称 || store.name+'考勤组';
    const error=matches.length>1?'多个常规组，请核对关联':g && !g.retired && g.状态!=='启用'?'考勤组已禁用':
      !g && (groups[key] || Object.values(groups).some(x=>x.co===pos.co && x.考勤组名称===name))?'请核对考勤组关联':'';
    return {id:g?._id || key,name,store:store.id,co:pos.co,error,create:(!g || !!g.retired) && O.corp(db,db.nodes[store.id])!==pos.co};
  }
  const received=r=>complete(r,1) && !!r.to.uid && !!r.group?.joined && !!r.group.id && !r.group.error;
  function prepare(r, action = '', sampleStage = '') {
    const isCross=cross(r), c=r.checks, wasApplied=applied(r);
    r.checkedAt=now();
    const before=r.archive?.versions.length, version=isCross && review.capture(r);
    const newEvidence=before && before!==version;
    const target=!r.local && O.snapshot().corp[r.to.co], mode=r.member.mode;
    const hr=!r.local && O.migrationRules(target), member=r.member;
    const newHire=isCross && !member.uid && !r.to.uid;
    // 原型用两次独立的钉钉回执演示 HR 确认和员工加入。重复渲染不推进入职。
    if (r.local && newHire && !member.confirmed && (mode!=='首次写入失败' || member.retried || action==='重试同步')) {
      if (!member.tmpUserId) {
        member.tmpUserId='TMP-'+r.id;
        record(r,'推送待入职',label(r.to)+' · '+member.tmpUserId);
      }
      if (sampleStage) {
        member.onboarded=sampleStage!=='待确认到岗';
        member.confirmed=member.onboarded && sampleStage!=='待员工加入';
      } else if (action==='重新检查' || action==='重试同步') {
        if (member.onboarded) member.confirmed=true;
        else member.onboarded=true;
        record(r,'同步入职状态',member.confirmed?'员工已加入新主体':'HR 已确认入职，等待员工加入');
      }
      if (member.confirmed) delete member.nextReceipt;
      else if (!r.demo) member.nextReceipt=Date.now()+20000;
    }
    if (!r.local && (!allowed(target,'通讯录维护') || !allowed(target,'通讯录读取') || target.corpId!==r.to.corpId))
      step(r,1,'待补权限','请核对目标企业通讯录权限和企业标识');
    else if (!r.local && newHire && !hr.preentry)
      step(r,1,'待补权限','目标企业未开通智能人事待入职权限');
    else if (newHire && mode==='首次写入失败' && !member.retried && action!=='重试同步')
      step(r,1,'同步失败','待入职推送超时，请先回查再重试');
    else {
      if (action==='重试同步') member.retried=true;
      if (newHire) {
        member.tmpUserId ||= 'TMP-'+r.id;
        if (action==='模拟确认入职') member.onboarded=true;
        if (member.onboarded && action==='模拟接受邀请') member.confirmed=true;
      }
      if (newHire && !member.onboarded) step(r,1,'待确认入职','已推送智能人事待入职，等待 HR 确认到岗');
      else if (newHire && !member.confirmed) step(r,1,'待确认','HR 已确认到岗，等待员工加入并激活');
      else {
        r.to.uid ||= targetUid(member,r.to.co,r.number);
        step(r,1,'已完成',label(r.to)+' · '+(isCross ? member.uid?'复用成员':'已加入并激活':'沿用原成员')+' · '+r.to.name+' · '+r.to.uid);
      }
    }
    const group=r.demo?r.group:groupFor(r.to);
    const error=sampleStage==='入组失败'?'考勤组同步失败，请重试':r.demo?'':group.error || (!r.local && !hr.groups && group.store?'目标企业未开通考勤组管理权限':'');
    if (isCross && (error || r.group?.id && r.group.id!==group.id)) delete r.punch;
    r.group={...group,error,joined:!error && complete(r,1) && sampleStage!=='待加入考勤组'};
    if (r.group.joined && !r.groupAt) {
      r.groupAt=now();
      record(r,'核对考勤组',group.name+' · '+group.id);
    }
    if (isCross && r.local) {
      const ready=received(r), approvals=approvalSummary([r]);
      const blocked=approvals.missing?'查询异常':approvals.total?'待审批完结':'';
      step(r,2,ready?'已完成':!r.to.uid?'待执行':error?'加入失败':'待加入',error || (ready?group.name:'等待加入考勤组'));
      step(r,4,'已完成','保留原 OA 账号');
      step(r,5,blocked || '已完成',approvals.text || blocked || '原主体审批已完结');
      if (ready && !blocked) {
        r.verified={at:now(),source:{corpId:r.from.corpId,userId:r.from.uid,period:r.from.period,version},
          target:{corpId:r.to.corpId,userId:r.to.uid,node:r.to.node}};
      } else delete r.verified;
      r.stage=wasApplied?'已生效':ready?'待生效':'待准备';
      r.sync=!complete(r,1)?r.steps[1].status:!ready?r.steps[2].status:!wasApplied?'待生效':blocked || '待移出';
      if (!wasApplied) step(r,0,'待执行',ready?'等待计划时间':'入职及加入考勤组后切换任职');
      step(r,3,wasApplied && ready && !blocked?'待移出':'暂缓移出',r.sync);
      return ready;
    }
    if (!isCross) {
      if (error && r.to.node!==r.from.node) {
        step(r,2,'待核实考勤组',error);
        r.sync='待核实考勤组'; r.stage='待准备';
        return false;
      }
      step(r,2,'已完成',r.to.node===r.from.node?'沿用本企业打卡及审批':'生效时切换考勤组 · '+group.name);
      step(r,4,'已完成','沿用原 OA 账号');
      step(r,5,'已完成','同一企业，无须跨主体交接');
      step(r,3,'已完成','同一企业，无须移出');
    } else {
      if (newEvidence) record(r,'原企业记录更新','已保存第 '+version+' 版，需重新核对归档');
      const need=required(r), policy=c.policy;
      const joined=r.group.joined && !c.grants.some((s)=>s.startsWith('目标'));
      const keys={
        shift:[c.last,c.cardAccess,version,c.calendar?.examples], scope:[policy.premium,c.approvalAccess,c.slips],
        leave:[c.balance,c.waiting.filter((s)=>s.type==='请假')],
        backup:[version,c.cardAccess,c.approvalAccess],first:[group.id,r.to.uid,r.to.node,r.to.job,r.at.slice(0,10)],
        route:[r.to.uid,r.to.node,r.to.job,c.available],
      };
      r.receipts ||= {};
      const allowedProof={
        shift:canReviewAttendance(c),scope:c.approvalAccess && !c.tasks.length && !c.waiting.length,
        leave:!c.balance?.frozen && !c.waiting.some((s)=>s.type==='请假') && c.approvalAccess,

        first:joined && !c.grants.some((s)=>s.startsWith('目标')),route:joined && c.available && !c.grants.some((s)=>s.startsWith('目标')),
      };
      for (const k in keys) {
        if (k==='backup') allowedProof.backup=!review.sourceBlocker(c) &&
          (!need.shift || proof(r,'shift')) && (!need.scope || proof(r,'scope'));
        const key=JSON.stringify(keys[k]), old=r.receipts[k];
        if (!need[k] || !allowedProof[k] || old && old.key!==key) {
          if (old) record(r,'核验条件变化',proofNames[k].slice(2)+'的原回执已失效');
          delete r.receipts[k];
          if (!need[k] || !allowedProof[k]) continue;
        }
        const auto=r.sourceDone && ['shift','scope','leave','backup'].includes(k) || k==='backup' || k==='route' || k==='first' && mode!=='首班待核对' ||
          k==='leave' && !!c.balance || k==='shift' && c.cardAccess && !c.faults.length;
        if (!r.receipts[k] && (auto || action===proofNames[k] && !(newEvidence && ['backup','scope','shift','leave'].includes(k)))) {
          r.receipts[k]={key,at:now(),id:'LOCAL-'+r.id+'-'+k+'-'+r.log.length};
          record(r,proofNames[k].slice(2)+'回执',r.receipts[k].id);
        }
      }
      const open=(k)=>need[k] && !proof(r,k);
      const blocked=review.sourceBlocker(c);
      const todo=blocked || (open('shift')?'待核实考勤':open('scope')?'待核实审批':
        open('leave')?'待核对假期':open('backup')?'待归档':'');
      step(r,4,!c.available?'待核验账号':open('route')?'待核实登录':'已完成',c.available?'沿用 '+r.number+' 的 OA 账号':'请账号管理员核实原 OA 账号关联及启用状态');
      step(r,2,sampleStage==='待加入考勤组'?sampleStage:!joined?error?'待核实考勤组':complete(r,1)?'待补权限':'待执行':open('first')?'待核实首班':open('route')?'待核实审批链':'已完成',
        !joined?sampleStage || error || '等待正式成员和部门回传':open('first')?'核对考勤组、首班、设备和地点':open('route')?'核对请假、补卡、出差审批权限和主管':'首班、审批路径及 OA 登录已核实');
      step(r,5,todo || '已完成',blocked?reason(c):todo?label(r.from)+' · '+todo:'原企业收尾及历史资料已核对');
      if (!wasApplied && !r.departure) step(r,3,'待移出','等待移出原主体');
      if (!todo && joined && complete(r,2) && complete(r,4) && !review.blocker(c)) {
        r.verified={at:now(),source:{corpId:r.from.corpId,userId:r.from.uid,period:r.from.period,version},
          target:{corpId:r.to.corpId,userId:r.to.uid,node:r.to.node}};
      } else {
        delete r.verified;
        if (wasApplied && !r.departure) step(r,3,'暂缓移出','核验结果有变化，先复核原单和新企业资格');
      }
    }
    // 接收和原主体收尾并行，原主体异常由 HR 在移出时逐人核对。
    const holdSource=wasApplied || c.grants.length || c.missing?.length;
    const pendingStep=(holdSource?[1,2,4,5]:[1,2,4]).map((i)=>r.steps[i]).find((s)=>s.status!=='已完成');
    r.sync=r.departure?'已完成':pendingStep?.status || '待执行';
    r.stage=pendingStep?'待准备':'待生效';
    if (!wasApplied) step(r,0,'待执行',pendingStep?'原任职不变，等待准备完成':'等待生效时间及同批人员就绪');
    return !pendingStep;
  }
  // 原企业的离职回执只确认本单对应的成员关系，不改变集团账号和在职状态。
  function departure(r, receipt) {
    const approved=r.verified;
    if (!cross(r) || !applied(r) || !r.exitRequest || !r.punch || r.punch.uid!==r.to.uid || r.punch.corpId!==r.to.corpId || r.punch.group!==r.group?.id || approved?.source?.userId!==r.from.uid || approved?.source?.corpId!==r.from.corpId ||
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
  // 只统计未办结实例。同一原主体下，申请人和审批人的待办可能指向同一张单。
  function approvalSummary(orders) {
    const seen=new Set(), groups=new Map();
    let missing=false;
    for (const r of orders) {
      if (r.stage==='已撤销') continue;
      const c=r.checks;
      if (!c?.approvalAccess || !Array.isArray(c.waiting) || !Array.isArray(c.tasks)) {
        missing=true;
        continue;
      }
      if (r.missingApprovals?.length) missing=true;
      const tasks=c.tasks.map(id=>c.slips?.find(s=>s.id===id) || {id,role:'本人审批'});
      for (const slip of [...c.waiting,...tasks]) {
        const key=slip.id?JSON.stringify([slip.co || r.from.co,slip.id]):slip;
        if (seen.has(key)) continue;
        seen.add(key);
        const type=slip.type || '其他审批';
        if (!groups.has(type)) groups.set(type,[]);
        groups.get(type).push(slip);
      }
    }
    const list=[...groups].map(([type,items])=>({type,items,label:type+' '+items.length+' 条'}));
    const text=list.map(g=>{
      const tasks=g.items.filter(s=>s.role==='本人审批').length;
      return !tasks?g.label:tasks===g.items.length?'待本人审批 · '+g.label:g.label+'（含待本人审批 '+tasks+' 条）';
    }).join(' / ');
    return {total:seen.size,groups:list,missing,text};
  }
  // 名单、员工明细和最终提交使用相同的检查项，保留每条异常所属的类别。
  function exitChecks(r,approvals) {
    if (!r) return {调动记录:['未找到调动记录']};
    if (r.departure) return {移出状态:['已移出原主体']};
    const results={任职生效:[],新主体入职:[],考勤组:[],原主体审批:[]};
    if (!applied(r) || r.at>now()) results.任职生效.push(r.at>now()?'未到生效时间（'+stamp(r.at)+'）':
      r.stage==='待生效' && r.batch?'等待整批切换':'任职未切换');
    if (r.steps?.[1]?.status!=='已完成' || !r.to.uid) results.新主体入职.push(r.member?.onboarded?'员工尚未加入新主体':'新主体尚未确认到岗');
    if (!r.group?.joined || !r.group.id || r.group.error) results.考勤组.push('未加入新主体考勤组');
    approvals ||= approvalSummary([r]);
    if (approvals.missing) results.原主体审批.push('原主体审批状态未同步');
    else if (approvals.total) results.原主体审批.push('原主体未办结审批（'+approvals.text+'）');
    if (!r.from.uid || !r.from.corpId || !r.to.corpId) results.原主体交接=['请核对原成员身份和主体标识'];
    else if (!r.local && !Object.values(results).some(items=>items.length) &&
      (!r.verified || !['待移出','待正常打卡','移出失败'].includes(r.sync)))
      results.原主体交接=[r.sync || '原主体交接待核实'];
    return results;
  }
  const exitIssues=r=>Object.values(exitChecks(r)).flat();
  const canExit=r=>r?.demo ? r.sync==='待移出' : exitOpen(r) && exitIssues(r).length===0;
  const exitOpen=r=>!!r && cross(r) && !r.departure && unfinished(r) && r.stage!=='待复核';
  // 确认时从原主体重新读取两类待办，名单打开以后新增的审批同样阻止移出。
  function exitFeed() {
    return {db:O.snapshot(),team:O.staff(),approvals:[...O.approvals(),...review.otherApprovals()]};
  }
  function submitExit(r,request,feed) {
    if (!canExit(r) || !request?.ids?.includes(r.id)) return O.problem('尚未满足移出条件，请同步后重新核对');
    if (!r.demo) {
      feed ||= exitFeed();
      const p=feed.team.find(x=>x._id===r.person);
      const source=feed.db.corp[r.from.co];
      const group=groupFor(r.to,feed.db);
      if (!p || p.OA编号!==r.number || !allowed(source,'审批查询') || source.corpId!==r.from.corpId ||
          feed.db.corp[r.to.co]?.corpId!==r.to.corpId || group.error || r.group.id!==group.id)
        return O.problem('主体、员工或考勤组信息有变化，请重新同步');
      const {waiting,tasks}=review.approvalRows(p,r.from,feed.approvals,true,null,feed.team);
      if (waiting.length || tasks.length) return O.problem(r.name+'仍有未办结审批，请同步后核对');
    }
    // 只模拟移出原主体。线下交接不在此办理，也不改变入职、打卡和原审批结果。
    const at=now();
    r.exitRequest={co:r.from.co,issues:[],at,actor:O.auditAction().actor};
    if (r.archive) r.archive.sealed ||= at;
    r.departure={corpId:r.from.corpId,userId:r.from.uid,period:r.from.period,order:r.id,
      method:'移出原主体（演示）',at,eventId:'LOCAL-'+r.id};
    r.sync='已完成';
    step(r,3,'已完成','已移出原主体');
    return true;
  }
  function activate(r, action='') {
    r.stage = '已生效';
    step(r,0,'已完成',kind(r) + ' · ' + r.to.name + ' · ' + r.to.job);
    if (r.departure) { r.sync='已完成'; return; }
    if (r.local && cross(r)) {
      if (!received(r)) { r.stage='待准备'; return; }
      if (r.verified) r.archive.sealed ||= now();
      r.sync=r.verified?'待移出':r.steps[5].status;
      step(r,3,r.verified?'待移出':'暂缓移出',r.sync);
      return;
    }
    if (cross(r) && complete(r,5) && r.verified) {
      r.archive.sealed ||= now();
      if (action==='重新核对离职' && r.exitRequest) {
        if (!departure(r,{corpId:O.snapshot().corp[r.from.co]?.corpId,userId:r.from.uid,period:r.from.period,order:r.id,
            method:'原主体移出回查',at:now(),eventId:'LOCAL-'+r.id}))
          step(r,3,'移出失败','身份或回执与原任职不一致，请核实');
      } else step(r,3,'待移出','等待移出原主体');
    }
    if (cross(r) && !r.verified) {
      step(r,3,'暂缓移出','请先完成原主体收尾核对');
      r.sync=r.group?.joined?r.steps[5].status:'待加入考勤组';
    } else r.sync=r.steps[3].status;
  }
  function sync(r, action,request) {
    const wasApplied=applied(r);
    const ready=prepare(r,action);
    if (wasApplied && action==='特殊打卡核验' && request?.exception && r.group?.joined && complete(r,2) && !r.punch) {
      r.punch={at:now(),uid:r.to.uid,corpId:r.to.corpId,group:r.group.id,source:'人工核验 · '+request.exception,actor:O.auditAction().actor};
      record(r,'特殊打卡核验',request.exception);
    }
    if (wasApplied && action==='模拟正常打卡' && r.group?.joined && complete(r,2) && !r.punch)
      r.punch={at:now(),uid:r.to.uid,corpId:r.to.corpId,group:r.group.id,source:'新主体打卡回执（演示）'};
    if (wasApplied) {
      if (ready) activate(r,action);
      else { r.stage='已生效'; step(r,0,'已完成','保留现任职，暂缓移出原企业'); }
    }
  }
  const canReviewAttendance=(c)=>c.cardAccess && !c.faults?.length && !c.missing?.length;
  function actions(r) {
    if (!r.id || !unfinished(r) || r.stage==='待复核') return [];
    const options=['重新检查'];
    if (r.local) return r.steps[1]?.status==='同步失败'?[...options,'重试同步']:options;
    if (!cross(r) || !r.checks.policy) return options;
    const c=r.checks, need=required(r);
    const ask=(k,ok)=>{if (need[k] && !proof(r,k) && ok) options.push(proofNames[k]);};
    if (complete(r,1)) {
      const targetOK=!r.group?.error && !c.grants.some((s)=>s.startsWith('目标'));
      ask('first',targetOK);
      ask('route',targetOK && c.available);
    } else if (r.steps[1].status==='待确认') options.push('模拟接受邀请');
    else if (r.steps[1].status==='待确认入职') options.push('模拟确认入职');
    else if (r.steps[1].status==='同步失败') options.push('重试同步');
    ask('shift',canReviewAttendance(c));
    ask('scope',c.approvalAccess && !c.tasks.length && !c.waiting.length);
    ask('leave',c.approvalAccess && !c.balance?.frozen && !c.waiting.some((s)=>s.type==='请假'));
    ask('backup',!review.sourceBlocker(c) && (!need.shift || proof(r,'shift')) && (!need.scope || proof(r,'scope')));
    if (applied(r) && r.group?.joined && complete(r,2) && !r.punch) options.push('模拟正常打卡','特殊打卡核验');
    if (canExit(r)) options.push('移出');
    if (applied(r) && r.verified && r.sync==='移出失败' && r.exitRequest) options.push('重新核对离职');
    return options;
  }
  // 第二次查询返回本地办结样例，保留第一次的审批凭证，不写回考勤和审批页面。
  function receiveClearance(r) {
    const c=r.checks;
    const ids=new Set([...c.waiting.map(s=>s.id),...c.tasks]);
    c.slips=c.slips.map(s=>ids.has(s.id)?{...s,state:'已办结'}:s);
    c.approvals=c.slips.map(s=>[s.type,s.id,s.state].join(' · '));
    Object.assign(c,{waiting:[],tasks:[],spanning:[],faults:[],overnight:''});
    if (c.balance) c.balance.frozen=0;
    r.sourceDone=now();
  }
  function checkReceipts(r,action,snapshot) {
    if (r.demo) {
      if (r.batch==='ZZ-DEMO-MULTI' && applied(r) && action==='重新检查') {
        receiveClearance(r);
        record(r,'同步原主体','已收到审批和考勤核对结果（本地演示）');
      }
      return true;
    }
    snapshot ||= review.context();
    const at=applied(r) || r.at>=now()?r.at:now();
    // 原主体待办从查询中消失时，等明确回执再解除拦截。
    const pendingIds=new Set([...(r.missingApprovals || []),...(r.checks.waiting || []).map(s=>s.id),...(r.checks.tasks || [])]);
    r.checks=checks(r.person,at,r.from,r.to,snapshot,r.local);
    r.missingApprovals=[...pendingIds].filter(id=>!r.checks.slips.some(s=>s.id===id));
    delete r.sourceDone;
    if (snapshot && applied(r) && r.group?.joined && r.to.uid && !r.checks.grants.length) {
      // 只采纳切换后新任职本人的有效卡点。排班、审批补卡、旧任职的出差卡不能证明首班可打卡。
      const points=snapshot.data.filter(row=>row._staff===r.person).flatMap(row=>row._slots)
        .filter(slot=>!slot.excluded && !slot.invalid && slot.job?.id===r.to.period)
        .flatMap(slot=>slot.points).filter(p=>!p.reason && !p.slip && p.co===r.to.co && p.uid===r.to.uid);
      const point=points.find(p=>{
        const time=OA.worktime.label(p.at);
        return time>=stamp(r.at) && time<=snapshot.stamp;
      });
      if (point) r.punch={at:OA.worktime.label(point.at).replace(' ','T'),uid:r.to.uid,corpId:r.to.corpId,
        group:r.group.id,source:'有效打卡 · '+point.id,card:point.key};
      else if (r.punch?.card) delete r.punch;
    }
    return true;
  }
  // 已办结单保留移出时的凭证。之后原单撤回、修正或延迟到达时只提示复核旧任职。
  function auditSource(r) {
    if (!r.departure || !r.archive || r.sourceDone) return;
    const check=checks(r.person,r.at,r.from,r.to);
    if (!check.approvalAccess || !check.cardAccess) return '原企业读取范围不足，无法核对移出后的变化。请核对原企业备份。';
    const saved=r.archive.versions.at(-1);
    if (JSON.stringify([saved.cards,saved.slips])!==JSON.stringify([check.cards,check.slips]))
      return '原企业考勤或审批与移出时的留档有差异。请核对原任职明细和结算，原始留档保留。';
  }
  // 更正保留原岗位、任职编号和入职日期，不生成调动单。
  function correctDepartment(person,node,sync) {
    const p=byId(person), at=now(), db=O.snapshot(at), dest=db.nodes[node];
    if (!p?._active || !dest?.enabled || p._node===node) return O.problem('请选择其他在职部门');
    const mapped=O.corp(db,dest);
    if (mapped && mapped!==p._workCo) return O.problem('员工任职主体将变化，请发起调动');
    const first={at:p.入职时间+'T00:00',node:p._node,job:p.岗位,grade:p.岗位级别};
    const post={at,node,job:p.岗位,grade:p.岗位级别,correction:true,mapped,targetCo:p._workCo};
    if (sync && mapped) {
      const group=groupFor(position(db,node,p.岗位),db);
      post.directory={co:mapped,node,deptId:OA.deptSync.lookup(node)?.deptId,group,at};
    }
    const outcome=post.directory?'同步钉钉部门，'+(post.directory.group.error || post.directory.group.name):'仅更正 OA 部门';
    const log={操作模块:'更正部门',操作人:O.auditAction().actor,操作时间:stamp(at),
      操作内容:p.组织路径+' → '+O.label(db,dest)+'（'+outcome+'）'};
    return dataset('员工档案',[]).change([p],{_home:node,部门:dest.name,入职时间:p.入职时间,
      _posts:[post,...(p._posts?.length?p._posts:[first])],_log:[log,...(p._log || [])]});
  }
  function apply(r, p) {
    activate(r);
    if (!cross(r) && r.from.node===r.to.node && r.from.job===r.to.job && r.from.grade===r.to.grade) return {};
    const first = { at: p.入职时间 + 'T00:00', node: p._node, job: p.岗位, grade:p.岗位级别 };
    const post = { at: r.at, node: r.to.node, job: r.to.job, grade:r.to.grade, reason: r.reason, order: r.id, targetCo:r.to.co };
    return {
      _home: post.node, 部门: r.to.name, 岗位: post.job, 岗位级别:post.grade,
      _posts: [post, ...(p._posts?.length ? p._posts : [first])],
      _changes: [{ 部门: r.to.name, 岗位: post.job, 岗位级别:post.grade, 日期: r.at.slice(0, 10), 原因: post.reason }, ...(p._changes || [])],
      _log: [{ 操作模块: '任职', 操作内容: kind(r) + ' ' + r.id, 操作时间: stamp(now()), 操作人: OA.people[0] }, ...(p._log || [])],
    };
  }
  // 调动单独立编号，与本次岗位变更一起保留到刷新页面为止。
  function employeeChange(p, r, patch = {}) {
    const other = (p._transfers || []).filter((x) => x.id !== r.id);
    return { ...patch, _transfers: [r, ...other], 入职时间: p.入职时间, _demoDay: O.demoDays()(p._id) };
  }
  function persist(p,r,patch) {
    O.previewStaff(p._id,employeeChange(p,r,patch));
    return true;
  }
  function withdraw(r, replacement) {
    r.stage='已撤销';
    r.sync='已取消';
    if (r.to.uid && cross(r) && !r.member.uid) record(r,'撤回准备','撤回本次新增授权，保留原企业身份');
    for (const s of r.steps) if (!r.departure || s!==r.steps[3]) Object.assign(s,{status:'已取消',detail:'未变更原任职'});
    if (replacement) r.replacedBy=replacement;
    record(r,'撤销计划',replacement?'重新演示，由 '+replacement+' 替换':r.departure?'保留原任职和已移出记录':'原任职及企业成员保持不变');
  }
  const newestFirst=(a,b)=>(b.created||b.at).localeCompare(a.created||a.at) || (b.submittedAt||0)-(a.submittedAt||0);
  function ticket(order) {
    const r = {
      ...order, submittedAt:Date.now(), evidence:[...order.checks.slips], id: 'TD-' + O.id().slice(0, 8).toUpperCase(), created: now(),
      stage: '待生效', sync: '待执行', log: [],
      steps: stepNames.map((title) => ({ title, status: '待执行', detail: '等待生效' })),
    };
    record(r, order.origin ? '提交更正' : '提交调动', order.origin || r.reason);
    return r;
  }
  function prepareSubmission(preview) {
    const data = args(preview);
    if (preview.immediate && data.at < now()) data.at = now();
    const { p, order, error } = preview.local ?
      {p:byId(preview.person),order:structuredClone(preview)} : inspect(data);
    if (error) return O.problem(error);
    const comparison = preview.immediate ? {...preview,to:{...preview.to,period:order.to.period}} : preview;
    if (!order.local && (!same(order, comparison) || JSON.stringify(order.checks) !== JSON.stringify(preview.checks)))
      return O.problem('预览后任职、主体或交接情况已变化，请返回重新预览');
    if (order.origin && !canCorrect(p, order.origin)) return O.problem('原调动单已有后续变更，请刷新核对');
    if (order.local && order.at!==data.at) {
      order.at=data.at;
      if (cross(order)) order.to.period=R.periodId(p,data.at);
    }
    const r = ticket(order);
    const ready = prepare(r);
    const patch=ready && r.at<=now()?apply(r,p):{};
    return {p,r,patch};
  }
  // 同次选择的员工分别生成调动单，全部预览通过后再更新本次演示。
  function submitMany(previews) {
    O.reloadBatches();
    const changes=new Map(), submittedAt=Date.now();
    for (const preview of previews) {
      const entry=prepareSubmission(preview);
      if (!entry) return false;
      entry.r.submittedAt=submittedAt;
      if (previews.length>1) entry.r.bulk=true;
      changes.set(entry.p,entry);
    }
    for (const {p,r,patch} of changes.values()) persist(p,r,patch);
    schedule();
    return [...changes.values()].map(entry=>entry.r);
  }
  async function submit(preview) {
    const saved=submitMany([preview]);
    return saved && saved[0];
  }
  function canCorrect(p, id) {
    return !orders(p).find((r) => r.id === id)?.batch && orders(p).find(applied)?.id === id && !orders(p).some(unfinished) && p._active &&
      orders(p).find((r) => r.id === id)?.hire === p.入职时间;
  }
  const resumeReady=r=>r.stage==='待准备' && r.local!==false && cross(r) && received(r);
  function processDue() {
    let changed = false;
    for (const r of employeeOrders()) {
      const resume=resumeReady(r);
      if (r.at>now() || r.stage!=='待生效' && !resume) continue;
      if (cross(r) && received(r) && r.local==null) r.local=true;
      const current = r.local ? null : inspect(args(r), r.id);
      const p = current?.p || byId(r.person);
      if (!p) continue;
      let patch = {};
      if (current && (current.error || !same(r, current.order)) ||
          !p._active || p.OA编号!==r.number || r.hire && p.入职时间!==r.hire) {
        r.stage = '待复核';
        r.error = current?.error || '原任职或目标组织、主体已变化，请撤销原计划后重新发起';
        step(r, 0, '待复核', r.error);
      } else {
        if (current) r.checks = current.order.checks;
        else if (cross(r)) checkReceipts(r,'');
        if (resume && r.at<now()) {
          r.plannedAt=r.at;
          r.at=now();
          r.to.period=R.periodId(p,r.at);
        }
        if (prepare(r)) patch = apply(r, p);
      }
      changed = persist(p, r, patch) || changed;
    }
    schedule();
    if (changed) refresh();
  }
  function effectiveOrder(r,p) {
    const at=now();
    if (!r.local) return inspect({...args(r),at},r.id);
    const to={...r.to,period:cross(r)?R.periodId(p,at):r.to.period};
    return {order:{...r,at,to}};
  }
  function act(id, action,request,snapshot) {
    const r = find(id);
    if (!r) return O.problem('调动单已变化，请刷新');
    if (r.batch) return OA.handovers.progress(r.batch, r.id, action,request);
    const p = byId(r.person);
    if (!p) return O.problem('员工档案已变化，请核对');
    if (action==='移出') {
      if (!submitExit(r,request)) return false;
    } else if (action === '撤销计划' && pending(r)) {
      if (r.stage === '待生效' && r.at <= now()) {
        processDue();
        return O.problem('已到生效时间，请核对最新状态');
      }
      withdraw(r);
    } else if (action && actions(r).includes(action)) {
      if (!checkReceipts(r,action,snapshot)) return false;
      record(r,action,'核对未完成步骤');
      if (applied(r)) sync(r,action,request);
      else {
        const latest = !r.local && inspect(args(r),r.id);
        if (latest && (latest.error || !same(r,latest.order)))
          return O.problem(latest.error || '原任职或组织已变化，请撤销后重新办理');
        const ready = prepare(r,action);
        if (ready && r.at <= now()) {
          if (r.at < now()) {
            const updated = effectiveOrder(r,p);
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

  // 两个列表共用同一批次写入路径。同一迁移单的人员只提交一次。
  async function processOrders(orders,action,versions={}) {
    const batches=new Map(), singles=[];
    for (const r of orders) {
      if (!r.batch) singles.push(r);
      else {
        if (!batches.has(r.batch)) batches.set(r.batch,[]);
        batches.get(r.batch).push(r.id);
      }
    }
    const removing=action==='移出';
    const snapshot=singles.length && !removing ? review.context() : undefined;
    let count=0;
    for (const r of singles) {
      if (act(r.id,action,{ids:[r.id]},snapshot)) count++;
    }
    for (const [id,ids] of batches) {
      if (await OA.handovers.refreshBatch(id,action,ids,{ids,version:versions[id]})) count+=ids.length;
    }
    refresh();
    return count;
  }
  // 只轮询本次原型新推送的待入职单。示例名单、审批办结与原主体移出不由定时器推进。
  let receiptTimer, syncing=false;
  function scheduleReceipts() {
    clearTimeout(receiptTimer);
    if (syncing || document.hidden || !OA.handovers) return;
    const rows=employeeOrders();
    for (const b of O.batches()) if (b.stage==='待准备' || b.stage==='待生效') {
      for (const m of b.members) if (m.order) rows.push(m.order);
    }
    const pending=rows.filter(r=>r.local && r.stage==='待准备' && r.member?.nextReceipt && !r.departure);
    if (!pending.length) return;
    const next=Math.min(...pending.map(r=>r.member.nextReceipt));
    receiptTimer=setTimeout(async()=>{
      const due=pending.filter(r=>r.member.nextReceipt<=Date.now() &&
        find(r.id)?.member?.nextReceipt===r.member.nextReceipt);
      if (!due.length) return scheduleReceipts();
      syncing=true;
      try { await processOrders(due,'重新检查'); }
      finally { syncing=false; scheduleReceipts(); }
    },Math.max(1000,next-Date.now()));
  }
  let timer;
  function schedule() {
    scheduleReceipts();
    clearTimeout(timer);
    const next = employeeOrders()
      .filter(r=>r.stage==='待生效' || r.at>now() && resumeReady(r)).map(r=>Date.parse(r.at)).sort((a,b)=>a-b)[0];
    if (next) timer=setTimeout(processDue,Math.min(2147483647,Math.max(300,next-Date.now()+50)));
  }
  function watch(el, fn) {
    if (!el) return;
    el.dataset.transferWatch = '';
    el.onTransferRefresh = fn;
  }
  function refresh() {
    scheduleReceipts();
    for (const el of document.querySelectorAll('[data-transfer-watch]'))
      if (el.isConnected) el.onTransferRefresh();
  }
  OA.transfers = { processOrders, scheduleReceipts, orders, byId, find, applied, pending, unfinished, canCorrect, correctDepartment, preview, inspect, submit, submitMany, newestFirst, act, actions, prompts, required, proofNames, kind, stamp, watch, demo,
    approvalSummary,received,exitFeed,exitChecks,exitIssues,exitOpen,submitExit,groupFor,bindingExample,canExit,sameMinute,nextMinute,withdraw,ticket, position, checks, auditSource, departure, activate, sync, record, refresh, prepare, checkReceipts, reason, cross, label, jobList, account, sourceIdentity, targetUid };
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
