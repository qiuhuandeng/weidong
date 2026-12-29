'use strict';
(() => {
  const { org: O, records: R, read, write, date } = OA;
  const key = 'attendance.support', radius = 100;
  const stores = O.stores.filter(s => O.linkedStore(s.id));
  // 微动门店档案回执样例。组织归属取 OA 组织树，地点不跨钉钉主体复用。
  const locations = {
    S018: [113.327482, 23.132273], S042: [113.267105, 23.128742],
    S011: [113.384615, 22.937425], S032: [113.317224, 23.083619],
    S051: [113.122465, 23.009231], S052: [113.143769, 23.028862],
    S098: [120.162763, 30.274186],
  };
  const addresses = {
    S018:'广州市天河区天河路', S042:'广州市越秀区中山五路', S011:'广州市番禺区清河东路',
    S032:'广州市海珠区新港中路', S051:'佛山市禅城区季华五路', S052:'佛山市南海区南海大道北',
    S098:'杭州市拱墅区武林广场',
  };
  function storeInfo(org,id) {
    const s=O.linkedStore(id);
    if (!s) return {};
    return {门店编码:s.code,门店主体:O.shortName(org,O.corp(org,org.nodes[id])),
      门店地址:s.address || addresses[id],门店经纬度:locations[id]?.join(', '),打卡范围:radius+' 米'};
  }
  const plus = (day,n=1) => new Date(Date.parse(day)+n*86400000).toISOString().slice(0,10);
  const show = at => at?.replace('T',' ') || '—';
  const later = (a,b) => a>b?a:b;
  const now = (db,id) => later(db.clock[id] || '',O.now());
  const bad = r => ['切换失败','恢复失败'].includes(r.状态);
  const pending = r => ['待生效','支援中'].includes(r.状态) || bad(r);
  const log = (r,at,event,text) => r.log.push({时间:show(at),事件:event,处理结果:text});
  const endDay = d => d.end < d.start ? plus(d.日期) : d.日期;
  const release = d => plus(d.日期)+'T'+(d.end<d.start?d.end:'00:00');
  const memberKey = r => r.co + '/' + r.uid;
  const groupName = (db,id) => db.groups[id]?.考勤组名称 || '未匹配';
  const currentGroup = (db,r) => db.members[memberKey(r)];
  const groupKey = (co,store,support) => [co,support?'S':'G',store].join('-');
  function setLocation(g,storeId) {
    const store=O.linkedStore(storeId);
    Object.assign(g,{storeId:store?.id,关联门店:store?.name,coords:locations[storeId],
      打卡范围:store?radius+' 米':undefined,position:store?g._id+'-GPS':undefined});
  }
  function group(db,co,storeId,support=false) {
    const id=groupKey(co,storeId,support), store=O.linkedStore(storeId);
    if (!store || !co) return;
    if (!db.groups[id]) {
      db.groups[id]={
        _id:id, co, 考勤组名称:support?'支援-'+store.name:store.name+'考勤组',
        用途:support?'支援考勤':'常规考勤', 创建来源:support?'系统自动创建':'钉钉同步',
        状态:'启用', 适用对象:support?'支援员工':store.name,
      };
      setLocation(db.groups[id],storeId);
    }
    return db.groups[id];
  }
  function homeOf(db,org,person) {
    const store=O.storeOf(org,org.nodes[person._node]);
    if (!store || !person._active) return;
    // 仅初始化模拟成员。一个门店有多个常规组时，不能按列表顺序推断原组。
    const matches=Object.values(db.groups).filter(g=>g.用途==='常规考勤' &&
      g.co===person._workCo && g.storeId===store.id);
    if (matches.length===1) return matches[0];
  }
  function segment(day,start='09:00',end='18:00') {
    return {_id:'WD'+day.replaceAll('-','')+'-'+O.id().slice(0,8).toUpperCase(),日期:day,start,end,cards:[]};
  }
  function setDates(r) {
    r.开始日期=r.days[0].日期;
    r.结束日期=r.days.at(-1).日期;
    r.from=r.开始日期+'T00:00';
    r.until=release(r.days.at(-1));
  }
  function assign(db,r,at) {
    const store=O.linkedStore(r.storeId), org=O.snapshot(r.开始日期+'T'+r.days[0].start);
    r.target=O.corp(org,org.nodes[r.storeId]);
    r.支援门店=store?.name || r.storeId;
    r.支援类型=!r.target?'待核对':r.co===r.target?'同主体支援':'跨主体支援';
    r.support=groupKey(r.co,r.storeId,true);
    if (!store || !r.target || !r.co || !locations[r.storeId]) return;
    const reuse=!!db.groups[r.support];
    group(db,r.co,r.storeId,true);
    log(r,at,'识别支援门店',O.shortName(org,r.target)+' · '+r.支援门店+'，读取微动门店坐标');
    log(r,at,reuse?'复用支援组':'创建支援组',O.shortName(org,r.co)+' · '+groupName(db,r.support)+'，定位 '+radius+' 米');
  }
  function receive(db,p,storeId,days,at,old) {
    const planned=days[0].日期+'T'+days[0].start;
    const org=O.snapshot(planned), person=O.present(p,org), jobs=R.periods(p);
    const co=old?.co || person._workCo, uid=old?.uid || R.identityAt(R.memberships(p,jobs),co,planned);
    const home=homeOf(db,org,person);
    const r={_id:days[0]._id,_staff:p._id,姓名:p.姓名,OA编号:person.OA编号,co,uid,
      归属门店:old?.归属门店 || person.所属门店,storeId,days,状态:'待生效',log:[],
      periodId:old?.periodId || R.at(jobs,planned)?.id};
    setDates(r);
    // 初始化模拟钉钉成员后，从其实际所属组留档；已在支援时沿用首次切换前的组。
    if (uid && home && !currentGroup(db,r)) db.members[memberKey(r)]=home._id;
    const current=currentGroup(db,r);
    r.original=db.groups[current]?.用途==='支援考勤'
      ? db.plans.find(x=>x.support===current && memberKey(x)===memberKey(r) && pending(x))?.original
      : current;
    log(r,at,'接收微动排班',r.开始日期+' 起，共 '+days.length+' 个班次');
    log(r,at,'查询原考勤组',O.shortName(org,co)+' · '+groupName(db,r.original));
    assign(db,r,at);
    db.plans.push(r);
    return r;
  }
  // 钉钉侧成员以原企业和企业用户 ID 定位。正式调动、离职或人工变更后禁止覆盖新归属。
  function check(db,r,at,restore) {
    const org=O.snapshot(at), p=O.staff(org).find(x=>x._id===r._staff);
    if (!p?._active || p._workCo!==r.co || !r.uid || !r.periodId ||
        R.at(R.periods(p),at)?.id!==r.periodId || R.identityAt(R.memberships(p),r.co,at)!==r.uid)
      return '正式任职或成员身份已变化，请核对员工档案';
    if (!org.corp[r.co]?.enabled || !org.corp[r.co].cap?.includes('考勤排班')) return '请核对原主体的考勤排班授权';
    const original=db.groups[r.original];
    if (original?.状态!=='启用') return '原考勤组已停用或不存在，请核对钉钉考勤组';
    if (original.co!==r.co || !original.storeId || O.storeOf(org,org.nodes[p._node])?.id!==original.storeId)
      return '员工归属门店与原考勤组不符，请核对门店关联';
    if (restore) return currentGroup(db,r)===r.support?'':'当前组已变化，请核对成员关系';
    if (!org.nodes[r.storeId]?.enabled || !r.target || r.target!==O.corp(org,org.nodes[r.storeId]))
      return '门店组织归属已变化，请核对关联';
    if (db.groups[r.support]?.状态!=='启用' || !locations[r.storeId]) return '支援组不可用或缺少门店坐标';
    return '';
  }
  function switchGroup(db,r,at,restore,from) {
    const expected=from || (restore?r.support:r.original);
    const target=restore?r.original:r.support;
    const task=restore?'恢复':'切换';
    let error=check(db,r,at,restore);
    if (!error && currentGroup(db,r)!==expected) error='当前考勤组已变化，暂停自动'+task;
    // 预置超时样例与人工重试走同一条写入、回查路径。
    for (let attempt=0;!error && attempt<=2;attempt++) {
      if (r.timeout===task) {
        log(r,at,attempt?'自动重试 '+attempt:task+'考勤组','钉钉回执超时');
        if (attempt===2) { error='钉钉回执超时，自动重试 2 次未成功'; delete r.timeout; }
        continue;
      }
      db.members[memberKey(r)]=target;
      if (currentGroup(db,r)!==target) error='未查到预期考勤组';
      break;
    }
    r.error=error;
    if (error) {
      r.状态=task+'失败';
      log(r,at,r.状态,error);
      return false;
    }
    r.状态=restore?'已恢复':'支援中';
    if (restore) r.closed=at;
    else {
      r.started=at;
      for (const d of r.days) d.access={position:db.groups[target].position,in:d._id+'-IN',out:d._id+'-OUT'};
    }
    log(r,at,task+'考勤组',groupName(db,expected)+' → '+groupName(db,target));
    log(r,at,'回查成员归属','已核实 · '+groupName(db,target));
    if (!restore) log(r,at,'同步排班',r.days.length+' 个班次，仅在支援门店定位打卡');
    return true;
  }
  function finish(db,r,at) {
    const missing=r.days.filter(d=>d.cards.length<2 && d.日期<=at.slice(0,10));
    if (missing.length) log(r,at,'核对回执',missing.length+' 天卡点不全，保留待核记录，按期结束权限');
    const next=db.plans.find(x=>x!==r && x._staff===r._staff && x.状态==='待生效' &&
      x.from<=at && x.until>at && x.co===r.co && x.uid===r.uid && x.original===r.original);
    if (next && !check(db,r,at,true) && !next.timeout && !check(db,next,at,false) &&
        switchGroup(db,next,at,false,r.support)) {
      r.状态='已转组';
      r.closed=at;
      log(r,at,'连续支援','已直接转至'+groupName(db,next.support)+'，最后一段结束后恢复原组');
    } else switchGroup(db,r,at,true);
  }
  function advance(db,id,at) {
    const plans=db.plans.filter(r=>r._staff===id && pending(r)).sort((a,b)=>a.from.localeCompare(b.from));
    let changed=false;
    for (const r of plans) {
      if (bad(r)) {
        if (r.状态==='切换失败' && r.until<=at) {
          r.状态='已过期'; r.closed=r.until;
          log(r,r.until,'计划到期','未切入支援组，不再补发过期权限');
          changed=true;
        } else break;
      }
      if (r.状态==='待生效' && r.from<=at) {
        changed=true;
        if (r.until<=at) {
          r.状态='已过期'; r.closed=r.until;
          log(r,at,'计划到期','未执行的计划已过期，未更改考勤组');
        } else if (!switchGroup(db,r,r.from,false)) break;
      }
      if (r.状态==='支援中') {
        if (r.until>at) break;
        finish(db,r,r.until);
        changed=true;
        if (bad(r)) break;
      }
    }
    return changed;
  }
  function record(db,r,d,t,distance) {
    const off=d.cards.length===1, kind=off?'下班':'上班', planId=off?d.access.out:d.access.in;
    const day=off?endDay(d):d.日期, at=day+'T'+t;
    if (r.状态!=='支援中' || currentGroup(db,r)!==r.support || d.cards.length>=2) return '当前没有有效的打卡权限';
    if (off && at<=d.日期+'T'+d.cards[0].上班打卡时间) return '下班时间应晚于上班时间';
    const org=O.snapshot(at), p=O.staff(org).find(x=>x._id===r._staff);
    if (!org.corp[r.co]?.enabled || !org.corp[r.co].cap?.includes('打卡读取')) return '请核对打卡读取授权';
    if (!p?._active || p._workCo!==r.co || R.identityAt(R.memberships(p),r.co,at)!==r.uid)
      return '打卡时成员身份已变化，请核对员工档案';
    if (db.groups[r.support]?.状态!=='启用') return '支援考勤组未启用';
    d.cards.push({
      _id:'weid-'+planId,_staff:r._staff,_corp:r.co,_period:r.periodId,_periodCorp:r.co,
      企业用户ID:r.uid,微动排班号:d._id,钉钉排班ID:planId,班段编号:d._id,考勤组:groupName(db,r.support),
      考勤日期:d.日期,日期:day,计划上班:d.start,计划下班:d.end,上班打卡时间:off?'':t,下班打卡时间:off?t:'',
      应到门店:r.支援门店,实际打卡门店:r.支援门店,打卡距离:distance+' 米',定位范围:radius+' 米',
      跨主体支援:r.co!==r.target,写入方式:'钉钉定位打卡（模拟）',同步时间:show(at),
    });
    log(r,at,kind+'打卡',r.支援门店+' · '+distance+' 米，归入 '+r.OA编号);
    if (off) log(r,at,'汇总考勤','上下班回执已归集，服务门店为'+r.支援门店);
    return '';
  }
  function cancel(db,r,at) {
    log(r,at,'微动取消支援','收到取消回执，保留排班与历史卡点');
    if (r.状态==='支援中') {
      r.until=at;
      finish(db,r,at);
    } else {
      r.状态='已取消'; r.closed=at; r.error='';
      log(r,at,'撤销计划','未切换考勤组，停止执行');
    }
  }
  // 原型只消费预置的微动变更回执，OA 端无排班编辑表单。
  function change(db,r,at,op) {
    if (!['待生效','支援中'].includes(r.状态)) return '该计划已变化';
    if (op==='取消') { cancel(db,r,at); return; }
    const last=r.days.at(-1);
    if (op==='延期') {
      const day=plus(last.日期);
      if (db.plans.some(x=>x!==r && x._staff===r._staff && pending(x) && x.开始日期<=day && x.结束日期>=day))
        return '次日已有其他支援计划，未延长本次支援';
      const d=segment(day,last.start,last.end);
      if (r.started) d.access={position:db.groups[r.support].position,in:d._id+'-IN',out:d._id+'-OUT'};
      r.days.push(d); setDates(r);
      log(r,at,'微动延期','合并连续排班，恢复时间调整为 '+show(r.until));
    } else if (op==='换店') {
      if (r.days.some(d=>d.cards.length)) return '已有打卡记录，不能覆盖历史门店';
      const prior=r.support;
      r.storeId=alternative(r);
      log(r,at,'微动换店','撤回 '+r.支援门店+' 的原计划');
      assign(db,r,at);
      if (r.started && !switchGroup(db,r,at,false,prior)) return '新组切换失败，保留原支援计划';
    }
  }
  function alternative(r) {
    const org=O.snapshot(r.from);
    return stores.find(s=>s.id!==r.storeId && s.name!==r.归属门店 && org.nodes[s.id]?.enabled &&
      O.corp(org,org.nodes[s.id])!==r.co)?.id;
  }
  function seed() {
    const db={groups:{},members:{},plans:[],clock:{},revision:0};
    const org=O.snapshot(), staff=O.staff(org);
    for (const s of stores) group(db,O.corp(org,org.nodes[s.id]),s.id);
    const get=id=>staff.find(p=>p._id===id);
    // 兼容旧页签的排班和打卡，不重复写卡。非支援班次只参与原有考勤归集。
    for (const old of read('attendance.weidPlans',[]).sort((a,b)=>a.日期.localeCompare(b.日期))) {
      const p=get(old._staff);
      if (!p || old.支援类型==='本店') {
        db.plans.push({hidden:true,days:[old]});
        continue;
      }
      const d={_id:old._id,日期:old.日期,start:old.start,end:old.end,cards:old.cards,access:old.access};
      const previous=db.plans.find(r=>r._staff===old._staff && r.storeId===old.storeId && r.co===old.co &&
        !old.cards.length &&
        r.状态==='待生效' && !old.error && old.同步状态==='已同步' && plus(r.结束日期)===old.日期);
      if (previous) {
        previous.days.push(d); setDates(previous);
        log(previous,O.now(),'合并排班','同店连续支援至 '+old.日期);
        continue;
      }
      const r=receive(db,p,old.storeId,[d],O.now(),old);
      r.log.unshift(...old.log);
      if (old.同步状态==='已撤销') cancel(db,r,O.now());
      else if (old.error) { r.状态='切换失败'; r.error=old.error; }
      else if (old.cards.length) {
        switchGroup(db,r,r.from,false);
        if (old.cards.length===2 && !bad(r)) finish(db,r,r.until);
        else if (old.cards.length===1) db.clock[r._staff]=later(r.from,now(db,r._staff));
      }
    }
    function add(id,store,offset,count=1,start,end) {
      const p=get(id);
      if (!p || !p._active || p.所属门店===O.linkedStore(store).name ||
        db.plans.some(r=>r._staff===id && offset<=0 && pending(r))) return;
      const days=Array.from({length:count},(_,i)=>segment(date(offset+i),start,end));
      if (db.plans.some(r=>r._staff===id && r.days.some(x=>days.some(d=>x.日期===d.日期)))) return;
      return receive(db,p,store,days,date(Math.min(offset-1,-1))+'T15:00');
    }
    add('27','S042',1);
    const failed=add('28','S032',0);
    if (failed) failed.timeout='切换';
    add('38','S042',0,2);
    for (const [id,store,offset] of [['41','S032',-3],['51','S018',-4]]) {
      const r=add(id,store,offset);
      if (!r || !switchGroup(db,r,r.from,false)) continue;
      const d=r.days[0];
      record(db,r,d,'08:57',26); record(db,r,d,'18:06',19);
      if (id==='41') r.timeout='恢复';
      finish(db,r,r.until);
    }
    add('42','S011',1,1,'22:00','02:00');
    add('43','S042',2); add('43','S032',3);
    const canceled=add('44','S051',2);
    if (canceled) cancel(db,canceled,O.now());
    return db;
  }
  function save(db) {
    db.revision++;
    return write(key,db);
  }
  // 迁移单与员工档案为成员变更依据。访问考勤组时按单据投影，支援组优先，撤销只收回本单预建的空组。
  function reconcileTransfers(db) {
    const org=O.snapshot(), batches=O.batches();
    const before=JSON.stringify([db.groups,db.members,db.transferMembers]);
    const desired={}, staged=new Set(), retired=new Set();
    for (const b of batches) {
      if (b.stage==='已撤销') continue;
      for (const target of b.groups || []) {
        if (target.id!==groupKey(target.co,target.store,false)) continue;
        if (!b.event || O.corp(org,org.nodes[target.store])===target.co) staged.add(target.id);
        if (staged.has(target.id) && db.groups[target.id]?.retired) {
          db.groups[target.id].状态='启用';
          delete db.groups[target.id].retired;
        }
        if (!db.groups[target.id]) {
          const created=group(db,target.co,target.store);
          if (created && !b.event) created.staged=b.id;
        }
        if (b.event && db.groups[target.id]) delete db.groups[target.id].staged;
      }
      if (b.stage==='已完成') for (const d of b.departments || []) {
        if (O.linkedStore(d.from.node)) retired.add(groupKey(d.from.co,d.from.node,false));
      }
    }
    const remove=new Set();
    for (const p of O.staff(org)) {
      const orders=O.orders(p).filter(r=>r.stage!=='已撤销');
      for (const r of orders) {
        if (r.departure) remove.add(r.from.co+'/'+r.from.uid);
        if (!r.to.uid || !r.group?.joined || !r.group.store || !OA.transfers.unfinished(r)) continue;
        if (!OA.transfers.applied(r) && !OA.transfers.cross(r)) continue;
        desired[r.to.co+'/'+r.to.uid]=r.group.id;
      }
      const moved=org.relocations[p._id];
      if (p._active && (moved || orders.some(OA.transfers.applied))) {
        const job=R.at(R.periods(p),org.at), home=homeOf(db,org,p);
        if (job?.企业用户ID && home) desired[job.co+'/'+job.企业用户ID]=home._id;
      }
    }
    for (const [key,id] of Object.entries(db.transferMembers || {}))
      if (!desired[key] && db.members[key]===id) delete db.members[key];
    for (const key of remove) if (!desired[key] && db.groups[db.members[key]]?.用途==='常规考勤') delete db.members[key];
    for (const [key,id] of Object.entries(desired))
      if (db.groups[id]?.状态==='启用' && db.groups[db.members[key]]?.用途!=='支援考勤') db.members[key]=id;
    if (Object.keys(desired).length || db.transferMembers) db.transferMembers=desired;
    for (const g of Object.values(db.groups)) {
      const used=Object.values(db.members).includes(g._id) || db.plans.some(x=>pending(x) && x.original===g._id);
      if (used || staged.has(g._id) && g.staged) continue;
      if (g.staged) delete db.groups[g._id];
      else if (retired.has(g._id) && O.corp(org,org.nodes[g.storeId])!==g.co && !staged.has(g._id)) {
        g.状态='禁用';
        g.retired=true;
      }
    }
    return before!==JSON.stringify([db.groups,db.members,db.transferMembers]);
  }
  function process() {
    let db=read(key,null), changed=!db;
    if (!db) db=seed();
    if (reconcileTransfers(db)) changed=true;
    const ids=new Set(db.plans.filter(pending).map(x=>x._staff));
    for (const id of ids) if (advance(db,id,now(db,id))) changed=true;
    if (changed && !save(db)) return read(key,null) || {plans:[],groups:{},members:{},clock:{}};
    return db;
  }
  function nextPunch(r) {
    return r.days.find(d=>d.cards.length<2);
  }
  function act(id,revision,op,values={}) {
    const db=process(), r=db.plans.find(x=>x._id===id);
    if (!r || revision!==db.revision) return O.problem('记录已更新，请重新查看');
    const who=r._staff, at=now(db,who);
    let error;
    if (op==='重试' && bad(r)) {
      const restore=r.状态==='恢复失败';
      log(r,at,'人工重试',restore?'复核原组与当前任职':'复核成员及支援考勤组');
      if (!restore && at<r.from) {
        r.状态='待生效'; r.error='';
        log(r,at,'重新预约','到达生效时间后再执行切换');
      } else switchGroup(db,r,at,restore);
    } else if (op==='生效' && r.状态==='待生效') db.clock[who]=later(at,r.from);
    else if (op==='到期' && r.状态==='支援中') db.clock[who]=later(at,r.until);
    else if (op==='打卡' && r.状态==='支援中') {
      const d=nextPunch(r);
      if (!d || values.store!==r.storeId || !(values.distance>=0 && values.distance<=radius)) return O.problem('不在本次排班打卡范围内');
      error=record(db,r,d,values.time,values.distance);
      if (!error) db.clock[who]=later(at,(d.cards.length===2?endDay(d):d.日期)+'T'+values.time);
    } else if (['延期','换店','取消'].includes(op)) error=change(db,r,at,op);
    else return O.problem('记录已变化，请刷新后核对');
    if (error) return O.problem(error);
    advance(db,who,now(db,who));
    if (!save(db)) return false;
    return db;
  }
  function setGroup(id,enabled) {
    const db=process(), g=db.groups[id];
    if (!g) return false;
    if (!enabled && Object.values(db.members).includes(id)) return O.problem('当前仍有成员在该组打卡，请先核实成员归属');
    g.状态=enabled?'启用':'禁用';
    return save(db);
  }
  // 兼容原列表中只同步了名称、范围与状态的钉钉组。以后以考勤组编号保存关联。
  function groupList(rows) {
    const db=process();
    const missing=rows.filter(r=>r.来源==='钉钉考勤组' && !db.groups[r._id]);
    for (const r of missing) db.groups[r._id]={...r,用途:'常规考勤',创建来源:'钉钉同步'};
    if (missing.length && !save(db)) return [];
    return Object.values(db.groups);
  }
  function linkProblem(db,g) {
    if (!g || g.用途!=='常规考勤' || g.创建来源!=='钉钉同步') return '仅钉钉同步的常规考勤组可手动关联门店';
    const active=db.plans.find(r=>pending(r) && r.original===g._id);
    if (g.staged || Object.values(db.transferMembers || {}).includes(g._id)) return '该考勤组仍有关联的调动人员，请先核实当前归属';
    if (g.storeId && active) return active.姓名+'的支援计划（'+active.状态+'）仍需使用原组，请先处理支援考勤记录';
  }
  function linkStore(prev,storeId) {
    const db=process(), g=db.groups[prev._id], error=linkProblem(db,g);
    if (error) return O.problem(error);
    if (g.storeId!==prev.storeId || g.co!==prev.co) return O.problem('考勤组关联已更新，请刷新后重新操作');
    if (storeId) {
      const org=O.snapshot(), node=org.nodes[storeId];
      if (!O.linkedStore(storeId) || !node?.enabled || !O.corp(org,node) || !locations[storeId])
        return O.problem('门店不可用，请核对组织归属和微动门店坐标');
    }
    if (storeId===g.storeId) return O.problem('请选择其他门店');
    g.适用对象 ??= g.关联门店;
    setLocation(g,storeId);
    return save(db);
  }
  function syncGroups(db) {
    const org=O.snapshot();
    for (const s of stores) group(db,O.corp(org,org.nodes[s.id]),s.id);
    for (const g of Object.values(db.groups)) {
      setLocation(g,g.storeId);
      g.同步时间=show(O.now());
    }
    return save(db);
  }
  // 本地没有后台任务，按时间推进，页面重新可见时补查上次未执行的预约。
  function tick() {
    const db=read(key,null);
    if (db && process().revision!==db.revision) OA.transfers.refresh();
  }
  setInterval(tick,30000);
  document.addEventListener('visibilitychange',()=>{ if (!document.hidden) tick(); });
  OA.support={process,act,groupName,currentGroup,show,now,stores,radius,bad,nextPunch,endDay,alternative,
    setGroup,syncGroups,groupList,storeInfo,linkProblem,linkStore};
})();
