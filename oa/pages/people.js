'use strict';
(() => {
  const {
    $,
    $$,
    esc,
    toast,
    read,
    write,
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
    values,
    table,
    info,
    dialog,
    edit,
    confirm,
    picker,
    register,
    seed,
    cycle,
    person,
    dataset,
    status,
  } = OA;
  const staff = () =>
    seed(26, (i) => ({
      ...person(i),
      性别: i % 3 ? '女' : '男',
      出生日期: date(-9500 - i * 63),
      学历: cycle('本科 大专 硕士', i),
      紧急联系人: cycle(people, i + 4),
      联系地址: '广州市天河区',
      钱包状态: cycle(choices.钱包状态, i),
      有效合同状态: cycle(choices.合同状态, i),
      劳动合同: i % 4 === 1 ? '' : '劳动合同 ' + (1000 + i),
      合同开始日期: date(-320 - i),
      合同结束日期: date(410 - i),
      状态: cycle('在职 试用 转正 在职 离职', i),
      离职时间: i % 5 === 4 ? date(-i) : '',
      开户银行: '招商银行',
      开户支行: '广州分行',
      社保方案: '广州社保',
      薪酬方案: cycle(choices.薪酬方案, i),
      转正时间: i % 5 === 1 ? '' : date(-270 - i * 20),
    }));
  const sections = {
    基本信息: '姓名 手机号 性别 出生日期 身份证 学历 联系地址 紧急联系人',
    工作信息: '钉钉ID 部门 岗位 状态 入职时间 转正时间 离职时间',
    薪资信息: '银行卡号 开户银行 开户支行 社保方案 薪酬方案 钱包状态',
    劳动合同: '有效合同状态 劳动合同 合同开始日期 合同结束日期',
    数字资产: '钉钉ID 钱包状态 业务系统 业务账号 账号状态',
  };
  const fieldNames = Object.values(sections).join(' ').split(' ');
  const formSpec = (k) =>
    ({
      ...Object.fromEntries(
        split('入职时间 转正时间 离职时间 出生日期 合同开始日期 合同结束日期').map((n) => [n, n + ':date'])
      ),
      姓名: '!姓名',
      手机号: '!手机号:tel',
      性别: '性别:女|男',
      部门: '部门:@部门',
      状态: '状态:员工状态',
      有效合同状态: '有效合同状态:合同状态',
      劳动合同: '劳动合同:file',
    })[k] || k;
  function profile(r, c, first = '基本信息') {
    dialog('员工档案 · ' + r.姓名, tabBar(Object.keys(sections), first, 'section') + '<div data-body></div>', null, {
      width: 860,
      init(f) {
        const render = (k) => {
          const row = c.find(r._id);
          $$('[data-section]', f).forEach((b) => b.setAttribute('aria-selected', b.dataset.section === k));
          const cols = split(sections[k]).filter((n) => read('profileFields', fieldNames).includes(n));
          $('[data-body]', f).innerHTML =
            '<div class="toolbar"><h3>' +
            k +
            '</h3>' +
            button(
              k === '数字资产' ? (row.账号状态 === '启用' ? '禁用账户' : '开通账户') : '编辑',
              'primary',
              'data-edit'
            ) +
            '</div>' +
            info(row, cols) +
            (k === '工作信息'
              ? '<h3>变更记录</h3>' + table('日期 部门 岗位 状态', row._changes || [{ ...row, 日期: row.入职时间 }])
              : '');
          $('[data-edit]', f).onclick = () => {
            const save = (v) => {
              if (!c.save(row, v)) return false;
              render(k);
            };
            if (k === '数字资产' && row.账号状态 === '启用')
              return confirm('禁用账户', '确认禁用本地业务账户吗？', () => save({ 账号状态: '禁用' }));
            if (k === '数字资产')
              return edit('开通账户', '!业务系统 !业务账号 !角色', row, (v) => save({ ...v, 账号状态: '启用' }));
            edit(
              '编辑' + k,
              cols.map(formSpec),
              row,
              (v) => {
                if (k === '工作信息') v._changes = [{ ...v, 日期: date() }, ...(row._changes || [])];
                if (k === '劳动合同' && !v.劳动合同) v.劳动合同 = row.劳动合同;
                return save(v);
              },
              { width: 860, ok: '保存' }
            );
          };
        };
        $$('[data-section]', f).forEach((b) => (b.onclick = () => render(b.dataset.section)));
        render(first);
      },
    });
  }
  register('员工档案', () => ({
    rows: staff(),
    size: 20,
    filters:
      '入职时间:quick 关键词 钱包状态 合同状态 转正时间:quick 钉钉ID:text:请输入完整的钉钉ID 部门:@部门 岗位 离职时间:quick 状态:员工状态',
    search: '查看',
    tools: '导出 导入 员工档案字段配置',
    ops: '查看',
    cols: '序号 姓名 钉钉ID 手机号 岗位 部门 入职时间 转正时间 离职时间 有效合同状态 劳动合同 钱包状态 状态',
    cell: (r, k) => (k === '劳动合同' && r[k] ? action('查看合同') : undefined),
    actions: {
      查看: (r, c) => profile(r, c),
      查看合同: (r, c) => profile(r, c, '劳动合同'),
      员工档案字段配置: () =>
        picker('档案字段', [...new Set(fieldNames)], read('profileFields', fieldNames).join('、'), (v) => {
          if (!v.includes('姓名')) {
            toast('请保留姓名字段', true);
            return false;
          }
          if (!write('profileFields', v.split('、'))) return false;
          toast('字段配置已保存');
        }),
    },
  }));
  function onboard(r, c) {
    return edit(
      '确认入职',
      '#基本信息 !姓名 !手机号:tel 性别:女|男 身份证 钉钉ID #工作信息 !入职时间:date !部门:@部门 !岗位 上级:@人员 试用期:一个月|三个月|六个月 转正时间:date 备注:area',
      { ...r, 入职时间: date() },
      (v) => {
        const db = dataset('员工档案', []);
        if (!db.change([{ _id: 'nnew' + r._id }], { ...v, 状态: '试用', 钱包状态: '未开通', 有效合同状态: '未签署' }))
          return false;
        if (
          r._candidate &&
          !dataset('人才库', []).change([{ _id: r._candidate }], { 状态: '入职试用', 入职时间: v.入职时间 })
        )
          return false;
        return c.save(r, { 状态: '已入职', ...v }, '已入职，员工档案已创建');
      },
      { width: 860 }
    );
  }
  register('入职管理', () => ({
    tabs: '待入职 已取消入职',
    filter: (r, c) => r.状态 === c.tab,
    filters: '录用日期:quick 关键词:text:搜索姓名或手机号 四要素验证 登记表状态 预计入职:quick 最近登记:quick',
    search: '查看',
    hint: '<span class="note">可在 ' + action('人才库') + ' 中将候选人设为待入职。</span>',
    cols: (c) =>
      '序号 姓名 手机号 录用日期 预计入职日期 四要素验证 入职登记表 最近登记日期 实人认证' +
      (c.tab === '已取消入职' ? ' 取消原因' : ''),
    rows: seed(8, (i) => ({
      ...person(i + 9),
      录用日期: date(-i - 1),
      预计入职日期: date(i + 1),
      最近登记日期: date(-i),
      四要素验证: i % 2 ? '已通过' : '未验证',
      入职登记表: i % 3 ? '已提交' : '未填写',
      实人认证: i % 2 ? '已认证' : '未认证',
      状态: i < 6 ? '待入职' : '已取消入职',
      取消原因: i >= 6 ? '个人原因' : '',
    })),
    cell: (r, k) =>
      k === '四要素验证' && r[k] === '未验证'
        ? status(r[k]) + ' ' + action('跳过')
        : k === '入职登记表'
          ? action(r[k], 'link', '登记表')
          : undefined,
    ops: (r) => (r.状态 === '待入职' ? '确认入职 取消入职' : '恢复待入职'),
    actions: {
      人才库: () => navigate('人才库'),
      确认入职: onboard,
      登记表: (r, c) =>
        edit(
          '入职登记表',
          '!姓名 !手机号:tel 身份证 性别:女|男 部门:@部门 岗位 学历 联系地址 紧急联系人 联系电话',
          r,
          (v) => c.save(r, { ...v, 最近登记日期: date(), 入职登记表: '已提交' }),
          { width: 860 }
        ),
      跳过: (r, c) => confirm('跳过验证', '确定跳过该成员的四要素验证吗？', () => c.save(r, { 四要素验证: '已跳过' })),
      取消入职: (r, c) =>
        edit('取消入职', '姓名:view !取消原因:area', r, (v) => c.save(r, { ...v, 状态: '已取消入职' })),
      恢复待入职: (r, c) => c.save(r, { 状态: '待入职', 取消原因: '' }),
    },
  }));
  const transferCols =
    '序号 钉钉审批编号 标题 审批状态 审批结果 发起时间 完成时间 耗时 发起人钉钉ID 发起人工号 发起人姓名 发起人部门 审批记录(含处理人钉钉ID) 申请事项 历史审批人 实际申请人 入职日期 原部门 原职位 原岗位职级 原主部门 转入部门 转入职位 岗位等级 生效日期';
  register('调动记录', () => ({
    filters: '原部门:@部门 转入部门:@部门 审批状态 关键词 生效时间:date',
    defaults: { 审批状态: '已完成' },
    search: '查看',
    tools: '导出 自定义列',
    hint: '<span class="note">每天凌晨 3:30 同步钉钉岗位调动类审批单数据</span>',
    cols: transferCols,
    groups: { 基础: '钉钉审批编号 标题', 审批: split(transferCols).slice(3, 13), 内容: split(transferCols).slice(13) },
    rows: seed(16, (i) => {
      let p = person(i);
      return {
        ...p,
        钉钉审批编号: 'DD' + (300121 + i),
        标题: p.姓名 + '岗位调动申请',
        审批状态: i === 12 ? '审批中' : '已完成',
        审批结果: i === 12 ? '待处理' : '同意',
        发起时间: date(-i - 5),
        完成时间: date(-i - 4),
        耗时: '1天',
        发起人钉钉ID: p.钉钉ID,
        发起人工号: p.ID,
        发起人姓名: p.姓名,
        发起人部门: p.部门,
        '审批记录(含处理人钉钉ID)': '同意',
        申请事项: '岗位调动',
        历史审批人: people[i + 2],
        实际申请人: p.姓名,
        原部门: p.部门,
        原职位: p.岗位,
        原岗位职级: 'P2',
        原主部门: p.部门,
        转入部门: cycle(depts, i + 2),
        转入职位: cycle(jobs, i + 2),
        岗位等级: 'P3',
        生效日期: date(-i),
      };
    }),
    cell: (r, k) => (k === '标题' ? action(r[k], 'link', '详情') : undefined),
  }));
  const reasons = () => read('reasons', ['个人发展', '家庭原因', '合同到期', '试用不通过', '其他']);
  function leaveForm(r, c) {
    return edit(
      r ? '修改离职信息' : '办理离职',
      '!姓名:@人员 !离职日期:date !离职类型:主动离职|被动离职 !离职原因:' +
        reasons().join('|') +
        ' 离职备注:area 附件:file',
      r || { 离职日期: date() },
      (v) => {
        const p = person(people.indexOf(v.姓名));
        return c.save(r, {
          ...(!r ? { 部门: p.部门, 岗位: p.岗位, 入职日期: p.入职日期, 上级: people[1], 离职前工作状态: '在职' } : {}),
          ...v,
          离职确认: '待确认',
          附件: v.附件 || r?.附件 || '',
        });
      },
      { width: 860 }
    );
  }
  register('离职管理', () => ({
    tabs: '疑似离职记录 离职管理',
    defaultTab: '离职管理',
    states: '未确认 已确认 全部',
    byState: (r, c) => r.离职确认 === (c.state === '未确认' ? '待确认' : c.state),
    filter: (r, c) => (c.tab === '离职管理' ? !r._suspect : r._suspect),
    filters: '离职日期:quick 姓名 部门:@部门',
    search: '查看',
    tools: '办理离职 离职原因管理 一键更新',
    cols: '序号 姓名 部门 岗位 上级 离职前工作状态 离职确认 入职日期 离职日期 离职类型 离职原因 离职备注 附件',
    rows: seed(18, (i) => ({
      ...person(i),
      上级: people[i + 3],
      离职前工作状态: '在职',
      离职确认: i % 3 ? '待确认' : '已确认',
      离职日期: date(-i),
      离职类型: i % 2 ? '主动离职' : '被动离职',
      离职原因: cycle(reasons(), i),
      _suspect: i >= 12,
    })),
    ops: (r) => (r.离职确认 === '已确认' ? '查看' : '更新钉钉离职信息 修改离职信息 确认离职信息'),
    actions: {
      办理离职: (_, c) => {
        c.tab = '离职管理';
        c.state = '未确认';
        c.reset();
        leaveForm(null, c);
      },
      修改离职信息: leaveForm,
      更新钉钉离职信息: (r, c) =>
        confirm('更新钉钉离职信息', '更新本地模拟的离职信息吗？', () =>
          c.save(r, { 离职前工作状态: '已离职', _suspect: false })
        ),
      确认离职信息: (r, c) =>
        confirm('确认离职信息', '确定 ' + r.姓名 + ' 于 ' + r.离职日期 + ' 离职吗？', () => {
          const db = dataset('员工档案', staff()),
            match = db.all().find((p) => p.姓名 === r.姓名);
          if (match && !db.change([match], { 离职时间: r.离职日期, 状态: '离职' })) return false;
          return c.save(r, { 离职确认: '已确认', _suspect: false });
        }),
      离职原因管理: () => {
        let arr = reasons();
        dialog(
          '离职原因管理',
          '<div class="tools"><input placeholder="离职原因">' +
            button('添加', 'primary', 'data-add') +
            '</div><div data-reasons></div>',
          () => write('reasons', arr),
          {
            init(f) {
              const show = () =>
                ($('[data-reasons]', f).innerHTML = arr
                  .map(
                    (a, i) =>
                      '<div class="line hstack"><span class="push">' +
                      esc(a) +
                      '</span>' +
                      button('删除', 'link danger', 'data-index="' + i + '"') +
                      '</div>'
                  )
                  .join(''));
              f.onclick = (e) => {
                const b = e.target.closest('button');
                if (!b) return;
                const input = $('input', f);
                if (b.hasAttribute('data-add') && input.value.trim()) {
                  arr.push(input.value.trim());
                  input.value = '';
                  show();
                }
                if (b.dataset.index !== undefined && arr.length > 1) {
                  arr.splice(+b.dataset.index, 1);
                  show();
                }
              };
              show();
            },
          }
        );
      },
    },
  }));
})();
