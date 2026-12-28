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
  const P=OA.policy, O=OA.org;
  function source(){
    const roster=O.staff().filter(p=>p._active);
    return seed(roster.length,i=>{
      const p=roster[i], at=O.now(), job=OA.records.at(OA.records.periods(p),at);
      return {...person(i),ID:p.ID,月份:at.slice(0,7),_staff:p._id,集团人员号:p.集团人员号,姓名:p.姓名,手机号:p.手机号,岗位:p.岗位,部门:p.部门,
      身份证:p.身份证,来源单号:'BI-'+p.集团人员号+'-'+month(),业务日期:at.slice(0,10),任职编号:job?.id,
      业绩归属:p.部门,服务门店:p.所属门店 || p.部门,_node:p._node,
      净贡献: 16000 + i * 1000,
      提成系数: 0.05,
      女斑到店数: Math.max(0,22 - i),
      男斑到店数: i + 3,
      女斑业绩: 4500 + i * 100,
      男斑业绩: 5000,
      女脱业绩: 7000,
      男脱业绩: 5000,
      阳光处罚: 0,
      补发提成: 0,
      补贴: 200,
      其他扣款: 0,
      };
    }).map(x=>({...x,_id:x._staff.startsWith('n')?'staff-'+x._staff:x._staff}));
  }
  register('数据源', () => ({
    rows: source(),
    filters: '月份:month 关键词:text:姓名、人员号或来源单号 部门:@部门 岗位',
    alias:{关键词:r=>[r.姓名,r.集团人员号,r.来源单号].join(' ')},
    search: '查询',
    tools: '导入',
    cols: '姓名 集团人员号 岗位 部门 服务门店 业绩归属 来源单号 业务日期 任职编号 月份 ' + dataFields,
    ops: '编辑 删除',
    form: [
      '姓名:view',
      '身份证:view',
      '岗位:view',
      '部门:view',
      '!业务日期:date','!服务门店:@部门','!业绩归属:@部门','来源单号:view',
      ...split(dataFields).map((n) => n + ':number'),
    ],
    actions:{编辑:(r,c)=>edit('编辑业绩数据',c.cfg.form,r,(v)=>{
      const db=O.snapshot(v.业务日期+'T12:00'),p=O.staff(db).find(x=>x._id===r._staff);
      const owner=O.initialId(v.业绩归属,db);
      if(!owner || !p) return O.problem('请核对人员和业绩归属部门');
      const period=OA.records.at(OA.records.periods(p),v.业务日期+'T12:00');
      return c.save(r,{...v,_node:owner,月份:v.业务日期.slice(0,7),部门:p.部门,岗位:p.岗位,任职编号:period?.id});
    },{width:860})},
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
        const patch=P.patch(f,r,{
          ID: r?.ID || Math.max(300, ...c.data.map((x) => +x.ID)) + 1,
          薪酬包名称: v.薪酬包名称,
          输出结果: v.输出结果,
          数据维度: v.数据维度,
          状态: v.状态,
          备注: v.备注,
          _rules:rules,
        });
        return patch && c.save(r,patch);
      },
      {
        width: 1120,
        ok: '保存',
        init(f) {
          P.mount(f,r);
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
        const data=dataset('数据源',source()).all().filter(p=>p.月份===v.月份 &&
          (!v.部门 || (p.业绩归属 || p.部门)===v.部门) && (!v.人员 || v.人员.split('、').includes(p.姓名)));
        const reports=dataset('报表数据',[]), existing=reports.all();
        const results=data.flatMap(p=>{
          const day=p.业务日期 || v.月份+'-01',db=O.snapshot(day+'T12:00');
          const pack=P.best([r],{...p,_node:p._node || O.initialId(p.业绩归属 || p.部门,db)},day,db);
          if (!pack) return [];
          let amount = 0;
          for (let rule of pack._rules) {
            const a = Number(p[rule.数据源] || 0),
              b = Number(rule.计算项 === '固定值' ? rule.固定值 : p[rule.计算项] || 0),
              goal = Number(rule.目标值);
            if (rule.类型 === '目标') {
              if ({ 大于: a > goal, 小于: a < goal, 等于: a === goal, 大于等于: a >= goal }[rule.条件])
                amount += Number(rule.达标提成 || 0);
            } else amount += { '÷': b ? a / b : 0, '×': a * b, '+': a + b, '-': a - b }[rule.运算符] || 0;
          }
          // 同一笔来源在同月重新试算只更新一行，保留旧版记录的标识。
          const prior=existing.find(x=>x._source===p._id && x.月份===v.月份);
          return {
            ...p,
            _id:prior?._id || 'nBI-'+p._id+'-'+v.月份,
            薪酬包:pack.薪酬包名称,规则生效:P.range(pack).start,_source:p._id,
            绩效提成: amount.toFixed(2),
          };
        });
        if (!results.length) {
          toast('当前范围没有可计算的数据源', true);
          return false;
        }
        if (!reports.change(results, (x) => x)) return false;
        dialog('计算结果', table('姓名 部门 业绩归属 薪酬包 月份 绩效提成', results), null, { width: 860 });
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
    cols:'ID 薪酬包名称 数据维度 适用范围 有效期 状态 备注',cell:P.cell,
    ops:'关联 编辑 复制 计算 版本记录',
    switches: '状态',
    actions: {
      新建: design,
      编辑: design,
      版本记录:P.history,
      关联:(r,c)=>edit('关联薪酬包','薪酬包名称:view',r,(v,f)=>{
        const patch=P.patch(f,r,v);
        return patch && c.save(r,patch);
      },{width:860,init:f=>P.mount(f,r)}),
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
      cols: '序号 姓名 集团人员号 部门 业绩归属 服务门店 职位 薪酬包 月份 绩效提成 来源单号 任职编号 规则生效',
      rows,
    };
    return OA.views('报表数据', {
      绩效总览: () => summary,
      报表明细: () => {
        const sourceRows = dataset('数据源', source()).all();
        const reports = dataset('报表数据', rows)
          .all()
          .map((r) => ({ ...sourceRows.find((x) => x._id === r._source && x.月份 === r.月份), ...r }));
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
