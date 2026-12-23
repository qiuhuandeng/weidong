'use strict';
(() => {
  const {
    $,
    $$,
    esc,
    read,
    write,
    navigate,
    page,
    fields,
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
    status,
  } = OA;
  const staff = () =>
    seed(26, (i) => ({
      ...OA.staffBase(i),
      出生日期: date(-9500 - i * 63),
      学历: cycle('本科 大专 硕士', i),
      紧急联系人: cycle(people, i + 4),
      联系地址: '广州市天河区',
      钱包状态: cycle(choices.钱包状态, i),
      劳动合同: i % 4 === 1 ? '' : '劳动合同 ' + (1000 + i),
      合同开始日期: date(-320 - i),
      合同结束日期: date(410 - i),
      社保方案: '广州社保',
      薪酬方案: cycle(choices.薪酬方案, i),
    }));
  const sections = {
    基本信息:
      '姓名 手机号 钉钉ID 身份证 部门 岗位 性别 带教人 成才部门 入职时间 转正时间 离职时间 状态 银行卡号 开户银行 开户支行 银行行号',
    社保: '社保方案 缴纳规则 基本养老保险（个人） 基本医疗保险费（个人） 失业保险费（个人） 住房公积金（个人） 其他（个人） 公司社保部分 社保起始缴纳月 社保停止缴纳月 社保账号',
    个税信息: '报税主体 底薪免税额度 绩效免税额度',
    工作经历: '首次参加工作时间 工作单位 工作时间 职务 离职原因 直属上级 直属上级联系方式',
    学历信息: '毕业院校 时间 所学专业 学历',
    紧急联系人: '紧急联系人 联系人关系 联系电话',
    家庭信息: '婚姻状况 有无子女 家庭成员姓名 家庭关系 工作单位/职务 联系方式',
    个人材料: '身份证正面 身份证反面 学历证明 个人简历 其他材料',
  };
  const archive = {
    基本信息: '姓名 手机号 钉钉ID 性别 身份证',
    工作信息: '部门 岗位 入职时间 转正时间 离职时间 状态 带教人',
    个人信息: '出生日期 联系地址',
    学历信息: sections.学历信息,
    银行卡信息: '银行卡号 开户银行 开户支行 银行行号',
    合同信息: '有效合同状态 劳动合同 合同开始日期 合同结束日期',
    紧急联系人: sections.紧急联系人,
    家庭信息: sections.家庭信息,
    个人材料: sections.个人材料,
  };
  const titles = {
    手机号: '手机',
    部门: '所属部门',
    银行卡号: '银行卡',
    社保方案: '参保方案',
    联系人关系: '关系',
    家庭关系: '关系',
  };
  function spec(n) {
    const explicit = {
      姓名: '!姓名',
      手机号: '!手机号:tel',
      部门: '部门:@部门',
      带教人: '带教人:@人员',
      成才部门: '成才部门:@部门',
      性别: '性别:女|男',
      状态: '状态:员工状态',
      缴纳规则: '缴纳规则:按方案|自定义',
      社保方案: '社保方案:广州社保|深圳社保|杭州社保|总部社保',
      婚姻状况: '婚姻状况:未婚|已婚|其他',
      有无子女: '有无子女:有|无',
    };
    if (explicit[n]) return explicit[n];
    if (sections.个人材料.split(' ').includes(n)) return n + ':file';
    if (/缴纳月$/.test(n)) return n + ':month';
    if (/^(入职时间|转正时间|离职时间|出生日期|首次参加工作时间)$/.test(n)) return n + ':date';
    if (/个人）|社保部分|额度/.test(n)) return n + ':number';
    return n;
  }
  const profileTabs = '档案 薪资 面试记录 操作日志 基础档案 历史岗位 历史薪资 在岗记录 数字资产';
  const salaryParts = split('基本工资 岗位薪资 社保补贴 加班费 城市补贴 其他薪资');
  function staffProfile() {
    const db = dataset('员工档案', staff());
    const id = OA.params.get('id');
    let tab = '档案',
      row;
    const numbered = (cols, rows, cell) =>
      table('序号 ' + cols, rows, (r, k, i) =>
        k === '序号' ? i + 1 : (cell?.(r, k, i) ?? esc(r[k] || r[k] === 0 ? r[k] : '—'))
      );
    const command = (n, key) => button(n, 'link', 'data-do="' + esc(key) + '"');
    function save(module, patch, description = '编辑') {
      const log = {
        操作模块: module,
        操作内容: description + module,
        操作时间: date() + ' ' + new Date().toTimeString().slice(0, 8),
        操作人: people[0],
      };
      if (!db.change([row], { ...patch, _log: [log, ...(row._log || [])] })) return false;
      draw();
      toast('保存成功');
      return true;
    }
    function editSection(k) {
      edit(
        '编辑' + k,
        split(sections[k]).map(spec),
        row,
        (v) => {
          if (k === '个人材料') for (const n in v) if (!v[n]) delete v[n];
          if (k === '基本信息' && (v.岗位 !== row.岗位 || v.部门 !== row.部门))
            v._changes = [{ ...v, 日期: date() }, ...(row._changes || [])];
          return save(k, v);
        },
        { width: 860, ok: '保存' }
      );
    }
    function contracts() {
      return (
        row._contracts ||
        (row.劳动合同
          ? [
              {
                合同甲方主体: '贝颜',
                合同: row.劳动合同,
                合同签署时间: row.合同开始日期,
                开始日期: row.合同开始日期,
                结束日期: row.合同结束日期,
              },
            ]
          : [])
      );
    }
    function contract(i) {
      const list = contracts(),
        old = list[i];
      edit(
        old ? '编辑合同' : '添加合同',
        '!合同甲方主体 合同:file !合同签署时间:date !开始日期:date !结束日期:date',
        old || { 合同签署时间: date(), 开始日期: date() },
        (v) => {
          if (v.结束日期 < v.开始日期) {
            toast('合同结束日期不能早于开始日期', true);
            return false;
          }
          v.合同 = v.合同 || old?.合同;
          if (!v.合同) {
            toast('请选择合同文件', true);
            return false;
          }
          const next = (old ? list.map((r, j) => (j === i ? v : r)) : [v, ...list]).sort((a, b) =>
            b.结束日期.localeCompare(a.结束日期)
          );
          const latest = next[0];
          return save(
            '劳动合同',
            {
              _contracts: next,
              劳动合同: latest.合同,
              合同开始日期: latest.开始日期,
              合同结束日期: latest.结束日期,
              有效合同状态: latest.结束日期 < date() ? '已过期' : '已签署',
            },
            old ? '修改' : '添加'
          );
        }
      );
    }
    function contractTable() {
      return (
        '<section class="line" data-contracts><div class="hstack"><h3>劳动合同</h3>' +
        command('添加合同', '合同') +
        '</div>' +
        numbered('合同甲方主体 合同 合同签署时间 合同有效期 过期状态 操作', contracts(), (r, k, i) => {
          if (k === '操作') return command('编辑', '合同:' + i);
          if (k === '合同有效期') return esc(r.开始日期 + ' 至 ' + r.结束日期);
          if (k === '过期状态') return r.结束日期 < date() ? '已过期' : '未过期';
        }) +
        '</section>'
      );
    }
    function archiveBody(readonly) {
      return Object.entries(readonly ? archive : sections)
        .map(([k, cols]) => {
          const content = split(cols)
            .map((n) => {
              const v = row[n] || '—',
                secret = ['手机号', '身份证', '银行卡号'].includes(n) && v !== '—';
              const value = secret
                ? '<span data-mask>' + esc(String(v).slice(0, 2) + '****') + '</span> ' + command('显示', '显示:' + n)
                : esc(v);
              return '<dt>' + esc(titles[n] || n) + '</dt><dd>' + value + '</dd>';
            })
            .join('');
          return (
            '<section class="line"><div class="hstack"><h3>' +
            k +
            '</h3>' +
            (readonly ? '' : command('编辑', '编辑:' + k)) +
            '</div><dl>' +
            content +
            '</dl></section>' +
            (!readonly && k === '个税信息' ? contractTable() : '')
          );
        })
        .join('');
    }
    function payConfig() {
      const names = ['底薪', '绩效'];
      const markup = names
        .map(
          (n) =>
            '<h3>' +
            n +
            '</h3>' +
            fields([n + ':~按定额|按比例', n + 'W:number', n + 'S:number', n + 'G:view'], {
              [n + 'W']: 0,
              [n + 'S']: 0,
              ...row._payment,
              [n + 'G']: '剩余',
            })
        )
        .join('');
      dialog(
        '支付方式配置',
        '<div class="form">' + markup + '</div>',
        (v) => {
          for (const n of names) {
            const total = Number(v[n + 'W'] || 0) + Number(v[n + 'S'] || 0);
            if (v[n] === '按比例' && total > 100) {
              toast(n + '比例之和不能超过 100%', true);
              return false;
            }
          }
          return save('支付方式配置', { _payment: v });
        },
        {
          ok: '保存',
          init(f) {
            $$('input[type=number]', f).forEach((x) => {
              x.min = 0;
              if (x.name.endsWith('W') && row.钱包状态 !== '已开通') {
                x.disabled = true;
                x.placeholder = '未开通';
                x.value = '';
              }
            });
          },
        }
      );
    }
    function salaryEdit(i) {
      const list = row._salary || [],
        old = list[i];
      edit(
        '薪资标准依据',
        [
          '!岗位',
          '!薪资类型:按岗位|自定义',
          '!薪资合计:number',
          '#薪资标准结构',
          ...salaryParts.map((k) => k + ':number'),
          '!生效日期:date',
          '失效日期:date',
          '!操作说明:area',
        ],
        old || {
          岗位: row.岗位,
          薪资类型: '按岗位',
          生效日期: date(),
          基本工资: 3200,
          岗位薪资: 2100,
          社保补贴: 500,
          加班费: 200,
          其他薪资: 100,
          薪资合计: 6100,
        },
        (v) => {
          if (v.失效日期 && v.失效日期 < v.生效日期) {
            toast('请检查生效日期与失效日期', true);
            return false;
          }
          const item = {
            ...v,
            类型: v.薪资类型,
            薪资标准依据: v.薪资类型,
            '薪资标准(合计)': v.薪资合计,
            创建时间: date(),
            操作人: people[0],
          };
          return save(
            '薪资',
            { _salary: old ? list.map((r, j) => (j === i ? item : r)) : [item, ...list] },
            old ? '修改' : '新增'
          );
        },
        {
          width: 860,
          ok: '确认',
          init(f) {
            for (const k of salaryParts)
              f.elements[k].oninput = () =>
                (f.elements.薪资合计.value = salaryParts.reduce((sum, key) => sum + Number(f.elements[key].value), 0));
          },
        }
      );
    }
    const accounts = () =>
      row._accounts ||
      (row.业务账号 ? [{ 业务系统名称: row.业务系统, 业务系统账号: row.业务账号, 状态: row.账号状态 }] : []);
    function content() {
      const salary = row._salary || [];
      switch (tab) {
        case '档案':
        case '基础档案':
          return archiveBody(tab === '基础档案');
        case '薪资':
          return (
            '<section class="line"><div class="hstack"><h3>支付方式配置</h3>' +
            command(row._payment ? '修改' : '开始配置', '支付') +
            '</div>' +
            (row._payment ? info(row._payment) : '<p class="note">尚未配置支付方式</p>') +
            '</section><div class="toolbar">' +
            button('新增', 'primary', 'data-do="薪资"', 'plus') +
            '</div>' +
            numbered(
              '岗位 薪资标准依据 类型 状态 薪资标准(合计) ' +
                salaryParts.join(' ') +
                ' 生效日期 失效日期 创建时间 操作人 操作说明 操作',
              salary,
              (r, k, i) =>
                k === '操作'
                  ? command('修改', '薪资:' + i)
                  : k === '状态'
                    ? status(r.生效日期 > date() ? '待生效' : r.失效日期 && r.失效日期 < date() ? '已失效' : '已生效')
                    : undefined
            )
          );
        case '操作日志':
          return numbered('操作模块 操作内容 操作时间 操作人', row._log || []);
        case '历史岗位':
          return numbered(
            '生效日期 姓名 职位 部门 岗位职级',
            [...(row._changes || []), { ...row, 日期: row.入职时间 }].map((r) => ({
              ...r,
              生效日期: r.日期,
              姓名: row.姓名,
              职位: r.岗位,
            }))
          );
        case '历史薪资':
          return numbered(
            '时间 基本工资（元） 其他补贴 其他扣款 实发工资',
            Object.values(read('rows.工资记录', {}))
              .filter((r) => r && r._staff === id)
              .map((r) => ({ ...r, 时间: r.发薪时间, '基本工资（元）': r.基本工资 }))
          );
        case '面试记录':
          return numbered(
            '姓名 邀约时间 面试时间 面试岗位 简历 招聘者 状态 跟进情况 入职时间 离职时间',
            Object.values(read('rows.人才库', {}))
              .filter((r) => r && r._staff === id)
              .map((r) => ({
                ...r,
                姓名: row.姓名,
                面试岗位: r.面试岗位 || row.岗位,
                入职时间: row.入职时间,
                离职时间: row.离职时间,
              }))
          );
        case '在岗记录':
          return numbered('在岗ID 入职日期 离职日期 部门 职务 职级 直属上级', [
            { ...row, 在岗ID: row.ID || row._id, 入职日期: row.入职时间, 离职日期: row.离职时间, 职务: row.岗位 },
          ]);
        case '数字资产':
          return (
            '<div class="tools">' +
            button('开通账号', 'primary', 'data-do="开通"') +
            '</div>' +
            numbered('业务系统名称 业务系统账号 状态 创建时间 操作人 操作', accounts(), (r, k, i) =>
              k === '操作' ? command(r.状态 === '启用' ? '禁用' : '启用', '账号:' + i) : undefined
            )
          );
      }
    }
    function draw() {
      row = db.all().find((x) => x._id === id);
      if (!row) {
        page.innerHTML = '<section class="panel padded">未找到员工档案。' + command('返回', '返回') + '</section>';
        return;
      }
      page.innerHTML =
        '<section class="panel"><div class="toolbar"><h3>档案详情　' +
        esc(row.姓名) +
        '</h3>' +
        (row.状态 === '离职' ? '' : button('办理离职', '', 'data-do="离职"')) +
        button('刷新', '', 'data-do="刷新"') +
        button('返回', '', 'data-do="返回"') +
        '</div>' +
        tabBar(profileTabs, tab) +
        '</section><section class="panel padded">' +
        content() +
        '</section>';
    }
    page.onclick = (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      if (b.dataset.tab) {
        tab = b.dataset.tab;
        draw();
        return;
      }
      const [key, n] = (b.dataset.do || '').split(':');
      if (key === '返回') return navigate('员工档案');
      if (key === '刷新') return draw();
      if (key === '编辑') return editSection(n);
      if (key === '显示') {
        const reveal = b.textContent === '显示';
        b.previousElementSibling.textContent = reveal ? row[n] : String(row[n]).slice(0, 2) + '****';
        b.textContent = reveal ? '隐藏' : '显示';
      }
      if (key === '合同') contract(Number(n));
      if (key === '支付') payConfig();
      if (key === '薪资') salaryEdit(Number(n));
      if (key === '开通')
        edit('开通账号', '!业务系统名称:业务系统 !业务系统账号 !角色', {}, (v) =>
          save(
            '数字资产',
            { _accounts: [{ ...v, 状态: '启用', 操作人: people[0], 创建时间: date() }, ...accounts()] },
            '开通'
          )
        );
      if (key === '账号')
        confirm('账号状态', '确定变更该业务账号的状态吗？', () =>
          save('数字资产', {
            _accounts: accounts().map((a, i) => (i === +n ? { ...a, 状态: a.状态 === '启用' ? '禁用' : '启用' } : a)),
          })
        );
      if (key === '离职')
        leaveForm(
          null,
          {
            save: (_, v) => {
              if (
                !dataset('离职管理', []).change([null], {
                  ...v,
                  部门: row.部门,
                  岗位: row.岗位,
                  入职日期: row.入职时间,
                  _staff: row._id,
                })
              )
                return false;
              return save('离职', { 离职时间: v.离职日期, 状态: '离职' }, '办理');
            },
          },
          row
        );
    };
    draw();
    if (OA.params.has('contract')) $('[data-contracts]', page)?.scrollIntoView({ block: 'start' });
  }
  OA.handlers.档案详情 = staffProfile;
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
      查看: (r) => navigate('档案详情', { id: r._id }),
      查看合同: (r) => navigate('档案详情', { id: r._id, contract: 1 }),
      员工档案字段配置: () => navigate('人员信息字段'),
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
          !dataset('人才库', []).change([{ _id: r._candidate }], {
            状态: '入职试用',
            在职状态: '试用',
            入职时间: v.入职时间,
            入职次数: Number(r._count || 0) + 1,
            _staff: 'nnew' + r._id,
          })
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
          ? esc(r[k]) + ' ' + action('查看', 'link', '登记表')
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
  function leaveForm(r, c, staffRow) {
    return edit(
      r ? '修改离职信息' : '办理离职',
      (staffRow ? '姓名:view' : '!姓名:@人员') +
        ' !离职日期:date !离职类型:主动离职|被动离职 !离职原因:' +
        reasons().join('|') +
        ' 离职备注:area 附件:file',
      r || { 姓名: staffRow?.姓名, 离职日期: date() },
      (v) => {
        if (staffRow) v.姓名 = staffRow.姓名;
        const p = staffRow || person(Math.max(0, people.indexOf(v.姓名)));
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
      修改离职信息: (r, c) => leaveForm(r, c),
      更新钉钉离职信息: (r, c) =>
        confirm('更新钉钉离职信息', '更新本地模拟的离职信息吗？', () =>
          c.save(r, { 离职前工作状态: '已离职', _suspect: false })
        ),
      确认离职信息: (r, c) =>
        confirm('确认离职信息', '确定 ' + r.姓名 + ' 于 ' + r.离职日期 + ' 离职吗？', () => {
          const db = dataset('员工档案', staff()),
            match = db.all().find((p) => (r._staff ? p._id === r._staff : p.姓名 === r.姓名));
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
