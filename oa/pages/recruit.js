'use strict';
(() => {
  const {
    $,
    $$,
    esc,
    toast,
    navigate,
    split,
    people,
    depts,
    jobs,
    choices,
    date,
    button,
    action,
    tabBar,
    fields,
    values,
    table,
    info,
    dialog,
    edit,
    confirm,
    register,
    seed,
    cycle,
    person,
    dataset,
    stats,
  } = OA;
  const common = (i) => ({
    ...person(i),
    招聘部门: cycle(depts, i),
    招聘岗位: cycle(jobs, i),
    负责人: cycle(people, i + 2),
    招聘大区: cycle(choices.招聘大区, i),
    招聘组: cycle(choices.招聘组, i),
    招聘者: cycle(people, i + 3),
  });
  const sharedFilters = '统计时间:range 招聘部门:@部门 招聘岗位:岗位';
  const area = (ctx) =>
    ['招聘大区', '招聘小组']
      .map(
        (k, i) =>
          '<div class="area"><span>' +
          k +
          '：</span>' +
          ['全部', ...split(choices[i ? '招聘组' : k])]
            .map((n) =>
              button(
                n,
                'link ' + ((ctx.area?.[k] || '全部') === n ? 'active' : ''),
                'data-act="筛选区域" data-area="' + k + '"'
              )
            )
            .join('') +
          '</div>'
      )
      .join('');
  function within(r, c) {
    return Object.entries(c.area || {}).every(([k, v]) => v === '全部' || r[k === '招聘小组' ? '招聘组' : k] === v);
  }
  const areas = {
    筛选区域: (r, c, el) => {
      c.area = { ...c.area, [el.dataset.area]: el.textContent };
      c.reset();
    },
  };
  const needStatus = '待确认 待分配 招聘中 已超时 已完成 已驳回 删除';
  const needCols =
    '招聘岗位 编制人数 在职人数 缺编人数 招聘部门 负责人 状态 邀约数 面试数 已入职 已离职 操作人 备注 操作时间';
  register('招聘需求', () => ({
    filters: sharedFilters,
    search: '查询',
    extra: area,
    filter: within,
    states: '全部 ' + needStatus,
    tools: '添加招聘需求',
    hint: '<h3>我的招聘</h3>',
    cols: '序号 ' + needCols,
    rows: seed(22, (i) => ({
      ...common(i),
      编制人数: 12 + i,
      在职人数: 10 + i,
      缺编人数: 2,
      状态: cycle(needStatus, i),
      邀约数: 5 + i,
      面试数: 3 + i,
      已入职: i % 3,
      已离职: i % 2,
      完成时间: date(12 - i),
    })),
    ops: (r) =>
      '详情 ' +
      ({ 待确认: '确认 驳回', 待分配: '分配', 招聘中: '完成 删除', 已超时: '分配 完成', 已驳回: '删除', 删除: '恢复' }[
        r.状态
      ] || ''),
    actions: {
      ...areas,
      添加招聘需求: (_, c) =>
        dialog(
          '添加招聘需求',
          '<div class="form">' +
            fields('!用人部门:@部门 !完成时间:date') +
            '<div class="form" data-jobs>' +
            fields('!需求岗位1:岗位 !缺编人数1:number') +
            '</div></div><br>' +
            button('添加岗位', 'link', 'data-more', 'plus'),
          (v) => {
            const rs = Object.keys(v)
              .filter((k) => k.startsWith('需求岗位'))
              .map((k, i) => ({
                招聘部门: v.用人部门,
                招聘岗位: v[k],
                缺编人数: v['缺编人数' + (i + 1)],
                完成时间: v.完成时间,
                操作时间: date(),
                状态: '待确认',
                操作人: people[0],
              }));
            if (rs.some((x) => x.缺编人数 <= 0)) {
              toast('缺编人数应大于零', true);
              return false;
            }
            c.state = '全部';
            return c.update(rs, (x) => x, '已添加招聘需求');
          },
          {
            init(f) {
              let i = 1;
              $('[data-more]', f).onclick = () => {
                $('[data-jobs]', f).insertAdjacentHTML(
                  'beforeend',
                  fields('!需求岗位' + ++i + ':岗位 !缺编人数' + i + ':number')
                );
              };
            },
          }
        ),
      详情: (r) => dialog('招聘需求详情', info(r, needCols + ' 完成时间'), null, { width: 860 }),
      确认: (r, c) =>
        confirm('确认需求', '确认招聘' + r.招聘岗位 + ' ' + r.缺编人数 + ' 人吗？', () =>
          c.save(r, { 状态: '待分配' })
        ),
      驳回: (r, c) => edit('驳回招聘需求', '!备注:area', {}, (v) => c.save(r, { ...v, 状态: '已驳回' })),
      分配: (r, c) =>
        edit('分配招聘需求', '!负责人:@人员 !招聘大区 !招聘组 !完成时间:date 备注:area', r, (v) =>
          c.save(r, { ...v, 状态: '招聘中' })
        ),
      完成: (r, c) => confirm('完成招聘', '确定将当前需求标记为已完成吗？', () => c.save(r, { 状态: '已完成' })),
      删除: (r, c) => confirm('删除需求', '确定删除当前招聘需求吗？', () => c.save(r, { 状态: '删除' })),
      恢复: (r, c) => c.save(r, { 状态: '待确认' }),
    },
  }));
  const stages = '已投递 已面试 待入职 超期未入职 入职试用 转正 试用离职 待转正离职 删除 不合适 未入职';
  const candidates = () =>
    seed(29, (i) => ({
      ...common(i),
      性别: i % 3 ? '女' : '男',
      投递时间: date(-i),
      投递次数: (i % 3) + 1,
      面试次数: (i % 2) + 1,
      入职次数: i % 2,
      状态: cycle(stages, i),
      面试状态: cycle(choices.面试状态, i),
      面试结果: cycle(choices.面试结果, i),
      面试岗位: cycle(jobs, i),
      面试官: cycle(people, i + 4),
      面试时间: date(3 - i) + 'T10:30',
      邀约时间: date(1 - i),
      预计入职日期: date(6 - i),
      招聘渠道: cycle(choices.招聘渠道, i),
      未入职原因: i % 11 === 10 ? '个人原因' : '',
      简历: '个人简历',
      跟进情况: i % 2 ? '电话沟通' : '已发送邀约',
      在职状态: cycle(choices.在职状态, i),
    }));
  const candidateForm =
    '!姓名 !手机号:tel 性别:女|男 年龄:number 学历:高中|大专|本科|硕士|其他 工作年限:number !招聘部门:@部门 !面试岗位:岗位 招聘渠道 招聘组 招聘者:@人员 投递时间:date 邀约时间:date 面试时间:datetime-local 面试官:@+人员 简历:file 备注:area';
  function editPerson(r, c) {
    return edit(
      r ? '编辑应聘者' : '录入',
      candidateForm,
      r || { 投递时间: date(), 招聘者: people[0] },
      (v) => {
        if (!v.简历) v.简历 = r?.简历 || '';
        return c.save(r, {
          ...(!r ? { 状态: '已投递', 投递次数: 1, 面试次数: 0, 入职次数: 0, 面试状态: '已投递' } : {}),
          ...v,
          岗位: v.面试岗位,
          部门: v.招聘部门,
        });
      },
      { width: 860 }
    );
  }
  function details(r, c) {
    const tabs = '基本信息 面试记录 跟进记录 入职记录';
    const data = () => c.find(r._id);
    dialog('应聘者详情', tabBar(tabs, '基本信息', 'detail') + '<div data-detail-body></div>', null, {
      width: 860,
      footer: ['编辑', '安排面试', '面试结果', '添加跟进', '设为待入职']
        .map((n) => button(n, n === '设为待入职' ? 'primary' : '', 'data-child="' + n + '"'))
        .join(''),
      init(f, d) {
        function show(n) {
          let row = data();
          $$('[data-detail]', f).forEach((b) => b.setAttribute('aria-selected', b.dataset.detail === n));
          $('[data-detail-body]', f).innerHTML =
            n === '基本信息'
              ? info(
                  row,
                  '姓名 性别 手机号 年龄 学历 工作年限 简历 投递时间 投递次数 招聘渠道 招聘部门 面试岗位 招聘组 招聘者 状态 备注'
                )
              : n === '跟进记录'
                ? table(
                    '时间 跟进人 跟进情况',
                    row._notes || [{ 时间: row.邀约时间, 跟进人: row.招聘者, 跟进情况: row.跟进情况 }]
                  )
                : n === '面试记录'
                  ? table('面试时间 面试岗位 面试官 面试结果 面试评价', row._interviews || [row])
                  : info(row, '入职次数 预计入职日期 入职时间 转正时间 离职时间 未入职原因');
        }
        f.onclick = (e) => {
          const b = e.target.closest('button');
          if (!b) return;
          if (b.dataset.detail) show(b.dataset.detail);
          const n = b.dataset.child,
            row = data();
          if (!n) return;
          if (n === '编辑') {
            d.close();
            return editPerson(row, c);
          }
          const specs = {
            安排面试: '!面试时间:datetime-local !面试官:@+人员 !面试岗位:岗位 面试地点 备注:area',
            面试结果: '!面试结果 面试评价:area',
            添加跟进: '!跟进情况:area',
            设为待入职: '!预计入职日期:date !招聘部门:@部门 !面试岗位:岗位 备注:area',
          };
          edit(n, specs[n], n === '添加跟进' ? {} : row, (v) => {
            let patch = { ...v };
            if (n === '添加跟进') patch._notes = [{ 时间: date(), 跟进人: people[0], ...v }, ...(row._notes || [])];
            if (n === '安排面试')
              Object.assign(patch, {
                面试状态: '已邀约',
                面试次数: +row.面试次数 + 1,
                _interviews: [{ ...v, 面试结果: '待定' }, ...(row._interviews || [])],
              });
            if (n === '面试结果')
              Object.assign(patch, {
                面试状态: '已面试',
                状态: v.面试结果 === '不合适' ? '不合适' : '已面试',
                _interviews: [
                  { 面试时间: row.面试时间, 面试官: row.面试官, 面试岗位: row.面试岗位, ...v },
                  ...(row._interviews || []).slice(1),
                ],
              });
            if (n === '设为待入职') {
              patch.状态 = '待入职';
              let onboard = dataset('入职管理', []),
                key = 'ncandidate' + row._id;
              if (
                !onboard.change([{ _id: key }], {
                  姓名: row.姓名,
                  手机号: row.手机号,
                  部门: v.招聘部门,
                  岗位: v.面试岗位,
                  录用日期: date(),
                  预计入职日期: v.预计入职日期,
                  四要素验证: '未验证',
                  入职登记表: '未填写',
                  实人认证: '未认证',
                  状态: '待入职',
                  _candidate: row._id,
                })
              )
                return false;
            }
            if (!c.save(row, patch)) return false;
            show(n === '添加跟进' ? '跟进记录' : n === '设为待入职' ? '入职记录' : '面试记录');
          });
        };
        show('基本信息');
      },
    });
  }
  const commonCandidate = {
    store: '人才库',
    tools: '录入',
    ops: (r) => (r.状态 === '删除' ? '详情 恢复' : '详情 删除'),
    cell: (r, k) =>
      k === '姓名'
        ? action(r.姓名, 'link', '详情')
        : k === '简历' && r.简历
          ? action('查看', 'link', '简历')
          : k === '投递次数'
            ? action(r[k], 'link', '投递记录')
            : undefined,
    actions: {
      录入: editPerson,
      详情: details,
      简历: (r) => dialog('简历 · ' + r.姓名, info(r, '姓名 手机号 性别 学历 工作年限 面试岗位 简历 备注')),
      投递记录: (r) =>
        dialog(
          '投递记录',
          table(
            '投递时间 面试岗位 招聘渠道 招聘者',
            Array.from({ length: +r.投递次数 || 1 }, (_, i) => ({ ...r, 投递时间: i ? date(-30 * i) : r.投递时间 }))
          ),
          null,
          { width: 860 }
        ),
      删除: (r, c) =>
        confirm('删除应聘者', '确定将“' + r.姓名 + '”移入删除列表吗？', () => c.save(r, { 状态: '删除' })),
      恢复: (r, c) => c.save(r, { 状态: '已投递' }),
    },
  };
  register('人才库', () => ({
    ...commonCandidate,
    rows: candidates(),
    size: 20,
    top: (c) =>
      '<section class="panel">' +
      stats(
        Object.fromEntries(
          [...split(stages), '全部'].map((k) => [k, c.all().filter((r) => k === '全部' || k === r.状态).length])
        ),
        c.metric
      ) +
      '</section>',
    filter: (r, c) => c.metric === '全部' || r.状态 === c.metric,
    filters:
      '邀约时间:quick 关键词 部门:@部门 岗位 面试时间:quick 招聘渠道 招聘组 招聘者:@人员 预计入职:quick 面试状态 面试次数:number 面试结果 入职时间:quick 入职次数:number 未入职原因 转正时间:quick 离职时间:quick',
    cols: '序号 姓名 手机号 简历 投递次数 入职次数 投递时间 状态 面试岗位 面试官 招聘组 招聘者 面试时间 面试结果',
  }));
  register('招聘明细', () => ({
    ...commonCandidate,
    rows: candidates(),
    filters:
      '面试状态 面试结果 在职状态 招聘部门:@部门 面试岗位:岗位 招聘组 招聘者:@人员 招聘渠道 未入职原因 应聘者 应聘者手机 邀约时间:range 面试时间:range 入职时间:range 转正时间:range 离职时间:range 面试次数:number 入职次数:number',
    search: '查看',
    cols: '序号 姓名 手机号 简历 面试次数 入职次数 邀约时间 状态 面试岗位 面试官 招聘组 招聘者 面试时间 跟进情况',
  }));
  register('面试日程', () => ({
    ...commonCandidate,
    rows: candidates(),
    tools: '',
    ops: null,
    filters: '范围:我负责的|全部 时间:range',
    defaults: { 范围: '我负责的' },
    search: '查看',
    alias: { 范围: (r) => (r.招聘者 === people[0] || r.面试官 === people[0] ? '我负责的' : '全部'), 应聘者: '姓名' },
    cols: '序号 邀约时间 应聘者 手机号 性别 应聘岗位 招聘部门 面试人 简历',
    cell: (r, k, c) =>
      k === '应聘者'
        ? action(r.姓名, 'link', '详情')
        : k === '应聘岗位'
          ? esc(r.面试岗位)
          : k === '面试人'
            ? esc(r.面试官)
            : commonCandidate.cell(r, k, c),
  }));
  const metrics =
    '当前邀约 当前面试 当前入职 当前到面率 当前入职率 当前离职 月总邀约 月总面试 月总入职 月总到面率 月总入职率 月总离职 月总在职 月总离职率';
  function reportTotals(rows) {
    const totals = {};
    for (const key of split(metrics))
      if (!key.endsWith('率')) totals[key] = rows.reduce((s, r) => s + Number(r[key] || 0), 0);
    const rate = (a, b) => (b ? ((100 * a) / b).toFixed(1) + '%' : '0%');
    for (const prefix of ['当前', '月总']) {
      totals[prefix + '到面率'] = rate(totals[prefix + '面试'], totals[prefix + '邀约']);
      totals[prefix + '入职率'] = rate(totals[prefix + '入职'], totals[prefix + '面试']);
    }
    totals.月总离职率 = rate(totals.月总离职, totals.月总在职 + totals.月总离职);
    return totals;
  }
  function dimensions(c) {
    if (c.tab === '按岗位') return ['招聘岗位', '招聘部门'];
    if (c.state === '按招聘员') return ['招聘者', '招聘组'];
    return c.state === '按招聘组' ? ['招聘组', '招聘大区'] : ['招聘大区'];
  }
  register('招聘报表', () => ({
    tabs: '按招聘 按岗位',
    states: '按招聘员 按招聘组 按招聘大区',
    byState: () => true,
    filters: sharedFilters + ' 内推:check:包含内推',
    search: '查看',
    extra: area,
    actions: areas,
    filter: (r, c) => within(r, c) && (c.q.内推 || r.招聘渠道 !== '内推'),
    alias: { 内推: () => '是' },
    rows: seed(30, (i) => ({
      ...common(i),
      招聘渠道: cycle(choices.招聘渠道, i),
      当前邀约: 15 + i,
      当前面试: 8 + i,
      当前入职: 3 + (i % 4),
      当前离职: i % 2,
      月总邀约: 50 + i,
      月总面试: 30 + i,
      月总入职: 10 + (i % 6),
      月总离职: i % 4,
      月总在职: 26 + i,
    })),
    summarize: (rows, c) => {
      const group = new Map();
      for (const row of rows) {
        const key = dimensions(c)
          .map((k) => row[k])
          .join('/');
        if (!group.has(key)) group.set(key, []);
        group.get(key).push(row);
      }
      return Array.from(group.values(), (rs) => ({ ...rs[0], ...reportTotals(rs) }));
    },
    middle: (c) => {
      const totals = reportTotals(c.filtered);
      return (
        '<section class="panel">' +
        ['当前', '月总']
          .map(
            (prefix) =>
              '<div class="stats">' +
              split(metrics)
                .filter((k) => k.startsWith(prefix))
                .map((k) => '<div><b>' + totals[k] + '</b>' + k + '</div>')
                .join('') +
              '</div>'
          )
          .join('') +
        '</section>'
      );
    },
    cols: (c) => ['序号', ...dimensions(c), ...split(metrics)],
  }));
  register('部门设置', () => ({
    filters: '大区名称 状态',
    search: '查看',
    cols: '大区名称 负责人 状态 创建时间',
    tools: '添加大区',
    ops: '编辑 删除',
    rows: split(choices.招聘大区).map((n, i) => ({
      大区名称: n,
      负责人: people[i],
      状态: '启用',
      创建时间: date(-i - 20),
    })),
    form: '!大区名称 !负责人:@人员 招聘小组:@+招聘组 !状态:~启用|禁用',
    initial: { 创建时间: date() },
  }));
  register('编制管理', () => ({
    filters: '统计时间:range 招聘部门:@部门',
    extra: area,
    filter: within,
    search: '查询',
    states: '全部 有缺编 无缺编 空编制',
    stateKey: '编制状态',
    tools: '导入 导出 添加岗位',
    hint: '<span class="note">新岗位编制请先添加岗位</span>',
    cols: '序号 岗位名称 编制人数 在职人数 缺编人数 招聘部门 负责人 操作人 编制状态 操作时间',
    rows: seed(jobs.length, (i) => ({
      ...common(i),
      岗位名称: jobs[i],
      编制人数: i % 3 === 2 ? 0 : 10,
      在职人数: [7, 10, 0][i % 3],
      缺编人数: i % 3 ? 0 : 3,
      编制状态: cycle('有缺编 无缺编 空编制', i),
    })),
    ops: '查看 更新配置',
    actions: {
      ...areas,
      添加岗位: () => navigate('岗位管理'),
      更新配置: (r, c) =>
        edit('更新配置', '岗位名称:view !编制人数:number 在职人数:view !招聘部门:@部门 !负责人:@人员', r, (v) =>
          c.save(r, {
            ...v,
            缺编人数: Math.max(0, +v.编制人数 - r.在职人数),
            编制状态: +v.编制人数 === 0 ? '空编制' : v.编制人数 > r.在职人数 ? '有缺编' : '无缺编',
            操作时间: date(),
          })
        ),
    },
  }));
})();
