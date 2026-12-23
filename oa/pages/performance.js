'use strict';
(() => {
  const {
    $,
    $$,
    toast,
    split,
    choices,
    month,
    button,
    fields,
    field,
    table,
    dialog,
    edit,
    confirm,
    register,
    seed,
    cycle,
    person,
    dataset,
  } = OA;
  const dataFields =
    '净贡献 提成系数 女斑到店数 男斑到店数 女斑业绩 男斑业绩 女脱业绩 男脱业绩 阳光处罚 补发提成 补贴 其他扣款';
  const source = () =>
    seed(22, (i) => ({
      ...person(i),
      净贡献: 16000 + i * 1000,
      提成系数: 0.05,
      女斑到店数: 22 - i,
      男斑到店数: i + 3,
      女斑业绩: 4500 + i * 100,
      男斑业绩: 5000,
      女脱业绩: 7000,
      男脱业绩: 5000,
      阳光处罚: 0,
      补发提成: 0,
      补贴: 200,
      其他扣款: 0,
    }));
  register('数据源', () => ({
    rows: source(),
    filters: '考勤月份:month 名称 部门:@部门 岗位',
    search: '查询',
    tools: '导入',
    cols: '姓名 身份证 岗位 部门 月份 ' + dataFields,
    ops: '编辑 删除',
    form: [
      '姓名:view',
      '身份证:view',
      '岗位:view',
      '部门:view',
      '月份:month',
      ...split(dataFields).map((n) => n + ':number'),
    ],
    width: 860,
  }));
  const packs = () =>
    seed(6, (i) => ({
      ID: 300 + i,
      薪酬包名称: cycle(choices.薪酬包, i) + (i > 2 ? '（复制）' : ''),
      数据维度: i % 2 ? '个人' : '部门',
      状态: '启用',
      输出结果: '绩效提成',
      备注: '',
      _rules: [{ 类型: '规则', 名称: '基础提成', 数据源: '净贡献', 运算符: '×', 计算项: '提成系数' }],
    }));
  function design(r, c) {
    const draft = r || { 状态: '启用', 数据维度: '个人', 输出结果: '绩效提成' };
    let rules = (draft._rules || [{ 类型: '规则', 名称: '', 数据源: '净贡献', 运算符: '÷', 计算项: '提成系数' }]).map(
      (x) => ({ ...x })
    );
    dialog(
      r ? '编辑薪酬包' : '新建薪酬包',
      '<div class="form double">' +
        fields('!薪酬包名称 !输出结果:绩效提成|提成系数|净贡献 !数据维度:个人|部门 状态:~启用|禁用 备注:area', draft) +
        '</div><div class="line hstack">' +
        button('新增规则', 'primary', 'data-add="规则"', 'plus') +
        button('新增目标', '', 'data-add="目标"', 'plus') +
        '</div><div data-rules></div>',
      (v, f) => {
        if (!rules.length) {
          toast('请添加规则或目标', true);
          return false;
        }
        return c.save(r, {
          ID: r?.ID || Math.max(300, ...c.data.map((x) => +x.ID)) + 1,
          薪酬包名称: v.薪酬包名称,
          输出结果: v.输出结果,
          数据维度: v.数据维度,
          状态: v.状态,
          备注: v.备注,
          _rules: rules,
        });
      },
      {
        width: 1120,
        ok: '保存',
        init(f) {
          const parent = $('[data-rules]', f);
          function show() {
            parent.innerHTML = rules
              .map(
                (rule, i) =>
                  '<div class="line" data-rule="' +
                  i +
                  '"><div class="hstack"><h3 class="push">' +
                  (i + 1) +
                  '　' +
                  rule.类型 +
                  '</h3>' +
                  button('移除', 'link danger', 'data-remove="' + i + '"') +
                  '</div><div class="form double">' +
                  fields(
                    [
                      '!名称',
                      '数据源:' + dataFields.replaceAll(' ', '|'),
                      ...(rule.类型 === '目标'
                        ? ['条件:大于|小于|等于|大于等于', '目标值:number', '达标提成:number']
                        : ['运算符:÷|×|+|-', '计算项:' + dataFields.replaceAll(' ', '|') + '|固定值', '固定值:number']),
                    ],
                    rule
                  ) +
                  '</div></div>'
              )
              .join('');
            $$('[data-rule]', parent).forEach((box, i) => {
              const sync = () => {
                $$('[name]', box).forEach((el) => (rules[i][el.name] = el.value));
                const fixed = $('[name="固定值"]', box);
                if (fixed) fixed.closest('.field').hidden = rules[i].计算项 !== '固定值';
              };
              box.oninput = sync;
              box.onchange = sync;
              sync();
            });
          }
          f.onclick = (e) => {
            const b = e.target.closest('button');
            if (!b) return;
            if (b.dataset.add) {
              rules.push({ 类型: b.dataset.add, 数据源: '净贡献', 运算符: '×', 条件: '大于等于', 计算项: '提成系数' });
              show();
            }
            if (b.dataset.remove !== undefined) {
              rules.splice(+b.dataset.remove, 1);
              show();
            }
          };
          show();
        },
      }
    );
  }
  function compute(r, c) {
    edit(
      '计算',
      '薪酬包名称:view !月份:month 部门:@部门 人员:@+人员',
      { ...r, 月份: month() },
      (v) => {
        const data = dataset('数据源', source())
          .all()
          .filter(
            (p) =>
              p.月份 === v.月份 &&
              (!v.部门 || p.部门 === v.部门) &&
              (!v.人员 || v.人员.split('、').includes(p.姓名)) &&
              (!r.关联人员 || r.关联人员.split('、').includes(p.姓名)) &&
              (!r.关联部门 || r.关联部门.split('、').includes(p.部门)) &&
              (!r.关联岗位 || r.关联岗位.split('、').includes(p.岗位))
          );
        const results = data.map((p) => {
          let amount = 0;
          for (let rule of r._rules) {
            const a = Number(p[rule.数据源] || 0),
              b = Number(rule.计算项 === '固定值' ? rule.固定值 : p[rule.计算项] || 0),
              goal = Number(rule.目标值);
            if (rule.类型 === '目标') {
              if ({ 大于: a > goal, 小于: a < goal, 等于: a === goal, 大于等于: a >= goal }[rule.条件])
                amount += Number(rule.达标提成 || 0);
            } else amount += { '÷': b ? a / b : 0, '×': a * b, '+': a + b, '-': a - b }[rule.运算符] || 0;
          }
          return {
            ...p,
            _id: 'n' + r.ID + '-' + p._id + '-' + v.月份,
            薪酬包: r.薪酬包名称,
            绩效提成: amount.toFixed(2),
          };
        });
        if (!results.length) {
          toast('当前范围没有可计算的数据源', true);
          return false;
        }
        if (!dataset('报表数据', []).change(results, (x) => x)) return false;
        dialog('计算结果', table('姓名 部门 薪酬包 月份 绩效提成', results), null, { width: 860 });
      },
      { ok: '计算' }
    );
  }
  register('薪酬包', () => ({
    rows: packs(),
    filters: '名称 状态',
    alias: { 名称: '薪酬包名称' },
    search: '查询',
    tools: '新建',
    cols: 'ID 薪酬包名称 数据维度 状态 备注',
    ops: '关联 编辑 复制 计算',
    switches: '状态',
    actions: {
      新建: design,
      编辑: design,
      关联: (r, c) =>
        edit('关联薪酬包', '薪酬包名称:view 关联部门:@+部门 关联岗位:@+岗位 关联人员:@+人员', r, (v) => c.save(r, v), {
          width: 860,
        }),
      复制: (r, c) =>
        confirm('复制薪酬包', '确定复制“' + r.薪酬包名称 + '”吗？', () =>
          c.save(null, { ...r, ID: Math.max(...c.data.map((x) => x.ID)) + 1, 薪酬包名称: r.薪酬包名称 + '（复制）' })
        ),
      计算: compute,
    },
  }));
  OA.handlers.报表数据 = () => {
    choices.薪酬包 = dataset('薪酬包', packs())
      .all()
      .map((r) => r.薪酬包名称);
    const rows = seed(12, (i) => ({ ...person(i), 薪酬包: cycle(choices.薪酬包, i), 绩效提成: 800 + i * 50 }));
    const summary = {
      columnKey: '绩效总览',
      filters: '月份:month 关键字 部门:@部门 岗位 薪酬包',
      search: '查看',
      cols: '序号 姓名 手机 部门 职位 薪酬包 月份 绩效提成',
      rows,
    };
    return OA.views('报表数据', {
      绩效总览: () => summary,
      报表明细: () => {
        const sourceRows = dataset('数据源', source()).all();
        const reports = dataset('报表数据', rows)
          .all()
          .map((r) => ({ ...sourceRows.find((x) => x.姓名 === r.姓名 && x.月份 === r.月份), ...r }));
        return {
          store: '报表明细',
          columnKey: '报表明细',
          rows: reports,
          search: '确定',
          filters: '展示报表:薪酬包:请选择展示报表 筛选月份:month 关键字 部门:@部门 岗位',
          alias: { 展示报表: '薪酬包', 筛选月份: '月份' },
          tools: '导出 自定义列',
          cols: summary.cols + ' ' + dataFields,
          filter: (r, c) => !!c.q.展示报表,
        };
      },
    });
  };
})();
