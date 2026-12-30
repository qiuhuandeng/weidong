'use strict';
(() => {
  const {
    $,
    $$,
    toast,
    read,
    write,
    page,
    navigate,
    handlers,
    split,
    people,
    choices,
    date,
    month,
    button,
    action,
    tabBar,
    values,
    table,
    dialog,
    edit,
    confirm,
    download,
    register,
    fields,
    views,
    importRows,
    stats,
    seed,
    cycle,
    person,
    dataset,
  } = OA;
  const salaryParts = '基本工资 岗位薪资 社保补贴 加班费 其他薪资';
  const ins = '基本养老保险费 基本医疗保险费 失业保险费';
  const deductions = ins + ' 住房公积金';
  const extras = '子女教育 继续教育 大病医疗 住房贷款利息 住房租金 赡养老人 婴幼儿照护';
  const numFields = (cols) => split(cols).map((n) => n + ':number');
  const sum = (obj, cols) => split(cols).reduce((s, k) => s + Number(obj[k] || 0), 0);
  const parts = (i) => ({ 基本工资: 3200, 岗位薪资: 2100 + 100 * i, 社保补贴: 500, 加班费: 200, 其他薪资: 100 });
  const state = '状态:~启用|禁用';
  const common = { tools: '新增', ops: '修改', switches: '状态' };
  const originalPlans = split(choices.薪酬方案);
  const P=OA.policy,O=OA.org,rules=P.ruleRows;
  const packs=()=>dataset('计薪规则',rules()).all();
  const {salaryFilters,companyCell,join,showPeople}=OA.salaryUI;
  function planPeople(plans,day,draft){
    const db=O.snapshot(day===date()?O.now():day+'T23:59'),byId=new Map(),list=packs();
    let overridden=0;
    for(const p of O.staff(db)){
      if(!p._active) continue;
      const {plan,restricted}=P.salaryMatch(plans,list,p,day,db);
      if(draft && plan && plan._id!==draft._id && P.effective(draft,day) && P.score(draft._range,p,db)>=0) overridden++;
      if(!plan || restricted) continue;
      if(!byId.has(plan._id)) byId.set(plan._id,[]);
      byId.get(plan._id).push({...p,钉钉主体:O.shortName(db,p._workCo)});
    }
    return {byId,overridden};
  }
  function previewPlan(r,a,ruleId){
    const day=a.start>date()?a.start:date();
    const plans=P.plans(),draft={...r,_id:r?._id || 'draft',_range:a,_ruleId:ruleId,状态:'启用'};
    const {byId,overridden}=planPeople(r?._id?plans.map(x=>x._id===r._id?draft:x):[draft,...plans],day,draft);
    const rows=byId.get(draft._id) || [];
    const note=overridden?'另有 '+overridden+' 人优先适用其他方案':'';
    return {rows,note,open:()=>showPeople(rows,day)};
  }
  OA.salaryUI.previewPlan=previewPlan;
  const openRule = (r) => navigate('新增计薪规则', r ? { id: r._id } : null);
  register('计薪规则', () => ({
    ...common,
    cols: '序号 规则包名称 引用方案数 生效日期 失效日期 状态',ops:'编辑 复制 记录',
    rows: rules(),
    all(){
      const list=this.store.all(),plans=P.plans();
      return list.map(r=>({...r,_refs:plans.filter(x=>P.boundRule(x,list)?._id===r._id)}));
    },
    cell(r,k){
      if(k==='规则包名称') return OA.esc(r.名称);
      if(k==='引用方案数') return action(r._refs.length,'link','引用方案');
      if(k==='生效日期') return OA.esc(P.range(r).start);
      if(k==='失效日期') return OA.esc(P.range(r).end || '—');
    },
    actions: { 新增: openRule, 编辑:openRule,复制:r=>navigate('新增计薪规则',{copy:r._id}),
      引用方案:r=>dialog('引用方案',table('方案名称 适用范围 有效期 状态',r._refs,(x,k)=>P.cell(x,k)??OA.esc(x[k])),null,{width:860}),
      记录:r=>dialog('版本记录',table('版本 规则包名称 有效期 每分钟津贴 计薪项目',P.versionRows(r).map(({v,版本,有效期})=>({
        版本,规则包名称:v.名称,有效期,
        每分钟津贴:v.每分钟津贴??'0.10',计薪项目:join(Object.keys(v._rules || {})) || (v.满勤奖?'全勤奖':'—')
      }))),null,{width:860}),
    },
  }));
  function base(r, c) {
    edit(
      r ? '修改方案' : '新增方案',
      ['!方案名称', state, '#薪资标准结构', ...numFields(salaryParts)],
      r || {},
      (v) => c.save(r, { ...v, 合计: sum(v, salaryParts), 更新时间: date() }),
      {
        width: 860,
        after: '<div class="line">合计　<strong data-total></strong></div>',
        init(f) {
          const show = () => ($('[data-total]', f).textContent = sum(values(f), salaryParts).toFixed(2));
          show();
          f.oninput = show;
        },
      }
    );
  }
  const cityAllowance = (r, c) =>
    edit(
      r ? '修改方案' : '新增方案',
      '!方案名称 !补贴金额:number',
      r || {},
      (v) => c.save(r, { ...v, 状态: r?.状态 || '启用' }),
      { ok: '确认' }
    );
  handlers.基础包 = () =>
    views('基础包', {
      薪资基础包: () => ({
        ...common,
        cols: '序号 方案名称 ' + salaryParts + ' 更新时间 状态',
        groups: { 薪资标准结构: salaryParts },
        rows:OA.policy.packs(),
        actions: { 新增: base, 修改: base },
      }),
      城市补贴基础包: () => ({
        ...common,
        store: '城市补贴基础包',
        cols: '序号 方案名称 补贴金额 状态',
        rows:OA.policy.packs(true),
        actions: { 新增: cityAllowance, 修改: cityAllowance },
      }),
    });
  const insurance = (r) => ({ ...r, 合计: sum(r, ins + ' 其他 个人住房公积金 企业社保部分').toFixed(2) });
  function social(r, c) {
    choices.参保单位=OA.org.unitNames('参保');
    edit(
      r ? '修改方案' : '新增方案',
      ['!方案名称','!缴纳公司:参保单位','!参保地区', '#个人社保部分', ...numFields(ins + ' 其他 个人住房公积金 企业社保部分')],
      r || {},
      v=>{
        if(c.data.some(x=>x._id!==r?._id&&x.方案名称===v.方案名称))return OA.org.problem('参保方案名称已存在');
        if(r?.人数&&r.方案名称!==v.方案名称)return OA.org.problem('在用方案请保留名称，或新增另一套方案');
        return c.save(r,insurance(v));
      },
      { width: 860 }
    );
  }
  register('社保', () => salaryFilters({
    filters:'方案名称:text 缴纳公司:@+参保单位 参保地区:@+地区',
    tools: '新增',
    cols: '序号 方案名称 缴纳公司 参保地区 ' + ins + ' 其他 个人住房公积金 企业社保部分 合计 人数',
    groups: { 个人社保部分: ins + ' 其他' },
    ops: '修改 删除',
    rows: OA.policy.insuranceDefaults(),
    all(){
      const groups=new Map(),m=month();
      for(const p of OA.org.staff()){
        const s=OA.records.periods(p).find(x=>x.状态==='在职');
        if(!s)continue;
        const row=s.spell._insurance?.[s.id]||s.spell;
        if(!row.社保方案 || row.社保起始缴纳月?.slice(0,7)>m || row.社保停止缴纳月 && row.社保停止缴纳月.slice(0,7)<m)continue;
        if(!groups.has(row.社保方案))groups.set(row.社保方案,[]);
        groups.get(row.社保方案).push(p);
      }
      return this.store.all().map(x=>{
        const staff=groups.get(x.方案名称)||[];
        return {...insurance(x),人数:staff.length,_staff:staff};
      });
    },
    cell: (r, k) => (k === '人数' ? action(r[k], 'link', '人员明细') : undefined),
    actions: {
      新增: social,
      修改: social,
      删除:(r,c)=>r.人数?OA.org.problem('仍有员工使用此方案，请先调整参保信息'):confirm('删除方案','确认删除该参保方案吗？',()=>c.save(r,null)),
      人员明细: (r) => dialog('本月参保人员', table('OA编号 姓名 部门 岗位', r._staff), null, { width: 860 }),
    },
  }));
  const taxTypes = '工资薪金 劳务报酬 全年一次性奖金';
  const annual = (s) =>
    split(s)
      .map((k) => '全年' + k)
      .join(' ');
  const taxCalc = '全年应纳所得税额 税率 速算扣除数 全年应纳税额 全年已扣个税';
  const taxCols =
    '序号 姓名 OA编号 个税税期 算税类型 身份证 钉钉ID 部门 报税主体 本期收入 免税额 本期算税收入 减除费用 ' +
    deductions +
    ' ' +
    extras +
    ' 全年算税收入 全年减除费用 ' +
    annual(deductions) +
    ' ' +
    annual(extras) +
    ' ' +
    taxCalc +
    ' 本期个税差异 本期应扣个税';
  const rates = [
    ['不超过 36000 元', 3, 0],
    ['超过 36000 元至 144000 元', 10, 2520],
    ['超过 144000 元至 300000 元', 20, 16920],
    ['超过 300000 元至 420000 元', 25, 31920],
    ['超过 420000 元至 660000 元', 30, 52920],
    ['超过 660000 元至 960000 元', 35, 85920],
    ['超过 960000 元', 45, 181920],
  ];
  function tax(r, c) {
    const directory=OA.org.staff();
    const label=p=>p.姓名+' · '+p.OA编号;
    choices.报税员工=directory.map(label);
    const current=directory.find(p=>p.OA编号===r?.OA编号);
    const specs = [
      '#基础',
      '!成员姓名:报税员工',
      '!报税主体:报税主体列表',
      '#收入',
      '!个税税期:month',
      '!算税类型:' + taxTypes.replaceAll(' ', '|'),
      ...numFields('本期收入 免税额 本期算税收入'),
      '#本月专项扣除',
      ...numFields(deductions),
      '#本月专项附加扣除',
      ...numFields(extras),
      '#全年专项扣除',
      ...numFields(annual(deductions)),
      '#全年专项附加扣除',
      ...numFields(annual(extras)),
      '#个税计算',
      ...numFields(taxCalc),
      '#其他',
      ...numFields('减除费用 全年算税收入 全年减除费用 本期个税差异 本期应扣个税'),
    ];
    edit(
      r ? '修改个税' : '个税补录',
      specs,
      { 个税税期: month(), ...r, 成员姓名: current?label(current):'' },
      (v)=>{
        const p=directory.find(x=>label(x)===v.成员姓名);
        if(!p)return OA.org.problem('请选择员工');
        if(c.data.some(x=>x._id!==r?._id && x.OA编号===p.OA编号 && x.个税税期===v.个税税期 && x.算税类型===v.算税类型 && x.报税主体===v.报税主体))return OA.org.problem('该员工本期已有同一申报公司的同类记录，请编辑原记录');
        return c.save(r,{...v,OA编号:p.OA编号,姓名:p.姓名,部门:p.部门,钉钉ID:p.钉钉ID,身份证:p.身份证});
      },
      { width: 860, ok: '保存' }
    );
  }
  const subjects = () =>
    seed(2, (i) => ({
      公司名称: ['贝颜', '微动'][i],
      税号: 'TEST000' + (i + 1),
      所属区域: ['广州', '深圳'][i],
      报税人员: people.slice(i * 4, i * 4 + 4).join('、'),
    }));
  function editSubject(r, c) {
    edit(
      r ? '编辑报税主体' : '新增主体报税',
      '!企业名称 !税号 !所属地区 ' + (r ? '' : '!') + '个税网报密码:password:仅填演示值，不保存',
      { 企业名称: r?.公司名称, 税号: r?.税号, 所属地区: r?.所属区域 },
      (v) => c.save(r, { 公司名称: v.企业名称, 税号: v.税号, 所属区域: v.所属地区 }),
      {
        init(f) {
          f.elements.个税网报密码.autocomplete = 'new-password';
        },
      }
    );
  }
  const specialCols = split(extras).flatMap((k) => [k + '金额', k + '有效期起', k + '有效期止']);
  const year = date().slice(0, 4);
  function deductionRecord(v) {
    const p = person(Math.max(0, people.indexOf(v.姓名)));
    const total = split(extras).reduce((s, k) => s + Number(v[k + '金额'] || 0), 0);
    return { ...p, ...v, 身份证号: p.身份证, 合计: total };
  }
  function validDeduction(v) {
    if (!people.includes(v.姓名) || !/^\d{4}$/.test(v.年份)) {
      toast('请检查员工姓名与年份', true);
      return false;
    }
    for (const k of split(extras)) {
      const start = v[k + '有效期起'],
        end = v[k + '有效期止'],
        amount = Number(v[k + '金额'] || 0);
      if (
        !Number.isFinite(amount) ||
        amount < 0 ||
        (start && end && start > end) ||
        [start, end].some((t) => t && !/^\d{4}-(0[1-9]|1[0-2])$/.test(t))
      ) {
        toast('请检查' + k + '的金额和有效期', true);
        return false;
      }
    }
    return true;
  }
  function deduction(r, c) {
    const markup = split(extras)
      .map(
        (k) =>
          '<div class="line"><h3>' +
          k +
          '</h3><div class="form triple">' +
          fields(['!' + k + '金额:number', k + '有效期起:month', k + '有效期止:month'], { [k + '金额']: 0, ...r }) +
          '</div></div>'
      )
      .join('');
    dialog(
      r ? '编辑专项附加扣除' : '新增专项附加扣除',
      '<div class="form double">' + fields('!姓名:人员 !年份:number', r || { 年份: year }) + '</div>' + markup,
      (v) => validDeduction(v) && c.save(r, deductionRecord(v)),
      {
        width: 960,
        init(f) {
          $$('.triple .label', f).forEach(
            (x) => (x.textContent = x.textContent.replace(/^.*?(金额|有效期起|有效期止)：$/, '$1：'))
          );
        },
      }
    );
  }
  function importDeductions(_, c) {
    importRows('导入更新', c, {
      cols: ['姓名', '年份', ...specialCols],
      commit: (rows) => {
        if (!rows.every(validDeduction)) return false;
        const next = rows.map((v) => {
          const old = c.data.find((x) => x.姓名 === v.姓名 && x.年份 === v.年份);
          return { ...deductionRecord(v), _id: old?._id };
        });
        return c.update(next, (r) => r, '已更新专项附加扣除');
      },
    });
  }
  const taxRows=()=>OA.policy.taxSeeds().map(x=>({...Object.fromEntries(split(taxCols).map(k=>[k,0])),...x}));
  handlers.个税 = () =>
    views('个税', {
      个税计算: () => {
        choices.报税主体列表 = dataset('报税主体', subjects())
          .all()
          .map((x) => x.公司名称);
        choices.算税类型选项=split(taxTypes);
        return salaryFilters({
          filters: '个税税期:month 报税主体:@+报税主体列表 关键词:text:姓名或OA编号 身份证 部门:@+部门 算税类型:@+算税类型选项',
          alias:{关键词:r=>r.姓名+' '+r.OA编号},
          search: '查看',
          tools: '税率表 个税补录 批量导入',
          cols: taxCols,
          groups: {
            基础: '身份证 钉钉ID 部门 报税主体',
            收入: '本期收入 免税额 本期算税收入',
            本月专项扣除: deductions,
            本月专项附加扣除: extras,
            全年专项扣除: annual(deductions),
            全年专项附加扣除: annual(extras),
            个税计算: taxCalc,
          },
          ops: '编辑',
          rows: taxRows(),
          actions: {
            批量导入:(_,c)=>OA.importRows('导入个人所得税',c,{
              cols:split('OA编号 个税税期 算税类型 报税主体 本期应扣个税'),
              optionalCols:split(taxCols).filter(k=>!['序号','OA编号','个税税期','算税类型','报税主体','本期应扣个税'].includes(k)),
              commit:rows=>{
                const key=x=>JSON.stringify([x.OA编号,x.个税税期,x.算税类型,x.报税主体]);
                const known=new Set(c.data.map(key)),staff=OA.org.staff();
                for(const r of rows){
                  const p=staff.find(x=>x.OA编号===r.OA编号);
                  if(!p||!/^\d{4}-(0[1-9]|1[0-2])$/.test(r.个税税期)||!split(taxTypes).includes(r.算税类型)||
                    !r.报税主体||!/^\d+(\.\d{1,2})?$/.test(r.本期应扣个税))return OA.org.problem('请检查OA编号、税期、类型、报税主体及应扣金额');
                  if(known.has(key(r)))return OA.org.problem(r.OA编号+' 本期已有同一申报公司的同类记录');
                  known.add(key(r));Object.assign(r,{姓名:p.姓名,部门:p.部门,钉钉ID:p.钉钉ID,身份证:p.身份证});
                }
                return c.update(rows,r=>r,'已导入 '+rows.length+' 条个税记录');
              }
            }),
            个税补录: tax,
            编辑: tax,
            税率表: () =>
              dialog(
                '税率表',
                table(
                  '税率等级 年度综合所得 税率 速算扣除数',
                  rates.map(([range, rate, quick], i) => ({
                    税率等级: i + 1,
                    年度综合所得: range,
                    税率: rate + '%',
                    速算扣除数: quick,
                  }))
                ),
                null,
                { width: 860 }
              ),
          },
        });
      },
      专项附加扣除: () => salaryFilters({
        store: '专项附加扣除',
        filters: '姓名 部门:@+部门 状态:@+员工状态 年份',
        search: '查看',
        tools: '新增 导入更新',
        ops: '编辑',
        cols: ['序号', '姓名', '部门', '身份证号', '状态', '年份', ...specialCols, '合计'],
        groups: Object.fromEntries(split(extras).map((k) => [k, specialCols.filter((n) => n.startsWith(k))])),
        label: (k) => (specialCols.includes(k) ? k.match(/金额$|有效期起$|有效期止$/)[0] : k),
        rows: seed(6, (i) =>
          deductionRecord({
            姓名: people[i],
            年份: year,
            子女教育金额: 1000,
            子女教育有效期起: year + '-01',
            子女教育有效期止: year + '-12',
          })
        ),
        actions: { 新增: deduction, 编辑: deduction, 导入更新: importDeductions },
      }),
      报税主体: () => ({
        store: '报税主体',
        filters:'公司名称:text',
        rows: subjects(),
        tools: '新增报税主体 刷新',
        cols: '序号 公司名称 税号 所属区域 报税人员',
        ops: '编辑 设置报税人员 删除',
        actions: {
          新增报税主体: editSubject,
          编辑: editSubject,
          设置报税人员: (r, c) => edit('设置报税人员', '公司名称:view 报税人员:@范围', r, (v) => c.save(r, v)),
        },
      }),
    });
  const payroll = (i) => {
    const p = person(i),
      amount = 6100 + i * 100,
      bonus = 600 + i * 30;
    return {
      ...p,
      ...parts(i),
      薪酬方案: cycle(originalPlans, i),
      职级: 'P' + ((i % 4) + 1),
      薪资标准依据: '岗位标准',
      薪资标准: amount,
      薪资总计: amount,
      发薪时间: month(-1),
      发薪月: month(-1),
      应出勤: 22,
      实际出勤: 22 - (i % 3),
      计薪天数: 22 - (i % 3),
      计算完成: i === 11 ? '否' : '是',
      计算状态: '已完成',
      最近计算人员: people[0],
      最近计算时间: date(-2),
      最近计算完成时间: date(-2),
      允许发放: i % 5 ? '是' : '否',
      发薪资料: '完整',
      离职风险: '无',
      是否已发: i % 3 ? '否' : '是',
      发放状态: i % 3 ? '未发放' : '已发放',
      是否反馈: i % 6 ? '否' : '是',
      是否相差: i % 3 ? '是' : '否',
      核对状态: cycle('已核对 待核对 未发送 未查看', i),
      反馈内容: i % 6 ? '' : '请核对考勤',
      发放金额: i % 3 ? 0 : amount - 680,
      已发金额: i % 3 ? 0 : amount - 680,
      相差: i % 3 ? amount - 680 : 0,
      实发工资: amount - 680,
      工资: amount - 680,
      应付: amount - 680,
      应发: amount - 680,
      应税工资: amount,
      社保扣款: 360,
      公积金扣款: 300,
      个税扣款: 20,
      身份证号: p.身份证,
      身份证号码: p.身份证,
      银行支行: '招商银行广州分行',
      银行行号: '****2080',
      最近核对人员: people[1],
      最近核对完成时间: date(-1),
      确认绩效: i % 3 ? '否' : '是',
      底薪核对状态: i % 2 ? '未核对' : '已核对',
      绩效异常: i % 5 ? '否' : '是',
      是否发放: i % 3 ? '否' : '是',
      底薪: amount,
      实底薪: amount,
      实发底薪: amount - 680,
      薪酬总计: amount + bonus,
      绩效: bonus,
      绩效差异: 0,
      应税绩效: bonus,
      应发绩效: bonus,
      其他: 0,
      其它: 0,
      考勤天数: 22 - (i % 3),
      旷工天数: i % 4,
      在职状态: '在职',
      D应发: amount - 680,
      G应发: 0,
      G已发: 0,
      S应发: 0,
      S已发: 0,
      W应发: 0,
      W已发: 0,
    };
  };
  const planRows = OA.policy.planRows;
  function profileFields(i, stored, required) {
    const source = { ...OA.org.baseStaff(i), ...stored };
    source.有效合同状态 = OA.org.contractSummary(source).有效合同状态;
    const map = { 手机: '手机号', 所属部门: '部门', 银行卡: '银行卡号', 银行支行: '开户支行', 入职日期: '入职时间' };
    const missing = Object.entries(required)
      .filter(([key, value]) => value === '是' && (!source[map[key] || key] || source[map[key] || key] === '未上传'))
      .map(([key]) => key);
    return {
      发薪资料: missing.length ? '缺少' + missing.join('、') : '完整',
      姓名: source.姓名,
      手机: source.手机号,
      部门: source.部门,
      职位: source.岗位,
      岗位: source.岗位,
      状态: source.状态,
      员工状态: source.状态,
      身份证号: source.身份证,
      手机号: source.手机号,
      入职时间: source.入职时间,
      离职时间: source.离职时间,
      转正时间: source.转正时间,
      银行卡号: source.银行卡号,
      银行行号: source.银行行号,
      银行支行: source.开户支行,
      _staff: String(i + 1),
    };
  }
  const payrollRows = () => {
    const plans=OA.policy.plans(), db=OA.org.snapshot(), directory=OA.org.staff(db);
    choices.薪酬方案 = [...new Set([...originalPlans, ...plans.map((p) => p.方案名称)])];
    const staff = read('rows.员工档案', {}),
      required = read('required', { 姓名: '是', 手机号: '是', 银行卡号: '是', 身份证: '是' });
    return directory.map((person,index)=>{
      const i=Number.isInteger(+person._id)?+person._id-1:index;
      const r=payroll(i),profile=staff[person._id] || {};
      Object.assign(r,profileFields(i,profile,required),{_id:person._id.startsWith('n')?'staff-'+person._id:person._id,
        _staff:person._id,OA编号:person.OA编号,姓名:person.姓名,岗位:person.岗位,职位:person.岗位,部门:person.部门,
        钉钉ID:person.钉钉ID,钉钉id:person.钉钉ID,状态:person.状态,职级:person.岗位级别 || '不分级'});
      const plan=OA.policy.best(plans,person,date(),db);
      r.薪酬方案 = plan?.方案名称 || '';
      const now=OA.org.now();
      const salary=OA.org.salaryVersions({...r,...profile}).find(x=>x.from<=now && (!x.to || x.to>now))?.record;
      if (salary) {
        for (const k of split(salaryParts + ' 城市补贴 保密费')) r[k] = Number(salary[k] || 0);
        r.薪资标准 = r.薪资总计 = Number(salary.薪资合计);
        r.薪资标准依据 = salary.薪资类型;
        r.应税工资 = r.底薪 = r.实底薪 = r.薪资总计;
        const net = r.薪资总计 - sum(r, '社保扣款 公积金扣款 个税扣款');
        r.实发工资 = r.工资 = r.应付 = r.应发 = r.实发底薪 = r.D应发 = net;
        r.薪酬总计 = r.底薪 + r.绩效;
        r.相差 = net - r.已发金额;
        r.是否相差 = r.相差 ? '是' : '否';
      }
      return r;
    });
  };
  function recalc(r, c) {
    confirm('重新计算', '按本地薪资标准重新计算 ' + r.姓名 + ' 的工资吗？', () =>
      c.save(
        r,
        {
          _staff: r._staff,
          发薪时间: r.发薪时间,
          基本工资: r.基本工资,
          最近计算时间: date(),
          计算完成: '是',
          实发工资: +r.薪资总计 - sum(r, '社保扣款 公积金扣款 个税扣款') + Number(r.其他 || 0),
        },
        '已重新计算'
      )
    );
  }
  const itemNames = split(
    '金额 基本工资 加班工资比例 其他加班 岗位薪资 社保补贴 特定加班费 应出勤天数 实际出勤天数 加班核算工资天数 年假天数 病假天数 加班调休 计薪天数 平均日薪 时薪 加班核算工资 其他 满勤 工龄工资 病假工资 婚假工资 丧假工资 其他补贴 应付工资 事假扣款 迟到扣款 早退扣款 漏打卡扣款 周末请假额外扣款 旷工扣款 病假扣款 婚假扣款 丧假扣款 考勤异常扣款合计 应税工资 代扣个人 其他代扣代缴 实发工资'
  );
  const itemRows = () =>
    itemNames.map((name, i) => {
      const source =
        i === 0
          ? '系统：员工档案 - 薪资信息表'
          : /^(基本工资|其他|其他补贴|其他代扣代缴)$/.test(name)
            ? '手动导入'
            : /天数|调休/.test(name)
              ? '每日考勤汇总'
              : '自定义公式';
      const rule =
        {
          金额: '取自员工档案 - 薪资标准',
          加班工资比例: '基本工资 / 174 × 2 × 7.5 × 本月应上礼拜六天数',
          实发工资: '应税工资 - 代扣个人 - 其他代扣代缴',
        }[name] || (source === '自定义公式' ? '按计薪规则核算' : source);
      return {
        薪酬核算项目: name,
        规则: rule,
        数据来源: source,
        备注: i === 0 ? '市场部员工薪资标准已包含满勤' : i === 2 ? '本月应上礼拜六天数根据排班信息表统计获得' : '',
      };
    });
  handlers.薪酬方案 = () =>
    views(
      '薪酬方案',
      {
        算薪员工: () => salaryFilters({
          tools: '刷新',
          filters:'关键词:text:姓名或OA编号 部门:@+部门 钉钉主体:@+主体 岗位:@+岗位 薪酬方案:@+薪酬方案 员工状态:@+员工状态',
          alias:{关键词:r=>r.姓名+' '+r.OA编号,员工状态:'状态'},
          cols: '序号 姓名 手机 状态 主体 部门 职位 入职时间 转正时间 离职时间 薪资标准 薪酬方案',
          cell(r,k){
            if(k==='主体') return r.主体 ? '<span class="org-tag" data-brand="'+OA.esc(r._workCo)+'" title="'+
              OA.esc(r.钉钉主体)+'">'+OA.esc(r.主体)+'</span>' : '';
            if(k==='状态') return OA.esc(r.状态);
            if(['入职时间','转正时间','离职时间'].includes(k)) return OA.esc((r[k] || '').slice(0,10));
            if(k==='薪酬方案') return OA.esc(r[k]);
          },
          ops:'重新计算',
          ready(){
            for(const btn of $$('.row-actions [data-act="重新计算"]',page)) btn.className='btn primary';
          },
          all:()=>{
            const db=O.snapshot(),plans=P.plans(),rules=packs(),now=O.now();
            return O.staff(db).map(p=>{
              const periods=OA.records.periods(p),s=OA.records.at(periods,now);
              const band=s&&OA.records.at(OA.records.salaryBands(p,periods,s),now);
              const {plan,restricted}=P.salaryMatch(plans,rules,p,db.day,db);
              return {...p,手机:String(p.手机号 || '').replace(/^(\d{3})\d{4}(\d{4})$/,'$1****$2'),
                职位:p.岗位,_paths:p.组织路径,钉钉主体:p._active?p.在岗主体:'',
                主体:p._active && p._workCo?O.shortName(db,p._workCo):'',
                薪资标准:band?.rate??0,薪酬方案:p._active && !restricted?plan?.方案名称 || '':''};
            });
          },
          actions:{
            重新计算(r,c){
              c.render();
              OA.settlementUI.detail(month(),r._id,'结算明细',true);
            }
          },
        }),
        薪酬方案: () => ({
          store: '薪酬方案配置',
          rows: planRows(),
          tools: '新增 刷新',
          cols: '序号 方案名称 计薪规则包 适用范围 适用人数 有效期 状态',all:P.plans,
          cell(r,k,c){
            if(c.source!==c.data){
              c.source=c.data;
              c.people=planPeople(c.data,date()).byId;
              c.packs=packs();
            }
            if(k==='计薪规则包') return OA.esc(P.boundRule(r,c.packs)?.名称 || r.考勤计薪规则 || '—');
            if(k==='适用人数') return action((c.people.get(r._id)?.length || 0)+' 人','link','适用人员');
            return P.cell(r,k);
          },
          ops: '工资核算 修改 版本记录 导出',
          switches: '状态',
          actions: {
            版本记录:OA.policy.history,新增: OA.editSalaryPlan,
            修改: OA.editSalaryPlan,
            适用人员:(r,c)=>showPeople(c.people.get(r._id)||[],date()),
            切换:(r,c)=>{
              const next=r.状态==='启用'?'禁用':'启用';
              if(next==='启用' && !P.effective(P.boundRule(r,c.packs),[P.range(r).start,date()].sort().at(-1)))
                return O.problem('请先选择有效且已启用的计薪规则包');
              confirm(next,'确定'+next+'该薪酬方案吗？',()=>c.save(r,{状态:next}));
            },
            工资核算:r=>navigate('薪酬核算',{plan:r.方案名称,month:month()}),
            导出:(r,c)=>{
              const ids=new Set((c.people.get(r._id)||[]).map(p=>p._id));
              download(r.方案名称,split('OA编号 姓名 部门 薪酬方案 薪资标准'),payrollRows().filter(x=>ids.has(x._staff)));
            },
          },
        }),
        薪酬项目: () => ({
          store: '薪酬项目',
          cols: '序号 薪酬核算项目 规则 数据来源 备注',
          tools: '刷新',
          rows: itemRows(),
        }),
      },
      OA.params?.get('tab') || '薪酬方案'
    );
  handlers.薪酬核算 = () => {
    let period = month(-1),
      tab = '月度结算';
    const tabs = '月度结算 浮动数据 跨期调整 薪资试算 试算浮动数据', state = {};
    const switchTab = (n) => { tab = n; render(); };
    const render = () => {
      page.onclick = page.onchange = page.onsubmit = null;
      if(tab==='浮动数据')return OA.payFlow.floating(tabs,switchTab,state);
      if (tab === '月度结算' || tab === '跨期调整') return OA.settlementUI.list(tab,tabs,switchTab,undefined,state);
      const generated = read('calculated.' + period, false);
      const rows = dataset('工资记录', payrollRows())
        .all()
        .filter((r) => r.发薪时间 === period);
      if (tab === '试算浮动数据') {
        return OA.list('浮动数据', salaryFilters({
          store: '工资记录',
          rows: payrollRows(),
          tabs,
          hint:'<span class="note push">试算数据独立保存，不计入月度结算</span>',
          defaultTab: tab,
          switchTab: (n) => {
            tab = n;
            render();
          },
          top:
            '<section class="panel padded hstack">发薪月份：<input type="month" aria-label="发薪月份" value="' +
            period +
            '">　算薪人数：<b>' +
            rows.length +
            '</b></section>',
          filters: '部门:@+部门 薪酬方案:@+薪酬方案 关键字',
          search: '查看',
          filter: (r) => r.发薪时间 === period,
          cols: '序号 姓名 手机 状态 职位 入职时间 转正时间 离职时间 薪酬方案 其他 备注',
          tools: '导入浮动数据',
          ready() {
            $('input[type=month]', page).onchange = (e) => {
              period = e.target.value || month(-1);
              render();
            };
          },
          actions: {
            导入浮动数据: (_, c) =>
              importRows('导入浮动数据', c, {
                cols: ['姓名', '其他', '备注'],
                commit: (items) => {
                  const matches = items.map((v) => rows.find((x) => x.姓名 === v.姓名));
                  if (
                    matches.some((x) => !x) ||
                    items.some((v) => !Number.isFinite(Number(v.其他))) ||
                    new Set(matches).size !== items.length
                  ) {
                    toast('请核对当月算薪员工、重复姓名和浮动金额', true);
                    return false;
                  }
                  return c.update(
                    matches,
                    (r) => {
                      const v = items[matches.indexOf(r)];
                      return { 其他: Number(v.其他), 备注: v.备注, 计算完成: '否' };
                    },
                    '已导入浮动数据'
                  );
                },
              }),
          },
        }));
      }
      page.onclick = page.onsubmit = page.onchange = null;
      page.innerHTML =
        '<section class="panel padded hstack">发薪月份：<input type="month" aria-label="发薪月份" value="' +
        period +
        '">　算薪人数：<b>' +
        (generated ? rows.length : 0) +
        '</b></section><section class="panel">' +
        tabBar(tabs, tab) +
        '<div class="padded"><p class="note">试算数据独立保存，不计入月度结算。</p>' +
        (generated
          ? '<div class="tools">' +
            button('重新计算', 'primary', 'data-generate') +
            button('查看试算单', '', 'data-sheet') +
            button('导出数据', '', 'data-export') +
            '</div>' +
            table('姓名 部门 薪资标准 薪资总计 应税工资 实发工资 计算完成', rows)
          : '<div class="blank"><h3>您还没生成 ' +
            period +
            ' 的算薪人员数据</h3><p class="note">点击生成按钮，准备本月算薪人员数据</p>' +
            button('立即生成', 'primary', 'data-generate') +
            '</div>') +
        '</div></section>';
      $('input', page).onchange = (e) => {
        period = e.target.value || month(-1);
        render();
      };
      $$('[data-tab]', page).forEach(
        (b) =>
          (b.onclick = () => {
            tab = b.dataset.tab;
            render();
          })
      );
      $('[data-generate]', page).onclick = () =>
        confirm('薪酬核算', '生成 ' + period + ' 的本地算薪人员数据吗？', () => {
          if (!rows.length) {
            const next = payrollRows().map((r) => ({
              ...r,
              _id: 'n' + period + '-' + r._id,
              计算完成: '是',
              最近计算时间: date(),
              // 新薪期的试算不能沿用样例上月的发放结果。
              发放状态: '未发放', 是否已发: '否', 已发金额: 0, 发放金额: 0,
              相差: r.实发工资, 是否相差: Number(r.实发工资) ? '是' : '否',
              发薪时间: period,
              发薪月: period,
            }));
            if (!dataset('工资记录', []).change(next, (x) => x)) return false;
          }
          if (
            rows.length &&
            !dataset('工资记录', []).change(rows, (r) => ({
              _staff: r._staff,
              发薪时间: period,
              基本工资: r.基本工资,
              计算完成: '是',
              最近计算时间: date(),
              实发工资: +r.薪资总计 - sum(r, '社保扣款 公积金扣款 个税扣款') + Number(r.其他 || 0),
            }))
          )
            return false;
          if (!write('calculated.' + period, true)) return false;
          render();
        });
      if (generated) {
        $('[data-sheet]', page).onclick = () => {
          dialog(
            period + ' 试算工资单',
            table('姓名 部门 薪资标准 薪资总计 社保扣款 公积金扣款 个税扣款 实发工资', rows),
            null,
            { width: 1120 }
          );
        };
        $('[data-export]', page).onclick = () =>
          download('核算-' + period, split('姓名 部门 薪资标准 薪资总计 应税工资 实发工资'), rows);
      }
    };
    render();
  };
  function batchConfirm(r, c, b) {
    const selected = r ? [r] : c.selected;
    if (!selected.length) return toast('请先勾选员工', true);
    const type = b.dataset.act.replace('批量', '');
    const bills=OA.settlement.load().bills;
    if(selected.some(x=>bills['JS-'+month(x._month==='上月'?-1:0).replace('-','')+'-'+x.OA编号]?.closed))return OA.org.problem('已封账人员请通过跨期调整处理');
    confirm(type + '算薪员工', '确定' + type + '所选的 ' + selected.length + ' 名员工吗？', () =>
      c.update(selected, {
        _revision:OA.org.id(),
        _type: type === '移除' ? '移除员工' : '算薪员工',
        [type + '时间']: date(),
        操作人: people[0],
      })
    );
  }
  const employeeTabs = { 新增员工: '待确认', 算薪员工: '已确认', 移除员工: '已移除', 离职员工: '已移除' };
  const employeeMetric = { 待确认: '新增员工', 已确认: '算薪员工', 已移除: '移除员工' };
  register('算薪员工', () => salaryFilters({
    top: (c) =>
      '<section class="panel">' +
      ['上月', '本月']
        .map(
          (m) =>
            '<div class="period"><b>' +
            m +
            '</b>' +
            stats(
              Object.fromEntries(
                Object.keys(employeeTabs).map((t) => [t, c.data.filter((r) => r._month === m && r._type === t).length])
              ),
              c.metric.startsWith(m) ? c.metric.slice(2) : ''
            ).replaceAll('data-metric="', 'data-metric="' + m) +
            '</div>'
        )
        .join('') +
      '</section>',
    tabs: '待确认 已确认 已移除',
    defaultTab:'已确认',metric:'本月算薪员工',
    selectTab(c, tab) {
      c.metric = c.metric.slice(0, 2) + employeeMetric[tab];
    },
    selectMetric(c, m) {
      c.tab = employeeTabs[m.slice(2)];
      c.q = {};
    },
    filters: (c) =>
      (c.tab === '待确认' ? '' : c.tab === '已确认' ? '确认时间:range ' : '移除时间:range ') +
      '入职时间:range 离职时间:range 考勤统计时间:range 部门:@+部门 钉钉主体:@+主体 岗位:@+岗位 在职状态:@+在职状态 关键字 考勤天数:number 旷工天数:number',
    alias:{在职状态:'状态',关键字:r=>[r.姓名,r.OA编号,r.手机,r.部门,r.岗位].join(' ')},
    cell:(r,k)=>k==='钉钉主体'?companyCell(r):undefined,
    search: '查看',
    tools: c => (c.tab==='待确认'?'批量确认 批量移除':c.tab==='已移除'?'批量恢复':'批量移除')+' 进入核算',
    multi: true,
    filter: (r, c) => r._month + r._type === c.metric,
    cols: (c) =>
      '序号 OA编号 姓名 手机 状态 部门 钉钉主体 职位 任职段数 ' +
      (c.tab === '待确认' ? '薪资标准 ' : '') +
      '入职时间 离职时间 考勤天数 旷工天数' +
      (c.tab === '待确认' ? '' : c.tab === '已确认' ? ' 确认时间 操作人' : ' 移除时间 操作人'),
    ops: (r) => (r._type === '新增员工' ? '确认 移除' : r._type === '算薪员工' ? '移除' : '恢复'),
    rows:(()=>{
      const daily=OA.records.daily();
      return ['本月','上月'].flatMap((label,j)=>{
      const m=month(-j),from=m+'-01T00:00',until=OA.settlement.nextMonth(m)+'-01T00:00';
      return OA.org.staff().flatMap(p=>{
        const records=OA.records.periods(p).filter(x=>x.from<until && (!x.to || x.to>from));
        if(!records.length) return [];
        records.sort((a,b)=>a.from.localeCompare(b.from));
        const last=records.at(-1), amount=OA.records.salaryBands(p,OA.records.periods(p),last).at(-1)?.rate;
        const id=OA.wageInputs.payrollKey(m,p._id);
        const work=daily.filter(r=>r._staff===p._id && r.月份===m);
        const jobs=records.flatMap(x=>x.jobs.filter((j,i,list)=>j.生效时间.replace(' ','T')<until &&
          (!list[i+1] || list[i+1].生效时间.replace(' ','T')>from)));
        return [{_id:id,_month:label,_type:OA.wageInputs.eligibility(p,m,records,{}),
          姓名:p.姓名,OA编号:p.OA编号,状态:p.状态,手机:p.手机号,部门:[...new Set(jobs.map(j=>j.部门))].join('、'),
          钉钉主体:join(records.map(x=>x.钉钉主体)),岗位:join(jobs.map(x=>x.岗位)),_paths:join(jobs.map(x=>x.组织路径)),
          考勤天数:work.filter(r=>r['工作时长(分钟)']>0).length,旷工天数:work.reduce((s,r)=>s+r['旷工(天)'],0),
          任职段数:records.length,职位:jobs.at(-1)?.岗位 || last.岗位,薪资标准:amount ?? '待定薪',入职时间:p.入职时间,离职时间:p.离职时间}];
      });
      });
    })(),
    actions: {
      进入核算:(_,c)=>navigate('薪酬核算',{month:month(c.metric.startsWith('上月')?-1:0)}),
      恢复: batchConfirm,
      批量恢复: batchConfirm,
      确认: batchConfirm,
      移除: batchConfirm,
      批量确认: batchConfirm,
      批量移除: batchConfirm,
    },
  }));
  function approval(r, c) {
    let selected = (r ? [r] : c.selected).filter(x=>x.确认状态==='待确认');
    if (!selected.length) return toast('请先勾选审批记录', true);
    edit(
      '确认薪资异动',
      '!确认理由:area',
      {},
      (v) => c.update(selected, { ...v, 确认人: people[0], 确认状态: '已通过' }),
      { after: table('名字 异动月份 异动金额 异动理由', selected), width: 860 }
    );
  }
  function ruleEdit(r,c){
    edit(r?'编辑审批规则':'新增审批规则','!规则名称 !审批人:@人员',r || {},(v,f)=>{
      const data=OA.policy.patch(f,r,{...v,状态:r?.状态 || '启用'});
      return data && c.save(r,data);
    },{width:860,init:f=>OA.policy.mount(f,r)});
  }
  handlers.薪资异动审批=()=>views('薪资异动审批',{
    审批规则:()=>({store:'异动审批规则',rows:OA.policy.approvalDefaults(),tools:'新增规则',
      cols:'规则名称 适用范围 审批人 有效期 状态',cell:OA.policy.cell,switches:'状态',ops:'编辑 版本记录',
      actions:{新增规则:ruleEdit,编辑:ruleEdit,版本记录:OA.policy.history}}),
    异动记录:()=>({
    store:'薪资异动审批',
    filters:'关键词:text:姓名、OA编号 异动月份:month 部门:@部门 岗位 异动类型:主动调薪|岗位变更|薪资级别变更|部门调动|薪酬方案调整|历史薪资更正',alias:{关键词:r=>[r.名字,r.OA编号].join(' '),岗位:'职位'},
    search: '查询',
    states: '待确认 已通过 全部',
    stateKey: '确认状态',
    tools: '批量确认',
    multi: true,
    cols:'名字 OA编号 部门 职位 任职编号 异动类型 生效日期 异动前月薪 异动后月薪 异动金额 异动理由 审批人 确认状态 确认人 确认理由',
    label:k=>k==='名字'?'姓名':k,
    rows: seed(13, (i) => ({
      ...person(i),
      OA编号:'P'+(1001+i),异动类型:'岗位变更',生效日期:month()+'-01',审批人:people[0],
      异动前月薪:6100+i*100,异动后月薪:6600+i*100,
      上月月份: month(-1),
      '上月底薪(上月薪资合计)': 6100 + i * 100,
      异动月份: month(),
      '异动月底薪(本月薪资合计)': 6600 + i * 100,
      异动金额: 500,
      异动理由: '岗位调整',
      确认状态: i % 3 ? '待确认' : '已通过',
      确认人: i % 3 ? '' : people[0],
      确认理由: i % 3 ? '' : '已核实',
    })),
    ops: (r) => (r.确认状态 === '待确认' ? '确认' : '查看'),
    actions:{确认:approval,批量确认:approval},
    }),
  },'异动记录');
  Object.assign(OA, { payrollRows, payroll, recalc, rules, itemRows, taxRows });
})();
