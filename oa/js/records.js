'use strict';
(() => {
  const { org: O, date, dataset, table, dialog, info } = OA;
  const stamp = (x) => x?.replace('T', ' ') || '至今';
  const keyOf = (r) => 'P' + (r.ID || r._id);
  const periodId = (person, t) => keyOf(person) + '-' + t.replace(/\D/g, '');
  const at = (periods, t) => periods.find((x) => x.from <= t && (!x.to || t < x.to));
  // 主体的有效期与一段雇佣关系取交集。出差、岗位变化、组织改名不会另开主体任职。
  function periods(person) {
    const result = [],
      events = O.events().filter((e) => !e.cancelled && !O.archived(e) && e.at <= O.now());
    const spells = [...(person._past || []), person];
    for (const [index, spell] of spells.entries()) {
      const start = (spell.入职时间 || O.start) + 'T00:00',
        stop = spell.离职时间 ? spell.离职时间 + 'T00:00' : '';
      const points = [...new Set([start, ...events.map((e) => e.at), ...(spell._posts || []).map((p) => p.at)])]
        .filter((t) => t >= start && (!stop || t < stop) && (t <= O.now() || t === start))
        .sort();
      let last;
      for (const t of points) {
        const db = O.snapshot(t, events),
          p = O.present({ ...spell, _id: person._id, ID: person.ID, _past: [] }, db),
          co = O.corp(db, db.nodes[p._node]);
        const job = { node:p._node, 生效时间: stamp(t), 组织路径: p.组织路径 || p.部门, 岗位: p.岗位, 部门: p.部门, 所属门店:p.所属门店 };
        // 解绑至重新设置期间暂停通讯录同步，避免把空主体记作员工转入。
        if (last && (!co || !last.co || last.co === co)) {
          if (co) {
            last.co = co;
            last.钉钉主体 = O.cname(db, co);
            last.企业用户ID ||= spell.钉钉ID;
          }
          if (last.node !== job.node || last.组织路径 !== job.组织路径 || last.岗位 !== job.岗位) {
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
        const transfer = O.orders(person).find((r) => r.stage === '已生效' && r.to.period === num && r.at === t);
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
  // 企业用户 ID 只在所属企业内比较。回填生效日时也要检查至今的重叠任职。
  function memberOwner(co, uid, except, from) {
    if (!co || !uid || uid === '待加入') return;
    const until = from > O.now() ? from : O.now();
    return O.staff().find((p) => p._id !== except && periods(p).some((s) =>
      s.co === co && s.企业用户ID === uid && s.from <= until && (!s.to || s.to > from)));
  }
  function ledger(person) {
    const list = periods(person);
    const ops = [];
    // 每次转出与加入均保留原人员号，记录可在档案里回查。
    for (const item of list) {
      const entry = (t, action) => ({
        任职编号: item.id,
        钉钉主体: item.钉钉主体,
        时间: stamp(t),
        操作: action,
        同步结果:
          t > O.now() ? '待生效' : !item.co ? '待绑定主体' :
            !O.snapshot(t).corp[item.co]?.cap?.includes('通讯录维护') ? '待补权限' : '模拟成功',
      });
      if (item.to) ops.push(entry(item.to, item.结束原因 === '离职' ? '离职移出' : '转出'));
      for (const j of item.jobs.slice(1).reverse()) ops.push(entry(j.生效时间.replace(' ', 'T'), '更新部门或岗位'));
      ops.push(entry(item.from, item.入职类型));
    }
    // 已办理的调动使用实际保存的模拟回执，不能把尚未加入或暂缓移出展示为成功。
    for (const op of ops) {
      const order = O.orders(person).find((r) => r.stage === '已生效' && stamp(r.at) === op.时间 &&
        (r.from.period === op.任职编号 || r.to.period === op.任职编号));
      if (!order) continue;
      const outgoing = op.操作 === '转出';
      const step = order.steps[outgoing ? 3 : 1];
      op.操作 = step.title;
      op.同步结果 = step.status + ' · ' + step.detail;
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
        集团人员号: p?.集团人员号 || '待匹配',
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
      info(r, '集团人员号 姓名 来源主体 审批单号 类型 状态 日期 开始时间 结束时间 时长 审批完成时间') +
        (r.补卡方向 ? info(r, '补卡方向 补卡时间 回执版本') : '') +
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
      _corp: 'H',
      班次: '常规班',
      考勤组: OA.cycle(OA.choices.考勤组, i),
      上班打卡时间: i % 4 ? '08:52' : '09:12',
      下班打卡时间: i % 6 ? '18:07' : '',
      关联的审批单: '',
      写入方式: '钉钉同步',
      薪酬方案: OA.cycle(OA.choices.薪酬方案, i),
      发送记录: i % 2 ? '未发送' : date(-1),
    }));
    // 模拟两个独立的企业成员标识，关联同一个 OA 人员。
    const fixtures = [
      ['27', 'A', day(27), '08:53', '11:55', 'CC202601'],
      ['27', 'B', day(27), '13:04', '18:12', 'CC202601'],
      ['50', 'B', day(50), '08:58', '', 'CC202602'],
      ['50', 'A', day(50), '', '18:03', 'CC202602'],
      ['27', 'A', day(27, -1), '08:56', '18:05'],
      ['27', 'B', '2024-06-10', '08:55', '18:01'],
      ['27', 'A', '2023-06-12', '08:47', '18:28', '', 'DT-OLD-1027'],
    ];
    return [
      ...fixtures.map(([pid, co, day, from, to, no, uid], i) => ({
        _id: 'clock' + i,
        企业用户ID: uid,
        _staff: pid,
        _corp: co,
        日期: day,
        上班打卡时间: from,
        下班打卡时间: to,
        关联的审批单: no,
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
  function memberAt(list, co, when) {
    const period = at(list,when);
    return period?.co === co && period.企业用户ID !== '待加入' ? period.企业用户ID || '' : '';
  }
  function raw() {
    const db = O.snapshot(),
      staff = O.staff(db);
    const peopleByKey = new Map(staff.map((p) => [p._id, p])), history = new Map();
    return dataset('打卡', samples())
      .all()
      .map((r) => {
        const p = r._staff
          ? peopleByKey.get(r._staff)
          : staff.find((x) => x.集团人员号 === r.集团人员号 && r.集团人员号);
        const co = r._corp || Object.keys(db.corp).find((k) => db.corp[k].name === r.来源主体 ||
          (k === 'H' ? '钉钉总部' : '钉钉 ' + k) === r.来源主体);
        const when = punchTime(r);
        const snapshot = O.snapshot(when),
          source = snapshot.corp[co];
        const job = p && O.present(p, snapshot);
        let uid = r.企业用户ID;
        if (r.写入方式 === '手动导入') {
          // 旧导入行没有成员字段，只能回查当时在来源企业的任职。
          if (uid == null && p) {
            if (!history.has(p._id)) history.set(p._id,periods(p));
            uid = memberAt(history.get(p._id),co,when);
          }
        } else if (!uid && p && co) uid = co === 'H' ? job.钉钉ID : 'DT-' + co + '-' + (p.ID || p._id);
        return {
          ...r,
          _staff: p?._id,
          _corp: co,
          来源主体: source?.name || O.cname(db, co),
          集团人员号: p?.集团人员号 || '待匹配',
          姓名: p?.姓名 || r.姓名,
          手机号: p?.手机号 || r.手机号,
          部门: job?.部门 || r.部门,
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
  OA.records = { periods, periodId, ledger, memberOwner, punchTime, memberAt, at, approvals, approvalDetail, raw };
})();
