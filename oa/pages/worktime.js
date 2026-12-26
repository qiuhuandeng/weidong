'use strict';
(() => {
  const { $, esc, fields, table, info, button, dialog, status, org: O, records: R, worktime: W } = OA;
  const { clock, label } = W;
  const link = (name, act, key = '', cls = 'link') =>
    button(name, cls, 'data-time-action="' + esc(act) + '" data-ref="' + esc(key) + '"');
  const note = (text) => '<p class="note">' + esc(text) + '</p>';
  const period = (s) => clock(s.start, s.day) + ' – ' + clock(s.end, s.day);
  function corpText(name) {
    if (!name) return '—';
    const db=O.snapshot();
    const short=name.split('、').map(n=>O.findCorp(db,n)?.label || n).join('、');
    return '<span title="'+esc(name)+'">'+esc(short)+'</span>';
  }
  const punch = (x, day) => x ? esc(clock(x.at,day))+' · '+corpText(x.source) : '<span class="muted">—</span>';
  const receiptAction=key=>({approved33:'同步审批结果',make33:'同步补卡回执',make34:'同步撤销结果'}[key] || '同步打卡回执');
  function hint(r, readOnly = false) {
    const rev = r._review;
    if (readOnly && r.未核班段)
      return '待核原因　' + r.核对原因 + '。由 HR 或考勤专员在「考勤管理 → 每日考勤汇总」处理。';
    if (rev.decision && !r.未核班段) return '';
    if (rev.eligible.length && !rev.decision) return '两份排班同时覆盖同一时段。请核实排班及打卡，选择唯一有效的班段。';
    if (rev.reviewable && !rev.decision && r._slots.some(s=>s.checkSources))
      return '未匹配到有效的跨主体出差行程。请核对两边的排班和成员身份，确认属于同一班次后再计薪。';
    if (rev.reviewable && !rev.decision) return '班中发生任职变更。确认后全班只计入起班任职，变更前后的分钟用于分摊成本。';
    if (!readOnly && rev.pendingReceipt) {
      const tip={
        approved33:'补卡审批中。先同步审批结果，再同步考勤回执，通过后回写的补卡才计入工时。',
        make33:'补卡已通过，等待考勤回写。同步补卡回执后重新计算工时。',
        make34:'收到补卡撤销通知。同步后将撤回补卡，保留原始打卡。',
      };
      return '本地模拟 · '+(tip[rev.pendingReceipt] || '有新的打卡回执，点击「同步打卡回执」更新工时。');
    }
    if (r.核对原因.includes('成员')) return '请核对来源企业、企业用户 ID 与打卡时的成员身份。核实前该班段暂停计薪。';
    if (r.未核班段) return '待核原因　' + r.核对原因 + '。请在钉钉核实班次、原始卡或补卡审批，收到有效证据后重新归集。';
    if (r.考勤场景.includes('重复卡')) return '同一来源的重复卡只采用一次，无效卡和重复记录保留在原始卡点中。';
    return '首末卡用于展示全天范围。可计薪分钟只取有效卡与计划班段的重合部分，扣除休息时间，不含班间空档。';
  }
  function shifts(r) {
    const slotTable=table('班段 计划时段 服务组织 起班主体 上班卡 下班卡 核对结果 出勤(分) 可计薪(分)',r._slots,(s,k)=>{
      if (k==='班段') return esc(s.id);
      if (k==='计划时段') return esc(period(s));
      if (k==='服务组织') return esc(s.store || '—');
      if (k==='起班主体') return corpText(s.job?.钉钉主体 || '待核对');
      if (k==='上班卡' || k==='下班卡') return punch(k==='上班卡'?s.first:s.last,r.日期);
      if (k==='核对结果') return s.reason?'<span class="time-issue">'+esc(s.reason)+'</span>':esc(s.state);
      return k==='出勤(分)' ? s.minutes : '<strong>'+s.approved+'</strong>';
    });
    const parts=r._slots.filter(s=>s.boundary && s.job && s.next).flatMap(s=>[
      {班段:s.id,时段:'变更前',任职主体:s.job.钉钉主体,任职编号:s.job.id,生效分界:label(s.boundary),'出勤(分)':s.before,'计薪归属(分)':s.approved},
      {班段:s.id,时段:'变更后',任职主体:s.next.钉钉主体,任职编号:s.next.id,生效分界:label(s.boundary),'出勤(分)':s.after,'计薪归属(分)':0},
    ]);
    const orders=[...r._batches.map(id=>link(id,'调整单',id)),...r._orders.map(id=>link(id,'调动单',id))];
    return '<h3>班段核对</h3>'+slotTable+
      (parts.length?'<h3>跨任职时段</h3>'+table(Object.keys(parts[0]),parts):'')+
      (orders.length?'<p class="note">关联变更　'+orders.join('　')+'</p>':'');
  }
  function evidence(r) {
    const rows = r._slots.flatMap(s=>s.points.map(x=>({
      原班段:x.sourceSlot, 实际时间:label(x.at), 方向:x.kind, 来源主体:x.source, 企业用户ID:x.uid, 来源编号:x.id,
      写入方式:x.method, 采用情况:x.reason || (s.excluded?'班段已排除':x.use),
    }))).sort((a,b)=>a.实际时间.localeCompare(b.实际时间));
    const list=table('原班段 实际时间 方向 来源主体 企业用户ID 来源编号 写入方式 采用情况',rows,(x,k)=>{
      if (k==='来源主体') return corpText(x[k]);
      if (k==='采用情况') return x[k]==='采用' ? '<strong>采用</strong>' : '<span class="muted">'+esc(x[k])+'</span>';
      return esc(x[k] ?? '—');
    });
    const weid = r._cards.filter(c=>c.微动排班号);
    return (weid.length ? '<h3>微动排班与打卡位置</h3>' +
      table('微动排班号 应到门店 实际打卡门店 打卡距离 定位范围 钉钉排班ID',weid) : '') +
      '<h3>原始卡点与补卡依据</h3>'+(rows.length?list:note('仅收到排班信息，暂无实际卡点。'))+
      (r._slips.length?'<h3>钉钉审批</h3><div class="tools">'+r._slips.map((a,i)=>
        link(a.来源主体+' · '+a.类型+' '+a.审批单号+'（'+a.状态+'）','审批',i)).join('')+'</div>':'');
  }
  function history(r) {
    const rev = r._review, receipts = W.receipts();
    const latest = rev.history.find(h => h.action !== '记录跟进');
    const rows = rev.history.map(h => {
      let result = h.action === '记录跟进' ? '已跟进' : h.action === '撤销核对' ? '已撤销核对' : '已确认';
      if (h.choice) result += ' · 采用 ' + h.choice;
      if (h.action === '确认核对' && h !== rev.decision)
        result += h === latest ? '（依据已更新，已失效）' : '（历史）';
      return { 核对人:h.user, 时间:OA.transfers.stamp(h.at), 处理结果:result, 原因:h.note };
    });
    const keys=new Set(r._cards.flatMap(x=>x._receipt==='make33'?['approved33','make33']:[x._receipt]));
    const messages = [...keys].map(k=>receipts[k]).filter(Boolean);
    return (messages.length ? '<h3>同步回执</h3>' + table('同步时间 来源 回执内容',messages.map((x) => ({
        同步时间:x.at, 来源:'钉钉 · 本地模拟', 回执内容:x.message,
      }))) : '') +
      (r._changes.length ? '<h3>历史打卡变更</h3>' +
        table('上班打卡时间 下班打卡时间 变更原因 操作人 操作时间',r._changes) : '') +
      (rows.length ? '<h3 data-review-history>核对记录</h3>' + table('核对人 时间 处理结果 原因',rows) : '');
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
    if (id==='ORG-001' || OA.handovers.find(id)) return OA.openModule('handovers', () => OA.handoverUI.detail(id));
    const e = O.events().find((item) => item.id === id);
    if (!e) return O.problem('未找到调整记录');
    dialog('历史组织迁移',info({ 调整单号:id, 组织:e.label, 调整时间:OA.transfers.stamp(e.at),
      调整原因:e.reason, 调整前:e.before, 调整后:e.after }));
  }
  function detail(row, { readOnly = false } = {}) {
    if (!row) return O.problem('该考勤记录已变化，请刷新后核对');
    return dialog('打卡归集明细','<div data-worktime></div>',null,{ width:1120,init(f) {
      const main = $('[data-worktime]',f), foot = $('.dfoot',f);
      let r = row, scoped=!!row._partial;
      const selected=new Set(row._slots.map(s=>s.job?.id));
      function render() {
        const day=W.current(row);
        r = scoped && day ? W.project(day,id=>selected.has(id)) : day;
        for (const b of foot.querySelectorAll('[data-time-action]')) b.remove();
        if (!r) { main.innerHTML = note('数据已变化，请关闭后重新查看。'); return; }
        const rev = r._review, message = scoped && !readOnly && r.未核班段 ?
          '待核原因　'+r.核对原因+'。请点击「查看全天」核对所有班段。' : hint(r,readOnly || scoped);
        main.innerHTML = '<div class="tools"><h3 class="push">'+esc(r.姓名+' · '+r.集团人员号+'　'+r.日期)+
          '</h3>'+status(r.核对状态)+'<strong>可计薪 '+r['可计薪(分钟)']+' 分钟</strong></div>'+
          '<div class="time-facts"><span>上班首卡</span>'+punchDisplay(r.上班打卡时间,r.上班来源)+
          '<span>下班末卡</span>'+punchDisplay(r.下班打卡时间,r.下班来源)+
          '<span>归集方式</span><b>'+esc(r.归集方式+' · '+r.考勤场景)+'</b></div>'+
          (row._partial ? '<div class="tools"><span class="muted">'+(scoped?'仅显示所选任职的班段':'显示当天全部任职的班段')+'</span>'+
            link(scoped?'查看全天':'返回所选任职','切换范围')+'</div>' : '')+
          (message ? note(message) : '')+shifts(r)+evidence(r)+history(r);
        if (readOnly || scoped) return;
        let actions = '';
        if (rev.pendingReceipt) actions += link(receiptAction(rev.pendingReceipt),'同步','','primary');
        if (rev.decision) actions += link('撤销核对','撤销','','danger');
        else if (rev.reviewable) actions += link('确认核对','确认','','primary');
        if (r.未核班段) foot.insertAdjacentHTML('afterbegin',link('记录跟进','跟进','',''));
        foot.insertAdjacentHTML('beforeend',actions);
      }
      function punchDisplay(t,c) { return '<b>'+(t ? esc(t)+' · '+corpText(c) : r.打卡结果 === '待同步' ? '待同步' : '缺卡')+'</b>'; }
      f.onclick = (e) => {
        const b = e.target.closest('button');
        if (!b || !r) return;
        const { timeAction:a, ref } = b.dataset;
        if (a === '切换范围') { scoped=!scoped;render();return; }
        if (a === '审批') return R.approvalDetail(r._slips[+ref]);
        if (a === '调整单') return showBatch(ref);
        if (a === '调动单') return OA.openModule('people',()=>OA.transferUI.detail(ref));
        if (readOnly) return;
        if (a === '确认' || a === '撤销') review(r,a === '撤销');
        if (a === '跟进') {
          const original = r;
          dialog('记录跟进',info({ 员工:r.姓名, 考勤日:r.日期, 核对原因:r.核对原因 }) +
            O.form(fields('!跟进内容:area')) + note('仅记录核查进度，不修改打卡、审批或计薪分钟。'),(v) => {
              if (!W.commit(original,'记录跟进',v.跟进内容)) return false;
              $('[data-review-history]',main)?.scrollIntoView({block:'start'});
              OA.toast('已记录跟进，未核班段仍暂停计薪');
            },{ok:'保存'});
        }
        if (a === '同步') {
          const key = r._review.pendingReceipt;
          OA.confirm(receiptAction(key),'本地模拟 · ' + W.changes[key] + '。'+(key==='approved33'?'收到考勤回执后才会计薪。':'同步后将重新核定该日工时。'),() => {
            if (!W.receive(key)) return false;
            OA.toast('回执已同步，日汇总已更新');
          });
        }
      };
      OA.transfers.watch(main,render);
      render();
    }});
  }
  R.corpText=corpText;
  R.showBatch = showBatch;
  R.detail = detail;
})();
