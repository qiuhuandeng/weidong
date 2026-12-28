'use strict';
(() => {
  const {
    $,
    toast,
    split,
    people,
    choices,
    date,
    fields,
    field,
    values,
    table,
    dialog,
    edit,
    confirm,
    register,
    seed,
    person,
    dataset,
    importRows,
  } = OA;
  const P=OA.policy;
  function vacation(r, c) {
    const spec = [
      '#基本信息',
      '!假期类型',
      '#请假时长核算规则',
      '!最小请假单位:天|半天|小时',
      '!请假时长核算:按照自然日统计请假时长|按照工作日统计请假时长',
      '是否限额:~限额|不限额',
      '是否抢休:~参与抢休|不参与抢休',
      '#发放规则',
      '余额发放方式:~手动发放|自动发放',
      '有效期:~发放日起|永久有效',
      '失效月数:number',
      '#使用规则',
      '提交申请时间限制:~不限制|最晚在休假开始时间前|最晚在休假结束时间前',
      '提前天数:number',
    ];
    edit(
      r ? '编辑假期' : '新建假期',
      spec,
      { 最小请假单位: '天', 请假时长核算: '按照自然日统计请假时长', 是否抢休: '不参与抢休', 有效期: '永久有效', ...r },
      (v,f) => {
        const patch=P.patch(f,r,v);
        return patch && c.save(r, {
          ...patch,
          状态: r?.状态 || '启用',
          时长单位: v.最小请假单位,
          余额规则: v.是否限额 === '不限额' ? '不限额' : v.余额发放方式,
        });
      },
      {
        width: 860,
        init(f) {
          P.mount(f,r);
          $('input[value="自动发放"]', f).disabled = true;
          const show = () => {
            const v = values(f);
            for (const [k, hide] of Object.entries({
              余额发放方式: v.是否限额 === '不限额',
              有效期: v.是否限额 === '不限额',
              失效月数: v.是否限额 === '不限额' || v.有效期 === '永久有效',
              提前天数: v.提交申请时间限制 === '不限制',
            }))
              $('[name="' + k + '"]', f).closest('.field').hidden = hide;
          };
          show();
          f.onchange = show;
        },
      }
    );
  }
  const toggleLeave = (r, c, b) =>
    confirm(b.dataset.act + '假期', '确定' + b.dataset.act + '“' + r.假期类型 + '”吗？', () =>
      c.save(r, { 状态: b.dataset.act })
    );
  register('假期类型', () => ({
    tools: '添加假期',
    cols: '序号 假期类型 余额规则 状态 时长单位 适用范围 有效期',cell:P.cell,
    ops: (r) => '编辑 版本记录 ' + (r.状态 === '启用' ? '停用' : '启用') + ' 删除',
    rows: split(choices.假期类型).map((k, i) => ({
      假期类型: k,
      余额规则: i < 4 ? '手动发放' : '不限额',
      是否限额: i < 4 ? '限额' : '不限额',
      状态: i === 8 ? '停用' : '启用',
      时长单位: i === 2 ? '半天' : '天',
      最小请假单位: i === 2 ? '半天' : '天',
      适用范围: '全部',
    })),
    actions: { 版本记录:P.history,添加假期: vacation, 编辑: vacation, 停用: toggleLeave, 启用: toggleLeave },
  }));
  const types = ['福利假(天)', '上月余休(天)', '年假(半天)', '正常休息(天)'];
  function adjust(r, c) {
    edit(
      '修改假期余额',
      ['姓名:view', '部门:view', ...types.map((k) => '!' + k + ':number'), '!修改原因:area'],
      r,
      (v) => {
        const records = types
          .filter((k) => Number(v[k]) !== Number(r[k]))
          .map((k) => ({
            假期类型: k,
            原余额: r[k],
            新余额: v[k],
            修改原因: v.修改原因,
            操作人: people[0],
            操作时间: date(),
          }));
        return c.save(r, { ...v, _log: [...records, ...(r._log || [])] });
      },
      { width: 860 }
    );
  }
  function batch(_, c) {
    importRows('导入', c, {
      cols: ['集团人员号','姓名', '发放数量'],
      before:
        '<div class="form">' +
        fields([
          '!假期类型:' + types.join('|'),
          '人员范围:~全部|自定义范围',
          '选择人员:@+人员',
          '导入方式:~增量导入|覆盖导入',
        ]) +
        '</div><p class="note">增量导入后，修改后的余额 = 当前余额 + 发放数量。</p>',
      init(f) {
        const show = () => (f.elements.选择人员.closest('.field').hidden = values(f).人员范围 !== '自定义范围');
        show();
        f.onchange = show;
      },
      commit(rows, v) {
        const key = v.假期类型,
          valid = c.data.filter(
            (r) =>
              rows.some((x) => x.集团人员号 === r.集团人员号) && (v.人员范围 === '全部' || v.选择人员.split('、').includes(r.姓名))
          );
        if (!valid.length || new Set(rows.map(x=>x.集团人员号)).size!==rows.length || rows.some((x) => !x.发放数量 || !Number.isFinite(Number(x.发放数量)))) {
          toast('请检查所选人员和发放数量', true);
          return false;
        }
        return c.update(
          valid,
          (r) => {
            const balance =
              Number(rows.find((x) => x.集团人员号 === r.集团人员号).发放数量) + (v.导入方式 === '增量导入' ? Number(r[key]) : 0);
            return {
              [key]: balance,
              _log: [
                {
                  假期类型: key,
                  原余额: r[key],
                  新余额: balance,
                  修改原因: v.导入方式,
                  操作人: people[0],
                  操作时间: date(),
                },
                ...(r._log || []),
              ],
            };
          },
          '已批量修改 ' + valid.length + ' 条假期余额'
        );
      },
    });
  }
  function balanceRows(){
    const db=OA.org.snapshot(), day=date(), rules=OA.dataset('假期类型',split(choices.假期类型).map((假期类型,i)=>({假期类型,状态:i===8?'停用':'启用',适用范围:'全部'}))).all();
    return OA.org.staff(db).map(p=>{
      const i=Number(p._id)-1, id=Number.isInteger(i)?p._id:'staff-'+p._id;
      const names=rules.map(r=>P.effective(r,day)).filter(x=>x && P.score(P.range(x,db),p,db)>=0).map(x=>x.假期类型);
      return {_id:id,姓名:p.姓名,集团人员号:p.集团人员号,手机号:p.手机号,部门:p.部门,入职日期:p.入职时间,状态:p.状态,
        适用假期:[...new Set(names)].join('、') || '—',...Object.fromEntries(types.map((k,j)=>[k,Number.isInteger(i)?(i+j)%8:0]))};
    });
  }
  register('假期余额', () => ({
    filters: '用户:text:请输入姓名或手机号 部门:@部门 离职人员:check:包含90天内离职员工',
    alias: { 用户: (r) => r.姓名 + ' ' + r.手机号, 离职人员: () => '是' },
    filter: (r, c) => r.状态 !== '离职' || c.q.离职人员 === '是',
    search: '查看',
    tools: '批量修改 批量导出',
    cols: ['序号', '集团人员号','姓名', '部门', '入职日期', ...types],
    rows:balanceRows(),
    ops: '详情 修改 变更记录',
    actions: {
      详情: (r, c) =>
        dialog(
          '假期余额详情',
          OA.info(r, '集团人员号 姓名 部门 入职日期 适用假期') +
            table(
              '假期类型 余额',
              types.map((k) => ({ 假期类型: k, 余额: r[k] }))
            ) +
            '<h3>变更记录</h3>' +
            table('假期类型 原余额 新余额 修改原因 操作人 操作时间', r._log || []),
          null,
          {
            width: 860,
            footer: OA.button('修改', 'primary', 'data-adjust'),
            init(f, d) {
              $('[data-adjust]', f).onclick = () => {
                d.close();
                adjust(r, c);
              };
            },
          }
        ),
      批量修改: batch,
      修改: adjust,
      变更记录: (r) =>
        dialog('变更记录 · ' + r.姓名, table('假期类型 原余额 新余额 修改原因 操作人 操作时间', r._log || []), null, {
          width: 860,
        }),
    },
  }));
})();
