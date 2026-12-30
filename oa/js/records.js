'use strict';
(() => {
  const { org: O, date, dataset, table, dialog, info } = OA;
  const stamp = (x) => x?.replace('T', ' ') || '至今';
  const keyOf = (r) => 'P' + (r.ID || r._id);
  const periodId = (person, t) => keyOf(person) + '-' + t.replace(/\D/g, '');
  const at = (periods, t) => periods.find((x) => x.from <= t && (!x.to || t < x.to));
  // 已入账的业务按原编号查询。旧记录只有日期或月份时，必须唯一命中才可补全归属。
  function owner(list, record, when) {
    const key = record._period ?? record.任职编号;
    if (key != null) return list.find(s => s.id === key && (!record._periodCorp || record._periodCorp === s.co));
    const value = String(when || '').trim().replace(' ','T');
    if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(value)) return at(list,value);
    if (!/^\d{4}-\d{2}(-\d{2})?$/.test(value)) return;
    const start = (value.length === 7 ? value + '-01' : value) + 'T00:00';
    const matches = list.filter(s => s.from.slice(0,value.length) <= value && (!s.to || s.to > start));
    if (matches.length === 1) return matches[0];
  }
  function attribution(list, record, when) {
    const period = owner(list,record,when);
    return {
      _period: period?.id ?? record._period ?? record.任职编号 ?? '',
      _periodCorp: period?.co || record._periodCorp || '',
    };
  }
  // 标准跟随连续在职期。档案和月结按相同的半开区间截取每段任职实际适用的标准。
  function salaryBands(person,periods,period) {
    const {spell,from,to}=period;
    const versions=O.salaryVersions(spell,periods);
    const points=new Set([from]);
    for (const v of versions) for (const t of [v.from,v.to])
      if (t && t>from && (!to || t<to)) points.add(t);
    const starts=[...points].sort();
    const index=Number(person._id);
    // 旧样例的首段入职允许按演示月薪试算。返聘和明确到期的标准不能回退到演示值。
    const demo=index>0 && index<=O.names.length && periods.at(-1)?.spell===spell;
    return starts.map((start,i)=>{
      const end=starts[i+1] || to;
      const v=at(versions,start);
      const origin=v && at(periods,v.from);
      const inherited=!!origin && origin.id!==period.id;
      const fallback=!v && demo && (!versions.length || start<versions[0].from);
      const value=v?.record.薪资合计 ?? v?.record['薪资标准(合计)'];
      const rate=fallback ? (index<=24 ? 6100+(index-1)*100 : 6000) :
        (value!=='' && value!=null && Number.isFinite(Number(value)) && Number(value)>=0 ? Number(value) : null);
      const source=rate===null ? '待定薪' : fallback ? '演示月薪' :
        inherited ? '沿用 · '+O.shortName(O.snapshot(v.from),origin.co) : '档案薪资标准';
      return {from:start,to:end,rate,source,origin,inherited,version:v};
    });
  }
  // 与月结单分开保存。演示数据的归属取自最初的入职和组织迁移记录，不随之后的调动重算。
  function history(person, list, readOnly) {
    const key = 'profile.history.' + person._id;
    const saved = OA.read(key,null);
    const data = saved || { wages:[], scores:[], contributions:[] };
    let changed = false;
    if (!saved && person._id === '27') {
      const moved = OA.worktime.storeChange;
      const recent = new Date(Date.parse(moved) + 30 * 86400000).toISOString().slice(0,10);
      for (const [start,co,day,amount,score,contribution] of [
        ['2022-04-01','A','2023-06-12',4800,91,320],
        ['2024-03-01','B','2024-06-10',6150,94,388],
        [moved,'A',recent,7380,96,412],
      ]) {
        const ref = { _period:periodId(person,start + 'T00:00'), _periodCorp:co };
        data.wages.push({ ...ref, 发薪时间:day, 实发工资:amount });
        data.scores.push({ ...ref, 考核日期:day, 考核项目:'月度服务考核', 绩效得分:score });
        data.contributions.push({ ...ref, 缴纳日期:day, 方案:'广州社保', 个人缴纳:contribution });
      }
      changed = true;
    }
    // 只收录发放回执。试算表里的“实发工资”可能只是计算结果。
    for (const [id,row] of Object.entries(OA.read('rows.工资记录',{}))) {
      if (row?._staff !== person._id) continue;
      const paid = row.发放状态 === '已发放' || row.是否已发 === '是';
      const receipts = row._receipts ? Object.values(row._receipts) : paid ? [row] : [];
      for (const r of receipts) {
        const amount = r.已发金额 ?? r.实发工资;
        if (!r.发薪时间 || amount == null || amount === '' || !Number.isFinite(Number(amount))) continue;
        const receipt = id + '/' + r.发薪时间;
        const previous = data.wages.find(w => w.receipt === receipt);
        if (previous && previous.实发工资 === Number(amount)) continue;
        if (previous) previous.实发工资 = Number(amount);
        else data.wages.push({ ...attribution(list,r,r.薪期 || r.发薪时间), receipt, 发薪时间:r.发薪时间, 实发工资:Number(amount) });
        changed = true;
      }
    }
    if (changed && !readOnly && !OA.write(key,data)) return { ...data, unsaved:true };
    return data;
  }
  // 主体的有效期与一段雇佣关系取交集。出差、岗位变化、组织改名不会另开主体任职。
  function periods(person) {
    const result = [],
      events = O.events().filter((e) => !e.cancelled && !O.archived(e) && e.at <= O.now());
    const transfers=O.orders(person).filter(r=>r.stage==='已生效');
    const spells = [...(person._past || []), person];
    for (const [index, spell] of spells.entries()) {
      const start = (spell.入职时间 || O.start) + 'T00:00',
        stop = spell.离职时间 ? spell.离职时间 + 'T00:00' : '';
      const points = [...new Set([start, ...events.map((e) => e.at), ...transfers.map(r=>r.at), ...(spell._posts || []).map((p) => p.at)])]
        .filter((t) => t >= start && (!stop || t < stop) && (t <= O.now() || t === start))
        .sort();
      let last;
      for (const t of points) {
        const db = O.snapshot(t, events),
          p = O.present({ ...spell, _id: person._id, ID: person.ID, _past: [] }, db),
          co = p._workCo;
        const job = { node:p._node, 生效时间: stamp(t), 组织路径: p.组织路径 || p.部门, 岗位: p.岗位, 岗位级别:p.岗位级别, 部门: p.部门, 所属门店:p.所属门店 };
        if (spell._posts?.find(x=>x.at===t && x.node===job.node)?.correction) job.correction=true;
        // 解绑至重新设置期间暂停通讯录同步，避免把空主体记作员工转入。
        if (last && (!co || !last.co || last.co === co)) {
          if (co) {
            last.co = co;
            last.钉钉主体 = O.cname(db, co);
            last.企业用户ID ||= spell.钉钉ID;
          }
          if (last.node !== job.node || last.组织路径 !== job.组织路径 || last.岗位 !== job.岗位 || last.岗位级别!==job.岗位级别) {
            last.jobs.push(job);
            Object.assign(last, job);
          }
          continue;
        }
        if (last) {
          last.to = t;
          last.结束原因 = '跨主体调动';
        }
        const num = periodId(person, t);
        const transfer = transfers.find(r=>r.to.period===num && r.at===t && r.to.co===co);
        const segment = {
          ...job,
          id: num,
          任职编号: num,
          co,
          钉钉主体: co ? O.cname(db, co) : '待绑定主体',
          from: t,
          to: stop,
          入职类型: last ? '跨主体调入' : index ? '再次入职' : '首次入职',
          结束原因: stop ? '离职' : '',
          企业用户ID: transfer ? transfer.to.uid || '待加入' :
            !co ? '' : last ? 'DT-' + co + '-' + (person.ID || person._id) : spell.钉钉ID,
          dingHire: !last && !transfer && spell._dingHire?.co===co ? spell._dingHire : undefined,
          jobs: [job],
          spell,
        };
        result.push(segment);
        last = segment;
      }
    }
    return result.reverse().map((s) => ({
      ...s,
      开始时间: stamp(s.from),
      结束时间: stamp(s.to),
      状态:
        s.from > O.now() ? '待入职' : s.to && s.to <= O.now() ? (s.结束原因 === '离职' ? '已离职' : '已转出') : '在职',
    }));
  }
  // 成员关系按企业、成员 ID 和有效期识别。临时授权不生成任职，原企业以实际移出回执结束。
  function memberships(p, list=periods(p)) {
    const orders=O.orders(p).filter(r=>r.from.co!==r.to.co && r.stage!=='已撤销');
    const rows=list.filter(s=>s.co).map(s=>{
      const out=orders.find(r=>(r.stage==='已生效' || r.departure) && r.from.period===s.id);
      return {co:s.co,uid:s.企业用户ID,period:s.id,from:s.from,workEnd:s.to,to:out?out.departure?.at || '':s.to,
        purpose:'正式任职',pendingExit:!!out && !out.departure};
    });
    for (const item of p._members || []) {
      const takeover=rows.findLast(r=>r.co===item.co && r.uid===item.uid && r.from>=item.from);
      const exits=[...(p._past || []),p].filter(x=>x.离职时间).map(x=>x.离职时间+'T00:00').filter(t=>t>=item.from);
      const end=[item.to,takeover?.from,...exits].filter(Boolean).sort()[0];
      if (!end || end>item.from) rows.push({...item,to:end || '',converted:!!takeover && end===takeover.from});
    }
    for (const r of orders) {
      if (r.stage==='已生效' || !r.steps?.[1]) continue;
      const joined=r.steps[1].status==='已完成';
      if (joined && rows.some(x=>x.co===r.to.co && x.uid===r.to.uid && !x.to)) continue;
      rows.push({co:r.to.co,uid:joined?r.to.uid:'',purpose:'调入准备',from:r.created || r.at,
        pending:true,state:joined?'已加入，待生效':r.steps[1].status});
    }
    return rows.sort((a,b)=>b.from.localeCompare(a.from));
  }
  const usable = (x,t) => !x.pending && (!x.workEnd || t<x.workEnd) && x.uid && x.uid!=='待加入' &&
    x.from<=t && (!x.to || t<x.to);
  function identityAt(rows,co,t,checkoutStart='') {
    // 切换前起班的下班卡仍可归属旧任职。仅针对尚有旧成员身份的迁移员工，不延长正式任职。
    const finishing=x=>checkoutStart && x.workEnd && x.workEnd<=t && checkoutStart<x.workEnd &&
      usable(x,checkoutStart) && (x.pendingExit || x.to>x.workEnd && t<x.to);
    const ids=new Set(rows.filter(x=>x.co===co && (usable(x,t) || finishing(x))).map(x=>x.uid));
    return ids.size===1?[...ids][0]:'';
  }
  function memberOwner(co, uid, except, from) {
    if (!co || !uid || uid === '待加入') return;
    const until = from > O.now() ? from : O.now();
    return O.staff().find(p => p._id!==except && memberships(p).some(s=>
      s.co===co && s.uid===uid && s.from<=until && (!s.to || s.to>from)));
  }
  // 保留完整路径快照供历史查询。仅部门节点或岗位改变才属于员工调动。
  function jobChanges(period) {
    return period.jobs.slice(1).map((to,i) => ({ from:period.jobs[i], to }))
      .filter(({from,to}) => !to.correction && (from.node !== to.node || from.岗位 !== to.岗位));
  }
  function ledger(person) {
    const list = periods(person);
    const ops = [];
    // 每次转出与加入均保留原OA编号，记录可在档案里回查。
    for (const item of list) {
      const entry = (t, action) => ({
        任职编号: item.id,
        钉钉主体: item.钉钉主体,
        企业用户ID: item.企业用户ID,
        时间: stamp(t),
        操作: action,
        同步结果:
          t > O.now() ? '待生效' : !item.co ? '待绑定主体' :
            !O.snapshot(t).corp[item.co]?.cap?.includes('通讯录维护') ? '待补权限' :
            !item.企业用户ID || item.企业用户ID==='待加入' ? '待核实成员' : '模拟成功',
      });
      if (item.to) ops.push(entry(item.to, (item.结束原因 === '离职' ? '离职' : '调出') + ' · 移出通讯录'));
      for (const {from,to} of jobChanges(item).reverse()) {
        const action = from.node === to.node ? '更新岗位' : from.岗位 === to.岗位 ? '更新部门' : '更新部门和岗位';
        ops.push(entry(to.生效时间.replace(' ', 'T'), action));
      }
      const request=item.dingHire;
      if (request) {
        if (request.joined) ops.push({...entry(request.joined,'员工加入 · 回填钉钉 ID'),同步结果:'模拟成功'});
        ops.push({...entry(request.sent||item.from,item.入职类型+' · 推送待入职'),企业用户ID:'—',
          同步结果:request.error||'已推送（模拟）'});
      } else ops.push(entry(item.from, item.入职类型 + ' · 加入通讯录'));
    }
    // 已办理的调动使用实际保存的模拟回执，不能把尚未加入或暂缓移出展示为成功。
    for (const op of ops) {
      const order = O.orders(person).find((r) => r.stage === '已生效' && stamp(r.at) === op.时间 &&
        (r.from.period === op.任职编号 || r.to.period === op.任职编号));
      if (!order) continue;
      const outgoing = order.from.period === op.任职编号 && order.to.period !== op.任职编号;
      const step = order.steps?.[outgoing ? 3 : 1];
      if (step?.title && order.from.co !== order.to.co) op.操作 = step.title;
      op.同步结果 = step?.status ? [step.status,step.detail].filter(Boolean).join(' · ') : '暂无同步回执';
    }
    return ops;
  }
  function approvals() {
    const db = O.snapshot(),
      staff = new Map(O.staff(db).map((p) => [p._id, p]));
    return O.approvals().map((r) => {
      const p = staff.get(r._staff);
      return {
        ...r,
        姓名: p?.姓名 || r.姓名,
        OA编号: p?.OA编号 || '待匹配',
        来源主体: O.cname(db, r.来源企业),
        目的地: (r._legs || []).map((l) => db.nodes[l.node]?.name).join('、'),
      };
    });
  }
  function approvalDetail(r) {
    const db = O.snapshot();
    const legs = (r._legs || []).map((l) => ({
      日期: l.day,
      时段: l.from + ' – ' + l.to,
      目的地: db.nodes[l.node]?.name,
      打卡主体: O.cname(db, l.co),
    }));
    dialog(
      '钉钉审批详情',
      info(r, 'OA编号 姓名 来源主体 审批单号 类型 状态 日期 ' +
        (r.子类型 ? '子类型 ' : '') +
        (r.补卡方向 ? '补卡方向 补卡时间 回执版本 ' : '开始时间 结束时间 时长 ') + '审批完成时间') +
        (legs.length ? '<h3>出差行程</h3>' + table('日期 时段 目的地 打卡主体', legs) : '') +
        '<p class="note">员工在钉钉发起和办理审批。这里仅展示同步结果。</p>',
      null,
      { width: 860 }
    );
  }
  function samples() {
    const day = O.demoDays();
    const rows = OA.seed(24, (i) => ({
      ...OA.person(i),
      日期: day(i + 1, -i % 7),
      _staff: String(i + 1),
      _corp: [4,16].includes(i+1)?'D':i===6?'A':'H',
      班次: '常规班',
      考勤组: OA.cycle(OA.choices.考勤组, i),
      上班打卡时间: i % 4 ? '08:52' : '09:12',
      下班打卡时间: i % 6 ? '18:07' : '',
      _receipt: i % 6 ? '' : 'off'+(i+1),
      关联的审批单: '',
      写入方式: '钉钉同步',
      薪酬方案: OA.cycle(OA.choices.薪酬方案, i),
      发送记录: i % 2 ? '未发送' : date(-1),
    }));
    // 模拟两个独立的企业成员标识，关联同一个 OA 人员。
    const fixtures = [
      ['27', 'A', day(27), '08:53', '11:55', '天河店考勤组', 'CC202601'],
      ['27', 'B', day(27), '13:04', '18:12', '越秀店考勤组', 'CC202601'],
      ['50', 'B', day(50), '08:58', '', '越秀店考勤组', 'CC202602'],
      ['50', 'A', day(50), '', '18:03', '天河店考勤组', 'CC202602'],
      ['27', 'A', day(27, -1), '08:56', '18:05', '天河店考勤组'],
      ['27', 'B', '2024-06-10', '08:55', '18:01', '天河店考勤组'],
      ['27', 'A', '2023-06-12', '08:47', '18:28', '番禺店考勤组', '', 'DT-OLD-1027'],
    ];
    return [
      ...fixtures.map(([pid, co, day, from, to, group, no, uid], i) => ({
        _id: 'clock' + i,
        企业用户ID: uid,
        _staff: pid,
        _corp: co,
        日期: day,
        考勤组: group,
        上班打卡时间: from,
        下班打卡时间: to,
        关联的审批单: no,
        班段编号:pid==='27' && no && co==='B'?'B-01':'D1',
        _approvalCorp: no ? (pid === '27' ? 'A' : 'B') : '',
        写入方式: '钉钉同步',
      })),
      ...OA.worktime.samples(),
      ...rows,
    ];
  }
  function punchTime(r) {
    const day = r.日期 || r.考勤日期, t = r.上班打卡时间 || r.下班打卡时间 || '23:59';
    const overnight = !r.上班打卡时间 && r.下班打卡时间 && (!r.考勤日期 || day === r.考勤日期) &&
      r.计划下班 < r.计划上班 && t < r.计划上班;
    return (overnight ? new Date(Date.parse(day) + 86400000).toISOString().slice(0,10) : day) + 'T' + t;
  }
  function raw() {
    const db = O.snapshot(),
      staff = O.staff(db);
    const peopleByKey = new Map(staff.map((p) => [p._id, p])), history = new Map();
    function memberAt(p,co,when,checkout) {
      if (!history.has(p._id)) history.set(p._id,memberships(p));
      return identityAt(history.get(p._id),co,when,checkout);
    }
    return dataset('打卡', samples())
      .all()
      .map((r) => {
        let p = peopleByKey.get(r._staff) || (r.OA编号 && staff.find(x=>x.OA编号===r.OA编号));
        const co = r._corp || O.findCorp(db,r.来源主体)?.id || Object.keys(db.corp).find((k) =>
          (k === 'H' ? '钉钉总部' : '钉钉 ' + k) === r.来源主体);
        const when = punchTime(r);
        const checkout=!r.上班打卡时间 && r.下班打卡时间?(r.考勤日期 || r.日期)+'T'+(r.计划上班 || '09:00'):'';
        // 通讯录移出后仍按打卡当时的主体、企业用户 ID 和有效期查找原员工。
        if (!p && !r._staff && !r.OA编号 && co && r.企业用户ID) {
          const matches=staff.filter(x=>memberAt(x,co,when,checkout)===r.企业用户ID);
          if (matches.length===1) p=matches[0];
        }
        const snapshot = O.snapshot(when),
          source = snapshot.corp[co];
        const job = p && O.present(p, snapshot);
        let uid = r.企业用户ID;
        if (p && co && uid == null) uid=memberAt(p,co,when,checkout);
        return {
          ...r,
          _staff: p?._id,
          _corp: co,
          来源主体: source?.name || O.cname(db, co),
          OA编号: p?.OA编号 || '待匹配',
          姓名: p?.姓名 || r.姓名,
          手机号: p?.手机号 || r.手机号,
          部门: job?.部门 || r.部门,
          _deptIds: O.path(snapshot,snapshot.nodes[job?._node || O.initialId(r.部门,snapshot)]).map(n=>n.id),
          岗位: job?.岗位 || r.岗位,
          职位: job?.岗位 || r.职位,
          企业用户ID: uid || '—',
          日期: r.日期 || r.考勤日期,
          考勤日期: r.考勤日期 || r.日期,
          明细ID: r.明细ID || r._id,
          班段编号: r.班段编号 || 'D1',
          计划上班: r.计划上班 || '09:00',
          计划下班: r.计划下班 || '18:00',
          打卡结果:
            r.上班打卡时间 && r.下班打卡时间 ? '上下班' : r.上班打卡时间 ? '上班' : r.下班打卡时间 ? '下班' : '无打卡',
        };
      });
  }
  OA.records = { periods, salaryBands, periodId, jobChanges, ledger, memberships, identityAt, memberOwner, punchTime, at, owner, attribution, history, approvals, approvalDetail, raw };
})();
