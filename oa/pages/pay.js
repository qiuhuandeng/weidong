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
  const rules=OA.policy.ruleRows;
  const openRule = (r) => navigate('新增计薪规则', r ? { id: r._id } : null);
  register('计薪规则', () => ({
    ...common,
    cols: '序号 名称 适用范围 有效期 状态',cell:OA.policy.cell,ops:'修改 版本记录',
    rows: rules(),
    actions: { 新增: openRule, 修改: openRule,版本记录:OA.policy.history },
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
        rows: seed(3, (i) => ({ 方案名称: cycle(choices.薪酬方案, i), ...parts(i), 更新时间: date(-i), 状态: '启用' })),
        actions: { 新增: base, 修改: base },
      }),
      城市补贴基础包: () => ({
        ...common,
        store: '城市补贴基础包',
        cols: '序号 方案名称 补贴金额 状态',
        rows: seed(3, (i) => ({ 方案名称: cycle('广州 深圳 杭州', i), 补贴金额: 200 + 100 * i, 状态: '启用' })),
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
      (v) => c.save(r, insurance({ ...v, 人数: r?.人数 || 0 })),
      { width: 860 }
    );
  }
  register('社保', () => ({
    tools: '新增',
    cols: '序号 方案名称 缴纳公司 参保地区 ' + ins + ' 其他 个人住房公积金 企业社保部分 合计 人数',
    groups: { 个人社保部分: ins + ' 其他' },
    ops: '修改 删除',
    rows: seed(4, (i) =>
      insurance({
        ...OA.policy.insuranceDefaults()[i],
        基本养老保险费: 360 + i * 10,
        基本医疗保险费: 120,
        失业保险费: 15,
        其他: 0,
        个人住房公积金: 300,
        企业社保部分: 1280,
        人数: 4 + i,
      })
    ),
    cell: (r, k) => (k === '人数' ? action(r[k], 'link', '人员明细') : undefined),
    actions: {
      新增: social,
      修改: social,
      人员明细: (r) => dialog('人员明细', table('姓名 部门 岗位', seed(r.人数, person)), null, { width: 860 }),
    },
  }));
  const taxTypes = '工资薪金 劳务报酬 全年一次性奖金';
  const annual = (s) =>
    split(s)
      .map((k) => '全年' + k)
      .join(' ');
  const taxCalc = '全年应纳所得税额 税率 速算扣除数 全年应纳税额 全年已扣个税';
  const taxCols =
    '序号 姓名 个税税期 算税类型 身份证 钉钉ID 部门 报税主体 本期收入 免税额 本期算税收入 减除费用 ' +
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
    const specs = [
      '#基础',
      '!成员姓名:@人员',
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
      { 个税税期: month(), ...r, 成员姓名: r?.姓名 },
      (v) => c.save(r, { ...person(Math.max(people.indexOf(v.成员姓名), 0)), ...v, 姓名: v.成员姓名 }),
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
  const taxRows = () =>
    seed(12, (i) => ({
      ...Object.fromEntries(split(taxCols).map((k) => [k, 0])),
      ...person(i),
      报税主体: '贝颜',
      个税税期: month(),
      算税类型: '工资薪金',
      本期收入: 6500 + 100 * i,
      本期算税收入: 6500 + 100 * i,
      减除费用: 5000,
      基本养老保险费: 360,
      住房公积金: 300,
      本期应扣个税: 25.2 + i * 3,
    }));
  handlers.个税 = () =>
    views('个税', {
      个税计算: () => {
        choices.报税主体列表 = dataset('报税主体', subjects())
          .all()
          .map((x) => x.公司名称);
        return {
          filters: '所属税期:month 报税主体:报税主体列表 姓名 身份证 部门:@部门 算税类型:' + taxTypes.replaceAll(' ', '|'),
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
        };
      },
      专项附加扣除: () => ({
        store: '专项附加扣除',
        filters: '姓名 部门:@部门 状态:员工状态 年份',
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
  const planStore = () => dataset('薪酬方案配置', planRows());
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
        _staff:person._id,集团人员号:person.集团人员号,姓名:person.姓名,岗位:person.岗位,职位:person.岗位,部门:person.部门,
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
  const openPlan = (r) => navigate('新增薪酬核算', r ? { id: r._id } : null);
  handlers.薪酬方案 = () =>
    views(
      '薪酬方案',
      {
        算薪员工: () => ({
          tools: '刷新',
          cols: '序号 姓名 手机 状态 部门 职位 入职时间 转正时间 离职时间 薪资标准 薪酬方案',
          ops: '重新计算',
          rows: payrollRows(),
          actions: { 重新计算: recalc },
          cell: (r, k) => (k === '薪资标准' ? action(r[k], 'link', '详情') : undefined),
        }),
        薪酬方案: () => ({
          store: '薪酬方案配置',
          rows: planRows(),
          tools: '新增 刷新',
          cols: '序号 方案名称 考勤计薪规则 适用范围 有效期 状态 核算进度 核算时间',cell:OA.policy.cell,all:OA.policy.plans,
          ops: '工资核算 修改 版本记录 导出',
          switches: '状态',
          actions: {
            版本记录:OA.policy.history,新增: openPlan,
            修改: openPlan,
            工资核算: (r, c) =>
              confirm('工资核算', '为“' + r.方案名称 + '”生成本地核算记录吗？', () => {
                if (r.状态 !== '启用') {
                  toast('请先启用方案', true);
                  return false;
                }
                const rows = payrollRows().filter((x) => x.薪酬方案 === r.方案名称);
                if (!rows.length) {
                  toast('该范围内没有算薪员工', true);
                  return false;
                }
                if (
                  !dataset('工资记录', []).change(rows, (x) => ({
                    最近计算时间: date(),
                    计算完成: '是',
                    薪酬方案: x.薪酬方案,
                  }))
                )
                  return false;
                return c.save(r, { 核算进度: '已完成', 核算时间: date() });
              }),
            导出: (r) =>
              download(
                r.方案名称,
                split('姓名 部门 薪酬方案 薪资标准 实发工资'),
                payrollRows().filter((x) => x.薪酬方案 === r.方案名称)
              ),
          },
        }),
        薪酬项目: () => ({
          store: '薪酬项目',
          cols: '序号 薪酬核算项目 规则 数据来源 备注',
          tools: '刷新',
          rows: itemRows(),
        }),
      },
      OA.params?.get('tab')
    );
  handlers.薪酬核算 = () => {
    let period = month(-1),
      tab = '月度结算';
    const tabs = '月度结算 跨期调整 薪资试算 试算浮动数据', state = {};
    const switchTab = (n) => { tab = n; render(); };
    const render = () => {
      page.onclick = page.onchange = page.onsubmit = null;
      if (tab === '月度结算' || tab === '跨期调整') return OA.settlementUI.list(tab,tabs,switchTab,undefined,state);
      const generated = read('calculated.' + period, false);
      const rows = dataset('工资记录', payrollRows())
        .all()
        .filter((r) => r.发薪时间 === period);
      if (tab === '试算浮动数据') {
        return OA.list('浮动数据', {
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
          filters: '部门:@部门 薪酬方案 关键字',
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
        });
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
    confirm(type + '算薪员工', '确定' + type + '所选的 ' + selected.length + ' 名员工吗？', () =>
      c.update(selected, {
        _type: type === '移除' ? '移除员工' : type === '恢复' ? '新增员工' : '算薪员工',
        [type + '时间']: date(),
        操作人: people[0],
      })
    );
  }
  const employeeTabs = { 新增员工: '待确认', 算薪员工: '已确认', 移除员工: '已移除', 离职员工: '已移除' };
  const employeeMetric = { 待确认: '新增员工', 已确认: '算薪员工', 已移除: '移除员工' };
  register('算薪员工', () => ({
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
      '入职时间:range 离职时间:range 考勤统计时间:range 部门:@部门 在职状态 关键字 考勤天数:number 旷工天数:number',
    search: '查看',
    tools: (c) => (c.tab === '待确认' ? '批量确认 批量移除' : ''),
    multi: true,
    filter: (r, c) => r._month + r._type === c.metric,
    cols: (c) =>
      '序号 集团人员号 姓名 手机 状态 部门 职位 任职段数 ' +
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
        const last=records.at(-1), amount=OA.records.salaryBands(p,OA.records.periods(p),last).at(-1)?.rate;
        const id='pay-'+m+'-'+p._id;
        const work=daily.filter(r=>r._staff===p._id && r.月份===m);
        const jobs=records.flatMap(x=>x.jobs.filter((j,i,list)=>j.生效时间.replace(' ','T')<until &&
          (!list[i+1] || list[i+1].生效时间.replace(' ','T')>from)));
        return [{_id:id,_month:label,_type:records[0].from>=from?'新增员工':'算薪员工',
          姓名:p.姓名,集团人员号:p.集团人员号,状态:p.状态,手机:p.手机号,部门:[...new Set(jobs.map(j=>j.部门))].join('、'),
          考勤天数:work.filter(r=>r['工作时长(分钟)']>0).length,旷工天数:work.reduce((s,r)=>s+r['旷工(天)'],0),
          任职段数:records.length,职位:jobs.at(-1)?.岗位 || last.岗位,薪资标准:amount ?? '待定薪',入职时间:p.入职时间,离职时间:p.离职时间}];
      });
      });
    })(),
    actions: {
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
    filters:'关键词:text:姓名、人员号 异动月份:month 部门:@部门 岗位 异动类型:主动调薪|岗位变更|薪资级别变更|部门调动|薪酬方案调整|历史薪资更正',alias:{关键词:r=>[r.名字,r.集团人员号].join(' '),岗位:'职位'},
    search: '查询',
    states: '待确认 已通过 全部',
    stateKey: '确认状态',
    tools: '批量确认',
    multi: true,
    cols:'名字 集团人员号 部门 职位 任职编号 异动类型 生效日期 异动前月薪 异动后月薪 异动金额 异动理由 审批人 确认状态 确认人 确认理由',
    label:k=>k==='名字'?'姓名':k,
    rows: seed(13, (i) => ({
      ...person(i),
      集团人员号:'P'+(1001+i),异动类型:'岗位变更',生效日期:month()+'-01',审批人:people[0],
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
  Object.assign(OA, { payrollRows, payroll, recalc, rules, planStore, itemRows, taxRows });
})();
