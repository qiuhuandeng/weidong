'use strict';
(() => {
  const {
    $,
    $$,
    esc,
    toast,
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
  const originalAreas = split(choices.招聘大区);
  const recruitmentOptions = () => [...new Set([...originalAreas, ...OA.org.recruitmentAreas()])];
  Object.defineProperty(choices, '招聘大区', { get: recruitmentOptions, configurable: true });
  function recruitingDefaults(row){
    const db=OA.org.snapshot();
    const node=db.nodes[row._node || OA.org.initialId(row.招聘部门,db)];
    if(!node) return row;
    const settings=Object.values(OA.read('rows.部门设置',{})).filter(x=>x?.状态==='启用');
    for(const n of OA.org.path(db,node).reverse()){
      const rule=settings.find(x=>x._node===n.id);
      if(rule && n.enabled) return {...row,招聘大区:n.name,负责人:rule.负责人,
        招聘组:rule.招聘小组?.split('、')[0] || row.招聘组};
    }
    return row;
  }
  const common = (i) => ({
    ...person(i),
    招聘部门: cycle(depts, i),
    招聘岗位: cycle(jobs, i),
    负责人: cycle(people, i + 2),
    招聘大区: cycle(originalAreas, i),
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
                招聘部门: v.用人部门,_node:OA.org.initialId(v.用人部门,OA.org.snapshot()),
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
        edit('分配招聘需求', '!负责人:@人员 !招聘大区 !招聘组 !完成时间:date 备注:area', recruitingDefaults(r), (v) =>
          c.save(r, { ...v, 状态: '招聘中' })
        ),
      完成: (r, c) => confirm('完成招聘', '确定将当前需求标记为已完成吗？', () => c.save(r, { 状态: '已完成' })),
      删除: (r, c) => confirm('删除需求', '确定删除当前招聘需求吗？', () => c.save(r, { 状态: '删除' })),
      恢复: (r, c) => c.save(r, { 状态: '待确认' }),
    },
  }));
  const stages =
    '已投递 已面试 待入职 超期未入职 入职试用 转正 试用离职 待转正离职 删除 不合适 未入职 待面试 待定 合适 转正离职 未面试';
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
      招聘者: i === 1 ? people[0] : cycle(people, i + 3),
      预计入职日期: date(6 - i),
      招聘渠道: cycle(choices.招聘渠道, i),
      未入职原因: i % 11 === 10 ? '个人原因' : '',
      简历: '个人简历',
      跟进情况: i % 2 ? '电话沟通' : '已发送邀约',
      在职状态: cycle(choices.在职状态, i),
    }));
  function candidateStep(r, c, b, after) {
    const command = b.dataset.act || b.dataset.child;
    const name = { 安排面试: '面试', 面试结果: '面试', 添加跟进: '跟进' }[command] || command;
    const specs = {
      跟进: '!跟进类型:~面试|试用期|转正|离职 !跟进内容:area 上传文件:file',
      面试: '!类型选择:~面试安排|面试结果反馈 !面试结果:~合适|不合适|待定|未面试 !面试时间:datetime-local !面试官:@+人员 面试内容:area 面试反馈:area 上传文件:file',
      入职: '!入职结果:~入职试用|未入职 !入职时间:date !未入职原因 备注:area',
      转正: '!转正时间:date 备注:area',
      离职: '!离职类型:~试用期离职|转正离职 !离职时间:date !离职原因:area',
    };
    const initial = {
      类型选择: command === '面试结果' ? '面试结果反馈' : '面试安排',
      面试时间: r.面试时间,
      面试官: r.面试官,
      入职时间: date(),
      转正时间: date(),
      离职时间: date(),
      离职类型: r.状态 === '转正' ? '转正离职' : '试用期离职',
    };
    edit(
      name === '面试' ? '面试结果' : name,
      specs[name],
      initial,
      (v, f, parent) => {
        const patch = { ...v };
        // 从招聘直接入职也复用正式建档、复聘和证件核验，关闭子层后保留招聘表单。
        if (name === '入职' && v.入职结果 === '入职试用') {
          OA.openModule('people',() => OA.hireCandidate(r,v,c,parent));
          return false;
        }
        if (r._staff && name === '离职') {
          OA.openModule('people',() => OA.departCandidate(r,v,c,parent));
          return false;
        }
        if (name === '跟进') {
          patch.跟进情况 = v.跟进内容;
          patch._notes = [
            { 时间: date(), 跟进人: people[0], 跟进情况: v.跟进内容, ...v },
            ...(r._notes || (r.跟进情况 ? [{ 时间: r.邀约时间, 跟进人: r.招聘者, 跟进情况: r.跟进情况 }] : [])),
          ];
        }
        if (name === '面试') {
          const scheduled = v.类型选择 === '面试安排',
            history = r._interviews || [];
          const pending = history[0]?.面试结果 === '待面试' && !scheduled;
          patch.面试结果 = scheduled ? '待面试' : v.面试结果;
          patch.面试状态 = scheduled ? '已邀约' : '已面试';
          patch.状态 = patch.面试结果;
          patch.面试次数 = Number(r.面试次数 || 0) + (pending ? 0 : 1);
          patch._interviews = [
            {
              ...(pending ? history[0] : {}),
              ...v,
              面试岗位: r.面试岗位,
              面试评价: v.面试反馈 || v.面试内容,
              面试结果: patch.面试结果,
            },
            ...history.slice(pending ? 1 : 0),
          ];
        }
        if (name === '入职') {
          const key = 'ncandidate' + r._id, pending = OA.read('rows.入职管理',{})[key];
          if (pending?.状态 === '已入职') return OA.org.problem('该候选人已入职，请刷新后核对');
          const updates = pending?.状态 === '待入职' ?
            [['入职管理',key,{ 状态:'已取消入职', 取消原因:v.未入职原因 }]] : [];
          return OA.org.saveLinked(updates,() => c.save(r,{
            ...patch, 状态:'未入职', 在职状态:'未入职', 入职时间:'', 转正时间:'', 离职时间:'',
            _entries:[v,...(r._entries || [])],
          }));
        }
        if (name === '转正') patch.状态 = patch.在职状态 = '转正';
        if (name === '离职') {
          patch.状态 = v.离职类型 === '转正离职' ? '转正离职' : '试用离职';
          patch.在职状态 = '离职';
        }
        if (r._staff && name === '转正') {
          const p = OA.org.staff().find((x) => x._id === r._staff);
          if (!p?._active || p.入职时间 !== r.入职时间 || v.转正时间 < p.入职时间 || v.转正时间 > date())
            return OA.org.problem('请核对当前任职和转正日期');
          return OA.org.saveLinked([['员工档案',p._id,{ 转正时间:v.转正时间, 状态:'转正' }]],() => c.save(r,patch));
        }
        if (!c.save(r, patch)) return false;
        after?.(name === '跟进' ? '跟进记录' : '面试记录');
      },
      {
        init(f) {
          const show = (key, on) => {
            for (const el of $$('[name="' + key + '"]', f)) {
              el.closest('.field').hidden = !on;
              el.disabled = !on;
            }
          };
          function refresh() {
            const v = values(f);
            if (name === '面试') {
              show('面试内容', v.类型选择 === '面试安排');
              for (const key of ['面试结果', '面试反馈', '上传文件']) show(key, v.类型选择 === '面试结果反馈');
            }
            if (name === '入职') {
              $('button[type=submit]',f).textContent = v.入职结果 === '入职试用' ? '下一步' : '确定';
              show('入职时间', v.入职结果 === '入职试用');
              show('未入职原因', v.入职结果 === '未入职');
            }
          }
          f.onchange = refresh;
          refresh();
        },
      }
    );
  }
  function candidateOps(r) {
    if (r.状态 === '删除') return '查看 恢复';
    const extra =
      {
        入职试用: '转正 离职',
        转正: '离职',
        合适: '入职',
        待入职: '入职',
        超期未入职: '入职',
        已面试: '面试 入职',
        待定: '面试',
        已投递: '面试',
        待面试: '面试',
        未面试: '面试',
      }[r.状态] || '';
    return '查看 跟进 ' + extra + ' 编辑' + (['待面试', '已投递'].includes(r.状态) ? ' 删除' : '');
  }
  const candidateForm =
    '!姓名 !手机号:tel 性别:女|男 年龄:number 学历:高中|大专|本科|硕士|其他 工作年限:number !招聘部门:@部门 !面试岗位:岗位 招聘渠道 招聘组 招聘者:@人员 投递时间:date 邀约时间:date 面试时间:datetime-local 面试官:@+人员 简历:file 备注:area';
  function startEntry(_, c) {
    edit(
      '添加招聘信息',
      '!手机:tel:请输入手机号',
      {},
      (v) => {
        if (!/^1\d{10}$/.test(v.手机)) {
          toast('请输入正确的手机号', true);
          return false;
        }
        editPerson(
          c.data.find((x) => x.手机号 === v.手机),
          c,
          v.手机
        );
      },
      { ok: '确认', cancel: '返回' }
    );
  }
  function editPerson(r, c, phone) {
    return edit(
      '填写招聘信息',
      candidateForm,
      r || { 手机号: phone, 投递时间: date(), 招聘者: people[0] },
      (v) => {
        if (!v.简历) v.简历 = r?.简历 || '';
        return c.save(r, {
          ...(!r
            ? {
                状态: v.面试时间 ? '待面试' : '已投递',
                投递次数: 1,
                面试次数: 0,
                入职次数: 0,
                面试状态: v.面试时间 ? '已邀约' : '已投递',
              }
            : {}),
          ...v,
          岗位: v.面试岗位,
          部门: v.招聘部门,
        });
      },
      { width: 860 }
    );
  }
  function details(r, c, first = '基本信息') {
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
                    '时间 跟进人 跟进类型 跟进情况 上传文件',
                    row._notes || [{ 时间: row.邀约时间, 跟进人: row.招聘者, 跟进情况: row.跟进情况 }]
                  )
                : n === '面试记录'
                  ? table('面试时间 面试岗位 面试官 面试结果 面试评价', row._interviews || (+row.面试次数 ? [row] : []))
                  : info(row, '入职次数 预计入职日期 入职时间 转正时间 离职时间 未入职原因') +
                    table('入职结果 入职时间 未入职原因 备注', row._entries || []);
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
          if (n !== '设为待入职') return candidateStep(row, c, b, show);
          if (row._staff && OA.org.staff().some((x) => x._id === row._staff && x._active))
            return OA.org.problem('该候选人已在职，请查看入职记录');
          edit(n, '!预计入职日期:date !招聘部门:@部门 !面试岗位:岗位 备注:area', row, (v) => {
            const patch = {
              ...v,
              状态: '待入职',
              邀约时间: row.邀约时间,
              面试时间: row.面试时间,
              招聘者: row.招聘者,
              跟进情况: row.跟进情况,
              简历: row.简历,
            };
            const key = 'ncandidate' + row._id;
            const current = OA.read('rows.入职管理',{})[key];
            if (current?.状态 === '待入职') return OA.org.problem('已在待入职名单，请勿重复添加');
            if (current?.状态 === '已入职' && current._staff !== row._staff)
              return OA.org.problem('该候选人已完成入职，请刷新后核对');
            const entry = {
              姓名:row.姓名, 手机号:row.手机号, 部门:v.招聘部门, 岗位:v.面试岗位, 录用日期:date(),
              预计入职日期:v.预计入职日期, 四要素验证:'未验证', 入职登记表:'未填写',
              实人认证:'未认证', 状态:'待入职', _candidate:row._id, _staff:row._staff, _count:row.入职次数,
              取消原因:'', 转正时间:'', 离职时间:'', 备注:v.备注,
            };
            if (!OA.org.saveLinked([['入职管理',key,entry]],() => c.save(row,patch))) return false;
            show('入职记录');
          });
        };
        show(first);
      },
    });
  }
  // 入职管理从当前页面挑选候选人，复用人才库原有的详情及待入职操作。
  OA.selectCandidate = (done) => {
    const store = dataset('人才库', candidates());
    dialog(
      '人才库',
      '<div class="tools"><input type="search" placeholder="姓名或手机号" aria-label="搜索候选人"></div><div data-options></div>',
      null,
      {
        width: 860,
        init(f) {
          const input = OA.$('input', f),
            box = OA.$('[data-options]', f);
          function draw() {
            const rows = store
              .all()
              .filter((r) => r.状态 !== '删除' && [r.姓名, r.手机号].join(' ').includes(input.value.trim()));
            box.innerHTML = table('姓名 手机号 招聘部门 面试岗位 状态 操作', rows, (r, k) =>
              k === '操作' ? button('查看', 'link', 'data-option="' + OA.esc(r._id) + '"') : OA.esc(r[k] || '—')
            );
          }
          const c = {
            find: (id) => store.all().find((r) => r._id === id),
            save: (row, patch) => {
              if (!store.change([row], patch)) return false;
              done();
              draw();
              OA.toast('已保存');
              return true;
            },
          };
          input.oninput = draw;
          box.onclick = (e) => {
            const id = e.target.closest('[data-option]')?.dataset.option;
            if (id) details(c.find(id), c);
          };
          draw();
        },
      }
    );
  };
  const commonCandidate = {
    store: '人才库',
    tools: '录入',
    ops: (r) => (r.状态 === '删除' ? '详情 恢复' : '详情 删除'),
    cell: (r, k) =>
      k === '姓名'
        ? action(r.姓名, 'link', '详情')
        : k === '简历' && r.简历
          ? action('简历', 'link', '简历')
          : ['面试次数', '入职次数'].includes(k)
            ? action(r[k] || 0, 'link', k.slice(0, 2) + '记录')
            : k === '投递次数'
              ? action(r[k], 'link', '投递记录')
              : undefined,
    actions: {
      录入: startEntry,
      编辑: (r, c) => editPerson(r, c),
      详情: (r, c) => details(r, c),
      查看: (r, c) => details(r, c),
      面试记录: (r, c) => details(r, c, '面试记录'),
      入职记录: (r, c) => details(r, c, '入职记录'),
      ...Object.fromEntries(split('跟进 面试 入职 转正 离职').map((k) => [k, candidateStep])),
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
    ops: candidateOps,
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
    defaults: { 范围: '我负责的', 时间: date(), 时间止: date() },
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
    if (c.tab === '按岗位') return ['岗位'];
    if (c.state === '按招聘员') return ['招聘者', '招聘组'];
    return c.state === '按招聘组' ? ['招聘组'] : ['招聘大区'];
  }
  register('招聘报表', () => ({
    tabs: '按招聘 按岗位',
    states: '按招聘员 按招聘组 按招聘大区',
    byState: () => true,
    showStates: (c) => c.tab === '按招聘',
    defaults: { 统计时间: date(), 统计时间止: date() },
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
  register('招聘配置', () => {
    const original = originalAreas;
    const base = original.map((n, i) => ({ 大区名称: n, 负责人: people[i], 状态: '启用', 创建时间: date(-20 - i) }));
    return {
      store:'部门设置',filters: '大区名称 状态',
      search: '查看',
      cols: '序号 大区名称 负责人 招聘小组 状态 创建时间',
      tools: '关联大区',
      ops: '编辑 解除关联',
      rows: base,
      all: () => {
        const db = OA.org.snapshot();
        return dataset('部门设置', base)
          .all()
          .map((r) => ({ ...r, 大区名称: db.nodes[r._node]?.name || r.大区名称 }));
      },
      actions: {
        关联大区: (_, c) => {
          const db = OA.org.snapshot();
          return dialog(
            '关联大区',
            OA.org.form(
              OA.org.select(
                '大区名称',
                OA.org.orgOptions(db, (n) => n.parent && !OA.org.storeOf(db,n))
              ) + fields('!负责人:@人员 招聘小组:@+招聘组 !状态:~启用|禁用', { 状态: '启用' })
            ),
            (v) => {
              if (c.all().some((x) => x._node === v.大区名称)) return OA.org.problem('该区域已经关联');
              return c.save(null, { ...v, _node: v.大区名称, 大区名称: db.nodes[v.大区名称].name, 创建时间: date() });
            },
            { ok: '保存' }
          );
        },
        编辑: (r, c) =>
          edit('编辑招聘配置', '大区名称:view !负责人:@人员 招聘小组:@+招聘组 !状态:~启用|禁用', r, (v) =>
            c.save(r, v)
          ),
        解除关联: (r, c) => confirm('解除招聘关联', '仅移除此项招聘配置，保留集团组织。', () => c.save(r, null)),
      },
    };
  });
  function capacityStatus(r) {
    return r.编制状态 === '禁用' ? '禁用' : '启用';
  }
  const capacityInfo = (r) => ({ ...r, 当前编制: r.编制人数, 所属部门: r.招聘部门, 编制状态: capacityStatus(r) });
  function adjustCapacity(r, c) {
    const line = (n) =>
      '<label class="check"><input type="radio" name="调整方式" value="' +
      n +
      '" ' +
      (n === '增加' ? 'checked' : '') +
      '>' +
      n +
      '</label>' +
      '<input type="number" required name="' +
      n +
      '" aria-label="' +
      n +
      '人数" min="1" step="1" ' +
      (n === '减少' ? 'disabled max="' + Number(r.编制人数) + '"' : '') +
      '> 人';
    dialog(
      '更新配置',
      '<div class="form">' +
        fields('所属部门:view 岗位名称:view 当前编制:view 在职人数:view', capacityInfo(r)) +
        '<div class="field"><span class="label required">编制调整：</span><div class="control capacity">' +
        line('增加') +
        line('减少') +
        '</div></div>' +
        fields('!编制调整说明:area') +
        '<small class="muted" data-count></small></div>',
      (v) => {
        const delta = Number(v[v.调整方式]),
          total = Number(r.编制人数) + (v.调整方式 === '增加' ? delta : -delta);
        if (!Number.isSafeInteger(total) || total < 0 || !Number.isInteger(delta) || delta < 1) {
          toast('请填写有效的调整人数，编制不能小于零', true);
          return false;
        }
        const time = date() + ' ' + new Date().toTimeString().slice(0, 8);
        const log = {
          时间: time,
          说明: v.编制调整说明,
          内容: r.岗位名称 + '编制' + v.调整方式 + delta + '人，调整后编制为' + total + '人',
        };
        return c.save(r, {
          编制人数: total,
          缺编人数: Math.max(0, total - Number(r.在职人数)),
          操作人: people[0],
          操作时间: time,
          _history: [log, ...(r._history || [])],
        });
      },
      {
        init(f) {
          const el = $('textarea', f);
          el.maxLength = 18;
          el.oninput = () => ($('[data-count]', f).textContent = el.value.length + ' / 18');
          el.oninput();
          f.onchange = (e) => {
            if (e.target.name === '调整方式')
              $$('input[type=number]', f).forEach((x) => (x.disabled = x.name !== e.target.value));
          };
        },
      }
    );
  }
  function capacityHistory(r) {
    const history = (r._history || [])
      .map(
        (x) =>
          '<li><b>编制更新</b>　' + esc(x.时间) + '<p>' + esc(x.内容) + '</p>编制调整说明：' + esc(x.说明) + '</li>'
      )
      .join('');
    dialog(
      '查看',
      '<h3>岗位编制情况</h3>' +
        table('岗位名称 编制人数 在职人数 缺编人数 所属部门 负责人 编制状态 操作时间', [capacityInfo(r)]) +
        '<h3>操作记录</h3><ol class="timeline">' +
        history +
        '<li><b>创建岗位编制</b>　' +
        esc(r.创建时间 || '') +
        '</li></ol>',
      null,
      { width: 860 }
    );
  }
  // 编制按组织和岗位单独建档。仅为旧原型中已关联部门的岗位还原原有编制。
  function positions() {
    const db=OA.org.snapshot(), staff=OA.org.staff(db), catalog=OA.positions.all({includeDeleted:true});
    const byId=new Map(catalog.flatMap(job=>job.ids.map(id=>[id,job])));
    const initial=OA.positions.capacitySeeds().flatMap(([jobId,scope])=>{
      const job=byId.get(jobId);
      if (!job) return [];
      const added=jobId.startsWith('n'), i=added?0:Number(jobId)-1;
      return scope.split('、').map((dept,k)=>{
        const key=added?'job-'+jobId:jobId;
        return {...common(i),_id:k?key+'-'+k:key,jobId,岗位名称:job.岗位名称,
          编制人数:added || i%3===2?0:10,招聘部门:dept,
          node:dept===depts[i]?'d'+i:OA.org.initialId(dept,db),编制状态:'启用',
          创建时间:OA.org.sampleOffset(-i-1),操作时间:OA.org.sampleOffset(-i)};
      });
    });
    return dataset('编制管理',initial).all().map(r=>{
      const job=byId.get(r.jobId), node=db.nodes[r.node];
      const names=[job?.岗位名称 || r.岗位名称,...(job?.aliases || [])];
      const active=staff.filter(p=>p._active && names.includes(p.岗位) && (node?p._node===node.id:p.部门===r.招聘部门)).length;
      return {...r,岗位名称:names[0],招聘部门:node?.name || r.招聘部门,在职人数:active,
        缺编人数:Math.max(0,r.编制人数-active)};
    });
  }
  function addCapacity(_,c) {
    edit('新增编制','!招聘部门:@部门 !岗位名称:岗位 !编制人数:number 负责人:@人员 招聘大区 招聘组',
      {编制人数:1},v=>{
        const db=OA.org.snapshot(),node=OA.org.initialId(v.招聘部门,db),job=OA.positions.get(v.岗位名称);
        if(!node || !job) return OA.org.problem('请选择招聘部门和岗位');
        if(!Number.isSafeInteger(+v.编制人数) || +v.编制人数<0) return OA.org.problem('编制人数应为非负整数');
        if(c.all().some(x=>x.node===node && x.岗位名称===job.岗位名称)) return OA.org.problem('该部门已有此岗位编制，可在列表中更新配置');
        c.state='全部';
        return c.save(null,{...v,node,jobId:job._id,编制人数:+v.编制人数,编制状态:'启用',
          创建时间:date(),操作时间:date(),操作人:people[0]});
      },{ok:'保存'});
  }
  register('编制管理', () => ({
    filters: '统计时间:range 招聘部门:@部门',
    extra: area,
    filter: within,
    search: '查询',
    states: '全部 有缺编 无缺编 空编制',
    byState: (r, c) => c.state === (+r.编制人数 === 0 ? '空编制' : +r.编制人数 > +r.在职人数 ? '有缺编' : '无缺编'),
    cell: (r, k) => (k === '编制状态' ? OA.status(capacityStatus(r)) : undefined),
    disabled: (r, a) => a === '更新配置' && capacityStatus(r) === '禁用',
    tools: '新增编制 导入 导出',
    cols: '序号 岗位名称 编制人数 在职人数 缺编人数 招聘部门 负责人 操作人 编制状态 操作时间',
    all: positions,
    ops: '查看 更新配置',
    actions: {
      ...areas,
      新增编制: addCapacity,
      更新配置: adjustCapacity,
      查看: capacityHistory,
    },
  }));
})();
