'use strict';
(() => {
  const { org: O, worktime: W, records: R, transfers: T, read, write } = OA;
  const key = 'pay.monthly';
  const demoMonth = W.storeChange.slice(0, 7);
  const P=OA.policy;
  const load = () => read(key, { bills: {}, adjustments: [] });
  const money = (cents) => (cents / 100).toFixed(2);
  const sum = (list, prop) => list.reduce((s, x) => s + x[prop], 0);
  const unique = (values) => [...new Set(values.filter(Boolean))].join('、');
  const nextMonth = (m) => new Date(Date.UTC(+m.slice(0,4), +m.slice(5), 1)).toISOString().slice(0,7);
  const clock = (at) => Date.parse(at + 'Z') / 60000;
  const fmt = (t) => t.replace('T', ' ');
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const billNo = (person, month) => 'JS-' + month.replace('-', '') + '-' + person;
  const actionLog = (action, note) => ({ 时间: fmt(O.now()), 操作人: OA.people[0], 操作: action, 说明: note });
  const duplicate = 'OA编号重复，请核对档案';
  const active = (x) => ['待审核','已入账'].includes(x.stage);
  function save(db) {
    if (!write(key, db)) return false;
    T.refresh();
    return true;
  }
  function atJob(period, at) {
    const job = period?.jobs.findLast((j) => j.生效时间 <= fmt(at));
    return { node:job?.node,job:job?.岗位,period: period?.id, corp: period?.钉钉主体, path: job?.组织路径, store: job?.所属门店 || job?.部门 };
  }
  // 工资以分保存。先按当月有效的任职和标准划段，再用累计取整消除逐段舍入差。
  function salary(p, periods, from, to, config) {
    const parts = [], duration = clock(to) - clock(from);
    for (const period of periods) {
      const start = period.from > from ? period.from : from;
      const end = period.to && period.to < to ? period.to : to;
      if (end <= start) continue;
      const bands=R.salaryBands(p,periods,period);
      const points=new Set([start,end]);
      for (const t of [...period.jobs.map(j=>j.生效时间.replace(' ','T')),...bands.map(x=>x.from)])
        if (t>start && t<end) points.add(t);
      for(const t of config.boundaries) if(t>start && t<end) points.add(t);
      const sorted = [...points].sort();
      for (let i=0;i<sorted.length-1;i++) {
        const a=sorted[i], b=sorted[i+1], band=R.at(bands,a);
        const job=atJob(period,a), day=a.slice(0,10);
        const db=config.snapshot(a), context={...job,ID:p.ID,_workCo:period.co};
        const {plan,rule}=P.salaryMatch(config.plans,config.wageRules,context,day,db);
        const ruleStart=rule?._range?.start;
        const prior=parts.at(-1), key=config.payer('底薪',context,a);
        if (prior && prior.end===a && prior.period===period.id && prior.path===job.path && prior.job===job.job &&
            prior.ruleStart===ruleStart && prior.plan===plan?.方案名称 && prior.policyStart===plan?._range?.start && prior.payer===key.payer && prior.account===key.account &&
            !bands.some(x=>x.from===a) && !period.jobs.some(x=>x.生效时间===fmt(a))){
          prior.end=b; prior.minutes+=clock(b)-clock(a); continue;
        }
        parts.push({ ...job,...key,rules:rule?._rules || (rule?.满勤奖?{全勤奖:{全勤奖:rule.满勤奖,迟到:true,早退:true,请假:true,漏打卡:true}}:{}),
          minuteRate:Math.round(Number(rule?.每分钟津贴??0.10)*100),items:plan?._items,plan:plan?.方案名称,policyStart:plan?._range?.start,rule:rule?.名称 || '未匹配',ruleStart,
          start:a, end:b, minutes:clock(b)-clock(a),
          rate:band.rate===null?null:Math.round(band.rate*100), source:band.source });
      }
    }
    parts.sort((x,y) => x.start.localeCompare(y.start));
    let numerator = 0, prior = 0;
    for (const s of parts) {
      numerator += s.minutes * (s.rate ?? 0);
      s.amount = Math.round(numerator / duration) - prior;
      prior += s.amount;
    }
    return parts;
  }

  // 同一销售订单的成交、履约有独立行号。发生时间决定提成人及归属，退款只冲原销售行。
  function orders(p, periods, month) {
    if (p._id !== '27') return [];
    return [
      { id:'XS-1027-01', order:'DD-1027', kind:'销售提成', at:W.saleDay + 'T10:00', basis:320000, rate:5 },
      { id:'FW-1027-01', order:'DD-1027', kind:'服务提成', at:W.serviceDay + 'T15:00', basis:80000, rate:10 },
    ].filter((x) => x.at.startsWith(month)).map((x) => ({
      ...x, ...atJob(R.at(periods,x.at),x.at), amount:Math.round(x.basis * x.rate / 100), rule:'门店演示方案 V1',
    }));
  }
  function work(days,bands) {
    const seen = new Set(), lines = [];
    for (const d of days) for (const s of d._slots) {
      if (s.excluded) continue;
      const id = [d.OA编号,d.日期,s.id].join('/');
      if (seen.has(id)) continue;
      seen.add(id);
      const start = W.label(s.start).replace(' ','T');
      const place = (period, t) => {
        const x = atJob(period,t);
        if (s.store && s.store !== x.store) {
          const db = O.snapshot(t);
          const matches = O.nodes(db).filter((n) => O.linkedStore(n.id)?.name === s.store);
          if (matches.length === 1) {x.path=O.label(db,matches[0]); x.node=matches[0].id;}
          else x.path = '';
          x.store = s.store;
        }
        return x;
      };
      const place1 = place(s.job,start);
      const band=bands.find(x=>x.start<=start && x.end>start);
      const rate=band?.minuteRate??0;
      const parts = [{ ...place1, amount:s.approved ? s.before * rate : 0 }];
      if (s.next && s.after) parts.push({ ...place(s.next,s.next.from), amount:s.approved ? s.after * rate : 0 });
      const punch = (x) => x ? W.clock(x.at,d.日期) + ' · ' + x.source : '—';
      lines.push({ ...place1, id, day:d.日期, slot:s.id, first:punch(s.first), last:punch(s.last),
        start:W.label(s.start), end:W.label(s.end), version:d._review.version,
        minutes:s.approved,minuteRate:rate,amount:s.approved * rate, state:s.state, reason:s.reason, parts, batch:d.调整单号 });
    }
    return lines.sort((x,y) => x.id.localeCompare(y.id));
  }
  function costs(b) {
    const items = new Map();
    function add(x, field) {
      const id = [x.period,x.path].join('/');
      if (!items.has(id)) items.set(id, { period:x.period, corp:x.corp, store:x.store, path:x.path,
        fixed:0, variable:0, allowance:0, commission:0, correction:0, total:0 });
      const r = items.get(id);
      r[field] += x.amount;
      r.total += x.amount;
    }
    for (const s of b.parts) add(s,'fixed');
    for (const s of b.work) for (const x of s.parts) add(x,'allowance');
    for (const s of b.extras) add(s,'variable');
    for (const s of b.orders) add(s,'commission');
    for (const s of b.adjustments) add(s,'correction');
    return [...items.values()];
  }

  function settings(month) {
    const plans=P.plans(), rules=P.payoutRules(), dates=new Map();
    const wageRules=OA.dataset('计薪规则',P.ruleRows()).all();
    const snapshot=t=>{if (!dates.has(t)) dates.set(t,O.snapshot(t));return dates.get(t);};
    function payer(kind,context,t){
      const db=snapshot(t),co=context._workCo || O.findCorp(db,context.corp)?.id;
      const r=P.best(rules.filter(x=>x.类型===kind),{...context,_workCo:co},t.slice(0,10),db);
      return {payer:r?.发放公司 || '待配置',account:r?.付款账户 || ''};
    }
    return {input:OA.wageInputs.inputs(month),plans,payer,snapshot,wageRules,boundaries:P.boundaries([...plans,...rules,...wageRules],month+'-01T00:00',nextMonth(month)+'-01T00:00'),
      reports:OA.dataset('报表数据',[]).all().filter(r=>r.月份===month && r._source && r.任职编号)};
  }
  function compute(p, month, days, db,config) {
    const id = billNo(p.OA编号,month);
    const periods = R.periods(p), from = month + '-01T00:00', to = nextMonth(month) + '-01T00:00';
    const activePeriods=periods.filter(x=>x.from<to && (!x.to||x.to>from));
    if(!db.bills[id]?.closed && OA.wageInputs.eligibility(p,month,activePeriods,config.input.roster)!=='算薪员工') return null;
    const parts = salary(p, periods, from, to,config);
    const shifts = work(days,parts);
    const bonus = orders(p,periods,month);
    const sources=new Set();
    for (const x of config.reports.filter(x=>x._staff===p._id)){
      if(sources.has(x._source)) continue;
      sources.add(x._source);
      const at=x.业务日期+'T12:00',period=R.at(periods,at);
      if(!period) continue;
      const db=config.snapshot(at),node=db.nodes[x._node];
      bonus.push({...atJob(period,at),id:x._id,order:x.来源单号 || x._source,kind:'绩效报表',at,
        node:x._node,path:node?O.label(db,node):x.业绩归属,store:x.业绩归属,service:x.服务门店,
        basis:Math.round(+x.净贡献*100),rate:null,amount:Math.round(+x.绩效提成*100),rule:x.薪酬包});
    }
    const changes = db.adjustments.filter((x) => x.target === id && active(x));
    const adjustments = changes.filter((x) => x.stage === '已入账').map((x) => ({
      id:x.id, kind:x.kind, ref:x.ref, origin:x.origin, amount:x.amount, period:x.period, corp:O.displayCorpName(x.corp), store:x.store, path:x.path,
    })).sort((a,b) => a.id.localeCompare(b.id));
    if (!parts.length && !shifts.length && !bonus.length && !changes.length && !db.bills[id]?.snapshot) return null;
    const batches = O.orders(p).filter((r) => r.batch && r.stage === '已生效' && r.at.startsWith(month)).map((r) => r.batch);
    if (parts.some((x) => x.store === '天河店' && x.start === W.storeChange + 'T00:00')) batches.push('ORG-001');
    for(const x of bonus) Object.assign(x,config.payer('绩效',{...x,ID:p.ID},x.at));
    for(const s of shifts) for(const x of s.parts) Object.assign(x,config.payer('底薪',{...x,ID:p.ID},s.start.replace(' ','T')));
    for(const x of adjustments){
      const type=x.kind==='退款冲回'?'绩效':'底薪';
      const original=db.bills[x.origin]?.snapshot;
      const line=[...(original?.parts || []),...(original?.orders || [])].find(l=>l.id===x.ref || l.path===x.path && l.period===x.period && (type==='绩效'?l.order:!l.order));
      Object.assign(x,line?.payer?{payer:line.payer,account:line.account}:config.payer(type,{ID:p.ID,node:line?.node,job:line?.job,corp:line?.corp || x.corp},from));
    }
    const payer=unique([...parts,...bonus,...shifts.flatMap(s=>s.parts),...adjustments].map(x=>x.payer));
    const b = {
      id, name:p.姓名, person:p._id, number:p.OA编号, payer, month,
      rosterVersion:config.input.roster[OA.wageInputs.payrollKey(month,p._id)]?._revision,parts, work:shifts, orders:bonus,
      batches:unique(batches), adjustments, minutes:sum(shifts,'minutes'), fixed:sum(parts,'amount'),
      allowance:sum(shifts,'amount'), commission:sum(bonus,'amount'), correction:sum(adjustments,'amount'), issues:[],
    };
    OA.wageInputs.evaluate(b,p,days,periods,config,clock(to)-clock(from));
    if(parts.some(x=>!x.plan||x.rule==='未匹配')) b.issues.push('请检查薪酬方案的适用范围和计薪规则包的有效版本');
    b.pay = b.fixed + b.allowance + b.variable + sum(adjustments.filter((x) => x.kind !== '退款冲回'),'amount');
    b.perf = b.commission + sum(adjustments.filter((x) => x.kind === '退款冲回'),'amount');
    b.total = b.pay + b.perf;
    b.net=b.total-b.deduct;
    if(b.net<0)b.issues.push('实发合计为负，请核对扣减项目');
    b.costs = costs(b);
    b.diff = b.total - sum(b.costs,'total');
    const pending = shifts.filter((s) => s.reason);
    if (month > O.now().slice(0,7)) b.issues.push('未来薪期仅供预览');
    if (pending.length) b.issues.push(pending.length + ' 个班段待核对');
    if (b.costs.some((x) => !x.period || !x.path)) b.issues.push('任职或成本组织待核对');
    if (changes.some((x) => x.stage === '待审核')) b.issues.push('存在待审核的跨期调整');
    if (parts.some((x,i) => i && x.start < parts[i-1].end)) b.issues.push('任职时段重叠');
    if (parts.some(x=>x.rate===null)) b.issues.push('存在待定薪时段，请补充薪资标准');
    if (parts.some((x) => x.rate!==null && (x.rate < 0 || !Number.isSafeInteger(x.rate))) || !Number.isSafeInteger(b.total)) b.issues.push('薪资标准异常');
    if (b.diff) b.issues.push('成本与应发金额不一致');
    if (b.total < 0) b.issues.push('本期合计为负，请财务另行核对');
    return b;
  }
  // 企业展示名变更不影响结算核对状态，也不回写已封账的快照。
  function displayBill(snapshot) {
    const bill = structuredClone(snapshot);
    for (const rows of [bill.parts, bill.work, bill.orders, bill.adjustments, bill.costs])
      for (const row of rows || []) row.corp = O.displayCorpName(row.corp);
    for (const shift of bill.work || []) {
      for (const part of shift.parts || []) part.corp = O.displayCorpName(part.corp);
      for (const key of ['first','last'])
        shift[key] = shift[key]?.replace(/ · (.+)$/, (_,name) => ' · ' + O.displayCorpName(name));
      shift.version = W.reviewVersion(shift.version);
    }
    return bill;
  }
  function combine(live, saved) {
    const frozen = !!saved?.closed;
    const snapshot = saved?.snapshot && displayBill(saved.snapshot);
    if (live === saved?.snapshot) live = snapshot;
    // 旧结算快照只有精简的卡点凭证。比较时兼容原格式，不改已封账数据。
    const comparable=snapshot?.work ? {...snapshot,work:snapshot.work.map((line,i)=>{
      const now=live.work?.[i];
      return now && line.id===now.id && W.sameEvidence(line.version,now.version) ? {...line,version:now.version} : line;
    })} : snapshot;
    const changed = !!snapshot && !same(live,comparable);
    const b = frozen ? snapshot : live;
    const stage = frozen ? '已封账' : live.issues.length ? '待处理' : changed ? '待重核' :
      !saved?.checks?.底薪 ? '待确认' : saved.checks.底薪.state==='已核对' ? '待封账' : '待员工核对';
    return { b, live, saved, stage, changed, frozen };
  }
  function calculate(month, person = '', db = load()) {
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) return [];
    const staff = O.staff();
    const people = staff.filter((p) => !person || p._id === person);
    const days = R.daily(R.raw().filter((x) => !person || x._staff === person)).filter((d) => d.月份 === month);
    const rows = new Map(),config=settings(month);
    for (const p of people) {
      const live = compute(p,month,days.filter((x) => x._staff === p._id),db,config);
      if (!live) continue;
      if (rows.has(live.id) || (person && staff.some((x) => x._id !== person && x.OA编号 === live.number))) live.issues.push(duplicate);
      rows.set(live.id,combine(live,db.bills[live.id]));
    }
    for (const entry of Object.values(db.bills)) {
      const snap = entry.snapshot;
      if (entry.closed && snap.month === month && (!person || snap.person === person) && !rows.has(snap.id))
        rows.set(snap.id,combine(snap,entry));
    }
    return [...rows.values()].sort((a,b) => {
      const rank = (x) => x.person === '27' ? 0 : x.adjustments.length ? 1 : x.work.length ? 2 : x.parts.length > 1 ? 3 : 4;
      return rank(a.b) - rank(b.b) || a.b.number.localeCompare(b.b.number);
    });
  }
  const current = (month,person) => calculate(month,person)[0];
  function update(views, action) {
    const db = load();
    if (new Set(views.map((v) => v.b.id)).size !== views.length) return O.problem('结算单重复');
    if (!views.length) return O.problem('请先勾选结算记录');
    const fresh = calculate(views[0].b.month,views.length === 1 ? views[0].b.person : '',db);
    for (const view of views) {
      const id = view.b.id, r = fresh.find((x) => x.b.id === id);
      if (!r || !same(r.live,view.live) || !same(r.saved,view.saved)) return O.problem('数据已变化，请刷新并核对最新结算结果');
      if (r.live.issues.includes(duplicate)) return O.problem(duplicate);
      const entry = db.bills[id] ||= { log:[] };
      if (action === '确认封账' && r.stage === '待封账') entry.closed = O.now();
      else return O.problem(r.b.name + ' · ' + (r.live.issues.join('，') || r.stage + '，不能重复或越级办理'));
      entry.log.unshift(actionLog(action, id + ' · 应发 ¥' + money(r.b.total)));
    }
    return save(db);
  }

  // 每一笔调整都引用原封账单。待审核申请占用额度，驳回或撤销才释放。
  function sources(view, kind, db = load(), except = '') {
    const { b, live } = view;
    if (!view.frozen || live.issues.includes(duplicate)) return [];
    const used = db.adjustments.filter((x) => x.origin === b.id && x.id !== except && x.kind === kind && active(x));
    if (kind === '工资补发')
      return b.parts.map((x) => ({ ...x, line:x.start, label:fmt(x.start) + ' · ' + x.store + ' · ' + x.corp }));
    if (kind === '退款冲回') {
      return b.orders.filter((x) => x.kind === '销售提成').map((x) => {
        const prior = used.filter((a) => a.line === x.id);
        const left = x.basis - sum(prior,'basis');
        return { ...x, line:x.id, left, remaining:x.amount + sum(prior,'amount'),
          label:x.order + ' / ' + x.id + ' · 可退 ¥' + money(left), pending:prior.some((a) => a.stage === '待审核') };
      }).filter((x) => x.left > 0 && !x.pending);
    }
    if (kind !== '考勤补差' || live.work.some((s) => s.reason)) return [];
    const deltas = new Map();
    function add(s, sign) {
      for (const part of s.parts) {
        const line = JSON.stringify([s.id,part.period,part.path]);
        if (!deltas.has(line)) deltas.set(line,{ ...part, line, day:s.day, amount:0 });
        deltas.get(line).amount += sign * part.amount;
      }
    }
    function awards(b,sign){
      for(const x of b.extras||[]) if(x.attendance) add({id:x.item+'/'+x.at,day:x.at.slice(0,10),parts:[x]},sign);
    }
    awards(b,-1);awards(live,1);
    b.work.forEach((s) => add(s,-1));
    live.work.forEach((s) => add(s,1));
    for (const a of used) {
      if (!deltas.has(a.line)) deltas.set(a.line,{ ...a, day:a.label.slice(0,10), amount:0 });
      const line = deltas.get(a.line);
      if (a.stage === '待审核') line.pending = true;
      else line.amount -= a.amount;
    }
    return [...deltas.values()].filter((x) => x.amount && !x.pending && x.period && x.path).map((x) => ({
      ...x, label:x.day + ' · ' + x.store + ' · ' + x.corp + ' · 差额 ¥' + money(x.amount),
    }));
  }
  const valueOf = (kind, src, basis) => kind === '退款冲回'
    ? Math.round((src.left - basis) * src.rate / 100) - src.remaining
    : kind === '考勤补差' ? src.amount : basis;
  function prepare(db, request, except = '') {
    const { origin, kind, line, month, reason, basis } = request;
    const ref = request.ref?.trim().toUpperCase();
    const b = db.bills[origin]?.snapshot;
    if (!b || !db.bills[origin].closed) return O.problem('请先封账，再发起跨期调整');
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month) || month <= b.month)
      return O.problem('处理月份必须晚于原薪期');
    const target = billNo(b.number,month);
    if (db.bills[target]?.closed) return O.problem('处理月份已封账，请选择其他月份');
    if (!ref || !reason?.trim()) return O.problem('请填写凭证编号和调整原因');
    if (db.adjustments.some((a) => a.id !== except && a.ref === ref && active(a)))
      return O.problem('该凭证已有待审核或已入账的调整，请勿重复提交');
    const view = current(b.month,b.person);
    const src = view && sources(view,kind,db,except).find((x) => x.line === line);
    if (!src) return O.problem('原明细不可用或已有待审核的调整，请重新选择');
    if (kind !== '考勤补差' && (!Number.isSafeInteger(basis) || basis <= 0 || basis > 9999999999))
      return O.problem('请输入有效正金额，最多保留两位小数');
    if (kind === '退款冲回' && basis > src.left) return O.problem('退款超出可退余额 ¥' + money(src.left));
    const amount = valueOf(kind,src,basis);
    if (!amount) return O.problem('调整金额为零，请核对凭证金额');
    if (kind === '考勤补差' && amount !== request.amount) return O.problem('考勤差额已变化，请重新申请');
    return { kind, line, origin, target, ref, month, reason:reason.trim(), basis:kind === '考勤补差' ? 0 : basis,
      amount, label:kind === '退款冲回' ? src.order + ' / ' + src.id : src.label,
      rate:kind === '退款冲回' ? src.rate : undefined, period:src.period, corp:src.corp, store:src.store, path:src.path,
      sourceMonth:b.month, name:b.name, person:b.person, number:b.number };
  }
  function submit(request) {
    const db = load(), change = prepare(db,request);
    if (!change) return false;
    const id = 'TZ-' + O.id().slice(0,8).toUpperCase();
    db.adjustments.unshift({ ...change, id, stage:'待审核', log:[actionLog('提交审核',change.reason)] });
    return save(db);
  }
  function decide(id, action, reason = '') {
    const db = load(), a = db.adjustments.find((x) => x.id === id);
    if (!a || a.stage !== '待审核') return O.problem('仅待审核调整可处理，请刷新');
    if (action === '审核通过') {
      const checked = prepare(db,a,id);
      if (!checked) return false;
      if (checked.amount !== a.amount || checked.period !== a.period || checked.path !== a.path)
        return O.problem('原始依据发生变化，请驳回后重新发起');
      a.stage = '已入账';
    } else if (action === '驳回' && reason.trim()) a.stage = '已驳回';
    else if (action === '撤销申请') a.stage = '已撤销';
    else return O.problem('请填写驳回原因');
    a.log.unshift(actionLog(action,reason || a.target + ' · ¥' + money(a.amount)));
    return save(db);
  }
  window.addEventListener('storage', (e) => {
    if (e.key?.endsWith('.' + key)) T.refresh();
  });
  OA.settlement = { save,load, money, sum, nextMonth, demoMonth, calculate, current, update, sources, valueOf, submit, decide };
})();
