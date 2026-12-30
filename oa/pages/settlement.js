'use strict';
(() => {
  const { $, esc, button, info, fields, table, dialog, status, toast, settlement:S, records:R, transfers:T, org:O } = OA;
  const { money, sum } = S;
  const note = (text) => '<p class="note">' + esc(text) + '</p>';
  const link = (label, action, key = '', cls = 'link') =>
    button(label,cls,'data-settle="' + esc(action) + '" data-ref="' + esc(key) + '"');
  const ready = (c) => T.watch($('.listing',OA.page), c.render);
  const done = (result, msg) => {
    if (!result) return false;
    toast(msg);
    return true;
  };
  const fmt = (value) => value.replace('T',' ');
  const yuan = (value) => '¥' + money(value);
  // 未定薪的时段仍显示已核定的津贴和提成，合计留待补齐后再显示。
  const needsRate = (b, cost) => b.parts.some(x => x.rate === null &&
    (!cost || (x.period === cost.period && x.path === cost.path)));
  const wage = (b, value, format = money, cost) => needsRate(b,cost) ? '待定薪' : format(value);
  const costs = (b) => b.costs.map((s) => ({
    薪期:b.month, OA编号:b.number, 姓名:b.name, 结算单号:b.id, 任职编号:s.period, 钉钉主体:s.corp, 成本组织:s.path,
    固定工资:wage(b,s.fixed,money,s), 考勤津贴:money(s.allowance),奖扣及浮动:money(s.variable||0), 绩效提成:money(s.commission), 跨期调整:money(s.correction), 分摊合计:wage(b,s.total,money,s),
  }));
  const adjustRow = (a) => ({ _id:a.id, 调整单号:a.id, 姓名:a.name, OA编号:a.number, 凭证编号:a.ref, 调整类型:a.kind,
    原薪期:a.sourceMonth, 处理月份:a.month, 归属部门:a.store, 调整金额:money(a.amount), 审核状态:a.stage, 原结算单:a.origin });
  const actions = (v) => {
    if (v.frozen) return ['发起调整'];
    return v.stage==='待封账'?['确认封账']:[];
  };
  function confirmBills(views, action, ctx) {
    if (!views.length) return O.problem('请先勾选结算单');
    const invalid = views.find((v) => !actions(v).includes(action));
    if (invalid) return O.problem(invalid.b.name + ' · ' + invalid.stage + '，请检查所选结算单');
    const subject = views.length === 1 ? views[0].b.name : views.length + ' 人';
    const tip = { 确认封账:'封账后原单锁定，后续差额通过跨期调整处理。' };
    OA.confirm(action,views[0].b.month + '　' + subject + '　应发合计 ' +
      yuan(views.reduce((n,v) => n + v.b.total,0)) + '。' + tip[action],() => {
      if (!S.update(views,action)) return false;
      if (ctx) ctx.reset();
      toast(action + '成功');
    },action);
  }
  const kinds = ['退款冲回','工资补发','考勤补差'];
  function create(view) {
    if (!view?.frozen) return O.problem('请先核对并封账原结算单');
    const b = view.b;
    const options = kinds.filter((k) => S.sources(view,k).length);
    if (!options.length) return O.problem('原结算单没有可调整的明细');
    let picked, source, kind;
    const cents = (val) => /^\d+(\.\d{1,2})?$/.test(val) ? Math.round(+val * 100) : 0;
    dialog('发起跨期调整',info({ 员工:b.name + ' · ' + b.number, 原薪期:b.month }) +
      O.form(O.select('调整类型',options.map((x) => [x,x]),options[0],'') +
        '<div class="form" data-source></div>' +
        fields('!处理月份:month !凭证编号:text !调整原因:area',{ 处理月份:S.nextMonth(b.month) })) +
      '<p class="note" data-preview aria-live="polite"></p>',(v) => {
        if (!picked) return O.problem('请选择原明细');
        return done(S.submit({ origin:b.id, kind, ref:v.凭证编号, month:v.处理月份, reason:v.调整原因,
          line:picked.line, basis:cents(v.退款金额 || v.补发金额), amount:picked.amount }), '已提交审核，审核通过后计入处理月份');
      },{ ok:'提交审核',init(f) {
        const section = $('[data-source]',f), hint = $('[data-preview]',f);
        const preview = () => {
          const v = OA.values(f);
          picked = source.find((s) => s.line === v.原明细);
          if (!picked) { hint.textContent = '请选择原明细'; return; }
          const basis = cents(v.退款金额 || v.补发金额);
          const amount = S.valueOf(kind,picked,basis);
          hint.textContent = (kind === '退款冲回' ? [picked.corp,picked.store].filter(Boolean).join(' · ') + '　按原销售提成 ' + picked.rate + '% 冲回，已履约的服务提成保留。' :
            kind === '考勤补差' ? '已扣除之前入账的补差，按原班段归属。' : '补发归属所选任职时段。') +
            (basis > picked.left ? '超过可退金额。' : (amount ? v.处理月份 + ' 预计调整 ' + yuan(amount) + '。' : ''));
        };
        const reset = () => {
          kind = f.elements.调整类型.value;
          source = S.sources(view,kind);
          section.innerHTML = O.select('原明细',source.map((s) => [s.line,s.label]),source[0]?.line,'') +
            (kind === '考勤补差' ? '' : fields(kind === '退款冲回' ? '!退款金额:number' : '!补发金额:number'));
          const amount = $('input',section);
          if (amount) { amount.step = '0.01'; amount.min = '0.01'; }
          preview();
        };
        f.elements.处理月份.min = S.nextMonth(b.month);
        f.elements.调整类型.onchange = reset;
        f.oninput = preview;
        f.onchange = preview;
        reset();
      } });
  }
  function chooseBill() {
    const entries = Object.values(S.load().bills).filter((v) => v.closed).map((v) => v.snapshot);
    if (!entries.length) return O.problem('请在月度结算中先核对并封账原结算单');
    const options = entries.map((b) => [b.id,b.month + ' · ' + b.name + ' ' + b.number + ' · ' + yuan(b.total)]);
    dialog('选择原结算单',O.form(O.select('原结算单',options)),(v) => {
      const b = entries.find((x) => x.id === v.原结算单);
      create(S.current(b.month,b.person));
    },{ ok:'下一步' });
  }
  function decide(a, name) {
    if (name === '驳回') return OA.edit('驳回调整','!驳回原因:area',{},(v) =>
      done(S.decide(a._id,name,v.驳回原因),'已驳回'));
    const tip = name === '审核通过' ? '审核通过后将计入 ' + a.处理月份 + '，原薪期保持不变。' : '撤销后不计入结算。';
    OA.confirm(name,a.姓名 + ' · ' + a.调整类型 + ' ¥' + a.调整金额 + '。' + tip,() =>
      done(S.decide(a._id,name),name === '审核通过' ? '调整已入账' : '已撤销'),name);
  }
  function adjustment(id, readOnly = false) {
    dialog('跨期调整详情','<div data-adjustment></div>',null,{ width:860,init(f) {
      const main = $('[data-adjustment]',f), foot = $('.dfoot',f);
      let a;
      function render() {
        a = S.load().adjustments.find((x) => x.id === id);
        foot.querySelectorAll('[data-settle]').forEach((el) => el.remove());
        if (!a) { main.innerHTML = note('未找到调整单'); return; }
        main.innerHTML = info({ ...adjustRow(a), 原明细:a.label, 原钉钉主体:O.displayCorpName(a.corp), 任职编号:a.period, 成本组织:a.path,
          ...(a.kind === '退款冲回' ? { 退款金额:yuan(a.basis), 原提成比例:a.rate + '%' } : {}),
          调整原因:a.reason }) + '<div class="tools">' + link('查看原结算单','原单') +
          (['已入账','待审核'].includes(a.stage) ? link('查看处理月结算单','新单') : '') + '</div>' +
          '<h3>操作记录</h3>' + table('时间 操作人 操作 说明',a.log);
        if (!readOnly && a.stage === '待审核') foot.insertAdjacentHTML('beforeend',
          link('撤销申请','撤销申请','','') + link('驳回','驳回','','danger') + link('审核通过','审核通过','','primary'));
      }
      f.onclick = (e) => {
        const k = e.target.closest('[data-settle]')?.dataset.settle;
        if (!k || !a) return;
        if (k === '原单' || k === '新单') return detail(k === '原单' ? a.sourceMonth : a.month,a.person,'结算明细',true);
        if (!readOnly) decide(adjustRow(a),k);
      };
      T.watch(main,render);
      render();
    } });
  }

  const tabs = '结算明细 考勤依据 绩效来源 成本分摊 跨期调整 操作记录';
  function content(v, tab) {
    const { b, live, saved, frozen, changed } = v;
    if (tab === '结算明细') {
      return info({ 固定工资:wage(b,b.fixed,yuan), 考勤津贴:yuan(b.allowance), 绩效提成:yuan(b.commission),
        跨期调整:yuan(b.correction), 工资小计:wage(b,b.pay,yuan), 绩效小计:yuan(b.perf), 发放方:b.payer + '（演示）',
        奖扣及浮动:money(b.variable||0),个人扣款:money(b.deduct||0),实发合计:wage(b,b.net??b.total,yuan),发放回执:saved?.receipt ? saved.receipt.id + ' · ' + fmt(saved.receipt.at) : paymentState(saved) }) +
        '<h3>固定工资分段</h3>' +
        table('生效时间 截止时间 任职部门 薪酬方案 计薪规则 发放公司 钉钉主体 月薪标准 标准来源 分段金额',b.parts.map((x) => ({
          生效时间:fmt(x.start), 截止时间:fmt(x.end), 任职部门:x.store,薪酬方案:x.plan,计薪规则:x.rule,发放公司:x.payer, 钉钉主体:x.corp, 月薪标准:x.rate===null?'—':money(x.rate),
          标准来源:x.source, 分段金额:x.rate===null?'待核对':money(x.amount),
        }))) + note('按当月任职有效时长折算，截止时刻不重复计入。多次任职共用一张月结单，离职空档不计薪。') +
        '<h3>奖扣、浮动与个人扣款</h3>'+table('任职编号 业务日期 项目 金额 依据',[...(b.extras||[]),...(b.deductions||[]).map(x=>({...x,amount:-x.amount}))].map(x=>({
            任职编号:x.period,业务日期:x.at.slice(0,10),项目:x.item,金额:money(x.amount),依据:x.source
          })))+note('实发合计为底薪和绩效应发之和，减去个人社保、公积金和已登记的工资薪金个税。无记录的项目按零演示。') +
        (b.batches ? '<div class="tools">关联组织迁移单　' + b.batches.split('、').map((id) => link(id,'组织调整',id)).join('') + '</div>' : '');
    }
    if (tab === '考勤依据') {
      const work = frozen && changed ? [...b.work, ...live.work.filter((x) => !b.work.some((s) => s.id === x.id))] : b.work;
      return note('核准 ' + b.minutes + ' 分钟，按起班时的计薪规则计算津贴。跨主体打卡按同一班段计一次，跨任职班段仅拆分成本。') +
        table('考勤日 班段 上班卡 下班卡 服务组织 核对状态 计薪分钟 每分钟津贴 津贴金额 最新分钟 操作',work.map((s) => ({
          考勤日:s.day, 班段:s.slot, 上班卡:s.first, 下班卡:s.last, 服务组织:s.store,
          核对状态:b.work.includes(s) ? s.state : '封账后新增',
          每分钟津贴:money(s.minuteRate??10),计薪分钟:b.work.includes(s) ? s.minutes : 0, 津贴金额:money(b.work.includes(s) ? s.amount : 0),
          最新分钟:live.work.find((a) => a.id === s.id)?.minutes ?? '已排除',
        })),(r,k) => k === '操作' ? link('归集明细','考勤',r.考勤日) : esc(r[k] ?? '—')) +
        (frozen ? note('计薪分钟取封账快照。最新分钟及归集明细展示当前考勤依据。') : '');
    }
    if (tab === '绩效来源') return note('按业务发生时的任职归属计算提成。跨期退款只冲回对应销售行，已履约的服务提成保留。') +
      table('订单号 业务行号 发生时间 项目 归属部门 服务门店 绩效方案 发放公司 钉钉主体 计提基数 比例 提成金额',b.orders.map((x) => ({
        订单号:x.order, 业务行号:x.id, 发生时间:fmt(x.at), 项目:x.kind, 归属部门:x.store,服务门店:x.service,绩效方案:x.rule,发放公司:x.payer, 钉钉主体:x.corp,
        计提基数:money(x.basis), 比例:x.rate==null?'—':x.rate + '%', 提成金额:money(x.amount),
      })),(r,k) => k === '订单号' ? link(r[k],'订单',r[k]) : esc(r[k] ?? '—')) + (b.orders.some(x=>x.rate!=null) ? note('门店演示方案 · 销售提成 5%，服务提成 10%。') : '') +
      '<h3>本期退款冲回</h3>' + adjustmentTable(S.load().adjustments.filter((x) => x.target === b.id &&
        x.kind === '退款冲回' && x.stage === '已入账'));
    if (tab === '成本分摊') return note(needsRate(b) ? '补齐薪资标准后核对分摊合计。' : '应发 ' + yuan(b.total) + '　成本合计 ' + yuan(sum(b.costs,'total')) + '　差额 ' + yuan(b.diff)) +
      table('任职编号 钉钉主体 成本组织 固定工资 考勤津贴 奖扣及浮动 绩效提成 跨期调整 分摊合计',costs(b)) +
      note('固定工资按任职时长，津贴按实际服务时段，提成按成交或履约时的组织分摊。调整沿用原业务归属。');
    if (tab === '跨期调整') return note('只有处理月份与本单薪期相同、审核状态为已入账的记录才计入本单。三类调整均需审核。') +
      adjustmentTable(S.load().adjustments.filter((a) => a.origin === b.id || a.target === b.id));
    return table('时间 操作人 操作 说明',saved?.log || []);
  }
  // 一个订单可在不同薪期成交、履约，退款则按原结算单和业务行追溯。
  function orderTrace(b,order) {
    const db = S.load(), months = new Set([b.month,OA.worktime.saleDay.slice(0,7),OA.worktime.serviceDay.slice(0,7)]);
    for (const {snapshot} of Object.values(db.bills)) {
      if (snapshot?.person === b.person && snapshot.orders.some(x => x.order === order)) months.add(snapshot.month);
    }
    const rows = [...months].flatMap(month => {
      const bill = month === b.month ? b : S.current(month,b.person)?.b;
      return (bill?.orders || []).filter(x => x.order === order).map(x => ({
        _origin:bill.id, 发生时间:fmt(x.at), 项目:x.kind, 业务行号:x.id, 钉钉主体:x.corp,
        归属部门:x.store, 任职编号:x.period, 计提基数:money(x.basis), 比例:x.rate==null?'—':x.rate + '%', 提成金额:money(x.amount),
      }));
    }).sort((a,b) => a.发生时间.localeCompare(b.发生时间));
    const refunds = db.adjustments.filter(a => a.kind === '退款冲回' && rows.some(x => x._origin === a.origin && x.业务行号 === a.line));
    dialog('订单追溯','<h3>' + esc(order + '　' + b.name + ' · ' + b.number) + '</h3>' +
      table('发生时间 项目 业务行号 钉钉主体 归属部门 任职编号 计提基数 比例 提成金额',rows) +
      '<h3>退款冲回</h3>' + (refunds.length ? adjustmentTable(refunds) : note('暂无退款冲回记录')) +
      note('按成交和履约当时的任职分别归属。退款审核通过后，按原销售行冲回，已履约的服务提成保留。'),
      null,{ width:1120, init(f) {
        f.onclick = e => {
          const btn = e.target.closest('[data-settle="调整"]');
          if (btn) adjustment(btn.dataset.ref,true);
        };
      } });
  }
  function adjustmentTable(rows) {
    return table('调整单号 调整类型 凭证编号 原薪期 处理月份 归属部门 调整金额 审核状态 操作',rows.map(adjustRow),
      (r,k) => k === '操作' ? link('详情','调整',r._id) : esc(r[k]));
  }
  function detail(month, person, tab = '结算明细', readOnly = false) {
    dialog('月度结算详情','<div data-bill></div>',null,{ width:1120,init(f) {
      const main = $('[data-bill]',f), foot = $('.dfoot',f);
      let v;
      function render() {
        v = S.current(month,person);
        foot.querySelectorAll('[data-settle]').forEach((el) => el.remove());
        if (!v) { main.innerHTML = note('该员工在所选月份暂无结算记录。'); return; }
        const { b, changed, frozen, live } = v;
        main.innerHTML = '<div class="tools"><h3 class="push">' + esc(b.name + ' · ' + b.number + '　' + b.month) +
          '</h3>' + status(v.stage) + '<strong>应发合计 ' + wage(b,b.total,yuan) + '</strong></div>' +
          note('结算单号　' + b.id + (v.saved?.closed ? '　封账时间　' + fmt(v.saved.closed) : '')) +
          (changed && frozen ? note('封账后依据有更新，原单金额不变。' +
            (live.issues.length ? live.issues.join('，') : '最新试算与原单相差 ' + yuan(live.total - b.total) + '，请核对跨期调整记录。')) :
            live.issues.length ? note('暂不能核对　' + live.issues.join('，')) : changed ? note('结算依据有更新，请重新核对。') : '') +
          OA.tabBar(tabs,tab,'paytab') + content(v,tab);
        if (readOnly) return;
        const buttons = actions(v);
        foot.insertAdjacentHTML('beforeend',buttons.map((x) => link(x,x,'',x === buttons.at(-1) ? 'primary' : '')).join(''));
      }
      f.onclick = (e) => {
        const { settle:k, ref, paytab } = e.target.closest('button')?.dataset || {};
        if (paytab) { tab = paytab; render(); return; }
        if (!v || !k) return;
        if (k === '订单') return orderTrace(v.b,ref);
        if (k === '组织调整') return R.showBatch(ref);
        if (k === '考勤') return R.detail(R.daily(R.raw().filter((x) => x._staff === person)).find((d) => d.日期 === ref),{ readOnly:true });
        if (k === '调整') return adjustment(ref,readOnly);
        if (readOnly) return;
        if (k === '发起调整') return create(v);
        confirmBills([v],k);
      };
      T.watch(main,render);
      render();
    } });
  }

  function paymentState(saved){
    return saved?.receipt?'已发放':saved?.pending?.length?'发放中':saved?.transfers?.some(x=>x.amount>0)?'部分发放':'未发放';
  }
  function row(v) {
    const b = v.b;
    return { _id:b.id, _view:v, 薪期:b.month, 结算单号:b.id, 姓名:b.name, OA编号:b.number,
      任职段数:new Set(b.parts.map((s) => s.period)).size, 计薪分钟:b.minutes, 固定工资:wage(b,b.fixed), 考勤津贴:money(b.allowance),
      绩效提成:money(b.commission), 跨期调整:money(b.correction), 工资小计:wage(b,b.pay), 绩效小计:money(b.perf),
      奖扣及浮动:money(b.variable||0),个人扣款:money(b.deduct||0),实发合计:wage(b,b.net??b.total),应发合计:wage(b,b.total), 结算状态:v.stage, 组织迁移单号:b.batches,
      发放状态:paymentState(v.saved), 核对提示:v.changed && v.frozen ? '封账后有变化' : b.issues.join('，') };
  }
  const columns = '序号 姓名 OA编号 成本组织 钉钉主体 结算状态 任职段数 固定工资 考勤津贴 奖扣及浮动 绩效提成 跨期调整 应发合计 个人扣款 实发合计 发放状态 核对提示';
  function exportRows(c, split) {
    const data = c.selected.length ? c.selected : c.filtered;
    if (!data.length) return O.problem('没有可导出的结算数据');
    const cols = split ? '序号 薪期 OA编号 姓名 结算单号 任职编号 钉钉主体 成本组织 固定工资 考勤津贴 奖扣及浮动 绩效提成 跨期调整 分摊合计' :
      columns + ' 薪期 结算单号 组织迁移单号 工资小计 绩效小计';
    const records = split ? data.flatMap((r) => costs(r._view.b)) : data;
    if (!records.length) return O.problem('没有可导出的成本明细');
    OA.download((split ? '成本分摊-' : '月度结算-') + data[0].薪期,OA.split(cols),records);
    toast('已导出 ' + records.length + ' 条记录');
  }
  function list(tab, labels, switchTab, focus, state = {}) {
    const shared = { tabs:labels, switchTab, defaultTab:tab, ready,
      cell:(r,k) => k === '姓名' ? OA.action(r.姓名,'link','详情') : undefined };
    if (tab === '跨期调整') return OA.list(tab,{
      ...shared, all:() => S.load().adjustments.map(adjustRow),
      filters:'处理月份:month 审核状态:待审核|已入账|已驳回|已撤销 关键词:text:姓名、OA编号、凭证或调整单号',
      alias:{ 关键词:(r) => [r.姓名,r.OA编号,r.凭证编号,r.调整单号,r.原结算单].join(' ') },
      cols:'序号 姓名 OA编号 调整类型 凭证编号 原薪期 处理月份 调整金额 审核状态 调整单号',
      tools:'发起调整', hint:'<span class="note push">原结算单封账后，可在后续月份冲回或补发</span>',
      ops:(r) => r.审核状态 === '待审核' ? '详情 审核通过 驳回' : '详情',
      actions:{ 发起调整:chooseBill, 详情:(r) => adjustment(r._id), 审核通过:(r) => decide(r,'审核通过'), 驳回:(r) => decide(r,'驳回') },
    });
    const setMonth = (c,m) => { c.q = { 薪期:m }; c.reset(); toast('已显示 ' + m + ' 月度结算'); };
    const freeze = (r,c) => confirmBills((r ? [r] : c.selected).map((x) => x._view),'确认封账',c);
    const perf = focus === '绩效来源';
    const batch=!focus && O.batches().find(b=>b.id===OA.params.get('migration') && b.event);
    let initial = batch?{薪期:OA.params.get('month') || batch.at.slice(0,7),关键词:batch.id}:state.query;
    const cfg={
      ...shared, multi:!focus,
      cell:(r,k) => k === 'OA编号' ? OA.action(r[k],'link','查看档案') :
        k==='钉钉主体'?OA.salaryUI.companyCell(r):
        k==='成本组织'?'<span title="'+esc(r.成本组织)+'">'+esc([...new Set(r._view.b.costs.map(x=>x.path?.split(' / ').at(-1)))].join('、'))+'</span>':
        k === '关联订单' && r._orders.length === 1 ? OA.action(r.关联订单,'link','订单追溯') : shared.cell(r,k),
      filters:'薪期:month '+(focus?'部门:@部门 薪酬方案:text':'成本组织:@+部门 钉钉主体:@+主体 薪酬方案:@+薪酬方案')+
        ' 结算状态:待处理|待确认|待重核|待员工核对|待封账|已封账 关键词:text:姓名、OA编号、订单号或单号',
      alias:{ 部门:r=>r.成本组织,关键词:(r) => [r.姓名,r.OA编号,r.结算单号,r.组织迁移单号,r.关联订单].join(' ') },
      defaults:{薪期:state.floating||OA.params.get('month')||S.demoMonth,关键词:OA.params.get('keyword')||'',薪酬方案:OA.params.get('plan')||''},
      all() {
        if (initial) { this.q = initial; initial = null; }
        this.q.薪期 ||= S.demoMonth;
        state.query = this.q;
        const db = S.load();
        return S.calculate(this.q.薪期).map(v => {
          const orders = new Set(v.b.orders.map(x => x.order));
          for (const a of db.adjustments) {
            if (a.target !== v.b.id || a.kind !== '退款冲回' || !['待审核','已入账'].includes(a.stage)) continue;
            const source = db.bills[a.origin]?.snapshot?.orders.find(x => x.id === a.line);
            if (source) orders.add(source.order);
          }
          return { ...row(v),钉钉主体:OA.salaryUI.join(v.b.parts.map(x=>x.corp)),薪酬方案:OA.salaryUI.join(v.b.parts.map(x=>x.plan)),
            成本组织:OA.salaryUI.join(v.b.costs.map(x=>x.path)),_orders:[...orders], 关联订单:[...orders].join('、') || '—' };
        });
      },
      cols:focus ? '序号 姓名 OA编号 薪期 成本组织 结算状态 任职段数 ' +
        (perf ? '关联订单 绩效提成 绩效小计 工资小计' : '固定工资 考勤津贴 工资小计 绩效小计') + ' 应发合计 发放状态' : columns,
      tools:(focus ? '' : '重新计算 查看工资单 批量封账 ') + '调整示例月 本月 导出结算 导出成本分摊',
      plain:!!focus,
      hint:(c) => '<span class="note push">' + (focus ? '只读 · 核对和封账请到薪酬核算　' : '') + esc(c.q.薪期) + '　' + c.filtered.length + ' 人　' +
        (!perf && c.filtered.some(r => needsRate(r._view.b)) ? '补齐薪资标准后汇总应发金额' :
          (perf ? '绩效' : '应发') + '合计 ' + yuan(c.filtered.reduce((n,r) => n + r._view.b[perf ? 'perf' : 'total'],0))) + '</span>',
      ops:(r) => {
        const v = r._view;
        if (focus) return '详情';
        return '详情 ' + (v.frozen ? '发起调整' : v.stage === '待处理' ? '查看原因' : v.stage==='待封账'?'确认封账':v.stage==='待员工核对'?'工资核对':'查看工资单');
      },
      actions:{
        订单追溯:(r) => orderTrace(r._view.b,r.关联订单),
        查看档案:(r,c) => {
          const b = r._view.b;
          const ids = [...new Set(profileLines(b,perf).map(x => x.period).filter(Boolean))];
          const open = id => OA.openModule('people',() => OA.openProfile(b.person,perf ? '绩效' : '薪酬',c.render,'',id));
          if (ids.length < 2) return open(ids[0] || 'all');
          const periods = R.periods(T.byId(b.person)).filter(x => ids.includes(x.id));
          dialog('选择任职经历','<h3>' + esc(b.name + '　' + b.month) + '</h3>' +
            table('钉钉主体 任职编号 开始时间 结束时间 操作',periods.map(x => ({
              钉钉主体:x.钉钉主体, 任职编号:x.id, 开始时间:fmt(x.from), 结束时间:x.to ? fmt(x.to) : '至今',
            })),(r,k) => k === '操作' ? link(perf ? '查看绩效' : '查看薪酬','档案',r.任职编号) : esc(r[k])),
            null,{ width:860,init(f,d) {
              f.onclick = e => {
                const btn = e.target.closest('[data-settle="档案"]');
                if (btn) { d.close(); open(btn.dataset.ref); }
              };
            } });
        },
        详情:(r) => detail(r.薪期,r._view.b.person,focus,!!focus),
        查看原因:(r) => {
          const b = r._view.b;
          detail(b.month,b.person,b.work.some((w) => w.reason) ? '考勤依据' :
            b.issues.includes('存在待审核的跨期调整') ? '跨期调整' : '结算明细');
        },
        重新计算:(_,c)=>{c.reset();toast('已按名单和最新计薪依据重新计算未封账工资');},
        查看工资单:(r,c)=>OA.navigate('工资单',{month:c.q.薪期,keyword:r?.OA编号||''}),
        工资核对:r=>OA.navigate('工资核对',{month:r.薪期,keyword:r.OA编号}),
        确认封账:freeze, 发起调整:(r) => create(r._view),
        批量封账:freeze, 调整示例月:(_,c) => setMonth(c,S.demoMonth), 本月:(_,c) => setMonth(c,OA.month()),
        导出结算:(_,c) => exportRows(c,false), 导出成本分摊:(_,c) => exportRows(c,true),
      },
    };
    return OA.list('月度结算',focus?cfg:OA.salaryUI.salaryFilters(cfg));
  }

  function profileLines(b,perf) {
    return [...(perf ? b.orders : [...b.parts,...b.work.flatMap(x=>x.parts||[x]),...(b.extras||[])]),
      ...b.adjustments.filter(x => (x.kind === '退款冲回') === perf)];
  }
  function profile(person, tab, includes, full) {
    const perf = tab === '绩效', db = S.load();
    const amount = perf ? '应发绩效' : '应发工资';
    const months = new Set([S.demoMonth,OA.month(),OA.worktime.saleDay.slice(0,7)]);
    for (const entry of Object.values(db.bills)) if (entry.snapshot?.person === person) months.add(entry.snapshot.month);
    for (const a of db.adjustments) if (a.person === person && ['已入账','待审核'].includes(a.stage)) months.add(a.month);
    const rows = [];
    for (const month of [...months].sort().reverse()) {
      const v = S.current(month,person);
      if (!v) continue;
      const b = v.b;
      const lines = profileLines(b,perf).filter(x => full || includes(x.period));
      if (!lines.length && (!full || perf)) continue;
      rows.push({ 薪期:month, 结算单号:b.id, 结算状态:v.stage, [amount]:!perf && lines.some(x => x.rate === null) ? '待定薪' : money(sum(lines,'amount')), 任职编号:[...new Set(lines.map(x => x.period || '待核对'))] });
    }
    if (!rows.length) return '';
    return '<section class="profile-section"><div class="toolbar"><h3>月度核算</h3>' +
      '<span class="note">整月详情包含当月全部任职</span></div>' +
      table('薪期 结算单号 任职编号 结算状态 ' + amount + ' 操作',rows,
        (r,k) => k === '操作' ? button('详情','link','title="整月详情" data-do="月结:' + r.薪期 + '"') :
          k === '任职编号' ? r[k].map(esc).join('<br>') || '—' :
          k === '结算状态' ? status(r[k]) : esc(r[k])) + '</section>';
  }
  OA.settlementUI = { list, detail, profile };
})();
