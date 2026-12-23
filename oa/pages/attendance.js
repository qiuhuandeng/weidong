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
          fields(['人员:@+人员', '时间:@时间', '入职日期:date 人员:@+人员 时间:@时间'][i], read(s, defaults[i])) +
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
      '!班次名称 #工作时间范围 !上班时间:time !下班时间:time 休息开始:time 休息结束:time 允许迟到分钟:number 允许早退分钟:number',
      r || { 上班时间: '09:00', 下班时间: '18:00' },
      (v) => c.save(r, { ...v, 来源: c.tab, 工作时间范围: v.上班时间 + '-' + v.下班时间 }),
      { width: 860 }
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
  function refreshShifts() {
    choices.班次 = [
      ...new Set(
        dataset('班次', shifts())
          .all()
          .map((x) => x.班次名称)
      ),
      '休息',
    ];
  }
  function editTeam(r, c) {
    refreshShifts();
    const weekdays = split('周一 周二 周三 周四 周五 周六 周日');
    edit(
      r ? '修改考勤组' : '新增考勤组',
      '!考勤组名称 !状态:~启用|禁用 适用部门:@+部门 适用人员:@+人员 排除人员:@+人员 #考勤组时间 ' +
        weekdays.map((d) => d + ':班次').join(' '),
      { ...Object.fromEntries(weekdays.map((d, i) => [d, i < 5 ? '常规班' : '休息'])), ...r },
      (v) =>
        c.save(r, {
          ...v,
          来源: c.tab,
          适用对象: [v.适用部门, v.适用人员].filter(Boolean).join('、') || '全部',
          考勤组时间: weekdays.filter((d) => v[d] && v[d] !== '休息').join('、'),
        }),
      { width: 860 }
    );
  }
  register('考勤组', () => ({
    tabs: '考勤组 钉钉考勤组',
    filter: (r, c) => r.来源 === c.tab,
    cols: '序号 考勤组名称 考勤组时间 适用对象 状态',
    tools: (c) => (c.tab === '考勤组' ? '新增' : '一键同步'),
    ops: (r, c) => (c.tab === '考勤组' ? '修改' : '查看'),
    switches: '状态',
    rows: seed(6, (i) => ({
      考勤组名称: cycle(choices.考勤组, i),
      考勤组时间: '周一至周五 09:00-18:00',
      适用对象: depts[i],
      适用部门: depts[i],
      状态: '启用',
      来源: i < 3 ? '考勤组' : '钉钉考勤组',
    })),
    actions: { 新增: editTeam, 修改: editTeam },
  }));
  const days = (m) => {
    const [y, n] = m.split('-');
    return Array.from({ length: new Date(+y, +n, 0).getDate() }, (_, i) => pad(i + 1));
  };
  function schedule(r, c, el) {
    refreshShifts();
    const m = c.q.排班时间 || month(),
      day = el.dataset.day;
    const selected = r ? [r] : c.selected.length ? c.selected : c.filtered;
    if (!selected.length) return toast('请先选择排班人员', true);
    const start = m + '-' + (day || '01'),
      end = m + '-' + (day || days(m).at(-1));
    edit(
      '排班',
      '!排班人员:@+人员 !开始日期:date !结束日期:date !班次 备注:area',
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
            return { ...patch, 应出勤: days(m).filter((d) => (patch[d] || x[d]) !== '休息').length };
          },
          '排班已保存'
        );
      },
      { width: 860 }
    );
  }
  register('排班组', () => {
    const initial = (m) =>
      seed(people.length, (i) => {
        const shifts = Object.fromEntries(
          days(m).map((d, j) => [d, (i + j) % 7 >= 5 ? '休息' : cycle('常规班 早班 晚班', i)])
        );
        return {
          ...person(i),
          ...shifts,
          _id: m + '-' + i,
          月份: m,
          考勤组: cycle(choices.考勤组, i),
          排班组: cycle(choices.考勤组, i),
          日期: m,
          应出勤: Object.values(shifts).filter((v) => v !== '休息').length,
        };
      });
    return {
      filters: '排班时间:month 考勤组 部门:@部门 关键词',
      search: '查询',
      defaults: { 排班时间: month() },
      tools: '排班 导入 导出',
      rows: initial(month()),
      multi: true,
      cols: (c) => {
        const m = c.q.排班时间 || month();
        if (c.period !== m) {
          c.period = m;
          const db = dataset('排班组', initial(m));
          c.store = db;
          c.all = db.all;
        }
        return ['姓名', '排班组', '日期', '应出勤', ...days(m)];
      },
      calendar: true,
      cell: (r, k) =>
        /^\d\d$/.test(k)
          ? button(r[k] || '-', 'link ' + (r[k] === '休息' ? 'muted' : ''), 'data-act="排班" data-day="' + k + '"')
          : undefined,
      actions: {
        排班: schedule,
        导入: (_, c) =>
          importRows('导入排班', c, {
            commit(records) {
              const m = c.q.排班时间 || month(),
                calendar = days(m);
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
                    ...row,
                    月份: m,
                    考勤组: row.排班组,
                    应出勤: calendar.filter((d) => row[d] && row[d] !== '休息').length,
                  };
                },
                '排班已导入'
              );
            },
          }),
      },
    };
  });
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
  const send = (r, c) => {
    const rs = r ? [r] : c.selected;
    if (!rs.length) return toast('请勾选考勤记录', true);
    confirm('发送异常考勤', '将为 ' + rs.length + ' 名员工生成本地发送记录，不发送真实通知。', () =>
      c.update(rs, { 发送记录: date() }, '已生成发送记录')
    );
  };
  register('异常考勤统计', () => ({
    filters: '考勤月份:month 部门:@部门 岗位 薪酬方案 关键字',
    search: '查看',
    store: '打卡',
    rows: punches(),
    filter: (r) => r.打卡结果 !== '正常',
    tools: '批量发送',
    multi: true,
    cols: '姓名 手机号 入职时间 考勤组 岗位 部门 薪酬方案 ' + exceptions + ' 发送记录',
    groups: { '缺卡(次数)': '上班 下班', '请假(小时)': '事假 病假' },
    ops: '查看 发送',
    actions: { 发送: send, 批量发送: send },
  }));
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
