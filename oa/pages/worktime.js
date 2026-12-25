'use strict';
(() => {
  const { $, esc, fields, table, info, button, dialog, status, org: O, records: R, worktime: W } = OA;
  const { clock, label } = W;
  const link = (name, act, key = '', cls = 'link') =>
    button(name, cls, 'data-time-action="' + esc(act) + '" data-ref="' + esc(key) + '"');
  const note = (text) => '<p class="note">' + esc(text) + '</p>';
  const period = (s) => clock(s.start, s.day) + ' – ' + clock(s.end, s.day);
  const punch = (x, day) => x ? clock(x.at,day) + ' · ' + x.source : '—';
  function hint(r) {
    const rev = r._review;
    if (rev.decision && !r.未核班段) return '核对依据　' + rev.decision.note;
    if (rev.eligible.length && !rev.decision) return '两份排班同时覆盖同一时段。请核实排班及打卡，选择唯一有效的班段。';
    if (rev.reviewable && !rev.decision) return '班中发生任职变更。按起班时的任职核对本班，调整两侧分钟仅用于核对成本归属。';
    if (rev.pendingReceipt) return '有一条可同步的模拟钉钉回执。同步后按最新结果重新归集，原始卡保留。';
    if (r.未核班段) return '待核原因　' + r.核对原因 + '。请在钉钉核实班次、原始卡或补卡审批，收到有效证据后重新归集。';
    if (r.考勤场景.includes('重复卡')) return '同一来源的重复卡只采用一次，无效卡和重复记录保留在原始卡点中。';
    return '首末卡用于展示全天范围。可计薪分钟只取有效卡与计划班段的重合部分，扣除休息时间，不含班间空档。';
  }
  function shifts(r) {
    const rows = r._slots.map((s) => ({
      班段: s.id, 计划时段: period(s), 服务组织: s.store, 起班主体: s.job?.钉钉主体 || '待核对',
      上班卡: punch(s.first,r.日期), 下班卡: punch(s.last,r.日期), '休息(分)': s.breakTime,
      '可计薪(分)': s.approved, 核对结果: s.state,
    }));
    const spans = r._slots.filter((s) => s.boundary && s.next);
    const parts = spans.flatMap((s) => [
      { 班段:s.id, 归属时段:'变更前', 主体:s.job.钉钉主体, 任职编号:s.job.id, 生效分界:label(s.boundary), '出勤(分)':s.before },
      { 班段:s.id, 归属时段:'变更后', 主体:s.next.钉钉主体, 任职编号:s.next.id, 生效分界:label(s.boundary), '出勤(分)':s.after },
    ]);
    return '<h3>班段核对</h3>' +
      table(Object.keys(rows[0]),rows,(x,k) => k === '核对结果' ? status(x[k]) : esc(x[k])) +
      (parts.length ? '<h3>跨任职时段</h3>' + table(Object.keys(parts[0]),parts) : '') +
      (r._batches.length ? '<p class="note">关联组织调整单　' + r._batches.map((id) => link(id,'调整单',id)).join('　') + '</p>' : '');
  }
  function evidence(r) {
    const rows = r._slots.flatMap((s) => s.points.map((x) => ({
      班段:s.id, 实际时间:label(x.at), 方向:x.kind, 来源主体:x.source, 企业用户ID:x.uid, 来源编号:x.id,
      写入方式:x.method, 采用情况:s.excluded && !x.reason ? '班段已排除' : x.use,
    }))).sort((a,b) => a.实际时间.localeCompare(b.实际时间));
    return '<h3>原始卡点与补卡依据</h3>' + (rows.length ? table(Object.keys(rows[0]),rows) :
      note('仅收到排班信息，暂无实际卡点。')) +
      (r._slips.length ? '<h3>钉钉审批</h3><div class="tools">' +
        r._slips.map((a,i) => link(a.来源主体 + ' · ' + a.类型 + ' ' + a.审批单号 + '（' + a.状态 + '）','审批',i)).join('') + '</div>' : '');
  }
  function history(r) {
    const rev = r._review, receipts = W.receipts();
    const rows = rev.history.map((h,i) => ({
      时间: OA.transfers.stamp(h.at), 操作人:h.user, 操作:h.action, 采用班段:h.choice || '—', 依据:h.note,
      当前状态:h.action === '记录跟进' ? '仅记录' : h === rev.decision ? '有效' : i ? '历史记录' :
        h.action === '撤销核对' ? '已撤销' : '证据已更新',
    }));
    const messages = r._cards.map((x) => receipts[x._receipt]).filter(Boolean);
    return '<h3>核对记录</h3>' + table('时间 操作人 操作 采用班段 依据 当前状态',rows) +
      (messages.length ? '<h3>同步回执</h3>' + table('同步时间 来源 回执内容',messages.map((x) => ({
        同步时间:x.at, 来源:'钉钉 · 本地模拟', 回执内容:x.message,
      }))) : '') +
      (r._changes.length ? '<h3>历史打卡变更</h3>' +
        table('上班打卡时间 下班打卡时间 变更原因 操作人 操作时间',r._changes) : '');
  }
  function review(r, undo) {
    const rev = r._review;
    const options = rev.eligible.map((s) => [s.id,s.id + ' · ' + s.store + ' · ' + s.first.source + ' · ' + s.minutes + ' 分钟']);
    const name = undo ? '撤销核对' : '确认核对';
    const predicted = (choice) => r._slots.filter((s) => !s.invalid && (!s.overlaps.length || s.id === choice))
      .reduce((v,s) => v+s.minutes,0);
    dialog(name,info({ 员工:r.姓名 + ' · ' + r.集团人员号, 考勤日:r.日期 }) +
      (undo ? note('撤销后需重新核对。未核班段暂停计薪，原始卡和核对历史保留。') :
        note(hint(r)) + (options.length ? O.form(O.select('有效班段',options)) : '') +
        '<p class="note" data-minutes aria-live="polite"></p>') +
      O.form(fields('!核对依据:area')),
      (v) => {
        if (!W.commit(r,name,v.核对依据,v.有效班段)) return false;
        OA.toast(undo ? '已撤销核对，受影响班段暂停计薪' : '核对已保存，工时已更新');
      }, { ok:name, init(f) {
        if (undo) return;
        const render = () => {
          const choice = f.elements.有效班段?.value;
          $('[data-minutes]',f).textContent = options.length && !choice ? '请根据证据选择一个有效班段。' :
            '核对后可计薪 ' + predicted(choice) + ' 分钟。' + (options.length ? '其他重叠班段将排除。' : '本班仅按起班任职计入一次。');
        };
        f.onchange = render;
        render();
      } });
  }
  function showBatch(id) {
    if (OA.handovers.find(id)) return OA.openModule('handovers', () => OA.handoverUI.detail(id));
    const e = O.events().find((item) => item.id === id);
    if (!e) return O.problem('未找到调整记录');
    dialog('历史组织调整',info({ 调整单号:id, 组织:e.label, 调整时间:OA.transfers.stamp(e.at),
      调整原因:e.reason, 调整前:e.before, 调整后:e.after }));
  }
  function detail(row, options = {}) {
    if (!row) return O.problem('该考勤记录已变化，请刷新后核对');
    let tab = options.tab || '归集明细';
    dialog('打卡归集明细','<div data-worktime></div>',null,{ width:1120,init(f) {
      const main = $('[data-worktime]',f), foot = $('.dfoot',f);
      let r = row;
      function render() {
        r = W.current(row);
        for (const b of foot.querySelectorAll('[data-time-action]')) b.remove();
        if (!r) { main.innerHTML = note('数据已变化，请关闭后重新查看。'); return; }
        const rev = r._review;
        main.innerHTML = '<div class="tools"><h3 class="push">' + esc(r.姓名 + ' · ' + r.集团人员号 + '　' + r.日期) +
          '</h3>' + status(r.核对状态) + '<strong>可计薪 ' + r['可计薪(分钟)'] + ' 分钟</strong></div>' +
          info({ 上班首卡:punchDisplay(r.上班打卡时间,r.上班来源), 下班末卡:punchDisplay(r.下班打卡时间,r.下班来源),
            起班任职:r.任职主体, 归集方式:r.归集方式 + ' · ' + r.考勤场景 }) +
          (row._partial ? note('档案列表只计所选任职的班段。此处展示该员工当天的全部班段和工时。') : '') +
          OA.tabBar('归集明细 核对记录',tab,'worktab') +
          (tab === '归集明细' ? note(hint(r)) + shifts(r) + evidence(r) : history(r));
        if (options.readOnly) return;
        let actions = '';
        if (rev.pendingReceipt) actions += link('同步最新回执','同步','','primary');
        if (rev.decision) actions += link('撤销核对','撤销','','danger');
        else if (rev.reviewable) actions += link('确认核对','确认','','primary');
        if (r.未核班段) foot.insertAdjacentHTML('afterbegin',link('记录跟进','跟进','',''));
        foot.insertAdjacentHTML('beforeend',actions);
      }
      function punchDisplay(t,c) { return t ? t + ' · ' + c : r.打卡结果 === '待同步' ? '待同步' : '缺卡'; }
      f.onclick = (e) => {
        const b = e.target.closest('button');
        if (!b || !r) return;
        const { timeAction:a, ref, worktab } = b.dataset;
        if (worktab) { tab = worktab;render(); }
        if (a === '审批') R.approvalDetail(r._slips[+ref]);
        if (a === '调整单') showBatch(ref);
        if (a === '确认' || a === '撤销') review(r,a === '撤销');
        if (a === '跟进') {
          const original = r;
          dialog('记录跟进',info({ 员工:r.姓名, 考勤日:r.日期, 核对原因:r.核对原因 }) +
            O.form(fields('!跟进内容:area')) + note('仅记录核查进度，不修改打卡、审批或计薪分钟。'),(v) => {
              if (!W.commit(original,'记录跟进',v.跟进内容)) return false;
              tab = '核对记录';
              render();
              OA.toast('已记录跟进，未核班段仍暂停计薪');
            },{ok:'保存'});
        }
        if (a === '同步') {
          const key = r._review.pendingReceipt;
          OA.confirm('同步最新回执','本地模拟 · ' + W.changes[key] + '。同步后将重新核定该日工时。',() => {
            if (!W.receive(key)) return false;
            OA.toast('回执已同步，日汇总已更新');
          });
        }
      };
      OA.transfers.watch(main,render);
      render();
    }});
  }
  R.showBatch = showBatch;
  R.detail = detail;
})();
