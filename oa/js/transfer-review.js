'use strict';
(() => {
  const {org:O, records:R, worktime:W} = OA;
  const terminal = (s) => ['已通过','已拒绝','已驳回','已撤销','已终止','已办结','审批完成'].includes(s);
  // 独立于假勤审批的流程。真实接入按企业和模板分页回查实例与任务。
  const demoReceipts={};
  const businessReceipts=()=>({...OA.read('org.processResults',{}),...demoReceipts});
  function otherApprovals() {
    const feed=businessReceipts();
    const make=(id,co,no,type)=>({
      _staff:id,来源企业:co,审批单号:no,类型:type,日期:O.sampleDay,姓名:O.baseStaff(Number(id)-1).姓名,
      来源主体:O.cname(O.snapshot(),co),状态:feed[no]?'已通过':'审批中',审批完成时间:feed[no] || '—',
      OA编号:'P'+(1000+Number(id)),来源:'钉钉',写入方式:'钉钉同步',
    });
    const priorDay=O.sampleOffset(-1);
    return [make('41','A','BX-1041','报销'),make('13','H','DD300133','调岗'),
      {...make('42','A','WC-1042','外出'),日期:priorDay},
      {...make('42','A','WC-1042-2','外出'),日期:O.sampleOffset(-2)},
      {...make('42','A','CC-1042-1','出差'),日期:O.sampleOffset(-3)},
      {...make('42','A','CC-1042-2','出差'),日期:O.sampleOffset(-4)},
      {...make('42','A','CC-1042-3','出差'),日期:O.sampleOffset(-5)},
      {...make('42','A','MDK-1042-1','出差免打卡'),日期:O.sampleOffset(-6)},
      {...make('42','A','MDK-1042-2','出差免打卡'),日期:O.sampleOffset(-7)},
      {...make('43','A','CC-1043','出差免打卡'),日期:priorDay}];
  }
  function receive(no) {
    const source=otherApprovals().find((x)=>x.审批单号===no);
    if (!source || terminal(source.状态)) return O.problem('审批结果已同步，请重新核验');
    demoReceipts[no]=O.now().replace('T',' ');
    return true;
  }
  // 每轮预览/复核只读一次同一批回执。组织调整与个人调动使用相同的源数据和判定。
  function context() {
    const now = O.now(), stamp = now.replace('T',' ');
    const data = R.daily(), approvals = [...O.approvals(),...otherApprovals()];
    const team=O.staff();
    return {now,stamp,data,approvals,team,accounts:O.accountRows(team)};
  }
  // 仅为调动原型补充近 30 天的排班和示例日期，不向原始打卡、审批或工资台账写入演示记录。
  function calendar(person,from,end,shifts,slips) {
    const date=new Date(end), days=new Set(), free=[];
    const actual=new Set(shifts.map((s)=>s.day));
    const booked=slips.filter((s)=>s.role==='本人发起');
    let start=end;
    for (let i=0;i<30;i++,date.setUTCDate(date.getUTCDate()-1)) {
      const day=date.toISOString().slice(0,10);
      if (day<from.slice(0,10)) break;
      start=day;
      if (actual.has(day)) {days.add(day);continue;}
      if (day===end || day+'T09:00'<from || [0,6].includes(date.getUTCDay())) continue;
      days.add(day);
      if (!booked.some((s)=>s.day<=day && day<=s.until.slice(0,10))) free.push(day);
    }
    // 同一演示员工重查时复用日期。按任职和工作日裁剪，不覆盖已有班段或请假。
    const seed=Number(person) || 0, candidates=free.filter((d)=>d<O.sampleDay);
    const pool=candidates.length>=5?candidates:free;
    const offset=Math.min(seed%4,Math.max(0,pool.length-5));
    return {start,end,due:days.size,examples:pool.slice(offset,offset+5)};
  }
  function approvalRows(employee,from,approvals,approvalAccess,relevant,team) {
    const person=employee._id, periodStart=relevant?.from.slice(0,10);
    const rows = approvals.filter((a)=>{
      if (!approvalAccess || a.来源企业!==from.co || a._staff!==person && a._approver!==person) return false;
      if (a._staff===person && (a._period && a._period!==from.period || a.企业用户ID && a.企业用户ID!==from.uid)) return false;
      // 已终结的旧任职申请不重复计入新一段任职。缺失终态时仍提示核对。
      const day=a.结束日期 || a.日期;
      return !day || !terminal(a.状态) || !periodStart || day>=periodStart && (!relevant.to || day<=relevant.to.slice(0,10));
    });
    const slips = rows.map((a)=>({
      id:a.审批单号, co:a.来源企业, applicant:a._staff, role:a._staff===person?'本人发起':'本人审批',
      initiated:a.发起时间 || a.提交时间,
      approver:a.当前审批人 || a.审批人 || (a._approver===person?employee.姓名:team.find(p=>p._id===a._approver)?.姓名),
      type:a.类型, state:a.状态, day:a.日期 || a.开始日期, until:(a.结束日期 || a.日期 || '')+'T'+(a.结束时间 || '23:59'),
      start:a.开始时间,end:a.结束时间,legs:a._legs,correction:a.补卡时间,direction:a.补卡方向,
      resultAt:a.审批完成时间, version:a.回执版本, period:from.period, uid:from.uid,
    }));
    const waiting = slips.filter((s)=>s.role==='本人发起' && !terminal(s.state));
    const tasks = slips.filter((s)=>s.role==='本人审批' && !terminal(s.state)).map((s)=>s.id);
    return {rows,slips,waiting,tasks};
  }
  function inspect(employee, at, from, to, db, grants, snapshot) {
    const person=employee._id;
    const {stamp,now,data,approvals} = snapshot;
    const cardAccess = !grants.some((g)=>/原企业.*(排班|打卡)/.test(g));
    const approvalAccess = !grants.includes('原企业缺少审批查询权限');
    const relevant=R.periods(employee).find((item)=>item.id===from.period);
    const {rows,slips,waiting,tasks}=approvalRows(employee,from,approvals,approvalAccess,relevant,snapshot.team);
    const spanning = slips.filter((s)=>s.role==='本人发起' && s.state==='已通过' && ['出差','出差免打卡','请假','加班','外出'].includes(s.type) && s.until>=at && s.until>=now);
    const shifts=[],cards=[],faults=[];
    for (const row of data) {
      if (!cardAccess || row._staff!==person) continue;
      for (const s of row._slots) {
        if (s.job?.id!==from.period) continue;
        const start=W.label(s.start), end=W.label(s.end);
        // 示例数据可能含未来打卡。只采用检查当时已经发生的卡点，跨夜按班段起点归属。
        const pts=s.points.filter((p)=>W.label(p.at)<=stamp);
        const valid=pts.filter((p)=>!p.reason);
        const first=valid.find((p)=>p.kind==='上班');
        const last=valid.findLast((p)=>p.kind==='下班');
        const time=(p)=>p ? W.label(p.at).slice(11) : '';
        const active=!s.excluded && (start<=stamp || first) && stamp<end;
        const upcoming=!s.excluded && !active && start>stamp && start<at.replace('T',' ');
        const work=s.day+' '+s.id;
        const leg=rows.flatMap((a)=>a._staff===person && a.状态==='已通过'?a._legs||[]:[])
          .find((l)=>l.day===s.day && l.mode==='目的企业打卡' && l.state==='已就绪' && l.to>=end.slice(11));
        const place=O.shortName(db,leg?.co || from.co);
        const unclosed=first && (!last || valid.findLast((p)=>p.kind==='上班').at>last.at);
        const reason=s.excluded?'':active ? unclosed ? '待下班打卡' : '班次未结束' :
          upcoming ? '原班次待完成' : start>stamp && !first ? '' : s.waiting ? '考勤待同步' :
          !first && !last ? '缺上下班卡' : !first ? '缺上班卡' : unclosed ? '缺下班卡' : s.reason || '';
        const entry={work,start,end,day:s.day,place,trip:!!leg,first:time(first),last:time(last),reason,active:!!active,
          upcoming,excluded:!!s.excluded,cross:s.cross,reviewable:row._review.reviewable && !row._review.decision};
        if (reason) faults.push(entry);
        if (!s.excluded && (start<=stamp || first || upcoming)) shifts.push(entry);
        if (start<=stamp || first) cards.push({work,start,end,excluded:!!s.excluded,review:row._review.decision?.note,
          ids:s.cards.filter((c)=>R.punchTime(c).replace('T',' ')<=stamp || !c.上班打卡时间 && !c.下班打卡时间)
            .map((c)=>[c._corp,c.企业用户ID,c.明细ID,c.关联的审批单,c.写入方式,c.无效原因,c.应到门店]),
          points:pts.map((p)=>({key:p.key,source:p.source,uid:p.uid,at:W.label(p.at),type:p.kind,method:p.method,reason:p.reason}))});
      }
    }
    shifts.sort((a,b)=>b.start.localeCompare(a.start));
    faults.sort((a,b)=>Number(b.active)-Number(a.active) || b.start.localeCompare(a.start));
    const latest=shifts[0];
    const last=latest ? latest.start+' 至 '+latest.end : '未查到班次，需原企业核对排班';
    const src=db.corp[from.co], dst=db.corp[to.co];
    const has=(co,cap)=>O.transferCaps(co).includes(cap);
    const op=snapshot.team.find((x)=>x._id===src?.owner);
    const restriction=person==='1'?'主管理员需先交接管理权':src?.owner===person?'需另指派原企业非本人操作员':
      !op?._active || !op.钉钉ID || op._workCo!==from.co?'未核实本企业在职操作员':'';
    const direct=has(src,'智能人事离职交接');
    const policy={
      exit:direct && !restriction, restriction:direct?restriction:'未开通智能人事离职交接',operatorName:op?.姓名,
      premium:has(src,'高级审批待办明细'), operator:src?.owner,
      balance:has(src,'假期余额查询') && has(dst,'假期余额查询'),
    };
    // 只读余额样例。冻结随请假终态变化，转入已有余额不能作为本次新增发放。
    const balance=policy.balance && approvalAccess ? {
      annual:({'7':2,'27':3,'28':1,'33':2,'37':4})[person] || 0,
      flex:['27','33'].includes(person)?4:0,
      frozen:waiting.filter((s)=>s.type==='请假').length*4,
      existing:person==='27' && to.co==='B'?1:0,
    } : null;
    const dates=cardAccess && relevant && from.co!==to.co ?
      calendar(person,relevant.from,now.slice(0,10),shifts,slips):undefined;
    return {policy,balance,cardAccess,approvalAccess,slips,tasks,waiting,spanning,cards,faults,latest,last,calendar:dates,
      approvals:slips.map((s)=>[s.type,s.id,s.state].join(' · ')),
      first:O.shortName(db,to.co)+' · 待排班负责人核验',overnight:faults.find((f)=>f.cross && f.active)?.end || '',
      handoff:!!(faults.length || waiting.length || tasks.length || spanning.length),dayChecked:now.slice(0,10)};
  }
  // 以检查时的班段和有效卡点还原明细。不同班段不能互补，缺两张卡也不能直接判旷工。
  function attendance(c,verified,person) {
    const range=c.calendar, rows=[], own=(c.slips || []).filter((s)=>s.role==='本人发起');
    const shifts=new Map((c.cards || []).filter((s)=>!s.excluded).map((s)=>[s.work,s]));
    for (const f of c.faults || []) if (!shifts.has(f.work)) shifts.set(f.work,f);
    const minutes=(a,b)=>Math.max(0,(Date.parse(a.replace(' ','T')+'Z')-Date.parse(b.replace(' ','T')+'Z'))/60000);
    for (const s of shifts.values()) {
      const day=s.start.slice(0,10), fault=c.faults.find((f)=>f.work===s.work);
      if (range && day<range.start && !fault) continue;
      const points=(s.points || []).filter((p)=>!p.reason);
      const first=points.find((p)=>p.type==='上班'), last=points.findLast((p)=>p.type==='下班');
      const unclosed=fault?.reason==='缺下班卡' || fault?.reason==='待下班打卡';
      const open=fault?.active || fault?.upcoming, syncing=fault?.reason==='考勤待同步';
      const correction=own.find((a)=>a.type==='补卡' && a.day===day &&
        (s.ids?.some((x)=>x[3]===a.id) || (!s.ids && fault?.reason.includes(a.direction))));
      const made=points.find((p)=>p.method==='审批补卡');
      const overlap=fault?.reason==='班段重叠';
      const late=first && !overlap?minutes(first.at,s.start):0;
      const early=last && !unclosed && !open && !overlap?minutes(s.end,last.at):0;
      const missing=!open && (!syncing || correction)?Number(!first)+Number(!last || unclosed):0;
      const reason=missing===2?'缺上下班卡':missing?first?'缺下班卡':'缺上班卡':fault?.reason;
      const issue=[reason,late && '迟到 '+late+' 分钟',early && '早退 '+early+' 分钟',
        made && made.type+'已补卡'].filter(Boolean).join('、');
      if (!issue) continue;
      const result=open?fault.place+' · 按原排班打卡':made?'补卡已回写':
        correction?.state==='已通过'?'补卡已通过，待回写':correction?'补卡'+correction.state:syncing?'等待打卡回传':
        missing===2?'需核实出勤':missing?'待核实补卡':fault?'待核对':'已记录';
      const clock=(stamp)=>(stamp.slice(0,10)===day?'':'次日 ')+stamp.slice(11);
      const empty=open?'待打卡':syncing && !correction?'待同步':'缺卡';
      rows.push({day,shift:clock(s.start)+'–'+clock(s.end),first:first?clock(first.at):empty,last:last && !unclosed?clock(last.at):empty,
        issue,result,missing,late,early,raw:!!s.points,urgent:!!fault});
    }
    for (const s of own) if (s.type==='请假' && s.state==='已通过' && (!range || s.day>=range.start && s.day<=range.end)) {
      rows.push({day:s.day,shift:s.start && s.end?s.start+'–'+s.end:'—',issue:'请假',result:'已批准',leave:true});
    }
    // 核实考勤只处理补充样例，原班段分别等待打卡与审批回执。
    const seed=Number(person) || 0;
    const example=(index,values)=>{
      const day=range?.examples[index];
      if (day) rows.push({day,shift:'09:00–18:00',...values});
    };
    for (const i of [0,1]) {
      const start=(seed+i)%2===0, kind=start?'上班':'下班';
      example(i,{first:start?verified?'09:00':'缺卡':'08:55',last:start?'18:04':verified?'18:00':'缺卡',
        issue:verified?kind+'已补卡':'缺'+kind+'卡',result:verified?'补卡已回写':'待核实补卡',
        missing:verified?0:1,urgent:!verified});
    }
    const late=5+seed%13,early=3+seed%8;
    example(2,{first:'09:'+String(late).padStart(2,'0'),last:'17:'+(60-early),late,early,
      issue:'迟到 '+late+' 分钟、早退 '+early+' 分钟',result:verified?'已核实':'待核对'});
    example(3,{issue:'旷工 1 天',result:'已核定',absent:true});
    example(4,{issue:'请假 1 天',result:'已批准',leave:true});
    rows.sort((a,b)=>Number(!!b.urgent)-Number(!!a.urgent) || b.day.localeCompare(a.day) || a.shift.localeCompare(b.shift));
    const current=rows.filter((s)=>!range || s.day>=range.start && s.day<=range.end);
    const count=(key)=>current.filter((s)=>s[key]).length;
    return {rows,range,due:range?.due ?? new Set([...shifts.values()].map((s)=>s.start.slice(0,10))).size,
      missing:current.reduce((n,s)=>n+(s.missing || 0),0),late:count('late'),early:count('early'),
      absent:count('absent'),leave:count('leave')};
  }
  // 原审批或卡点消失不能视作办结。保留每版明细，避免撤回、权限缩小或迟到回执覆盖历史。
  function capture(r) {
    const c=r.checks;
    r.evidence ||= [];
    const prior=r.archive ||= {number:r.number,corpId:r.from.corpId,uid:r.from.uid,period:r.from.period,versions:[]};
    const old=prior.versions.at(-1);
    const version={cards:c.cards || [],slips:c.slips || []};
    const missing = new Set();
    const points=new Set(version.cards.flatMap((s)=>s.points.map((p)=>p.key)));
    for (const entry of prior.versions) {
      for (const s of entry.slips)
        if (!version.slips.some((a)=>a.id===s.id && a.applicant===s.applicant)) missing.add(s.id);
      for (const shift of entry.cards) {
        if (!version.cards.some((s)=>s.work===shift.work)) missing.add(shift.work);
        for (const p of shift.points)
          if (p.method!=='审批补卡' && !points.has(p.key)) missing.add(shift.work);
      }
    }
    for (const s of r.evidence || []) if (!version.slips.some((a)=>a.id===s.id && a.co===s.co))
      missing.add(s.id);
    c.missing=[...missing];
    for (const s of version.slips) if (!r.evidence.some((a)=>a.id===s.id && a.co===s.co)) r.evidence.push(s);
    const priorData = old && JSON.stringify([old.cards,old.slips],(k,v) => k === 'source' ? O.displayCorpName(v) : v);
    if (!old || priorData!==JSON.stringify([version.cards,version.slips]))
      prior.versions.push({...structuredClone(version),at:O.now()});
    return prior.versions.length;
  }
  function sourceBlocker(c) {
    if (c.grants?.some((s)=>s.startsWith('原'))) return '待补权限';
    if (c.missing?.length) return '待核实原记录';
    if (c.waiting?.length || c.tasks?.length) return '待审批办结';
    if (c.faults?.length) return c.faults[0].active ? '待末班结束' : '待考勤核对';
    if (c.spanning?.length) return '待行程结束';
    return '';
  }
  function blocker(c) {
    const blocked=sourceBlocker(c);
    if (blocked) return blocked;
    if (c.grants?.length) return '待补权限';
    if (!c.available) return '待核验账号';
    return '';
  }
  OA.transferReview={otherApprovals,receive,context,approvalRows,inspect,attendance,capture,sourceBlocker,blocker};
})();
