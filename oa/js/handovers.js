'use strict';
(() => {
  const {org:O,records:R,transfers:T} = OA;
  const {now,problem} = O;
  // 回传调整直接引用组织事件，避免为同一次上级变更重复写入组织版本。
  const incoming = () => O.events().filter((e) => e.adjustment && !e.cancelled).map((e) => ({
    ...e.adjustment,id:e.id,store:e.node,name:e.label,at:e.at,why:'钉钉同步 · ' + e.reason,event:e,stage:'已完成',
    log:[{时间:T.stamp(e.created),操作人:e.audit?.actor || '未提供',操作:'钉钉同步',结果:e.before + ' → ' + e.after}],
  }));
  // 预设单只供调动管理演示，不写入组织事件、员工档案或本地迁移单库。
  const examples=new Map();
  const find = (id) => examples.get(id) || O.batches().find((b) => b.id === id) || incoming().find((b) => b.id === id);
  const order = (id) => {
    const batches=id?.startsWith('TD-DEMO-')?examples.values():O.batches();
    for (const b of batches) {
      const match=b.members.find(m=>m.order?.id===id);
      if (match) return match.order;
    }
  };
  const open = (b) => !b.event && b.stage !== '已撤销' &&
    !(b.moveAfterExit && b.members.some(m=>m.order && (T.applied(m.order) || m.order.departure)));
  const log = (b,操作,结果,orgAction) => b.log.unshift({时间:T.stamp(now()),操作人:orgAction?.actor || O.auditAction().actor,操作,结果,orgAction});
  const pending = (m) => m.order && m.order.sync !== '已完成' && m.order.stage !== '已撤销';
  const side = (db,n) => {
    const co = O.corp(db,n);
    return {region:n.parent,name:db.nodes[n.parent]?.name || '—',path:O.label(db,n),co,corp:O.shortName(db,co)};
  };
  const structural = (b) => b.change || {node:b.store,at:b.at,label:b.name,reason:b.why,
    type:'组织调整',bindingRule:1,patches:[['nodes',b.store,{parent:b.target}]]};
  function adjustmentBlock(n) {
    return n.parent ? '' : '「'+n.name+'」是集团根组织，不能迁移。';
  }
  function plan(change, skip) {
    const at = change.at, db = O.snapshot(at), node = change.node, root = db.nodes[node];
    if (!root) return {error:'该组织已不存在，请重新核对'};
    // 只限制 OA 发起的组织调整，部门回传和历史映射单仍按各自的同步规则核对。
    const blocked=adjustmentBlock(root);
    if (!change.rebind && !change.ding && !change.link && blocked) return {error:blocked};
    // 演示允许重复发起，按当前组织和任职生成独立计划。
    const timeline = [...O.events(),{...change,bindingRule:1}].sort((a,b) => a.at.localeCompare(b.at));
    const local = !change.link && !change.ding;
    const invalid = !local && O.checkPlan(timeline,at,true);
    if (invalid) return {error:invalid};
    const next = O.snapshot(at,timeline), dest = next.nodes[node];
    if (local && !change.rebind && (!db.nodes[dest.parent] || O.within(db,db.nodes[dest.parent],node)))
      return {error:'上级不能是当前组织或其下级'};
    const scope = O.nodes(db).filter(n=>change.rebind ? O.inBranch(db,n,node) :
      O.within(db,n,node) && (!local || O.inBranch(db,n,node))).map(n=>n.id);
    const inside = (id) => scope.includes(id);
    const members = [], issues = [], ids = new Map(), staff = O.staff(db);
    const visitors = O.visits(db).filter((v) => inside(v.node) && !inside(staff.find((p) => p._id===v.person)?._node));
    const attend = new Set(visitors.map((v) => v.person));
    const b = {local,immediate:at===now(),store:node,name:root.name,target:dest.parent,at,why:change.reason,day:O.sampleDay,
      from:side(db,root),to:side(next,dest),change,members,issues,visitors:[...attend],scope,relocations:{}};
    let snapshot;
    for (const p of staff) {
      if (!p._active || !inside(p._node)) continue;
      // 重复演示时按当前组织及目标组织预览，不用其他迁移单的临时任职覆盖两侧主体。
      const from = T.position(db,p._node,p.岗位,local?O.present(p,db,false)._workCo:p._workCo);
      const to = T.position(next,p._node,p.岗位,O.present(p,next,!local)._workCo);
      const m = {person:p._id,name:p.姓名,number:p.OA编号,node:p._node,dept:p.部门,job:p.岗位,
        hire:p.入职时间,from,to,mode:'保留原任职',issue:''};
      members.push(m);
      if (from.co && !to.co) {
        if (!local) m.issue = '调整后将失去钉钉主体';
        else {
          // 仅改 OA 归属时保留原主体任职。
          change={...change,patches:[...change.patches,['retained',p._id,{co:from.co,node:p._node,hire:p.入职时间,mapped:'',at}]]};
          m.to=T.position(next,p._node,p.岗位,from.co);
        }
      }
      if (from.co && to.co && from.co !== to.co) {
        if (Object.hasOwn(change.stays || {},p._id)) {
          const dest=db.nodes[change.stays[p._id]];
          if (!dest?.enabled || inside(dest.id) || O.corp(db,dest)!==from.co) {
            issues.push(p.姓名+' · 请选择迁移范围外的原主体留任部门');
          } else {
            m.retained=O.label(db,dest);
            b.relocations[p._id]={node:dest.id,hire:p.入职时间,job:p.岗位};
            m.to=T.position(db,dest.id,p.岗位,from.co);
            const group=T.groupFor(m.to);
            if (!local && group.error) issues.push(p.姓名+' · '+group.error);
          }
          m.excluded=true;
          continue;
        }
        const period = R.at(R.periods(p),at);
        if (!local && !skip && T.sameMinute(p,period,at)) return plan({...change,at:T.nextMinute(at)});
        if (!local && (!period || period.co !== from.co || period.from > at || p._posts?.some((j) => j.at > at))) m.issue = '任职时间冲突';
        T.sourceIdentity(from,p,period,local);
        if (!local && (!from.uid || from.uid==='待加入')) m.issue = '原任职缺少钉钉成员身份';
        to.period = R.periodId(p,at);
        const member=T.account(p,from,to,at,local);
        if (member.mode==='身份冲突') m.issue='目标企业成员已关联其他档案';
        const review=change.rebind ? T.bindingExample(to) :
          {checks:T.checks(p._id,at,from,to,snapshot ||= OA.transferReview.context(),local)};
        if (!local && review.checks.closed) m.issue = '生效薪期已封账';
        m.mode = member.mode;
        m.input = {local,person:m.person,at,name:m.name,number:m.number,hire:m.hire,from,to,member,...review,reason:b.why};
      }
      if (m.issue) issues.push(m.name + ' · ' + m.issue);
    }
    // 解绑后的组织没有映射，调整单的原主体仍取员工实际任职。
    for (const [k,view] of [['from',db],['to',next]]) {
      if (b[k].co) continue;
      const origins=[...new Set(members.map(m=>m[k].co).filter(Boolean))];
      if (origins.length===1) Object.assign(b[k],{co:origins[0],corp:O.shortName(view,origins[0])});
      else if (origins.length>1) b[k].corp='多个主体';
    }
    if (!local) for (const m of members.filter((m) => m.input)) {
      const uid = T.targetUid(m.input.member,m.to.co,m.number), key = m.to.co + '/' + uid;
      if (ids.has(key) && ids.get(key) !== m.person || R.memberOwner(m.to.co,uid,m.person,at)) {
        m.issue = '目标成员关联了其他档案';
        issues.push(m.name + ' · ' + m.issue);
      }
      ids.set(key,m.person);
    }
    if (!local && members.some(m=>m.excluded) && !members.some(m=>m.input)) issues.push('请至少选择一名迁移员工');
    // 部门预建只在本次迁移单模拟。主体绑定、通讯录回传继续使用各自的映射。
    b.departments=local ? scope.flatMap(id=>{
      const n=next.nodes[id], source=O.corp(db,db.nodes[id]), co=O.corp(next,n);
      if (!n.enabled || !co || source===co) return [];
      return [{from:{node:id,co:source,name:db.nodes[id].name},to:{node:id,co,name:n.name,parent:n.parent}}];
    }) : OA.deptSync.departmentPlan(db,next,scope,issues,skip,change.link);
    b.groups=[...new Map(b.departments.map(d=>T.groupFor(d.to,db)).filter(g=>g.store).map(g=>[g.id,g])).values()];
    if (!local) for (const g of b.groups) if (g.error) issues.push(g.name+' · '+g.error);
    b.moveAfterExit=local && members.some(m=>m.input);
    b.datedPeople = [...new Set([...members.map((m) => m.person),...attend])];
    b.trace = O.auditChange(node,db,next);
    b.change = {...change, bindingRule:1, summary:{涉及组织:scope.length,正式在岗:members.length,
      跨主体人数:members.filter((m) => m.input).length,排除来访人员:attend.size}};
    if (!local) b.signature = JSON.stringify([b.trace,scope,b.from,b.to,b.visitors,members.map((m) =>
      [m.person,m.hire,m.number,m.from,m.to,m.mode,m.input?.checks.manages])]);
    return {b};
  }
  // 示例每次打开页面从固定名单开始。使用独立单号，不读取历史调动、组织绑定或审批回执。
  function samples() {
    if (examples.size) return [...examples.values()];
    const at=now();
    const companies={A:'贝颜',B:'半角',H:'微动总部'};
    const employee=(num,stage='',types=[])=>{
      const p=O.baseStaff(num-1001);
      return {number:'P'+num,name:p.姓名,job:p.岗位,stage,types};
    };
    function add(node,name,source,destination,people) {
      const id='ZZ-DEMO-'+node;
      const side=([co,name])=>({demo:true,co,name,corp:companies[co]});
      const from=side(source),to=side(destination);
      const b={id,store:node,name,at,created:at,local:true,sample:[],batchDemo:node==='MULTI',moveAfterExit:true,
        stage:'待处理',from,to,why:'组织归属变更',members:[],log:[],version:1};
      for (const {number,name:personName,job,stage,types=[]} of people) {
        const person='DEMO-'+number;
        const position=({co,corp,name:area})=>({demo:true,co,corp,corpId:'DEMO-'+co,node,name,job,
          path:area+' / '+name,period:person+'-'+co});
        const old=position(from),target=position(to);
        old.uid='DT-'+from.co+'-'+number.slice(1);
        const slips=types.map((type,i)=>{
          const task=number==='P1038' || number==='D1002' && i===2;
          const shared=number==='P1037' || number==='P1038';
          return {id:shared?'QJ-1037':person+'-'+(i+1),co:from.co,type,day:at.slice(0,10),initiated:T.stamp(at),
            approver:task?personName:shared?'胡清':'陈嘉宜',state:'审批中',role:task?'本人审批':'本人发起',sample:true};
        });
        const checks={approvalAccess:true,cardAccess:true,grants:[],faults:[],cards:[],slips,
          tasks:slips.filter(s=>s.role==='本人审批').map(s=>s.id),waiting:slips.filter(s=>s.role==='本人发起')};
        const order=T.ticket({local:true,demo:true,batch:id,person,number,name:personName,at,from:old,to:target,
          checks,reason:b.why,member:{mode:'新增成员'},group:{id:'DEMO-G-'+node,name:name+'考勤组'}});
        order.id='TD-DEMO-'+number;
        if (stage) b.sample.push(stage);
        T.prepare(order,'',stage || '已加入');
        if (T.received(order)) T.activate(order);
        b.members.push({person,number,name:personName,job,dept:name,from:old,to:target,order});
      }
      if (b.sample.length) b.stage='待准备';
      examples.set(id,b);
    }
    const area1=['A','广州一区'],area2=['B','广州二区'];
    add('OPS','华南运营部',['A','华南大区'],['H','集团总部'],[employee(1007)]);
    const stages=['待确认到岗','待员工加入','待加入考勤组','入组失败'];
    const pending={1033:['补卡'],1037:['请假'],1038:['请假'],1041:['报销'],
      1042:['外出','外出','出差','出差','出差','出差免打卡','出差免打卡'],1043:['出差免打卡']};
    add('S018','天河店',area1,area2,Array.from({length:23},(_,i)=>employee(1027+i,stages[i],pending[1027+i])));
    add('S042','越秀店',area2,area1,[employee(1050,stages[1]),employee(1051,stages[2])]);
    add('S011','番禺店',area1,area2,[employee(1052,stages[2])]);
    add('S051','禅城店',['A','佛山区域'],area2,[employee(1054,stages[3])]);
    add('MULTI','体育西店',area1,area2,[
      ['陈嘉宜','店长'],['林欣','美容顾问',['外出','外出','出差免打卡']],
      ['许晴','美容师'],['赵妍','美容师',['出差']],['周琪','美容助理'],
    ].map(([name,job,types],i)=>({number:'D100'+(i+1),name,job,types})));
    return [...examples.values()];
  }
  function audit(b,system) {
    return {...O.auditAction(system ? '系统' : undefined),...b.trace,node:b.store,at:b.at,reason:b.why,count:b.members.length};
  }
  async function save(b) {
    if (examples.has(b.id)) {
      b.version++;
      examples.set(b.id,b);
      T.refresh();
      return b;
    }
    const all=O.reloadBatches(), old=find(b.id);
    if (old?.version!==b.version) return problem('调整单已有更新，请重新打开');
    // 调动管理发起的迁移只更新内存。纯目录绑定和钉钉回传仍走原来的同步流程。
    if (b.local || b.members.some(m=>m.order)) {
      b.version=(b.version || 0)+1;
      O.previewBatch(b);
      schedule();
      T.refresh();
      return b;
    }
    return await storePlans(all,[b]) && b;
  }
  async function storePlans(all,changed) {
    const sync=changed.some((b)=>b.event && !all.find((x)=>x.id===b.id)?.event);
    for (const b of changed) b.version=(b.version || 0)+1;
    const updates=changed.filter((b)=>!b.local && (b.departments?.length || b.event && b.change?.link && !b.linkApplied));
    const directory=updates.length && OA.deptSync.changeBatch(updates);
    if (updates.length && !directory) return false;
    if (!await OA.batchStore.save(changed)) {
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
  function moveNode(b,fresh,at,auto) {
    b.at=at;
    b.event={...fresh.change,at,relocations:fresh.relocations,id:b.id,type:'组织调整',
      eventOrder:O.nextEventOrder(at),created:now(),audit:audit(b,auto)};
    if (b.change?.rebind) log(b,'换绑生效',b.from.corp+' → '+b.to.corp,b.event.audit);
    else log(b,'调整生效',(b.from.path || b.from.name)+' → '+(b.to.path || b.to.name),b.event.audit);
  }
  // 旧版 OA 迁移单曾等待整批生效。只接续未执行的人员迁移，保留目录绑定和钉钉回传各自的规则。
  function individualPlan(b) {
    return b.change && !b.event && !b.change.link && !b.change.ding && b.local!==false &&
      ['待生效','待准备','待处理'].includes(b.stage) && b.members.some(m=>m.order && T.cross(m.order));
  }
  const readyOrder=r=>r && (r.stage==='待准备' || r.stage==='待生效') && T.received(r);
  const readyPlan=b=>individualPlan(b) && b.members.some(m=>readyOrder(m.order));
  function useIndividualPlan(b) {
    b.local=b.moveAfterExit=true;
    for (const m of b.members) if (m.order) m.order.local=true;
  }
  // 接收回执按人开任职。移出只结束原主体成员关系，不重写员工的任职时间。
  function advance(b) {
    if (!b.moveAfterExit) {
      if (b.event) finish(b);
      else if (b.members.some(m=>m.order?.stage==='待准备')) b.stage='待准备';
      else {
        b.stage='待生效';
        if (b.at<=now()) execute(b);
      }
      return;
    }
    const orders=b.members.map(m=>m.order).filter(Boolean);
    const time=now();
    if (!b.event && b.at>time) {
      b.stage='待生效';
      return;
    }
    for (const r of orders) {
      if (T.applied(r) || r.stage==='已撤销' || r.stage==='待复核' || !T.received(r)) continue;
      r.at=r.checkedAt && r.checkedAt>=b.at?r.checkedAt:b.at;
      r.to.period=R.periodId({_id:r.person,ID:r.number.slice(1)},r.at);
      T.activate(r);
    }
    if (!b.event && orders.length && orders.every(r=>T.applied(r) && T.received(r) && r.departure)) {
      const at=orders.map(r=>r.departure.at).sort().at(-1);
      if (!b.sample && !b.change?.rebind) {
        const db=O.snapshot(at);
        if (!db.nodes[b.store] || !db.nodes[b.target] || O.within(db,db.nodes[b.target],b.store)) {
          b.stage='待复核';
          b.issues=['上级组织已变更，请重新选择迁移位置'];
          return;
        }
      }
      moveNode(b,b,at,true);
    }
    if (orders.some(r=>!T.applied(r) || !r.group?.joined)) b.stage='待准备';
    else finish(b);
  }
  function execute(b,auto = false) {
    const at = b.at < now() && !auto ? now() : b.at;
    // 演示单按已确认的名单生效，不重新关联目录、历史单据和其他员工的进度。
    const current = b.local ? {b} : plan({...structural(b),at},b.id);
    const fresh = current.b;
    const db=b.local && O.snapshot(at);
    const changed = b.local ? !b.change?.rebind && (!db.nodes[b.target] || O.within(db,db.nodes[b.target],b.store)) && '请选择有效上级组织' :
      current.error || fresh.issues[0] ||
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
      const input = !b.local && fresh.members.find((x) => x.person === m.person).input;
      if (input && (input.member.mode!==m.order.member.mode || input.member.uid!==m.order.member.uid)) {
        b.stage='待复核';
        b.issues=[m.name+' 的目标成员身份已变化，请重新预览'];
        return;
      }
      m.order.at = at;
      if (input) m.order.checks = input.checks;
      if (!T.prepare(m.order)) ready = false;
    }
    if (!ready) { b.stage='待准备'; return; }
    if (b.at!==at) b.plannedAt=b.at;
    moveNode(b,fresh,at,auto);
    for (const m of b.members) if (m.order) {
      if (b.plannedAt) m.order.plannedAt=b.plannedAt;
      m.order.to.period = R.periodId(T.byId(m.person) || {_id:m.person,OA编号:m.number},at);
      T.activate(m.order);
    }
    finish(b);
  }
  function sameRoster(a,b) {
    const compare = (x) => [x.from,x.to,x.trace,x.scope,x.members.map((m) => [m.person,m.hire,m.number,m.node,m.job,m.from.co,m.to.co])];
    return JSON.stringify(compare(a)) === JSON.stringify(compare(b));
  }
  function submit(preview) {
    O.reloadBatches();
    if (!preview.immediate && preview.at < now()) return problem('已超过预定生效时间，请返回更新后重新预览');
    const {b,error} = preview.local ? {b:structuredClone(preview)} : plan({...preview.change,at:preview.immediate ? now() : preview.at});
    if (error || b.issues.length) return problem(error || b.issues[0]);
    const review = (x) => JSON.stringify(x.members.map((m)=>[m.person,m.input?.member,m.input?.checks]));
    if (!b.local && ((preview.signature !== b.signature && (preview.at === b.at || !sameRoster(preview,b))) || review(preview)!==review(b)))
      return problem('组织、人员或交接情况已有变化，请重新预览');
    b.id = 'ZZ-' + O.id().slice(0,8).toUpperCase();
    b.created = now(); b.submittedAt=Date.now(); b.log = []; b.scheduled = b.at > now() ? b.at : '';
    if (b.local) {
      b.why=b.change.reason;
      if (b.immediate) b.at=b.change.at=b.created;
    }
    for (const m of b.members) if (m.input) {
      const r = m.order = T.ticket({...m.input,reason:b.why,at:b.at,batch:b.id});
      delete m.input;
      T.prepare(r);
    }
    if (b.local && b.departments.length) {
      const db=O.snapshot();
      for (const {to} of b.departments) log(b,'预建钉钉部门',O.shortName(db,to.co)+' · '+to.name,O.auditAction('系统'));
    }
    for (const g of b.groups) log(b,g.error?'考勤组异常':g.create?'预建考勤组':'复用考勤组',g.name+' · '+g.id,O.auditAction('系统'));
    for (const m of b.members) if (m.retained) log(b,'原主体留任',m.name+' → '+m.retained);
    const sent=b.members.filter(m=>m.order?.member.tmpUserId).length;
    if (sent) log(b,'推送智能人事待入职',sent+' 人',O.auditAction('系统'));
    b.stage = b.members.some((m) => m.order?.stage === '待准备') ? '待准备' : '待生效';
    b.held = b.stage === '待准备';
    log(b,b.scheduled ? '预约调整' : '提交调整',b.why,audit(b));
    if (b.moveAfterExit) advance(b);
    else if (!b.scheduled && b.stage === '待生效') execute(b);
    return save(b);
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
  async function progress(id,key,action,request) {
    const b = structuredClone(find(id)), m = b?.members.find((x) => x.order?.id === key);
    const r = m?.order;
    if (action==='移出') return await refreshBatch(id,action,[key],request) && find(id).members.find(x=>x.order?.id===key)?.order;
    if (!r || b.stage === '待复核' || !action || !T.actions(r).includes(action)) return problem('该步骤已更新，请重新打开');
    if (!T.checkReceipts(r,action)) return false;
    T.record(r,action,'核对未完成步骤');
    T.sync(r,action,request);
    log(b,action,m.name + ' · ' + (request?.exception || r.sync));
    advance(b);
    return await save(b) && r;
  }
  // 用同一份原主体快照核对页面确认的名单，绝不扩大到筛选外人员。
  function refreshBatch(id,action,selected,request) {
    const b=structuredClone(find(id));
    if (!b || ['已完成','已撤销','待复核'].includes(b.stage)) return problem('调整单已更新，请重新打开');
    const removing=action==='移出';
    if (!b.sample && removing && (request?.version!==b.version || !selected?.length ||
      selected.some(key=>!b.members.some(m=>m.order?.id===key)))) return problem('移出范围已变化，请重新检查名单');
    if (individualPlan(b) && !b.moveAfterExit) useIndividualPlan(b);
    const snapshot=b.sample || b.change?.rebind?null:removing?T.exitFeed():OA.transferReview.context();
    let count=0;
    for (const m of b.members) {
      const r=m.order;
      if (!r || selected && !selected.includes(r.id)) continue;
      if (removing) {
        if (!T.submitExit(r,request,snapshot)) return false;
      } else {
        if (!T.actions(r).includes(action)) continue;
        if (!T.checkReceipts(r,action,snapshot)) return false;
        T.record(r,action,'组织调整批量核验');
        T.sync(r,action);
      }
      count++;
    }
    if (!count) return problem('没有可同步的人员，请核对最新状态');
    log(b,action,removing?'已移出 '+count+' 人':'核对 '+count+' 人');
    advance(b);
    return save(b);
  }
  let timer;
  function schedule() {
    clearTimeout(timer);
    const next=O.batches().filter(b=>b.stage==='待生效' || b.at>now() && readyPlan(b)).map(b=>Date.parse(b.at)).sort((a,b)=>a-b)[0];
    if (next) timer=setTimeout(due,Math.min(2147483647,Math.max(300,next-Date.now()+50)));
  }
  async function due() {
    for (const old of O.reloadBatches()) {
      if (old.at>now()) continue;
      if (old.stage!=='待生效' && !readyPlan(old)) continue;
      const b = structuredClone(old);
      if (individualPlan(b)) {
        useIndividualPlan(b);
        // 加载旧单时只核对已有回执，不替尚未入职的同事推进确认。
        let snapshot;
        for (const {order:r} of b.members) {
          if (!readyOrder(r)) continue;
          const p=T.byId(r.person);
          if (!p?._active || p.OA编号!==r.number || r.hire && p.入职时间!==r.hire) {
            r.stage='待复核';
            r.error='员工在职信息已变化，请核对原任职';
            continue;
          }
          T.checkReceipts(r,'',snapshot ||= OA.transferReview.context());
          T.prepare(r);
        }
        advance(b);
      } else if (b.change) execute(b,true);
      else {
        b.stage='待复核';
        b.issues=['历史预约缺少新版核验结果，请核对人员后重新办理'];
      }
      await save(b);
    }
    schedule();
  }
  OA.handovers = { find,incoming,order,plan,submit,progress,refreshBatch,retryCleanup,cancel,pending,open,adjustmentBlock,samples };
  window.addEventListener('storage',(e) => {
    if (e.key?.endsWith('org.handovers')) { schedule(); T.refresh(); }
  });
  window.addEventListener('oa-batches-updated',()=>{ schedule(); T.refresh(); });
  document.addEventListener('visibilitychange',() => { if (!document.hidden) due(); });
  T.scheduleReceipts();
  due();
})();
