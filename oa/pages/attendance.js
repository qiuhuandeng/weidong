'use strict';
(() => {
  const {
    $,
    $$,
    esc,
    toast,
    read,
    write,
    page,
    handlers,
    split,
    people,
    depts,
    choices,
    date,
    month,
    pad,
    button,
    action,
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
    importRows,
  } = OA;
  handlers.考勤规则 = () => {
    const groups = ['免考勤人员', '市场请假不扣款日期', '特殊节假日排班'];
    const defaults = [
      { 人员: people.slice(1, 6).join('、') },
      { 时间: [date(-5), date(-2), date()].join('、') },
      { 入职日期: date(-180), 人员: people[3], 时间: date(2) },
    ];
    page.innerHTML = groups
      .map(
        (s, i) =>
          '<section class="panel padded"><div class="hstack"><h3 class="push">' +
          s +
          '</h3>' +
          button('保存', 'primary', 'data-save="' + i + '"') +
          '</div><form class="form">' +
          fields(['人员:@范围', '时间:@时间', '入职日期:date 人员:@范围 时间:@时间'][i], read(s, defaults[i])) +
          '</form><div class="area"></div></section>'
      )
      .join('');
    $$('section', page).forEach((section, i) => {
      const f = $('form', section);
      const render = () =>
        ($('.area', section).innerHTML = Array.from(f.elements)
          .filter((e) => e.readOnly && e.value)
          .flatMap((el) => el.value.split('、'))
          .map((n) => '<span class="chip">' + esc(n) + '</span>')
          .join(''));
      render();
      f.onchange = render;
      $('[data-save]', section).onclick = () => {
        if (write(groups[i], values(f))) toast('已保存' + groups[i]);
      };
      const time = $('[name="时间"]', f);
      if (time)
        $('[data-pick="时间"]', f).onclick = (e) => {
          e.stopPropagation();
          const days = new Set(time.value.split('、').filter(Boolean));
          dialog(
            '选择日期',
            '<div class="tools"><input type="date" value="' +
              date() +
              '">' +
              button('添加', '', 'data-add') +
              '</div><div class="hstack"></div>',
            () => {
              time.value = [...days].sort().join('、');
              render();
            },
            {
              init(form) {
                function show() {
                  $('.hstack', form).innerHTML = [...days]
                    .map((day) => button(day + ' ×', 'link', 'data-remove="' + esc(day) + '"'))
                    .join('');
                }
                form.onclick = (ev) => {
                  let b = ev.target.closest('button');
                  if (!b) return;
                  if (b.dataset.remove) days.delete(b.dataset.remove);
                  if (b.hasAttribute('data-add') && $('input', form).value) days.add($('input', form).value);
                  show();
                };
                show();
              },
            }
          );
        };
    });
  };
  const shifts = () =>
    seed(6, (i) => ({
      班次名称: cycle('常规班 早班 晚班', i),
      工作时间范围: cycle('09:00-18:00 08:00-17:00 13:00-22:00', i),
      上班时间: cycle('09:00 08:00 13:00', i),
      下班时间: cycle('18:00 17:00 22:00', i),
      来源: i < 3 ? '班次' : '钉钉班次',
      休息开始: '12:00',
      休息结束: '13:00',
    }));
  function editShift(r, c) {
    edit(
      r ? '修改班次' : '新增班次',
      '!班次名称 !上班时间:time !下班时间:time 是否次日下班:check:次日下班 休息开始:time 休息结束:time 是否通班:check:通班',
      r || { 上班时间: '09:00', 下班时间: '18:00' },
      (v) => {
        if (!v.是否次日下班 && v.下班时间 <= v.上班时间) {
          toast('跨日班次请勾选次日下班', true);
          return false;
        }
        if (!!v.休息开始 !== !!v.休息结束) {
          toast('请补全休息起止时间', true);
          return false;
        }
        return c.save(r, {
          是否次日下班: '否',
          是否通班: '否',
          ...v,
          来源: c.tab,
          工作时间范围: v.上班时间 + '-' + (v.是否次日下班 ? '次日' : '') + v.下班时间,
        });
      },
      {
        ok: '确认',
        init(f) {
          const start = f.elements.休息开始,
            end = f.elements.休息结束;
          $('.label', start.closest('.field')).textContent = '休息时间：';
          const parent = end.closest('.field');
          start.after(' 至 ', end);
          parent.remove();
          f.elements.是否通班.className = 'switch-input';
        },
      }
    );
  }
  register('班次', () => ({
    tabs: '班次 钉钉班次',
    filter: (r, c) => r.来源 === c.tab,
    rows: shifts(),
    cols: '序号 班次名称 工作时间范围',
    tools: (c) => (c.tab === '班次' ? '新增' : '一键同步'),
    ops: (r, c) => (c.tab === '班次' ? '修改' : '查看'),
    actions: { 新增: editShift, 修改: editShift },
  }));
  const regularShifts = () =>
    dataset('班次', shifts())
      .all()
      .filter((r) => r.来源 === '班次');
  function refreshShifts() {
    choices.班次 = [...new Set([...regularShifts().map((x) => x.班次名称), '休息', '带薪休假'])];
  }
  const teamNames = split(choices.考勤组);
  const teams = () =>
    seed(6, (i) => ({
      考勤组名称: cycle(teamNames, i),
      考勤组时间: '09:00-18:00',
      班次时间: '常规班',
      _shift: '1',
      适用对象: i < 3 ? depts.filter((_, j) => j % 3 === i).join('、') : depts[i],
      状态: '启用',
      来源: i < 3 ? '考勤组' : '钉钉考勤组',
    }));
  function editTeam(r, c) {
    const rows = regularShifts();
    choices.班次时间 = rows.map((x) => x.班次名称 + ' ' + x.工作时间范围);
    const current = rows.find((x) => x._id === r?._shift);
    edit(
      r ? '修改考勤组' : '新增考勤组',
      '!考勤组名称 !班次时间 适用范围:@范围:点击上面选择按钮选择部门或人员',
      {
        ...r,
        班次时间: choices.班次时间[rows.indexOf(current)],
        适用范围: OA.scopeValue(r, r?.适用对象 === '全部' ? '' : r?.适用对象),
      },
      (v) => {
        const shift = rows[choices.班次时间.indexOf(v.班次时间)];
        return c.save(r, {
          ...v,
          _shift: shift._id,
          _scope: OA.scopeKeys(v.适用范围),
          班次时间: shift.班次名称,
          考勤组时间: shift.工作时间范围,
          状态: r?.状态 || '启用',
          来源: c.tab,
          适用对象: v.适用范围 || '全部',
        });
      },
      { ok: '确认' }
    );
  }
  register('考勤组', () => {
    const shifts = regularShifts(),
      directory = OA.directory();
    return {
      tabs: '考勤组 钉钉考勤组',
      filter: (r, c) => r.来源 === c.tab,
      cols: '序号 考勤组名称 考勤组时间 适用对象 状态',
      tools: (c) => (c.tab === '考勤组' ? '新增' : '一键同步'),
      ops: (r, c) => (c.tab === '考勤组' ? '修改' : '查看'),
      switches: '状态',
      rows: teams(),
      cell: (r, k) =>
        k === '适用对象'
          ? esc(OA.scopeValue(r, r[k], directory) || '全部')
          : k === '考勤组时间'
            ? esc(shifts.find((x) => x._id === r._shift)?.工作时间范围 || r[k])
            : undefined,
      actions: { 新增: editTeam, 修改: editTeam },
    };
  });
  const days = (m) => {
    const [y, n] = m.split('-');
    return Array.from({ length: new Date(+y, +n, 0).getDate() }, (_, i) => pad(i + 1));
  };
  function schedule(r, c, el) {
    refreshShifts();
    const m = c.q.排班时间 || month(),
      day = el.dataset.day;
    choices.排班人员 = OA.directory().map((p) => p.name);
    const selected = r ? [r] : c.selected.length ? c.selected : c.filtered;
    if (!selected.length) return toast('请先选择排班人员', true);
    const start = m + '-' + (day || '01'),
      end = m + '-' + (day || days(m).at(-1));
    edit(
      '排班',
      '!排班人员:@+排班人员 !开始日期:date !结束日期:date !班次 备注:area',
      { 排班人员: selected.map((x) => x.姓名).join('、'), 开始日期: start, 结束日期: end, 班次: r?.[day] || '常规班' },
      (v) => {
        if (v.开始日期 > v.结束日期 || !v.开始日期.startsWith(m) || !v.结束日期.startsWith(m)) {
          toast('请选择当前排班月内的有效日期', true);
          return false;
        }
        return c.update(
          c.data.filter((x) => x.月份 === m && v.排班人员.split('、').includes(x.姓名)),
          (x) => {
            const patch = Object.fromEntries(
              days(m)
                .filter((d) => m + '-' + d >= v.开始日期 && m + '-' + d <= v.结束日期)
                .map((d) => [d, v.班次])
            );
            return {
              ...patch,
              应出勤: days(m).filter((d) => !['休息', '带薪休假'].includes(patch[d] || x[d])).length,
              _scheduled: true,
            };
          },
          '排班已保存'
        );
      },
      { width: 860 }
    );
  }
  const activeTeams = () =>
    dataset('考勤组', teams())
      .all()
      .filter((x) => x.来源 === '考勤组' && x.状态 !== '禁用');
  const weekend = (m, d) => [0, 6].includes(new Date(m + '-' + d + 'T12:00').getDay());
  const countDays = (data, m) => days(m).filter((d) => data[d] && !['休息', '带薪休假'].includes(data[d])).length;
  const roster = () =>
    dataset(
      '排班分组',
      teamNames.map((n, i) => ({ 名称: ['总部排班组', '门店排班组', '市场排班组'][i], _teams: [String(i + 1)] }))
    );
  function groups() {
    const directory = OA.directory();
    const teams = activeTeams().map((t) => ({ ...t, 适用对象: OA.scopeValue(t, t.适用对象, directory) || '全部' }));
    choices.考勤组 = teams.map((t) => t.考勤组名称);
    return roster()
      .all()
      .map((g) => {
        const links = teams.filter((t) => g._teams.includes(t._id));
        const members = directory.filter((p) => links.some((t) => inScope(t, { 姓名: p.name, 部门: p.dept })));
        return {
          ...g,
          links,
          members,
          关联考勤组: links.map((t) => t.考勤组名称).join('、'),
          当前人数: members.length,
        };
      });
  }
  function inScope(team, p) {
    const names = team.适用对象?.split('、') || [];
    return ['全部', p.姓名, p.部门].some((v) => names.includes(v)) && !team.排除人员?.split('、').includes(p.姓名);
  }
  function monthRows(m, group) {
    const all = group ? [group] : groups(),
      shifts = regularShifts();
    // 个人排班按月份和人员分别保存。不能用 seed 覆盖复合标识。
    const initial = OA.directory()
      .map((employee, i) => {
        const p = { ...person(i), 姓名: employee.name, 部门: employee.dept },
          g = all.find((x) => x.members.some((y) => y.id === employee.id)),
          t = g?.links.find((x) => inScope(x, p));
        const normal = shifts.find((x) => x._id === t?._shift)?.班次名称 || '常规班';
        const detail = Object.fromEntries(days(m).map((d) => [d, weekend(m, d) ? '休息' : normal]));
        return {
          ...p,
          ...detail,
          _id: m + '-' + i,
          月份: m,
          日期: m,
          考勤组: t?.考勤组名称,
          排班组: g?.名称,
          应出勤: countDays(detail, m),
          _scheduled: !!g && !g._id.startsWith('n'),
        };
      })
      .filter((x) => !group || x.排班组);
    // 旧版使用数字行号，带月份的历史数据仅在对应月份合并。
    const saved = read('rows.排班组', {});
    for (const row of initial) {
      const previous = saved[String(row.ID - 1000)];
      if (previous && (previous.月份 || previous.日期?.slice(0, 7) || month()) === m) {
        for (const day of days(m)) if (previous[day]) row[day] = previous[day];
        row.应出勤 = previous.应出勤 ?? countDays(row, m);
        row._scheduled = true;
      }
    }
    return dataset('排班组', initial);
  }
  function editGroup(r, c) {
    const directory = OA.directory();
    const teams = activeTeams().map((t) => ({ ...t, 适用对象: OA.scopeValue(t, t.适用对象, directory) || '全部' }));
    let ids = new Set(r?._teams || []);
    const labels = () =>
      teams
        .filter((t) => ids.has(t._id))
        .map((t) => t.考勤组名称)
        .join('、');
    edit(
      r ? '修改排班组' : '新增排班组',
      '!排班名称 !关联考勤组:@考勤组:未选择考勤组',
      { 排班名称: r?.名称, 关联考勤组: labels() },
      (v) => {
        if (c.data.some((g) => g.名称 === v.排班名称 && r?._id !== g._id)) {
          toast('排班名称已存在', true);
          return false;
        }
        return c.save(r, { 名称: v.排班名称, _teams: [...ids] });
      },
      {
        init(f) {
          const input = f.elements.关联考勤组;
          input.onchange = () => {
            if (!input.value) ids.clear();
          };
          $('[data-pick]', f).onclick = (e) => {
            e.stopPropagation();
            dialog(
              '选择考勤组',
              table('全选 名称 适用范围', teams, (t, k) =>
                k === '全选'
                  ? '<input type="checkbox" aria-label="' +
                    esc(t.考勤组名称) +
                    '" value="' +
                    esc(t._id) +
                    '" ' +
                    (ids.has(t._id) ? 'checked' : '') +
                    '>'
                  : esc(k === '名称' ? t.考勤组名称 : t.适用对象)
              ),
              (_, form) => {
                ids = new Set($$('tbody input:checked', form).map((x) => x.value));
                input.value = labels();
              },
              {
                width: 860,
                init(form) {
                  $('th', form).innerHTML = '<label class="check"><input type="checkbox" data-all>全选</label>';
                  const all = $('[data-all]', form),
                    rows = $$('tbody input', form);
                  function refresh() {
                    all.checked = !!rows.length && rows.every((x) => x.checked);
                    all.indeterminate = !all.checked && rows.some((x) => x.checked);
                  }
                  form.onchange = (e) => {
                    if (e.target === all) rows.forEach((x) => (x.checked = all.checked));
                    refresh();
                  };
                  refresh();
                },
              }
            );
          };
        },
      }
    );
  }
  function groupList() {
    const navigate = (r, _, b) =>
      OA.navigate(b.dataset.act === '排班' ? '排班' : '排班详情', { id: r._id, name: r.名称 });
    return {
      store: '排班分组',
      tools: '新增排班组',
      cols: '序号 名称 关联考勤组 当前人数 当月未排班人数',
      all: () =>
        groups().map((g) => ({
          ...g,
          当月未排班人数: monthRows(month(), g)
            .all()
            .filter((x) => !x._scheduled).length,
        })),
      ops: '排班 排班明细 修改排班组',
      actions: { 新增排班组: editGroup, 修改排班组: editGroup, 排班: navigate, 排班明细: navigate },
    };
  }
  function scheduleList(group) {
    groups();
    refreshShifts();
    return {
      filters: '排班时间:month 考勤组 部门:@部门 关键词',
      search: '查询',
      defaults: { 排班时间: month() },
      store: '排班组',
      tools: group ? '返回' : '排班 导入 导出',
      hint: group ? '<span class="note">注：班：正常上班。休：休息。带：带薪休假</span>' : '',
      multi: !group,
      label: (k, c) =>
        group && /^\d\d$/.test(k) ? +k + ' ' + '日一二三四五六'[new Date(c.period + '-' + k + 'T12:00').getDay()] : k,
      cols: (c) => {
        const m = c.q.排班时间 || month();
        if (c.period !== m) {
          c.period = m;
          const db = monthRows(m, group);
          c.store = db;
          c.all = db.all;
        }
        return group
          ? ['姓名', '月份', '排班组', ...days(m), '应出勤']
          : ['姓名', '排班组', '日期', '应出勤', ...days(m)];
      },
      calendar: true,
      cell: (r, k) =>
        /^\d\d$/.test(k)
          ? group
            ? esc(r[k] === '休息' ? '休' : r[k] === '带薪休假' ? '带' : '班')
            : button(r[k] || '-', 'link ' + (r[k] === '休息' ? 'muted' : ''), 'data-act="排班" data-day="' + k + '"')
          : undefined,
      actions: {
        返回: backToGroups,
        排班: schedule,
        导入: (_, c) =>
          importRows('导入排班', c, {
            commit(records) {
              const m = c.q.排班时间 || month();
              const targets = c.data.filter((r) => r.月份 === m && records.some((x) => x.姓名 === r.姓名));
              if (records.some((x) => !x.日期.startsWith(m)) || targets.length !== records.length) {
                toast('请核对排班月份与员工姓名，每人限一行', true);
                return false;
              }
              return c.update(
                targets,
                (r) => {
                  const row = records.find((x) => x.姓名 === r.姓名);
                  return {
                    ...Object.fromEntries(days(m).map((d) => [d, row[d]])),
                    月份: m,
                    应出勤: countDays(row, m),
                    _scheduled: true,
                  };
                },
                '排班已导入'
              );
            },
          }),
      },
    };
  }
  const backToGroups = () => OA.navigate('排班组', { tab: '排班组' });
  handlers.排班组 = () =>
    OA.views('排班组', { 排班列表: () => scheduleList(), 排班组: groupList }, OA.params?.get('tab'));
  function selectedGroup() {
    const group = groups().find((g) => g._id === OA.params?.get('id'));
    if (!group) backToGroups();
    return group;
  }
  handlers.排班详情 = () => {
    const g = selectedGroup();
    if (!g) return;
    return OA.list('排班详情', { ...scheduleList(g), search: '查看' });
  };
  handlers.排班 = () => {
    const g = selectedGroup();
    if (!g) return;
    refreshShifts();
    let m = month();
    function show() {
      const key = '排班月历.' + g._id + '.' + m;
      const db = monthRows(m, g),
        rows = db.all(),
        stored = read(key, null);
      const draft = Object.fromEntries(
        days(m).map((d) => [d, stored?.[d] || rows[0]?.[d] || (weekend(m, d) ? '休息' : '常规班')])
      );
      const offset = (new Date(m + '-01T12:00').getDay() + 6) % 7;
      const dayCell = (d, i) => {
        const val = draft[d],
          options = [...new Set([...choices.班次, val])];
        return (
          '<section ' +
          (!i ? 'style="grid-column-start:' + (offset + 1) + '"' : '') +
          '><div class="hstack"><b class="push">' +
          m +
          '-' +
          d +
          '</b><span data-kind></span></div>' +
          '<label class="hstack">班次：<select data-day="' +
          d +
          '" aria-label="' +
          d +
          '日班次">' +
          OA.opts(options, val, '') +
          '</select></label></section>'
        );
      };
      page.innerHTML =
        '<section class="panel"><div class="toolbar"><h3>' +
        esc(g.名称) +
        '</h3>' +
        button('返回', '', 'data-back') +
        button('保存', 'primary', 'data-save') +
        '</div><div class="toolbar">关联考勤组：' +
        esc(g.关联考勤组 || '—') +
        '　排班时间：<input type="month" aria-label="排班时间" value="' +
        m +
        '">　应出勤天数：<input aria-label="应出勤天数" type="number" min="0" max="' +
        days(m).length +
        '" value="' +
        (stored?.应出勤 ?? countDays(draft, m)) +
        '"> 天</div></section>' +
        '<div class="panel padded roster-scroll"><div class="roster">' +
        split('周一 周二 周三 周四 周五 周六 周日')
          .map((x) => '<b>' + x + '</b>')
          .join('') +
        days(m).map(dayCell).join('') +
        '</div></div>';
      const count = $('input[type=number]', page);
      $('input[type=month]', page).onchange = (e) => {
        m = e.target.value || m;
        show();
      };
      $$('[data-day]', page).forEach((el) => {
        const mark = $('[data-kind]', el.closest('section'));
        function paint() {
          mark.textContent = el.value === '休息' ? '休' : el.value === '带薪休假' ? '带' : '班';
          mark.className = mark.textContent === '班' ? 'work' : 'rest';
        }
        el.onchange = () => {
          draft[el.dataset.day] = el.value;
          paint();
          count.value = countDays(draft, m);
        };
        paint();
      });
      $('[data-back]', page).onclick = backToGroups;
      $('[data-save]', page).onclick = () => {
        if (!count.value || !count.reportValidity()) return toast('请填写有效的应出勤天数', true);
        const patch = { ...draft, 应出勤: Number(count.value), _scheduled: true };
        if (write(key, patch) && db.change(rows, patch)) {
          toast('排班已保存');
          backToGroups();
        }
      };
    }
    show();
  };
  const punches = () =>
    seed(24, (i) => ({
      ...person(i),
      班次: cycle(choices.班次, i % 3),
      考勤组: cycle(choices.考勤组, i),
      考勤日期: date(-i % 7),
      上班打卡时间: i % 4 ? '08:52' : '09:12',
      下班打卡时间: i % 6 ? '18:07' : '',
      关联的审批单: i % 3 ? '' : 'DD' + (9010 + i),
      打卡结果: i % 6 === 0 ? '缺卡' : i % 4 === 0 ? '迟到' : '正常',
      写入方式: '钉钉同步',
      工作日: 1,
      休息日: 0,
      节假日: 0,
      '工作时长(分钟)': 480,
      '加班(小时)': 0,
      '外出(小时)': 0,
      '迟到(分钟)': i % 4 ? 0 : 12,
      '早退(分钟)': 0,
      '旷工(天)': 0,
      上班: 0,
      下班: i % 6 ? 0 : 1,
      事假: 0,
      年假: 0,
      婚假: 0,
      病假: 0,
      丧假: 0,
      加班调休: 0,
      福利假: 0,
      正常休息: 0,
      '出差(小时)': 0,
      月份: month(),
      薪酬方案: cycle(choices.薪酬方案, i),
      发送记录: i % 2 ? '未发送' : date(-1),
    }));
  const rawCols =
    '姓名 手机号 职位 部门 日期 上班打卡时间 上班打卡照片 下班打卡时间 下班打卡照片 关联的审批单 打卡结果 写入方式';
  function punchSummary(row) {
    const minutes = (time) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));
    const start = row.上班打卡时间,
      end = row.下班打卡时间;
    const late = start ? Math.max(0, minutes(start) - 540) : 0;
    const early = end ? Math.max(0, 1080 - minutes(end)) : 0;
    return {
      上班: start ? 0 : 1,
      下班: end ? 0 : 1,
      '迟到(分钟)': late,
      '早退(分钟)': early,
      '工作时长(分钟)': start && end ? Math.max(0, minutes(end) - minutes(start) - 60) : 0,
      打卡结果: !start || !end ? '缺卡' : late ? '迟到' : early ? '早退' : '正常',
    };
  }
  function syncAttendance(_, c) {
    edit(
      '同步考勤数据',
      '!开始日期:date !结束日期:date 部门:@+部门 人员:@+人员',
      { 开始日期: month() + '-01', 结束日期: date() },
      (v) => {
        const rows = c.data.filter(
          (r) =>
            r.日期 >= v.开始日期 &&
            r.日期 <= v.结束日期 &&
            (!v.部门 || v.部门.split('、').includes(r.部门)) &&
            (!v.人员 || v.人员.split('、').includes(r.姓名))
        );
        if (!rows.length) {
          toast('当前范围没有可同步的本地记录', true);
          return false;
        }
        return c.update(rows, { 同步时间: date(), 写入方式: '模拟同步' }, '已更新 ' + rows.length + ' 条本地记录');
      },
      { after: '<p class="note">仅更新所选范围内的本地记录，不连接钉钉。</p>' }
    );
  }
  function correct(r, c) {
    edit('更新打卡记录', '姓名:view 日期:view 上班打卡时间:time 下班打卡时间:time !变更原因:area', r, (v) =>
      c.save(r, {
        ...v,
        变更上班打卡: v.上班打卡时间,
        变更下班打卡: v.下班打卡时间,
        ...punchSummary(v),
        写入方式: '手动更新',
        _changes: [{ ...v, 操作人: people[0], 操作时间: date() }, ...(r._changes || [])],
      })
    );
  }
  const punchCfg = {
    store: '打卡',
    search: '查看',
    cell: (r, k) => (k === '关联的审批单' && r[k] ? action(r[k], 'link', '关联审批') : undefined),
    actions: {
      关联审批: (r) =>
        dialog(
          '关联的审批单',
          info({ ...r, 审批状态: '已完成', 类型: '补卡' }, '关联的审批单 姓名 部门 日期 类型 审批状态')
        ),
      更新: correct,
      同步考勤数据: syncAttendance,
      导入原始打卡: (_, c) =>
        importRows('导入原始打卡', c, {
          commit: (rows) =>
            c.update(
              rows,
              (r) => ({ ...r, ...punchSummary(r), 考勤日期: r.日期, 月份: r.日期.slice(0, 7), 写入方式: '手动导入' }),
              '已导入原始打卡'
            ),
        }),
      查看原始打卡: (r) =>
        dialog('原始打卡', info(punches().find((x) => x._id === r._id) || r, rawCols), null, { width: 860 }),
      打卡变更记录: (r) =>
        dialog('打卡变更记录', table('上班打卡时间 下班打卡时间 变更原因 操作人 操作时间', r._changes || []), null, {
          width: 860,
        }),
      考勤清洗: (_, c) =>
        edit(
          '考勤清洗',
          '!开始时间:date !结束时间:date 部门:@+部门 人员:@+人员',
          { 开始时间: month() + '-01', 结束时间: date() },
          (v) =>
            c.update(
              c.data.filter(
                (r) =>
                  r.日期 >= v.开始时间 &&
                  r.日期 <= v.结束时间 &&
                  (!v.部门 || v.部门.includes(r.部门)) &&
                  (!v.人员 || v.人员.includes(r.姓名))
              ),
              { 写入方式: '考勤清洗', 清洗日期: date() },
              '已清洗本地考勤记录'
            )
        ),
    },
  };
  register('原始打卡', () => ({
    ...punchCfg,
    rows: punches(),
    filters: '日期:quick 部门:@部门 打卡结果:正常|迟到|早退|缺卡 姓名',
    cols: '序号 ' + rawCols,
    tools: '导入原始打卡 同步考勤数据',
    ops: '更新 打卡变更记录',
  }));
  const exceptions = '迟到(分钟) 早退(分钟) 旷工(天) 上班 下班 事假 病假';
  register('每日考勤汇总', () => ({
    ...punchCfg,
    rows: punches(),
    filters: '日期:range 部门:@部门 岗位 关键字',
    tools: '考勤清洗',
    cols:
      '序号 姓名 考勤日期 班次 入职时间 考勤组 岗位 部门 上班打卡时间 下班打卡时间 关联的审批单 变更上班打卡 变更下班打卡 工作日 休息日 节假日 工作时长(分钟) 加班(小时) 外出(小时) ' +
      exceptions +
      ' 年假 婚假 丧假 加班调休 福利假 正常休息 出差(小时)',
    groups: {
      '出勤(天)': '工作日 休息日 节假日',
      '缺卡(次数)': '上班 下班',
      '请假(小时)': '事假 年假 婚假 病假 丧假 加班调休 福利假 正常休息',
    },
    ops: '打卡变更记录 查看原始打卡 更新',
  }));
  function send(r, c, after) {
    const rs = r ? [r] : c.selected;
    if (!rs.length) return toast('请勾选考勤记录', true);
    confirm('发送异常考勤', '将为 ' + rs.length + ' 名员工生成本地发送记录，不发送真实通知。', () => {
      const time = date() + ' ' + new Date().toTimeString().slice(0, 8);
      if (
        !c.update(
          rs,
          (row) => ({
            发送记录: time,
            _sends: [{ 发送时间: time, 发送人: people[0], 发送方式: '手动发送' }, ...sendHistory(row)],
          }),
          '已生成发送记录'
        )
      )
        return false;
      if (typeof after === 'function') after();
    });
  }
  function sendHistory(r) {
    return (
      r._sends ||
      (!r.发送记录 || r.发送记录 === '未发送'
        ? []
        : [{ 发送时间: r.发送记录, 发送人: people[0], 发送方式: '手动发送' }])
    );
  }
  function exceptionDetail(row, c) {
    dialog('异常详情（' + row.月份 + '）', '<div data-content></div>', null, {
      width: 860,
      footer: button('发送', 'primary', 'data-send'),
      init(f) {
        function render() {
          const r = c.find(row._id),
            history = sendHistory(r),
            late = Number(r['迟到(分钟)']),
            early = Number(r['早退(分钟)']),
            hours = Number(r.事假) + Number(r.病假);
          const summary = {
            迟到: Number(late > 0) + ' 次，共 ' + late + ' 分钟',
            早退: Number(early > 0) + ' 次，共 ' + early + ' 分钟',
            缺卡: Number(r.上班) + Number(r.下班) + ' 次',
            旷工: r['旷工(天)'] + ' 天',
            请假: Number(hours > 0) + ' 次，共 ' + hours + ' 小时',
            补卡: Number(!!r.关联的审批单) + ' 次',
          };
          const detail = {
            ...r,
            星期: '星期' + '日一二三四五六'[new Date(r.日期 + 'T12:00').getDay()],
            原始记录: r.打卡结果,
            当日班次: r.班次,
            审批单: r.关联的审批单 || '—',
          };
          $('[data-content]', f).innerHTML =
            info(
              { ...r, 统计时间: r.月份, 发送时间: r.发送记录 },
              '统计时间 发送时间 姓名 手机号 状态 岗位 部门 入职时间 离职时间'
            ) +
            '<details open><summary>异常明细</summary>' +
            info(summary) +
            table('日期 星期 原始记录 上班打卡时间 下班打卡时间 当日班次 审批单', [detail]) +
            '</details><details ' +
            (history.length ? 'open' : '') +
            '><summary>发送记录（' +
            history.length +
            '）</summary>' +
            table('发送时间 发送人 发送方式', history) +
            '</details>';
          $('[data-send]', f).onclick = () => send(r, c, render);
        }
        render();
      },
    });
  }
  function autoRule({ tabs, tab, switchTab }) {
    const rule = read('自动发送规则', { enabled: true, days: [15], time: '12:07:00' });
    function show(editing) {
      const actions = editing
        ? button('取消', '', 'data-cancel') + button('保存', 'primary', 'data-save')
        : button('编辑', 'primary', 'data-edit');
      page.innerHTML =
        '<section class="panel">' +
        OA.tabBar(tabs, tab) +
        '</section><section class="panel padded"><div class="tools"><h3 class="push">自动发送规则</h3>' +
        actions +
        '</div>' +
        (editing
          ? '<div class="form"><div class="field"><span class="label required">状态：</span>' +
            OA.toggle(rule.enabled) +
            '</div>' +
            '<div class="field"><span class="label required">发送日期：</span><div class="send-days">' +
            Array.from(
              { length: 31 },
              (_, i) =>
                '<label><input type="checkbox" value="' +
                (i + 1) +
                '" ' +
                (rule.days.includes(i + 1) ? 'checked' : '') +
                '>' +
                (i + 1) +
                '号</label>'
            ).join('') +
            '</div></div><div class="field"><span class="label required">发送时间：</span><input required type="time" step="1" aria-label="发送时间" value="' +
            esc(rule.time) +
            '"></div></div>'
          : info({
              状态: rule.enabled ? '已开启' : '已关闭',
              发送日期: rule.days.map((n) => n + '号').join('、'),
              发送时间: rule.time.slice(0, 5),
            })) +
        '</section>';
      $$('[data-tab]', page).forEach((b) => (b.onclick = () => switchTab(b.dataset.tab)));
      if (!editing) {
        $('[data-edit]', page).onclick = () => show(true);
        return;
      }
      const sw = $('.switch', page);
      sw.onclick = () => sw.setAttribute('aria-checked', sw.getAttribute('aria-checked') !== 'true');
      $('[data-cancel]', page).onclick = () => show(false);
      $('[data-save]', page).onclick = () => {
        const days = $$('.send-days input:checked', page).map((el) => +el.value),
          time = $('input[type=time]', page).value;
        if (!days.length || !time) return toast('请选择发送日期和发送时间', true);
        if (!write('自动发送规则', { enabled: sw.getAttribute('aria-checked') === 'true', days, time })) return;
        toast('规则已保存在本地');
        switchTab(tab);
      };
    }
    show(false);
  }
  handlers.异常考勤统计 = () =>
    OA.views('异常考勤统计', {
      异常考勤统计: () => ({
        filters: '考勤月份:month 部门:@部门 岗位 薪酬方案 关键字',
        search: '查看',
        store: '打卡',
        rows: punches(),
        filter: (r) => r.打卡结果 !== '正常',
        tools: '批量发送',
        multi: true,
        cols: '姓名 手机号 入职时间 考勤组 岗位 部门 薪酬方案 ' + exceptions + ' 发送记录',
        groups: { '缺卡(次数)': '上班 下班', '请假(小时)': '事假 病假' },
        ops: '查看详情 发送',
        actions: { 查看详情: exceptionDetail, 发送: send, 批量发送: send },
      }),
      自动发送设置: autoRule,
    });
  register('假勤审批', () => ({
    filters: '假勤时间:range 类型:请假|出差|外出|加班|补卡 部门:@部门 岗位 关键词 来源:钉钉|手动导入',
    search: '查看',
    tools: '导入假勤撤销数据 同步考勤数据 导入假勤审批',
    cols: '姓名 手机 岗位 部门 写入方式 来源 审批单号 类型 子类型 日期 开始时间 结束时间 审批完成时间 时长 状态',
    ops: '纠正',
    rows: seed(18, (i) => ({
      ...person(i),
      写入方式: '自动同步',
      来源: '钉钉',
      审批单号: 'DD' + (90422 + i),
      类型: cycle('请假 出差 外出 加班 补卡', i),
      子类型: i % 5 ? '' : '年假',
      开始时间: '09:00',
      结束时间: '12:00',
      审批完成时间: date(-i),
      时长: '3小时',
      状态: '已通过',
    })),
    actions: {
      同步考勤数据: syncAttendance,
      导入假勤撤销数据: (_, c) =>
        importRows('导入假勤撤销数据', c, {
          cols: ['审批单号', '撤销原因'],
          commit: (items) => {
            const rows = c.data.filter((r) => items.some((x) => x.审批单号 === r.审批单号));
            if (!rows.length) {
              toast('未找到对应的审批单', true);
              return false;
            }
            return c.update(
              rows,
              (r) => ({
                状态: '已撤销',
                撤销原因: items.find((x) => x.审批单号 === r.审批单号).撤销原因,
                写入方式: '手动导入',
              }),
              '已更新撤销记录'
            );
          },
        }),
      纠正: (r, c) =>
        edit(
          '纠正假勤审批',
          '姓名:view 审批单号:view !类型:请假|出差|外出|加班|补卡 子类型:假期类型 !日期:date !开始时间:time !结束时间:time !时长 !纠正原因:area',
          r,
          (v) => c.save(r, { ...v, 写入方式: '手动纠正' }),
          { width: 860 }
        ),
    },
  }));
})();
