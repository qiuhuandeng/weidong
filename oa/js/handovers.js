'use strict';
(() => {
  const {org:O,records:R,transfers:T,write} = OA;
  const {now,problem} = O;
  // 回传调整直接引用组织事件，避免为同一次上级变更重复写入组织版本。
  const incoming = () => O.events().filter((e) => e.adjustment && !e.cancelled).map((e) => ({
    ...e.adjustment,id:e.id,store:e.node,name:e.label,at:e.at,why:'钉钉同步 · ' + e.reason,event:e,stage:'已完成',
    log:[{时间:T.stamp(e.created),操作人:e.audit?.actor || '未提供',操作:'钉钉同步',结果:e.before + ' → ' + e.after}],
  }));
  const find = (id) => O.batches().find((b) => b.id === id) || incoming().find((b) => b.id === id);
  const order = (id) => O.batches().flatMap((b) => b.members).find((m) => m.order?.id === id)?.order;
  const open = (b) => !b.event && b.stage !== '已撤销';
  const log = (b,操作,结果,orgAction) => b.log.unshift({时间:T.stamp(now()),操作人:orgAction?.actor || O.auditAction().actor,操作,结果,orgAction});
  const pending = (m) => m.order && m.order.sync !== '已完成' && m.order.stage !== '已撤销';
  const side = (db,n) => {
    const co = O.corp(db,n);
    return {region:n.parent,name:db.nodes[n.parent]?.name || '—',path:O.label(db,n),co,corp:O.shortName(db,co)};
  };
  const structural = (b) => b.change || {node:b.store,at:b.at,label:b.name,reason:b.why,
    type:'组织调整',bindingRule:1,patches:[['nodes',b.store,{parent:b.target}]]};
  const related = (db,id,other) => O.within(db,db.nodes[id],other) || O.within(db,db.nodes[other],id);
  function plan(change, skip, replacing=[]) {
    const at = change.at, db = O.snapshot(at), node = change.node, root = db.nodes[node];
    if (!root) return {error:'该组织已不存在，请重新核对'};
    // 原型允许随时重提。仅接替未生效的演示计划，不改变已生效单的回执与历史。
    const replaces=skip?replacing:O.batches().filter((b)=>open(b) && related(db,node,b.store)).map(T.planRef);
    const ignored=new Set(replaces.map((x)=>x.id));
    const timeline = [...O.events(),{...change,bindingRule:1}].sort((a,b) => a.at.localeCompare(b.at));
    const invalid = O.checkPlan(timeline,at,true);
    if (invalid) return {error:invalid};
    const next = O.snapshot(at,timeline), dest = next.nodes[node];
    const scope = O.nodes(db).filter((n) => O.within(db,n,node)).map((n) => n.id);
    const inside = (id) => scope.includes(id);
    const members = [], issues = [], ids = new Map(), staff = O.staff(db);
    const visitors = O.visits(db).filter((v) => inside(v.node) && !inside(staff.find((p) => p._id===v.person)?._node));
    const attend = new Set(visitors.map((v) => v.person));
    const b = {immediate:at===now(),store:node,name:root.name,target:dest.parent,at,why:change.reason,day:O.sampleDay,
      from:side(db,root),to:side(next,dest),change,members,issues,visitors:[...attend],scope,replaces};
    let snapshot;
    for (const p of staff) {
      if (!p._active) continue;
      if (!skip) for (const r of p._transfers || []) {
        if (T.pending(r) && (inside(p._node) || inside(r.to.node) || inside(r.from.node))) replaces.push(T.planRef(r));
      }
      const from = T.position(db,p._node,p.岗位), to = T.position(next,p._node,p.岗位);
      if (!inside(p._node)) {
        if (from.co && p.钉钉ID) ids.set(from.co + '/' + p.钉钉ID,p._id);
        continue;
      }
      const m = {person:p._id,name:p.姓名,number:p.集团人员号,node:p._node,dept:p.部门,job:p.岗位,
        hire:p.入职时间,from,to,mode:'保留原任职',issue:''};
      members.push(m);
      if (from.co && !to.co) m.issue = '调整后将失去钉钉主体';
      if (from.co && to.co && from.co !== to.co) {
        const period = R.at(R.periods(p),at);
        if (!skip && T.sameMinute(p,period,at)) return plan({...change,at:T.nextMinute(at)});
        if (!period || period.co !== from.co || period.from > at || p._posts?.some((j) => j.at > at)) m.issue = '任职时间冲突';
        from.period = period?.id;
        from.uid = period?.企业用户ID;
        if (!from.uid || from.uid==='待加入') m.issue = '原任职缺少钉钉成员身份';
        to.period = R.periodId(p,at);
        // 本地组织调整样例。身份核对、邀请、首班、审批均复用个人调动步骤。
        let member = {mode:'新增成员'};
        if (p._node === 'S018' && to.co === 'B') {
          if (['27','32'].includes(p._id)) member = {mode:'复用已有成员',uid:'DT-B-' + p.ID};
          if (p._id==='39') member.mode='待人事入职';
          if (['28','31'].includes(p._id)) member.mode = '邀请待确认';
        }
        if (p._node === 'S042' && to.co === 'A' && p._id === '51') member.mode = '首次写入失败';
        const checks = T.checks(p._id,at,from,to,snapshot ||= OA.transferReview.context());
        if (checks.closed) m.issue = '生效薪期已封账';
        m.mode = member.mode;
        m.input = {person:m.person,at,name:m.name,number:m.number,hire:m.hire,from,to,member,checks,reason:b.why};
      }
      if (m.issue) issues.push(m.name + ' · ' + m.issue);
    }
    for (const m of members.filter((m) => m.input)) {
      const uid = T.targetUid(m.input.member,m.to.co,m.number), key = m.to.co + '/' + uid;
      if (ids.has(key) && ids.get(key) !== m.person || R.memberOwner(m.to.co,uid,m.person,at)) {
        m.issue = '目标成员关联了其他档案';
        issues.push(m.name + ' · ' + m.issue);
      }
      ids.set(key,m.person);
    }
    b.departments=OA.deptSync.departmentPlan(db,next,scope,issues,skip,[...ignored]);
    b.datedPeople = [...new Set([...members.map((m) => m.person),...attend])];
    b.trace = O.auditChange(node,db,next);
    b.change = {...change, bindingRule:1, summary:{涉及组织:scope.length,正式在岗:members.length,
      跨主体人数:members.filter((m) => m.input).length,排除来访人员:attend.size}};
    b.signature = JSON.stringify([b.trace,scope,b.from,b.to,b.visitors,members.map((m) =>
      [m.person,m.hire,m.number,m.from,m.to,m.mode,m.input?.checks.manages])]);
    return {b};
  }
  function audit(b,system) {
    return {...O.auditAction(system ? '系统' : undefined),...b.trace,node:b.store,at:b.at,reason:b.why,count:b.members.length};
  }
  async function save(b) {
    const all=O.reloadBatches(), old=find(b.id);
    if (old?.version!==b.version) return problem('调整单已有更新，请重新打开');
    return await storePlans(all,[b],null) && b;
  }
  // 仅新发起的本地演示可替换计划。新旧单据和关联员工在副本中一起更新。
  async function saveReplacement(plan,employeeChange) {
    const all=O.reloadBatches(), changed=[];
    const people=employeeChange || plan.replaces.some((x)=>x.person) ? OA.read('rows.员工档案',{}) : null;
    if (employeeChange) {
      const id=plan.person;
      people[id]={...people[id],...employeeChange,_id:id};
    }
    for (const ref of plan.replaces) {
      if (ref.person) {
        const r=people[ref.person]?._transfers?.find((x)=>x.id===ref.id);
        if (!r || !T.pending(r) || r.batch) continue;
        T.withdraw(r,plan.id);
      } else {
        const prior=structuredClone(all.find((x)=>x.id===ref.id));
        if (!prior || !open(prior)) continue;
        withdraw(prior,plan.id);
        changed.push(prior);
      }
    }
    const reason='重新演示，已撤销 '+plan.replaces.map((x)=>x.id).join('、');
    if (employeeChange) T.record(plan,'替换原计划',reason);
    else {
      log(plan,'替换原计划',reason);
      changed.push(plan);
    }
    return await storePlans(all,changed,people) && plan;
  }
  async function storePlans(all,changed,people) {
    const sync=changed.some((b)=>b.event && !all.find((x)=>x.id===b.id)?.event);
    for (const b of changed) b.version=(b.version || 0)+1;
    const updates=changed.filter((b)=>b.departments?.length);
    const directory=updates.length && OA.deptSync.changeBatch(updates);
    if (updates.length && !directory) return false;
    const previous=people && OA.read('rows.员工档案',{});
    const written=!people || write('rows.员工档案',people);
    if (!written || changed.length && !await OA.batchStore.save(changed.reverse())) {
      if (written && people && !write('rows.员工档案',previous)) problem('人员记录恢复失败，请核对员工档案');
      if (directory && !directory.undo()) problem('目录回退失败，请重新核对两端部门映射');
      return false;
    }
    O.reloadBatches();
    if (sync && !OA.deptSync.sync()) OA.toast('组织已生效，通讯录待重试',true);
    schedule();
    T.refresh();
    return true;
  }
  function finish(b) {
    b.stage = b.members.some(pending) ? '待处理' : '已完成';
  }
  function execute(b,auto = false,replacing=[]) {
    const at = b.at < now() && !auto ? now() : b.at;
    const current = plan({...structural(b),at},b.id,replacing);
    const fresh = current.b;
    const changed = current.error || fresh.issues[0] ||
      (JSON.stringify(fresh.departments)!==JSON.stringify(b.departments || []) && '原部门或新部门映射已变化，请核对后重新调整') ||
      (b.signature !== fresh.signature && (at === b.at || !sameRoster(b,fresh)));
    if (changed) {
      b.stage = '待复核';
      b.issues = [typeof changed === 'string' ? changed : '生效前组织、人员或审批有变化，请撤销后重新预览'];
      for (const m of b.members) if (m.order) m.order.stage = '待复核';
      log(b,'暂停调整',b.issues[0],O.auditAction('系统'));
      return;
    }
    let ready = true;
    for (const m of b.members) {
      if (!m.order) continue;
      const input = fresh.members.find((x) => x.person === m.person).input;
      m.order.at = at;
      m.order.checks = input.checks;
      if (!T.prepare(m.order)) ready = false;
    }
    if (!ready) { b.stage='待准备'; return; }
    if (b.at!==at) b.plannedAt=b.at;
    b.at = at;
    b.event = {...fresh.change,id:b.id,type:'组织调整',created:now(),audit:audit(b,auto)};
    for (const m of b.members) if (m.order) {
      if (b.plannedAt) m.order.plannedAt=b.plannedAt;
      m.order.to.period = R.periodId(T.byId(m.person),at);
      T.activate(m.order);
    }
    finish(b);
    log(b,'调整生效',b.from.path + ' → ' + b.to.path,b.event.audit);
  }
  function sameRoster(a,b) {
    const compare = (x) => [x.from,x.to,x.trace,x.scope,x.members.map((m) => [m.person,m.hire,m.number,m.node,m.job,m.from.co,m.to.co])];
    return JSON.stringify(compare(a)) === JSON.stringify(compare(b));
  }
  function submit(preview) {
    O.reloadBatches();
    if (!preview.immediate && preview.at < now()) return problem('已超过预定生效时间，请返回更新后重新预览');
    const {b,error} = plan({...preview.change,at:preview.immediate ? now() : preview.at});
    if (error || b.issues.length) return problem(error || b.issues[0]);
    const review = (x) => JSON.stringify(x.members.map((m)=>[m.person,m.mode,m.input?.checks]));
    if ((preview.signature !== b.signature && (preview.at === b.at || !sameRoster(preview,b))) || review(preview)!==review(b))
      return problem('组织、人员或交接情况已有变化，请重新预览');
    b.id = 'ZZ-' + O.id().slice(0,8).toUpperCase();
    b.created = now(); b.log = []; b.scheduled = b.at > now() ? b.at : '';
    for (const m of b.members) if (m.input) {
      const r = m.order = T.ticket({...m.input,batch:b.id});
      delete m.input;
      T.prepare(r);
    }
    b.stage = b.members.some((m) => m.order?.stage === '待准备') ? '待准备' : '待生效';
    b.held = b.stage === '待准备';
    log(b,b.scheduled ? '预约调整' : '提交调整',b.why,audit(b));
    if (!b.scheduled && b.stage === '待生效') execute(b,false,b.replaces);
    return b.replaces.length?saveReplacement(b):save(b);
  }
  function retryCleanup(id) {
    const b=structuredClone(find(id));
    if (b?.stage!=='待清理' || !b.event || b.members.some(pending)) return problem('请重新核对调整进度');
    delete b.departmentError;
    finish(b);
    return save(b);
  }
  function withdraw(b,replacement) {
    b.stage='已撤销';
    if (replacement) b.replacedBy=replacement;
    for (const m of b.members) if (m.order) T.withdraw(m.order,replacement);
    log(b,'撤销调整',replacement?'重新演示，由 '+replacement+' 替换':'保留原任职，已复核并撤回本次新增授权',O.auditAction());
  }
  function cancel(id) {
    const b = structuredClone(find(id));
    if (!b || !open(b)) return problem('该计划已结束，请重新核对');
    withdraw(b);
    return save(b);
  }
  async function progress(id,key,action) {
    const b = structuredClone(find(id)), m = b?.members.find((x) => x.order?.id === key);
    const r = m?.order;
    if (!r || b.stage === '待复核' || !action || !T.actions(r).includes(action)) return problem('该步骤已更新，请重新打开');
    if (!T.checkReceipts(r,action)) return false;
    T.record(r,action,'核对未完成步骤');
    T.sync(r,action);
    log(b,action,m.name + ' · ' + r.sync);
    if (b.event) finish(b);
    else if (b.members.some((x) => x.order?.stage === '待准备')) b.stage='待准备';
    else {
      b.stage = '待生效';
      if (b.at <= now()) execute(b);
    }
    return await save(b) && r;
  }
  // 仅批量读取已满足该步前置条件的回执。邀请、待入职、审批和异常班次逐人处理。
  function refreshBatch(id,action,selected) {
    const b=structuredClone(find(id));
    if (!b || ['已完成','已撤销','待复核'].includes(b.stage)) return problem('调整单已更新，请重新打开');
    const snapshot=OA.transferReview.context();
    let count=0;
    for (const m of b.members) {
      const r=m.order;
      if (!pending(m) || selected && !selected.includes(r.id) || !T.actions(r).includes(action)) continue;
      if (!T.checkReceipts(r,action,snapshot)) return false;
      T.record(r,action,'组织调整批量核验');
      T.sync(r,action);
      count++;
    }
    if (!count) return problem('没有可同步的人员，请核对最新状态');
    log(b,action,'核对 '+count+' 人');
    if (b.event) finish(b);
    else if (b.members.some((x)=>x.order?.stage==='待准备')) b.stage='待准备';
    else {
      b.stage='待生效';
      if (b.at<=now()) execute(b);
    }
    return save(b);
  }
  let timer;
  function schedule() {
    clearTimeout(timer);
    const next = O.batches().filter((b) => b.stage === '待生效').map((b) => b.at).sort()[0];
    if (next) timer = setTimeout(due,Math.min(2147483647,Math.max(1500,Date.parse(next) - Date.now() + 100)));
  }
  async function due() {
    for (const old of O.reloadBatches()) if (old.stage === '待生效' && old.at <= now()) {
      const b = structuredClone(old);
      if (b.change) execute(b,true);
      else {
        b.stage='待复核';
        b.issues=['历史预约缺少新版核验结果，请核对人员后重新办理'];
      }
      await save(b);
    }
    schedule();
  }
  OA.handovers = { find,incoming,order,plan,submit,saveReplacement,progress,refreshBatch,retryCleanup,cancel,pending,open };
  window.addEventListener('storage',(e) => {
    if (e.key?.endsWith('org.handovers')) { schedule(); T.refresh(); }
  });
  window.addEventListener('oa-batches-updated',()=>{ schedule(); T.refresh(); });
  document.addEventListener('visibilitychange',() => { if (!document.hidden) due(); });
  due();
})();
