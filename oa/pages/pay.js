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
    seed,
    cycle,
    person,
    dataset,
    stats,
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
  register('计薪规则', () => ({
    ...common,
    cols: '序号 名称 状态',
    rows: seed(3, (i) => ({
      名称: cycle(choices.薪酬方案, i),
      状态: '启用',
      计薪方式: '按月计薪',
      计薪天数: 21.75,
      满勤奖: 200,
      迟到扣款: 10,
      早退扣款: 10,
      旷工扣款: 200,
    })),
    form:
      '!名称 ' +
      state +
      ' #计薪设置 !计薪方式:按月计薪|按日计薪 !计薪天数:number 加班核算:按小时|按天 满勤奖:number #考勤扣款 迟到扣款:number 早退扣款:number 旷工扣款:number 漏打卡扣款:number 事假扣款:number 病假薪资:number 婚假薪资:number 丧假薪资:number 备注:area',
    width: 860,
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
  register('基础包', () => ({
    ...common,
    cols: '序号 方案名称 ' + salaryParts + ' 更新时间 状态',
    groups: { 薪资标准结构: salaryParts },
    rows: seed(3, (i) => ({ 方案名称: cycle(choices.薪酬方案, i), ...parts(i), 更新时间: date(-i), 状态: '启用' })),
    actions: { 新增: base, 修改: base },
  }));
  const insurance = (r) => ({ ...r, 合计: sum(r, ins + ' 其他 个人住房公积金 企业社保部分').toFixed(2) });
  function social(r, c) {
    edit(
      r ? '修改方案' : '新增方案',
      ['!方案名称', '#个人社保部分', ...numFields(ins + ' 其他 个人住房公积金 企业社保部分')],
      r || {},
      (v) => c.save(r, insurance({ ...v, 人数: r?.人数 || 0 })),
      { width: 860 }
    );
  }
  register('社保', () => ({
    tools: '新增',
    cols: '序号 方案名称 ' + ins + ' 其他 个人住房公积金 企业社保部分 合计 人数',
    groups: { 个人社保部分: ins + ' 其他' },
    ops: '修改 删除',
    rows: seed(4, (i) =>
      insurance({
        方案名称: cycle('广州社保 深圳社保 杭州社保 总部社保', i),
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
      '!报税主体:贝颜|微动',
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
  register('个税', () => ({
    filters: '所属税期:month 姓名 身份证 钉钉ID 部门:@部门 算税类型:' + taxTypes.replaceAll(' ', '|'),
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
    ops: '修改 删除',
    rows: seed(12, (i) => ({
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
    })),
    actions: {
      个税补录: tax,
      修改: tax,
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
  }));
  const payroll = (i) => {
    const p = person(i),
      amount = 6100 + i * 100,
      bonus = 600 + i * 30;
    return {
      ...p,
      ...parts(i),
      薪酬方案: cycle(choices.薪酬方案, i),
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
      核对状态: cycle('已核对 待核对 未发送', i),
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
      底薪核对状态: i % 2 ? '待核对' : '已核对',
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
  const payrollRows = () => seed(24, payroll);
  function recalc(r, c) {
    confirm('重新计算', '按本地薪资标准重新计算 ' + r.姓名 + ' 的工资吗？', () =>
      c.save(
        r,
        {
          最近计算时间: date(),
          计算完成: '是',
          实发工资: +r.薪资总计 - sum(r, '社保扣款 公积金扣款 个税扣款') + Number(r.其他 || 0),
        },
        '已重新计算'
      )
    );
  }
  register('薪酬方案', () => ({
    tools: '刷新',
    cols: '序号 姓名 手机 状态 部门 职位 入职时间 转正时间 离职时间 薪资标准 薪酬方案',
    ops: '重新计算',
    rows: payrollRows(),
    actions: { 重新计算: recalc },
    cell: (r, k) => (k === '薪资标准' ? action(r[k], 'link', '详情') : undefined),
  }));
  handlers.薪酬核算 = () => {
    let period = month(-1),
      tab = '薪资计算';
    const render = () => {
      const generated = read('calculated.' + period, false);
      const rows = dataset('工资记录', payrollRows())
        .all()
        .filter((r) => r.发薪时间 === period);
      page.innerHTML =
        '<section class="panel padded hstack">发薪月份：<input type="month" aria-label="发薪月份" value="' +
        period +
        '">　算薪人数：<b>' +
        (generated ? rows.length : 0) +
        '</b></section><section class="panel">' +
        tabBar('薪资计算 浮动数据', tab) +
        '<div class="padded">' +
        (generated
          ? '<div class="tools">' +
            button('重新计算', 'primary', 'data-generate') +
            button('查看工资单', '', 'data-sheet') +
            button('导出数据', '', 'data-export') +
            '</div>' +
            table(
              tab === '薪资计算'
                ? '姓名 部门 薪资标准 薪资总计 应税工资 实发工资 计算完成'
                : '姓名 部门 实际出勤 计薪天数 加班费 其他 备注',
              rows
            )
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
              发薪时间: period,
              发薪月: period,
            }));
            if (!dataset('工资记录', []).change(next, (x) => x)) return false;
          }
          if (!write('calculated.' + period, true)) return false;
          render();
        });
      if (generated) {
        $('[data-sheet]', page).onclick = () => {
          OA.payPeriod = period;
          navigate('工资单');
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
    const type = b.dataset.act.includes('移除') ? '移除' : '确认';
    confirm(type + '算薪员工', '确定' + type + '所选的 ' + selected.length + ' 名员工吗？', () =>
      c.update(selected, { _type: type === '移除' ? '移除员工' : '算薪员工' })
    );
  }
  register('算薪员工', () => ({
    top: (c) =>
      '<section class="panel">' +
      ['上月', '本月']
        .map(
          (m, i) =>
            '<div class="period"><b>' +
            m +
            '</b>' +
            stats(
              Object.fromEntries(
                split('新增员工 算薪员工 移除员工 离职员工').map((t) => [
                  t,
                  c.all().filter((r) => r._type === t && r._month === m).length,
                ])
              ),
              c.metric === m ? '算薪员工' : c.metric?.startsWith(m) ? c.metric.slice(2) : ''
            ).replaceAll('data-metric="', 'data-metric="' + m + '"') +
            '</div>'
        )
        .join('') +
      '</section>',
    filters:
      '入职时间:range 离职时间:range 考勤统计时间:range 部门:@部门 在职状态 关键字 考勤天数:number 旷工天数:number',
    search: '查看',
    tools: '批量确认 批量移除',
    multi: true,
    metric: '本月新增员工',
    filter: (r, c) => r._month + r._type === c.metric,
    cols: '序号 姓名 手机 状态 部门 职位 薪资标准 入职时间 离职时间 考勤天数 旷工天数',
    ops: '确认 移除',
    rows: seed(48, (i) => ({
      ...payroll(i % 24),
      _month: i < 24 ? '本月' : '上月',
      _type: cycle('新增员工 算薪员工 算薪员工 移除员工 离职员工 算薪员工', i),
    })),
    actions: { 确认: batchConfirm, 移除: batchConfirm, 批量确认: batchConfirm, 批量移除: batchConfirm },
  }));
  function approval(r, c) {
    let selected = r ? [r] : c.selected;
    if (!selected.length) return toast('请先勾选审批记录', true);
    edit(
      '确认薪资异动',
      '!确认理由:area',
      {},
      (v) => c.update(selected, { ...v, 确认人: people[0], 确认状态: '已通过' }),
      { after: table('名字 异动月份 异动金额 异动理由', selected), width: 860 }
    );
  }
  register('薪资异动审批', () => ({
    filters: '名称 异动月份:month 部门:@部门 岗位',
    search: '查询',
    states: '待确认 已通过 全部',
    stateKey: '确认状态',
    tools: '批量确认',
    multi: true,
    cols: '名字 部门 职位 入职时间 离职时间 上月月份 上月底薪(上月薪资合计) 异动月份 异动月底薪(本月薪资合计) 异动金额 异动理由 确认状态 确认人 确认理由',
    rows: seed(13, (i) => ({
      ...person(i),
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
    actions: { 确认: approval, 批量确认: approval },
  }));
  Object.assign(OA, { payrollRows, payroll, recalc });
})();
