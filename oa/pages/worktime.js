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
  const punchTime = x => esc(label(x.at))+(x.slip?' <span class="chip">补卡</span>':'');
  const punch = x => x ? punchTime(x)+' · '+corpText(x.source) : '<span class="muted">—</span>';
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
      return tip[rev.pendingReceipt] || (r.核对原因 ? r.核对原因+'。' : '')+'点击「同步打卡回执」更新工时。';
    }
    if (r.核对原因.includes('成员')) return '请核对来源企业、企业用户 ID 与打卡时的成员身份。核实前该班段暂停计薪。';
    if (r.未核班段) return '待核原因　' + r.核对原因 + '。请在钉钉核实班次、原始卡或补卡审批，收到有效证据后重新归集。';
    return '';
  }
  function shifts(r) {
    const [only]=r._slots;
    if (r._slots.length===1 && !only.boundary) {
      return '<div class="time-facts"><span>班次</span><b>'+esc(period(only))+'</b>'+
        '<span>服务组织</span><b>'+esc(only.store || '—')+'</b>'+
        '<span>任职主体</span><b>'+corpText(only.job?.钉钉主体)+'</b></div>';
    }
    const slotTable=table('班段 计划时段 服务组织 起班主体 上班卡 下班卡',r._slots,(s,k)=>{
      if (k==='班段') return esc(s.id);
      if (k==='计划时段') return esc(period(s));
      if (k==='服务组织') return esc(s.store || '—');
      if (k==='起班主体') return corpText(s.job?.钉钉主体 || '待核对');
      return punch(k==='上班卡'?s.first:s.last);
    });
    const parts=r._slots.filter(s=>s.boundary && s.job && s.next).flatMap(s=>[
      {班段:s.id,时段:'变更前',任职主体:s.job.钉钉主体,任职编号:s.job.id,生效分界:label(s.boundary),'出勤(分)':s.before,'计薪归属(分)':s.approved},
      {班段:s.id,时段:'变更后',任职主体:s.next.钉钉主体,任职编号:s.next.id,生效分界:label(s.boundary),'出勤(分)':s.after,'计薪归属(分)':0},
    ]);
    return '<h3>班段核对</h3>'+slotTable+
      (parts.length?'<h3>跨任职时段</h3>'+table(Object.keys(parts[0]),parts):'');
  }
  function evidence(r) {
    const rows=r._slots.flatMap(s=>s.points).sort((a,b)=>a.at-b.at);
    const list=table('打卡时间 方向 来源主体 考勤组 钉钉ID',rows,(x,k)=>{
      if (k==='打卡时间') return punchTime(x);
      if (k==='方向') return x.kind;
      if (k==='来源主体') return corpText(x.source);
      if (k==='考勤组') return esc(x.考勤组 || '—');
      if (k==='钉钉ID') return esc(x.uid || '—');
    });
    const related=[...r._slips.map((a,i)=>link((a.子类型 || a.类型)+' '+a.审批单号+'（'+a.状态+'）','审批',i)),
      ...r._batches.map(id=>link(id,'调整单',id)),...r._orders.map(id=>link(id,'调动单',id))];
    return '<h3>原始打卡'+(rows.some(x=>x.slip)?'与补卡':'')+'</h3>'+(rows.length?list:note('暂无打卡记录'))+
      (related.length?'<div class="time-facts"><span>关联单据</span>'+related.join('')+'</div>':'');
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
    dialog(name,info({ 员工:r.姓名 + ' · ' + r.OA编号, 考勤日:r.日期 }) +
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
  function reviewActions(r) {
    const rev=r._review;
    let buttons='';
    if (rev.pendingReceipt) buttons+=link(receiptAction(rev.pendingReceipt),'同步','','primary');
    if (rev.decision) buttons+=link('撤销核对','撤销','','danger');
    else if (rev.reviewable) buttons+=link('确认核对','确认','','primary');
    return buttons;
  }
  function dayAction(r,b,main,readOnly=false) {
    const {timeAction:a,ref}=b.dataset;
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
  }
  function detail(row, { readOnly = false } = {}) {
    if (!row) return O.problem('该考勤记录已变化，请刷新后核对');
    return dialog('考勤详情','<div data-worktime></div>',null,{ width:1120,init(f) {
      const main = $('[data-worktime]',f), foot = $('.dfoot',f);
      let r = row, scoped=!!row._partial;
      const selected=new Set(row._slots.map(s=>s.job?.id));
      function render() {
        const day=W.current(row);
        r = scoped && day ? W.project(day,id=>selected.has(id)) : day;
        for (const b of foot.querySelectorAll('[data-time-action]')) b.remove();
        if (!r) { main.innerHTML = note('数据已变化，请关闭后重新查看。'); return; }
        const message = scoped && !readOnly && r.未核班段 ?
          '待核原因　'+r.核对原因+'。请点击「查看全天」核对所有班段。' : hint(r,readOnly || scoped);
        main.innerHTML = '<div class="tools"><h3>'+esc(r.姓名+' · '+r.OA编号+'　'+r.日期)+
          '</h3><span class="muted push">'+(r.归集方式==='跨主体'?'跨主体打卡 · ':'')+esc(r.考勤场景)+'</span>'+status(r.核对状态)+
          '<strong>可计薪 '+r['可计薪(分钟)']+' 分钟</strong></div>'+
          (row._partial ? '<div class="tools"><span class="muted">'+(scoped?'仅显示所选任职的班段':'显示当天全部任职的班段')+'</span>'+
            link(scoped?'查看全天':'返回所选任职','切换范围')+'</div>' : '')+
          (message ? note(message) : '')+shifts(r)+evidence(r)+history(r);
        if (readOnly || scoped) return;
        if (r.未核班段) foot.insertAdjacentHTML('afterbegin',link('记录跟进','跟进','',''));
        foot.insertAdjacentHTML('beforeend',reviewActions(r));
      }
      f.onclick = (e) => {
        const b = e.target.closest('[data-time-action]');
        if (!b || !r) return;
        if (b.dataset.timeAction==='切换范围') { scoped=!scoped;render();return; }
        dayAction(r,b,main,readOnly || scoped);
      };
      OA.transfers.watch(main,render);
      render();
    }});
  }

  function daySummary(r) {
    const stats=r._stats, items=[];
    for (const k of ['迟到','早退']) if (stats[k].count) items.push(k+' '+stats[k].total);
    if (r.核对原因.includes('成员')) items.push('打卡身份未匹配');
    else if (stats.缺卡.count) {
      items.push(r.上班 && r.下班 ? '缺卡 '+stats.缺卡.text : r.上班 ? '缺上班卡' : '缺下班卡');
    }
    if (stats.旷工.count) items.push('旷工 '+stats.旷工.text);
    if (stats.请假.count) {
      const types=new Set(r._activeSlips.filter(a=>a.类型==='请假' && a.子类型!=='正常休息' &&
        W.approvalMinutes(a,r.日期)).map(a=>a.子类型 || '请假'));
      items.push((types.size===1 ? [...types][0] : '请假')+' '+stats.请假.total);
    }
    if (stats.补卡.count) items.push('补卡 '+stats.补卡.text);
    return items.join('、') || r.核对原因 || r.打卡结果;
  }
  function exceptionDay(r) {
    const date=new Date(r.日期);
    const heading=(date.getUTCMonth()+1)+'月'+date.getUTCDate()+'日 星期'+'日一二三四五六'[date.getUTCDay()];
    const actual=(point,slot)=>point ? clock(point.at,r.日期)+(point.slip?'（补卡）':'') :
      slot.waiting ? '待同步' : '缺卡';
    const shifts=r._slots.filter(s=>!s.excluded).map(s=>{
      const times=s.first || s.last ? actual(s.first,s)+' – '+actual(s.last,s) :
        s.waiting ? '待同步' : '无有效打卡';
      return '<div class="exception-times"><span><span class="muted">当日班次</span>'+esc(period(s))+'</span>'+
        '<span><span class="muted">实际打卡</span>'+esc(times)+'</span></div>';
    });
    const approvals=r._activeSlips.map(a=>{
      const range=a.补卡时间 || [a.开始时间,a.结束时间].filter(Boolean).join('–');
      return [a.子类型 || a.类型,range,a.状态==='已通过' ? '' : a.状态].filter(Boolean).join(' ');
    });
    return '<section class="exception-day" data-day="'+esc(r.日期)+'"><div class="hstack"><b>'+esc(heading)+
      '</b><span class="time-issue">'+esc(daySummary(r))+'</span></div>'+shifts.join('')+
      (approvals.length?'<div><span class="muted">关联审批</span>'+esc(approvals.join('、'))+'</div>':'')+'</section>';
  }
  function monthBody(r) {
    const tiles=Object.entries(r._stats).map(([name,value])=>{
      const text=value.total ? value.count+' 次'+(value.count?' · '+value.total:'') : value.text;
      return '<div><span>'+name+'</span><span class="'+(value.count?'time-issue':'muted')+'">'+esc(text)+'</span></div>';
    }).join('');
    const sends=r._sends;
    return '<div class="hstack"><h3>'+esc(r.姓名+' · '+r.OA编号)+'</h3>'+status(r.在职状态)+
      '<span class="muted">'+esc(r.手机号)+'</span></div>'+
      '<div class="exception-person">'+['部门','岗位','入职时间'].map(k=>'<span><span class="muted">'+k+'</span>'+esc(r[k] || '—')+'</span>').join('')+'</div>'+
      '<div class="exception-stats" role="group" aria-label="月度异常汇总">'+tiles+'</div>'+
      '<h3>异常明细（'+r._days.length+' 天）</h3>'+r._days.map(exceptionDay).join('')+
      '<details data-send-history><summary>发送记录（'+sends.length+'）</summary>'+
      (sends.length ? table('范围 发送时间 发送人 发送方式',sends) : note('暂无发送记录'))+'</details>';
  }
  function exceptionDetail(row,find,send) {
    return dialog('异常详情（'+row.考勤月份+'）','<div data-worktime class="exception-report"></div>',null,{
      width:680,footer:link('发送','发送','','primary'),init(f) {
        const main=$('[data-worktime]',f), sendButton=$('[data-time-action="发送"]',f);
        let report=row;
        function refresh() {
          const expanded=$('[data-send-history]',main)?.open;
          report=find();
          sendButton.hidden=!report;
          main.innerHTML=report ? monthBody(report) : note('本月已无异常考勤记录。');
          if (report) $('[data-send-history]',main).open=!!expanded;
        }
        sendButton.onclick=()=>{ if (report) send(report,refresh); };
        OA.transfers.watch(main,refresh);
        main.innerHTML=monthBody(row);
      },
    });
  }
  R.exceptionDetail=exceptionDetail;
  R.corpText=corpText;
  R.showBatch = showBatch;
  R.detail = detail;
})();
