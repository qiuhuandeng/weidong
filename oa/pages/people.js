'use strict';
(() => {
  const {
    $,
    $$,
    esc,
    read,
    write,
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
  const org = OA.org,
    R = OA.records;
  // 脱敏证件和手机号只能辅助核对，不能据此合并档案。
  function duplicateCredential(value, except) {
    const key = String(value || '')
      .trim()
      .toUpperCase();
    if (!key || key.includes('*')) return;
    return org.staff().find((r) => r._id !== except && r.身份证?.trim().toUpperCase() === key);
  }
  const staff = () => {
    const day = org.demoDays();
    return seed(org.names.length, (i) => ({
      ...org.baseStaff(i),
      出生日期: day(i + 1, -9500 - i * 63),
      学历: cycle('本科 大专 硕士', i),
      紧急联系人: cycle(people, i + 4),
      联系地址: '广州市天河区',
      钱包状态: cycle(choices.钱包状态, i),
      劳动合同: i % 4 === 1 ? '' : '劳动合同 ' + (1000 + i),
      合同开始日期: day(i + 1, -320 - i),
      合同结束日期: day(i + 1, 410 - i),
      社保方案: '广州社保',
      薪酬方案: cycle(choices.薪酬方案, i),
    }));
  };
  const sections = {
    基本信息: '姓名 手机号 身份证 性别 带教人 成才部门 转正时间 银行卡号 开户银行 开户支行 银行行号',
    社保: '社保方案 缴纳规则 基本养老保险（个人） 基本医疗保险费（个人） 失业保险费（个人） 住房公积金（个人） 其他（个人） 公司社保部分 社保起始缴纳月 社保停止缴纳月 社保账号',
    个税信息: '报税主体 底薪免税额度 绩效免税额度',
    工作经历: '首次参加工作时间 工作单位 工作时间 职务 离职原因 直属上级 直属上级联系方式',
    学历信息: '毕业院校 时间 所学专业 学历',
    紧急联系人: '紧急联系人 联系人关系 联系电话',
    家庭信息: '婚姻状况 有无子女 家庭成员姓名 家庭关系 工作单位/职务 联系方式',
    个人材料: '身份证正面 身份证反面 学历证明 个人简历 其他材料',
  };
  const archive = {
    基本信息: '姓名 手机号 性别 身份证',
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
      岗位: '!岗位:在岗岗位',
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
  // 返聘时仅归档已结束的任职及其业务数据，身份证件与集团人员号继续沿用。
  function rejoinPatch(person, next) {
    const snapshot = {};
    for (const k of split(
      '入职时间 离职时间 部门 岗位 钉钉ID _home _posts _contracts 劳动合同 合同开始日期 合同结束日期 _salary 社保方案 _insurance'
    ))
      snapshot[k] = person[k];
    return {
      ...next,
      _past: [...(person._past || []), snapshot],
      _posts: [],
      _contracts: [],
      _salary: [],
      _insurance: {},
      _units: [],
      _payment: null,
      报税主体: '',
      劳动合同: '',
      合同开始日期: '',
      合同结束日期: '',
      有效合同状态: '未签署',
      社保方案: '',
      离职时间: '',
      转正时间: next.转正时间 || '',
      状态: '试用',
    };
  }
  function rejoin(person, save) {
    const db = org.snapshot();
    dialog(
      '再次入职',
      org.form(
        fields('集团人员号:view 姓名:view 离职时间:view !入职时间:date', { ...person, 入职时间: date() }) +
          org.select('任职组织', org.orgOptions(db)) +
          fields('!岗位 钉钉ID')
      ) + '<p class="note">保留原档案与历史记录，新增一段任职。</p>',
      (v) => {
        if (v.入职时间 < person.离职时间 || v.入职时间 > date()) return org.problem('入职日期须在上次离职至今天之间');
        const latest = org.staff().find((x) => x._id === person._id);
        if (!latest || latest.状态 !== '离职' || latest.离职时间 !== person.离职时间)
          return org.problem('原任职已变化，请重新打开档案核对');
        const node = org.snapshot(v.入职时间 + 'T00:00').nodes[v.任职组织];
        if (!node?.enabled) return org.problem('入职时该组织尚未启用');
        if (!checkMember(node.id,v.入职时间,v.钉钉ID,person._id)) return false;
        const candidate = linkedCandidate(person);
        const updates = candidate ? [['人才库',candidate._id,hireResult(candidate,person._id,v)]] : [];
        return org.saveLinked(updates,() => save(
          rejoinPatch(person, { 入职时间: v.入职时间, 岗位: v.岗位, 钉钉ID: v.钉钉ID, _home: node.id, 部门: node.name })
        ));
      },
      { ok: '确认入职' }
    );
  }
  const salaryParts = split('基本工资 岗位薪资 社保补贴 加班费 城市补贴 其他薪资');
  function staffProfile(
    page = OA.page,
    id = OA.params.get('id'),
    initial = OA.params.has('contract') ? '合同' : OA.params.get('tab'),
    point = ''
  ) {
    const db = dataset('员工档案', staff());
    let tab =
        {
          在岗记录: '任职概览',
          钉钉与出差: '假勤审批',
          薪资: '薪酬',
          历史薪资: '薪酬',
          历史岗位: '任职概览',
          基础档案: '档案',
        }[initial] ||
        initial ||
        '任职概览',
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
      if (['任职', '再次入职', '离职'].includes(module)) {
        selected = 'all';
        filter = '';
        personal = false;
        tab = '任职概览';
      }
      draw();
      toast('保存成功');
      return true;
    }
    function changePost() {
      OA.transferUI.start(id, () => {
        selected = 'all';
        filter = '';
        personal = false;
        tab = '任职概览';
        draw();
      });
    }
    function editSection(k) {
      choices.在岗岗位 = [...new Set([...choices.岗位, row.岗位].filter(Boolean))];
      edit(
        '编辑' + k,
        split(sections[k]).map(spec),
        k === '社保' ? { ...row, ...row._insurance?.[active?.id] } : row,
        (v) => {
          if (k === '个人材料') for (const n in v) if (!v[n]) delete v[n];
          if (k === '基本信息' && duplicateCredential(v.身份证, id))
            return org.problem('该证件已关联其他员工，请核验原档案');
          if (k === '社保' && active) return save(k, { _insurance: { ...row._insurance, [active.id]: v } });
          return save(k, v);
        },
        { width: 860, ok: '保存' }
      );
    }
    function contracts(spell = row) {
      return (
        spell._contracts ||
        (spell.劳动合同
          ? [
              {
                合同甲方主体: '贝颜',
                合同: spell.劳动合同,
                合同签署时间: spell.合同开始日期,
                开始日期: spell.合同开始日期,
                结束日期: spell.合同结束日期,
              },
            ]
          : [])
      );
    }
    function contract(i) {
      const list = contracts(),
        old = list[i];
      choices.可签约单位 = [...new Set([...org.unitNames('合同'), ...(old ? [old.合同甲方主体] : [])])];
      edit(
        old ? '编辑合同' : '添加合同',
        '!合同甲方主体:可签约单位 合同:file !合同签署时间:date !开始日期:date !结束日期:date',
        old || { 合同签署时间: date(), 开始日期: date() },
        (v) => {
          if (v.结束日期 < row.入职时间 || v.开始日期 > v.结束日期) {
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
    function archiveBody(readonly) {
      return Object.entries(readonly ? archive : sections)
        .filter(([k]) => k !== '社保')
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
            '</dl></section>'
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
          if (v.生效日期 < active.from.slice(0, 10)) return org.problem('生效日期早于本段任职');
          const item = {
            ...v,
            _period: active.id,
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
    const businessTabs = ['任职概览', '考勤', '薪酬', '合同', '社保', '绩效', '假勤审批', '钉钉同步'];
    const personalTabs = ['档案', '面试记录', '操作日志', '数字资产'];
    let selected = point ? '' : 'all',
      filter = '',
      periods = [],
      subset = [],
      active,
      lookup = [],
      personal = false;
    function entryTable(cols, data, fn) {
      lookup = data;
      return numbered(cols, data, fn);
    }
    function records() {
      const editable = !point && row._active && subset.some((x) => x.id === active?.id);
      const includes = (id) => subset.some((x) => x.id === id);
      const dated = (data, when) =>
        data
          .map((x) => {
            const day = (when(x) || '').slice(0, 10);
            const eligible =
              day.length === 7
                ? periods.filter((p) => p.from.slice(0, 7) <= day && (!p.to || p.to.slice(0, 7) >= day))
                : [];
            const item = x._period
              ? periods.find((s) => s.id === x._period)
              : day.length === 7
                ? eligible.length === 1
                  ? eligible[0]
                  : null
                : R.at(periods, day + 'T' + (x.开始时间 || '12:00'));
            return { ...x, _period: item?.id, 钉钉主体: item?.钉钉主体 || '待核对', 任职编号: item?.id || '待核对' };
          })
          .filter((x) => includes(x._period) || (!x._period && selected === 'all' && !filter));
      const fixture =
        row._id === '27'
          ? [
              ['2023-06-12', 4800, 91, 320],
              ['2024-06-10', 6150, 94, 388],
              [org.demoDays()(id, -5), 7380, 96, 412],
            ]
          : [];
      const summary = selected === 'all' ? '共 ' + subset.length + ' 段任职' : subset[0]?.钉钉主体 || '';
      const head = (name, ops = '') => '<div class="toolbar"><h3>' + esc(name) + '</h3>' + ops + '</div>';
      const tickets = OA.transfers.orders(row).filter((r) =>
        !point && (includes(r.from.period) || includes(r.to.period))
      );
      const orderTable = () => !tickets.length ? '' : head('调动单') + numbered(
        '调动单号 生效时间 原主体 转入主体 任职状态 同步状态 操作',
        tickets.map((r) => ({
          调动单号: r.id, 生效时间: OA.transfers.stamp(r.at), 原主体: r.from.corp,
          转入主体: r.to.corp, 任职状态: r.stage, 同步状态: r.sync,
        })),
        (r, k) => k === '操作' ? command('详情', '调动单:' + r.调动单号) :
          k.endsWith('状态') ? status(r[k]) : undefined
      );
      if (tab === '任职概览') {
        const list = numbered('钉钉主体 入职类型 开始时间 结束时间 部门 岗位 状态 操作', subset, (r, k) =>
          k === '操作' ? command('详情', '期间:' + r.id) : k === '状态' ? status(r.状态) : undefined
        );
        const events = subset
          .flatMap((s) => s.jobs.map((j) => ({ ...j, 钉钉主体: s.钉钉主体 })))
          .sort((a, b) => b.生效时间.localeCompare(a.生效时间));
        return (
          head('任职记录 · ' + summary) +
          list +
          orderTable() +
          head('组织与岗位变更') +
          numbered('生效时间 钉钉主体 组织路径 岗位', events)
        );
      }
      if (tab === '考勤') {
        const daily = R.daily(R.raw().filter((x) => x._staff === id));
        const rows = selected === 'all' && !filter ? daily : daily.map((r) => OA.worktime.project(r, includes)).filter(Boolean);
        return (
          head('每日考勤 · ' + rows.length + ' 天') +
          entryTable(
            '日期 任职主体 上班打卡时间 上班来源 下班打卡时间 下班来源 归集方式 打卡结果 核对状态 可计薪(分钟) 操作',
            rows,
            (r, k, i) => (k === '操作' ? command('归集明细', '卡:' + i) : undefined)
          )
        );
      }
      if (tab === '假勤审批') {
        const rows = dated(
          R.approvals().filter((x) => x._staff === id),
          (x) => x.日期
        );
        return (
          head('钉钉审批记录') +
          entryTable('日期 钉钉主体 来源主体 审批单号 类型 目的地 时长 状态 操作', rows, (r, k, i) =>
            k === '操作' ? command('详情', '审批:' + i) : undefined
          )
        );
      }
      if (tab === '钉钉同步') {
        return (
          head('企业成员身份') +
          numbered('钉钉主体 企业用户ID 任职编号 状态', subset) +
          orderTable() +
          head('成员同步记录') +
          numbered(
            '时间 钉钉主体 操作 任职编号 同步结果',
            R.ledger(row).filter((r) => includes(r.任职编号))
          )
        );
      }
      if (tab === '薪酬') {
        const history = Object.values(read('rows.工资记录', {})).filter((r) => r && r._staff === id);
        const wages = dated(
          [...history, ...fixture.map(([d, v]) => ({ 发薪时间: d, 实发工资: v, 来源: '示例工资单' }))],
          (x) => x.发薪时间
        );
        const standards = dated(
          [...(row._past || []), row].flatMap((spell) =>
            (spell._salary || []).map((s, i) => ({ ...s, index: spell === row ? i : -1 }))
          ),
          (x) => x.生效日期
        );
        return (
          (point ? '' : OA.settlementUI.profile(id,tab,includes,selected === 'all' && !filter)) +
          head('历史工资记录 · 实发合计 ¥' + wages.reduce((acc, w) => acc + (Number(w.实发工资) || 0), 0).toFixed(2)) +
          numbered('发薪时间 钉钉主体 任职编号 实发工资', wages) +
          head('薪资标准', editable ? command('新增薪资', '薪资') + command('支付方式配置', '支付') : '') +
          numbered('钉钉主体 岗位 薪资标准依据 薪资标准(合计) 生效日期 失效日期 操作', standards, (r, k) =>
            k === '操作' && editable && r.index >= 0 && r._period === active.id
              ? command('修改', '薪资:' + r.index)
              : undefined
          ) +
          (editable && row._payment ? info(row._payment) : '')
        );
      }
      if (tab === '合同') {
        const items = [];
        for (const spell of new Set(subset.map((s) => s.spell))) {
          contracts(spell).forEach((c, i) => {
            const ranges = subset.filter(
              (s) => s.spell === spell && c.开始日期 + 'T00:00' < (s.to || '9999') && c.结束日期 + 'T23:59' >= s.from
            );
            if (!ranges.length) return;
            items.push({
              ...c,
              钉钉主体: [...new Set(ranges.map((x) => x.钉钉主体))].join('、'),
              index: spell === row ? i : -1,
              有效期: c.开始日期 + ' 至 ' + c.结束日期,
              任职编号: ranges.map((x) => x.id).join('、'),
              可编辑: editable && ranges.some((x) => x.id === active.id),
            });
          });
        }
        return (
          head('劳动合同', editable ? command('添加合同', '合同') : '') +
          entryTable('钉钉主体 合同甲方主体 合同 合同签署时间 有效期 操作', items, (r, k, i) =>
            k === '操作'
              ? command('详情', '合同详情:' + i) + (r.可编辑 ? command('编辑', '合同:' + r.index) : '')
              : undefined
          )
        );
      }
      if (tab === '社保') {
        const contributions = dated(
          fixture.map(([d, , , value]) => ({ 缴纳日期: d, 个人缴纳: value, 方案: '广州社保' })),
          (r) => r.缴纳日期
        );
        const plans = subset.map((s) => ({
          钉钉主体: s.钉钉主体,
          任职编号: s.id,
          社保方案: s.spell._insurance?.[s.id]?.社保方案 || s.spell.社保方案 || '待配置',
        }));
        return (
          head('参保信息', editable ? command('编辑当前社保', '编辑:社保') : '') +
          numbered('钉钉主体 任职编号 社保方案', plans) +
          head('缴纳记录') +
          numbered('缴纳日期 钉钉主体 任职编号 方案 个人缴纳', contributions)
        );
      }
      if (tab === '绩效') {
        const rows = dated(
          fixture.map(([d, , score]) => ({ 考核日期: d, 考核项目: '月度服务考核', 绩效得分: score })),
          (x) => x.考核日期
        );
        return (point ? '' : OA.settlementUI.profile(id,tab,includes,selected === 'all' && !filter)) +
          head('绩效记录') + numbered('考核日期 钉钉主体 任职编号 考核项目 绩效得分', rows);
      }
    }
    function content() {
      if (!personal) return records();
      switch (tab) {
        case '档案':
          return archiveBody(!!point);
        case '操作日志':
          return numbered('操作模块 操作内容 操作时间 操作人', row._log || []);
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
      const original = db.all().find((x) => x._id === id);
      if (!original) {
        page.innerHTML = '<section class="panel padded">未找到员工档案</section>';
        return;
      }
      const view = org.snapshot(point || org.now());
      row = org.present(original, view);
      periods = R.periods(point ? original : row);
      const responsible = org.responsibleNodes(view, row).map((node) =>
        Object.values(view.nodes).some((other) => other.id !== node.id && other.name === node.name)
          ? node.name + '（' + node.code + '）'
          : node.name
      );
      active = periods.find((p) => p.状态 === '在职');
      if (!selected) selected = R.at(periods, point)?.id || 'all';
      if (!periods.some((p) => p.id === selected)) selected = 'all';
      const shown = periods.filter((p) => !filter || p.co === filter);
      subset = selected === 'all' ? shown : shown.filter((p) => p.id === selected);
      const present = active || periods[0];
      const canAct = personal || (!filter && selected === 'all') || subset.some((s) => s.id === active?.id);
      const profileHeader =
        '<div class="toolbar staff-identity"><div><h2>' +
        esc(row.姓名) +
        '</h2><span>' +
        esc(row.集团人员号) +
        '</span>' +
        status(row.状态) +
        '</div>' +
        (point
          ? '<span class="note">历史查询 · 只读</span>'
          : (!personal ? button('个人资料', '', 'data-do="个人"') : '') +
            (!canAct
              ? ''
              : row._active
                ? button('调动', '', 'data-do="任职"') + button('办理离职', '', 'data-do="离职"')
                : row.状态 === '离职'
                  ? button('再次入职', 'primary', 'data-do="返聘"')
                  : '')) +
        (personal ? button('返回任职', '', 'data-do="任职页"') : '') +
        '</div>';
      const job = point
        ? ['查询时任职', row.在岗主体, row.组织路径, row.岗位]
        : present && [active ? '当前任职' : '最近任职', present.钉钉主体, present.组织路径, present.岗位];
      const heading =
        (job ? '<div class="staff-meta">' + esc(job[0] + '　' + job.slice(1).join('　·　')) + '</div>' : '') +
        (responsible.length ? '<div class="staff-meta">负责组织　' + esc(responsible.join('、')) + '</div>' : '');
      const options = [...new Map(periods.map((s) => [s.co, s.钉钉主体]))];
      const tabs =
        '<div class="spell-row"><div class="spell-tabs" role="tablist" aria-label="任职记录">' +
        [{ id: 'all', 钉钉主体: '全部任职' }, ...shown]
          .map(
            (s) =>
              '<button type="button" role="tab" data-spell="' +
              esc(s.id) +
              '" aria-selected="' +
              (selected === s.id) +
              '"><strong>' +
              esc(s.钉钉主体) +
              '</strong>' +
              (s.from ? status(s.状态) : '') +
              '<small>' +
              esc(
                s.from
                  ? s.from.slice(0, 10) + ' 至 ' + (s.to ? s.to.slice(0, 10) : '今')
                  : '共 ' + shown.length + ' 段记录'
              ) +
              '</small></button>'
          )
          .join('') +
        '</div>' +
        org.select('筛选主体', options, filter, '全部主体', false) +
        '</div>';
      page.innerHTML =
        '<div class="staff-profile"><section class="panel">' +
        profileHeader +
        heading +
        (personal ? '' : tabs) +
        tabBar(personal ? personalTabs : businessTabs, tab) +
        '</section><section class="panel padded staff-content">' +
        content() +
        '</section></div>';
      page.querySelector('[data-spell][aria-selected="true"]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      if (!point) OA.transfers.watch(page.querySelector('.staff-profile'), draw);
      const selector = page.querySelector('[name="筛选主体"]');
      if (selector)
        selector.onchange = () => {
          filter = selector.value;
          selected = 'all';
          draw();
        };
    }
    page.onclick = (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      if (b.dataset.spell) {
        selected = b.dataset.spell;
        draw();
        return;
      }
      if (b.dataset.tab) {
        tab = b.dataset.tab;
        draw();
        return;
      }
      const [key, n] = (b.dataset.do || '').split(':');
      if (key === '个人' || key === '任职页') {
        personal = key === '个人';
        tab = personal ? '档案' : '任职概览';
        draw();
        return;
      }
      if (key === '期间') {
        const item = periods.find((x) => x.id === n);
        return dialog(
          '任职详情',
          info(item, '任职编号 钉钉主体 入职类型 开始时间 结束时间 结束原因 组织路径 岗位 状态') +
            '<h3>钉钉成员记录</h3>' +
            table(
              '时间 操作 同步结果',
              R.ledger(row).filter((x) => x.任职编号 === item.id)
            ),
          null,
          { width: 860 }
        );
      }
      if (key === '月结') return OA.settlementUI.detail(n,id,tab === '绩效' ? '绩效来源' : '结算明细',true);
      if (key === '卡') return R.detail(lookup[n], { readOnly: !!point });
      if (key === '审批') return R.approvalDetail(lookup[n]);
      if (key === '合同详情')
        return dialog('合同详情', info(lookup[n], '合同 合同甲方主体 合同签署时间 有效期 钉钉主体 任职编号'));
      if (key === '任职') return changePost();
      if (key === '调动单') return OA.transferUI.detail(n, draw);
      if (key === '返聘') return rejoin(row, (patch) => save('再次入职', patch, '办理'));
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
      if (key === '离职') leaveForm(null,{
        save:(_,v) => confirmDeparture(row,v,null,() => {
          selected = 'all';
          filter = '';
          personal = false;
          tab = '任职概览';
          draw();
        }),
      },row);
    };
    personal = personalTabs.includes(tab) && !point;
    if (!personal && !businessTabs.includes(tab)) tab = '任职概览';
    draw();
  }
  OA.handlers.档案详情 = () => staffProfile();
  OA.openProfile = (id, tab, done, point = '') => {
    const d = dialog('员工档案', '<div data-profile></div>', null, {
      width: 1120,
      init(f) {
        staffProfile($('[data-profile]', f), id, tab, point);
      },
    });
    const owner = OA.page.firstElementChild;
    d.addEventListener(
      'close',
      () => {
        if (owner?.isConnected) done?.();
      },
      { once: true }
    );
  };
  function importStaff(_, c) {
    OA.importRows('导入员工档案', c, {
      cols: ['集团人员号', '姓名', '手机号', '身份证', '部门', '岗位', '入职时间'],
      before: '<p class="note">新员工留空集团人员号。已有员工请填写人员号核对身份，调动、返聘在原档案办理。</p>',
      commit: (rows) => {
        const staff = c.all(),
          db = org.snapshot(),
          seen = new Set(),
          changes = [];
        let max = Math.max(2000, ...staff.map((p) => Number(p.ID) || 0));
        for (const [i, x] of rows.entries()) {
          const key = x.身份证.toUpperCase(),
            person = staff.find((p) => p.集团人员号 === x.集团人员号),
            node = org.initialId(x.部门, db);
          const fail = (why) => org.problem('第 ' + (i + 1) + ' 条记录' + why);
          if (
            !x.姓名 ||
            !x.岗位 ||
            !db.nodes[node]?.enabled ||
            !/^\d{4}-\d{2}-\d{2}$/.test(x.入职时间) ||
            !isFinite(Date.parse(x.入职时间))
          )
            return fail('请核对姓名、部门、岗位及入职时间');
          if (x.集团人员号 && !person) return fail('未找到对应人员号');
          if (!person && (!key || key.includes('*'))) return fail('新增员工须填写完整的模拟证件号');
          if (
            person &&
            (person.姓名 !== x.姓名 ||
              person._node !== node ||
              person.岗位 !== x.岗位 ||
              person.入职时间 !== x.入职时间)
          )
            return fail('与原任职不符，请从员工档案办理');
          if (
            (key && seen.has(key)) ||
            (person && seen.has(person.集团人员号)) ||
            duplicateCredential(key, person?._id)
          )
            return fail('存在重复员工或证件');
          if (key) seen.add(key);
          if (person) seen.add(person.集团人员号);
          changes.push(
            person
              ? { _id: person._id, 手机号: x.手机号 || person.手机号, 身份证: x.身份证 || person.身份证 }
              : { ...x, _home: node, ID: ++max, 状态: '在职' }
          );
        }
        return c.update(changes, (x) => x, '已导入 ' + changes.length + ' 条档案');
      },
    });
  }
  register('员工档案', () => {
    choices.档案企业 = org.corpOptions(org.snapshot()).map((x) => x[1]);
    return {
      rows: staff(),
      ready: (ctx) => OA.transfers.watch($('.listing', OA.page), ctx.render),
      all: () => {
        const db = org.snapshot(),
          visits = org.visits(db);
        return dataset('员工档案', staff())
          .all()
          .map((r) => {
            const p = org.present(r, db);
            const periods = R.periods(p);
            p.任职次数 = periods.length;
            p.任职主体 = [...new Set(periods.map((s) => s.钉钉主体))].join('、');
            p.当前主体 = p._active ? p.在岗主体 : '—';
            p.钉钉ID = periods.find((s) => s.状态 === '在职')?.企业用户ID || p.钉钉ID;
            return { ...p, 出差状态: p._active && visits.some((l) => l.person === r._id) ? '出差中' : '—' };
          })
          .sort((a, b) => Number(b._id.startsWith('n')) - Number(a._id.startsWith('n')) || b.任职次数 - a.任职次数);
      },
      alias: { 关键词: (r) => [r.集团人员号, r.姓名, r.手机号, r.钉钉ID, r.岗位, r.组织路径].join(' ') },
      size: 20,
      filters:
        '入职时间:quick 关键词 任职主体:档案企业 钱包状态 合同状态 转正时间:quick 钉钉ID:text:请输入完整的钉钉ID 部门:@部门 岗位 离职时间:quick 状态:员工状态',
      search: '查看',
      tools: '导出 导入 员工档案字段配置',
      ops: (r) => r._active ? '查看 调动' : '查看',
      cols: '序号 集团人员号 姓名 当前主体 部门 岗位 任职次数 任职主体 出差状态 钉钉ID 手机号 入职时间 转正时间 离职时间 有效合同状态 劳动合同 钱包状态 状态',
      cell: (r, k) =>
        k === '姓名' ? action(r.姓名, 'link', '查看') : k === '劳动合同' && r[k] ? action('查看合同') : undefined,
      actions: {
        调动:(r,c)=>OA.transferUI.start(r._id,c.render),
        导入: importStaff,
        查看: (r, c) => OA.openProfile(r._id, '任职概览', c.render),
        查看合同: (r, c) => OA.openProfile(r._id, '合同', c.render),
        员工档案字段配置: () =>
          OA.openModule('system', () =>
            dialog('员工档案字段配置', '<div data-fields></div>', null, {
              width: 860,
              init(f) {
                OA.handlers.人员信息字段($('[data-fields]', f));
              },
            })
          ),
      },
    };
  });
  // 招聘明细和待入职名单都在这一步创建档案。再次入职只追加任职，不覆盖旧段。
  function onboard(r, c, options = {}) {
    return edit(
      '确认入职',
      '#基本信息 !姓名 !手机号:tel 性别:女|男 身份证 钉钉ID #工作信息 !入职时间:date !部门:@部门 !岗位 上级:@人员 试用期:一个月|三个月|六个月 转正时间:date 备注:area',
      { ...r, 入职时间:options.day || date(), 转正时间:'' },
      (v, f, d) => {
        const duplicate = duplicateCredential(v.身份证);
        const existing = duplicate || (r._staff && org.staff().find((p) => p._id === r._staff));
        if (existing && (existing._active || existing.状态 !== '离职' || existing.姓名 !== v.姓名 ||
          v.入职时间 < existing.离职时间 || (r._staff && r._staff !== existing._id)))
          return org.problem('该记录已关联 ' + existing.集团人员号 + '，请核对姓名、任职状态和入职日期');
        if (existing && !duplicate && existing.身份证 && !existing.身份证.includes('*') &&
            existing.身份证.toUpperCase() !== v.身份证.toUpperCase())
          return org.problem('证件与原档案不一致，请核对后再次入职');
        if (v.入职时间 > date()) return org.problem('尚未到入职日期，请保留在待入职名单');
        if (v.转正时间 && v.转正时间 < v.入职时间) return org.problem('转正日期不能早于入职日期');
        v._home = org.initialId(v.部门, org.snapshot());
        const node = org.snapshot(v.入职时间 + 'T00:00').nodes[v._home];
        if (!node?.enabled) return org.problem('入职时该组织尚未启用，请核对部门和入职日期');
        v.部门 = node.name;
        const key = existing?._id || 'nnew' + r._id;
        const complete = () => {
          const receipt = read('rows.入职管理',{})[r._id];
          if (receipt?.状态 && receipt.状态 !== '待入职')
            return org.problem('入职记录已处理或取消，请刷新后核对');
          const person = dataset('员工档案', staff()).all().find((p) => p._id === key);
          if (person && (!existing || person.状态 !== '离职' || person.离职时间 !== existing.离职时间) ||
              !person && existing || duplicateCredential(v.身份证,key))
            return org.problem('档案已变化，请重新核对后办理');
          if (!checkMember(v._home,v.入职时间,v.钉钉ID,key)) return false;
          const patch = person ? rejoinPatch(person,v) : {
            ...v, ID:Math.max(2000,...org.staff().map((p) => Number(p.ID) || 0)) + 1,
            状态:'试用', 钱包状态:'未开通', 有效合同状态:'未签署',
          };
          if (r._candidate) patch._candidate = r._candidate;
          const updates = [['员工档案',key,patch]];
          if (r._candidate) {
            const candidate = read('rows.人才库',{})[r._candidate] || {};
            updates.push(['人才库',r._candidate,{
              ...hireResult(candidate,key,v,r._count), 姓名:v.姓名, 手机号:v.手机号,
            }]);
          }
          const saved = org.saveLinked(updates,() => c.save(r,{ 状态:'已入职', ...v, _staff:key, _candidate:r._candidate },
            person ? '已沿用原档案并新增任职' : '已创建员工档案'));
          if (saved) options.done?.();
          return saved;
        };
        if (!existing) return complete();
        confirm('确认再次入职','匹配已离职档案 ' + existing.集团人员号 + '，确认沿用该档案并保留历史记录？',() => {
          if (!complete()) return false;
          d.close();
        });
        return false;
      },
      { width:860 }
    );
  }
  function hireResult(candidate, key, v, count = 0) {
    return {
      状态:'入职试用', 在职状态:'试用', 入职时间:v.入职时间, 离职时间:'', 转正时间:v.转正时间 || '',
      未入职原因:'', 入职次数:Number(candidate.入职次数 ?? count) + 1, _staff:key,
      _entries:[{ 入职时间:v.入职时间, 入职结果:'入职试用', 备注:v.备注 || '' },...(candidate._entries || [])],
    };
  }
  function hireCandidate(row, v, c, parent) {
    const key = 'ncandidate' + row._id;
    const pending = read('rows.入职管理',{})[key];
    if (pending && pending.状态 !== '待入职') return org.problem('入职记录已处理，请核对候选人和待入职名单');
    const entry = { 姓名:row.姓名, 手机号:row.手机号, 部门:row.招聘部门, 岗位:row.面试岗位,
      ...pending, _id:key, _candidate:row._id, _count:row.入职次数, 备注:v.备注 || pending?.备注 };
    onboard(entry,{
      save:(r,patch,msg) => {
        if (!dataset('入职管理',[]).change([r],{ ...entry,...patch })) return false;
        c.render();
        toast(msg);
        return true;
      },
    },{ day:v.入职时间, done:() => parent.close() });
  }
  function checkMember(node, day, uid, except) {
    if (!uid) return true;
    const at = day + 'T00:00', db = org.snapshot(at), co = org.corp(db,db.nodes[node]);
    const other = R.memberOwner(co,uid,except,at);
    return !other || org.problem('该钉钉主体的成员 ID 已关联 ' + other.集团人员号 + '，请核实后办理');
  }
  OA.hireCandidate = hireCandidate;
  function changeOnboarding(r,c,reason = '') {
    const fresh = c.find(r._id);
    if (!fresh || fresh.状态 !== r.状态) return org.problem('入职状态已更新，请刷新后核对');
    const status = reason ? '已取消入职' : '待入职';
    const updates = r._candidate ? [['人才库',r._candidate,{
      状态:reason ? '未入职' : '待入职', 在职状态:'未入职', 未入职原因:reason,
    }]] : [];
    return org.saveLinked(updates,() => c.save(r,{ 状态:status, 取消原因:reason }));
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
      钉钉ID:'',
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
      人才库: (_, c) => OA.openModule('recruit', () => OA.selectCandidate(c.render)),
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
        edit('取消入职', '姓名:view !取消原因:area', r, (v) => changeOnboarding(r,c,v.取消原因)),
      恢复待入职: (r, c) => changeOnboarding(r,c),
    },
  }));
  const transferCols =
    '序号 钉钉审批编号 标题 审批状态 审批结果 发起时间 完成时间 耗时 发起人钉钉ID 发起人工号 发起人姓名 发起人部门 审批记录(含处理人钉钉ID) 申请事项 历史审批人 实际申请人 入职日期 原部门 原职位 原岗位职级 原主部门 转入部门 转入职位 岗位等级 生效日期';
  function transferRows() {
    return org
      .staff()
      .flatMap((p) => {
        const periods = R.periods(p).reverse(),
          moves = [];
        for (const [i, item] of periods.entries()) {
          let previous = item.入职类型 === '跨主体调入' ? periods[i - 1] : null;
          for (const job of item.jobs) {
            if (previous && (previous.co !== item.co || previous.node !== job.node || previous.岗位 !== job.岗位))
              moves.push({
                来源:previous.node === job.node && previous.co !== item.co ? '组织调整' : '个人调动',
                _id: p._id + '-' + job.生效时间,
                _staff: p._id,
                集团人员号: p.集团人员号,
                姓名: p.姓名,
                生效时间: job.生效时间,
                原主体: previous.钉钉主体,
                转入主体: item.钉钉主体,
                原部门: previous.部门,
                转入部门: job.部门,
                原岗位: previous.岗位,
                转入岗位: job.岗位,
                变更类型: previous.co === item.co ? '组织或岗位调整' : '跨主体调动',
                任职编号: item.id,
              });
            previous = { ...item, ...job };
          }
        }
        return moves;
      })
      .sort((a, b) => b.生效时间.localeCompare(a.生效时间));
  }
  OA.handlers.调动记录 = () => {
    OA.views('调动记录', {
      员工调动: () => OA.transferUI.listConfig(transferRows, (r) =>
        dialog(
          '调动详情',
          info(r, '集团人员号 姓名 变更类型 生效时间 原主体 转入主体 原部门 转入部门 原岗位 转入岗位 任职编号') +
            '<h3>钉钉同步</h3>' +
            table(
              '时间 钉钉主体 操作 同步结果',
              R.ledger(org.staff().find((p) => p._id === r._staff)).filter((x) => x.时间 === r.生效时间)
            ),
          null,
          { width: 860 }
        )
      ),
      组织调整:()=>OA.handoverUI.listConfig(),
    },OA.params.get('tab'));
    const id=OA.params.get('id') || OA.params.get('batch');
    if (id) OA.handoverUI.detail(id);
  };
  OA.transferApprovals = (c) => {
    const request=OA.transferReview.otherApprovals().find((x)=>x.类型==='调岗');
    const entries=seed(16, (i) => {
          const tracked=request.审批单号==='DD'+(300121+i), pending=tracked && request.状态==='审批中';
          let p = person(i);
          return {
            ...p,
            钉钉审批编号: 'DD' + (300121 + i),
            标题: p.姓名 + '岗位调动申请',
            审批状态: pending ? '审批中' : '已完成',
            审批结果: pending ? '待处理' : '同意',
            发起时间: tracked ? request.日期 : date(-i - 5),
            完成时间: tracked ? request.审批完成时间 : date(-i - 4),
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
        });
    dialog('钉钉调动审批','<div class="tools"><input type="search" aria-label="搜索调动审批" placeholder="姓名或钉钉审批编号">' +
      button('重置','','data-clear') + button('导出','','data-export') + '</div><div data-requests></div>',null,{width:1120,init(f){
        const body=$('[data-requests]',f),input=$('input',f);
        let matches;
        function show(){
          const linked=read('org.approvalLinks',{});
          matches=entries.filter((r)=>[r.标题,r.钉钉审批编号].join(' ').includes(input.value.trim()));
          body.innerHTML=table('钉钉审批编号 标题 审批状态 发起时间 转入部门 操作',matches,(r,k,i)=>{
            if(k!=='操作')return esc(r[k]);
            return '<div class="row-actions">'+button('详情','link','data-check="'+i+'"') +
              button(linked[r.钉钉审批编号]?'查看调动':'关联调动','link','data-relate="'+i+'"')+'</div>';
          });
        }
        f.onsubmit=(e)=>{e.preventDefault();show();};
        input.oninput=show;
        $('[data-clear]',f).onclick=()=>{input.value='';show();};
        $('[data-export]',f).onclick=()=>OA.download('钉钉调动审批',split(transferCols).slice(1),matches);
        body.onclick=(e)=>{
          const d=e.target.closest('button')?.dataset;
          if(!d)return;
          if(d.check!=null)return dialog('审批详情',info(matches[d.check],split(transferCols).slice(1)),null,{width:860});
          const r=matches[d.relate], no=r.钉钉审批编号;
          const link=read('org.approvalLinks',{})[no];
          if(link)return OA.transferUI.detail(link,c.render);
          const options=c.all().filter((x)=>x.调动单号 && x.集团人员号==='P'+r.发起人工号 &&
            x.转入部门===r.转入部门 && x.转入岗位===r.转入职位 && x.办理进度!=='已撤销');
          if(!options.length)return org.problem('未找到同一员工且目标部门和岗位一致的调动单');
          dialog('关联调动',org.select('调动单',options.map((x)=>[x.调动单号,x.调动单号+' · '+x.生效时间])),(v)=>{
            const saved=read('org.approvalLinks',{});
            if(!OA.write('org.approvalLinks',{...saved,[no]:v.调动单}))return false;
            show();toast('已关联，只作审批凭证');
          });
        };
        show();
    }});
  };
  const reasons = () => read('reasons', ['个人发展', '家庭原因', '合同到期', '试用不通过', '其他']);
  // 按档案和本次入职日期关联。姓名、手机号、历史候选人均不用于反推任职。
  function linkedCandidate(p) {
    const rows = Object.values(read('rows.人才库',{}));
    return rows.find((x) => x?._staff === p._id && x.入职时间 === p.入职时间 &&
      (!p._candidate || p._candidate === x._id));
  }
  function validateDeparture(p, day) {
    if (!p?._active) return org.problem('此员工已离职或尚未入职，请核对当前任职');
    if (!day || day <= p.入职时间 || day > date()) return org.problem('离职日期须晚于本次入职且不晚于今天');
    const transfer = org.orders(p).find(OA.transfers.unfinished);
    if (transfer) return org.problem('该员工有未完成的调动 ' + transfer.id + '，请先核实或撤销调动，再办理集团离职');
    const later = org.orders(p).find((x) => x.stage === '已生效' && x.hire === p.入职时间 && x.at >= day + 'T00:00');
    if (later) return org.problem('离职日期会覆盖已生效的调动 ' + later.id + '，请核对离职生效日');
    return true;
  }
  function confirmDeparture(source, data, ticket, done, candidate) {
    const p = org.staff().find((x) => x._id === source._id);
    if (!p || p.入职时间 !== source.入职时间 || (ticket?.入职日期 && ticket.入职日期 !== p.入职时间))
      return org.problem('该离职记录不属于当前任职，请核对入职日期');
    if (!validateDeparture(p,data.离职日期)) return false;
    const linked = linkedCandidate(p);
    if (candidate && linked?._id !== candidate._id) return org.problem('该招聘记录未关联当前任职，请从员工档案核对');
    const old = Object.values(read('rows.离职管理',{})).find((x) => x?._staff === p._id &&
      x.离职确认 === '待确认' && x.入职日期 === p.入职时间);
    if (old && !ticket && old.离职日期 !== data.离职日期)
      return org.problem('该员工已有其他日期的待确认离职单，请先核对原单');
    const entry = { ...data, _staff:p._id, 姓名:p.姓名, 部门:p.部门, 岗位:p.岗位, 入职日期:p.入职时间,
      离职前工作状态:p.状态, 离职确认:'已确认', _suspect:false };
    const changes = [['离职管理',ticket?._id || old?._id,entry]];
    if (linked) changes.push(['人才库',linked._id,{
      状态:linked.状态 === '转正' ? '转正离职' : '试用离职', 在职状态:'离职',
      离职时间:entry.离职日期, 离职原因:entry.离职原因,
    }]);
    const log = { 操作模块:'离职', 操作内容:'办理离职', 操作时间:org.now().replace('T',' '), 操作人:people[0] };
    if (!org.saveLinked(changes,() => dataset('员工档案',[]).change([p],{
      入职时间:p.入职时间, 离职时间:entry.离职日期, 状态:'离职', _log:[log,...(p._log || [])],
    }))) return false;
    done();
    toast('已确认离职，保留原任职记录');
    return true;
  }
  OA.departCandidate = (r,v,c,parent) => {
    if (confirmDeparture({ _id:r._staff, 入职时间:r.入职时间 },{
      离职日期:v.离职时间, 离职类型:v.离职类型, 离职原因:v.离职原因,
    },null,c.render,r)) parent.close();
  };
  function leaveForm(r, c, staffRow) {
    return edit(
      r ? '修改离职信息' : '办理离职',
      (staffRow ? '姓名:view' : '!姓名:@人员') +
        ' !离职日期:date !离职类型:主动离职|被动离职 !离职原因:' +
        reasons().join('|') +
        ' 离职备注:area 附件:file',
      r ? { ...r, 姓名:OA.directory().find((x) => x.staff === r._staff)?.name || r.姓名 }
        : { 姓名: staffRow?.姓名, 离职日期: date() },
      (v) => {
        if (staffRow) v.姓名 = staffRow.姓名;
        const selected = OA.directory().find((x) => x.name === v.姓名);
        const p = staffRow || org.staff().find((x) => x._id === selected?.staff);
        if (!p) return org.problem('姓名不能唯一定位员工，请从员工档案办理');
        if (!validateDeparture(p,v.离职日期)) return false;
        if (r && r._staff && r._staff !== p._id) return org.problem('不能将离职单改为其他员工，请核对原档案');
        if (!r && !staffRow && Object.values(read('rows.离职管理',{})).some((x) =>
          x?._staff === p._id && x.入职日期 === p.入职时间 && x.离职确认 === '待确认'))
          return org.problem('该员工已有待确认的离职单，请核对原单');
        v.姓名 = p.姓名;
        v._staff = p._id;
        return c.save(r, {
          部门:p.部门, 岗位:p.岗位, 入职日期:p.入职时间, 离职前工作状态:p.状态,
          ...v,
          离职确认: '待确认',
          附件: v.附件 || r?.附件 || '',
        });
      },
      { width: 860, ok:staffRow ? '确认离职' : '确定' }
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
      _staff: String(i + 1),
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
          const current = c.find(r._id);
          if (!current || current.离职确认 !== '待确认' || current.离职日期 !== r.离职日期 || current._staff !== r._staff)
            return org.problem('离职单已更新，请刷新核对');
          const person = org.staff().find((p) => p._id === r._staff);
          if (!person) return org.problem('未关联员工档案，请核实离职人员');
          return confirmDeparture(person,current,current,c.render);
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
