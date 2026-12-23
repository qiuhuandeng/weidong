'use strict';
(() => {
  const { $, $$, esc, icon, toast, read, write } = OA;
  const split = (s) =>
    Array.isArray(s)
      ? s
      : String(s || '')
          .split(' ')
          .filter(Boolean);
  const people = split(
    '林知夏 陈文静 张雨桐 李欣怡 黄明宇 刘佳 周晓宁 郑雪 王思远 杨清 许晨 方晓琳 何子轩 苏小曼 程可心 徐航 吴倩 白露 宋涵 蔡雯 韩彬 林淼 梁茜 董舒 唐清扬 郭晓彤'
  );
  const depts = split(
    '软件业务部 人力资源部 贝颜事业部 推广部 品牌中心 财务部 营销中心 广州分公司 市场中心 产品组 技术组 招聘一组'
  );
  const jobs = split(
    '产品经理 招聘专员 美容顾问 推广专员 设计师 财务专员 销售顾问 店长 市场专员 产品助理 前端工程师 招聘主管'
  );
  const choices = {
    部门: depts,
    人员: people,
    岗位: jobs,
    状态: '启用 禁用',
    是否: '是 否',
    员工状态: '试用 在职 转正 离职',
    薪酬方案: '总部标准 门店标准 市场标准',
    薪酬包: '门店绩效 市场提成 总部绩效',
    核对状态: '未发送 待核对 已核对 有反馈',
    业务系统: '微动 业务中台 微动老师岗位',
    角色: '管理员 人事专员 业务主管 财务专员 员工',
    招聘组: '招聘一组 招聘二组 总部招聘组 市场招聘组 营销招聘组',
    招聘大区: '银育区 招聘三区 招聘四区',
    招聘渠道: 'BOSS直聘 智联招聘 内推 线下招聘 其他',
    面试结果: '待定 通过 不合适 未到面',
    面试状态: '已投递 已邀约 已面试 待入职 未入职',
    未入职原因: '个人原因 薪资原因 岗位不匹配 其他',
    在职状态: '在职 试用 转正 离职',
    审批状态: '已完成 审批中 已撤销 已拒绝',
    考勤组: '总部考勤组 门店考勤组 市场考勤组',
    班次: '常规班 早班 晚班 休息',
    假期类型: '福利假 上月余休 年假 正常休息 事假 病假 婚假 丧假 加班调休',
    钱包状态: '未开通 已开通 已冻结',
    合同状态: '已签署 未签署 已过期 即将到期',
    登记表状态: '未填写 已填写 已提交',
    四要素验证: '未验证 已通过 未通过 已跳过',
  };
  function date(offset = 0) {
    const d = new Date();
    d.setDate(d.getDate() + offset);
    return ymd(d);
  }
  function ymd(d) {
    return [d.getFullYear(), pad(d.getMonth() + 1), pad(d.getDate())].join('-');
  }
  const pad = (n) => String(n).padStart(2, '0'),
    month = (n = 0) => {
      let d = new Date();
      return ymd(new Date(d.getFullYear(), d.getMonth() + n, 1)).slice(0, 7);
    };
  function button(name, cls = '', data = '', symbol = '') {
    return (
      '<button type="button" class="' +
      (cls.includes('link') || cls.includes('icon') ? '' : 'btn ') +
      cls +
      '" ' +
      data +
      '>' +
      (symbol ? icon(symbol) : '') +
      esc(name) +
      '</button>'
    );
  }
  const action = (n, cls = 'link', key = n) => button(n, cls, 'data-act="' + esc(key) + '"');
  const tabBar = (items, active, key = 'tab') =>
    '<div class="tabs" role="tablist">' +
    split(items)
      .map(
        (n) =>
          '<button type="button" role="tab" aria-selected="' +
          (active === n) +
          '" data-' +
          key +
          '="' +
          esc(n) +
          '">' +
          esc(n) +
          '</button>'
      )
      .join('') +
    '</div>';
  const opts = (arr, val, ph = '请选择') =>
    (ph ? '<option value="">' + esc(ph) + '</option>' : '') +
    split(arr)
      .map((x) => '<option ' + (String(val) === String(x) ? 'selected' : '') + '>' + esc(x) + '</option>')
      .join('');
  const select = (name, arr, val, ph) =>
    '<select name="' + esc(name) + '" aria-label="' + esc(name) + '">' + opts(arr, val, ph) + '</select>';
  function parse(f) {
    let [label, type, placeholder] = f.replace(/^!/, '').split(':');
    type = type || (choices[label] ? label : 'text');
    return { label, type, placeholder, required: f.startsWith('!') };
  }
  const field = (spec, obj = {}, query = false) => {
    const { label, type, placeholder, required } = parse(spec);
    const val = obj[label] ?? '',
      n = esc(label),
      v = esc(val),
      attr = ' name="' + n + '" aria-label="' + n + '" ' + (required ? 'required' : '');
    let control = '',
      wide = '',
      arr = choices[type] || (!type.startsWith('~') && type.includes('|') ? type.split('|') : null);
    if (arr)
      control = select(label, arr, val, placeholder).replace('<select', '<select ' + (required ? 'required' : ''));
    else if (type === 'range' || type === 'quick') {
      control =
        '<div class="range"><input type="date" name="' +
        n +
        '" aria-label="' +
        n +
        '开始" value="' +
        v +
        '">至<input type="date" name="' +
        n +
        '止" aria-label="' +
        n +
        '结束" value="' +
        esc(obj[label + '止']) +
        '"></div>';
      if (type === 'quick') {
        const options = '上月 昨天 今天 本周 本月';
        control +=
          '<div class="quick">' +
          split(options)
            .map((x) => button(x, 'link', 'data-date="' + x + '"'))
            .join('') +
          '</div><select class="quick-select" aria-label="快捷日期">' +
          opts(options, '', '快捷日期') +
          '</select>';
      }
    } else if (type === 'area') {
      wide = ' full';
      control = '<textarea rows="3"' + attr + ' placeholder="请输入' + n + '">' + v + '</textarea>';
    } else if (type === 'check')
      control =
        '<label class="check"><input type="checkbox" ' +
        attr +
        ' value="是" ' +
        (val === '是' ? 'checked' : '') +
        '>' +
        esc(placeholder || label) +
        '</label>';
    else if (type === 'file') control = '<input type="file"' + attr + '>';
    else if (type === 'view') control = '<output>' + esc(val || '—') + '</output>';
    else if (type.startsWith('@'))
      control =
        '<div class="picker"><input readonly ' +
        attr +
        ' placeholder="请选择' +
        n +
        '" value="' +
        v +
        '">' +
        button('选择', 'link', 'data-pick="' + esc(type.slice(1)) + '"') +
        button('清空', 'link', 'data-clear') +
        '</div>';
    else if (type.startsWith('~')) {
      wide = ' full';
      const items = type.substring(1).split('|');
      control = items
        .map(
          (o, i) =>
            '<label class="check"><input type="radio" ' +
            attr +
            ' value="' +
            esc(o) +
            '" ' +
            ((val ? val === o : !i) ? 'checked' : '') +
            '>' +
            esc(o) +
            '</label>'
        )
        .join('');
    } else {
      const inputType = type === 'money' ? 'number' : type;
      control =
        '<input type="' +
        inputType +
        '" ' +
        attr +
        ' value="' +
        v +
        '" ' +
        (inputType === 'number' ? 'step="any" ' : '') +
        'placeholder="' +
        esc(placeholder || '请输入' + label) +
        '">';
    }
    return (
      '<div class="field' +
      wide +
      '"><span class="label' +
      (required ? ' required' : '') +
      '">' +
      n +
      '：</span><div class="control ' +
      (query && (type === 'range' || type === 'quick') ? 'dates ' + type + 'Group' : '') +
      '">' +
      control +
      '</div></div>'
    );
  };
  const fields = (specs, obj = {}, query = false) =>
    split(specs)
      .map((f) => (f.startsWith('#') ? '<h3 class="full">' + esc(f.slice(1)) + '</h3>' : field(f, obj, query)))
      .join('');
  const values = (form) =>
    Object.fromEntries(Array.from(new FormData(form), ([k, v]) => [k, typeof v === 'string' ? v.trim() : v.name]));
  function fit(root) {
    for (let form of $$('.filters', root)) {
      const labels = $$('.label', form);
      form.style.setProperty('--label', 'max-content');
      form.style.setProperty(
        '--label',
        Math.ceil(Math.max(0, ...labels.map((l) => l.getBoundingClientRect().width))) + 'px'
      );
    }
  }
  function table(cols, rows, cell = (r, c) => esc(r[c] ?? '—')) {
    cols = split(cols);
    return (
      '<div class="grid"><table><thead><tr>' +
      cols.map((c) => '<th>' + esc(c) + '</th>').join('') +
      '</tr></thead><tbody>' +
      (rows.length
        ? rows
            .map((r, i) => '<tr>' + cols.map((c, j) => '<td>' + cell(r, c, i, j) + '</td>').join('') + '</tr>')
            .join('')
        : '<tr><td class="empty" colspan="' + cols.length + '">暂无符合条件的数据</td></tr>') +
      '</tbody></table></div>'
    );
  }
  const info = (r, cols = Object.keys(r)) =>
    '<dl>' +
    split(cols)
      .filter((c) => !c.startsWith('_') && c !== '密码')
      .map((c) => '<dt>' + esc(c) + '</dt><dd>' + esc(r[c] ?? '—') + '</dd>')
      .join('') +
    '</dl>';
  function dialog(title, content, save, options = {}) {
    const { width = 560, ok = '确定', init, modal = false, footer = '', cancel = save ? '取消' : '关闭' } = options;
    const d = document.createElement('dialog'),
      focus = document.activeElement;
    d.className = modal ? 'modal' : 'drawer';
    d.style.setProperty('--width', width + 'px');
    d.setAttribute('aria-label', title);
    d.innerHTML =
      '<form autocomplete="off"><div class="dhead"><h2>' +
      esc(title) +
      '</h2>' +
      button('', 'icon', 'aria-label="关闭" data-back', 'close') +
      '</div><div class="dbody">' +
      content +
      '</div><div class="dfoot">' +
      footer +
      '<span></span>' +
      button(cancel, '', 'data-back') +
      (save ? '<button class="btn primary" type="submit">' + esc(ok) + '</button>' : '') +
      '</div></form>';
    document.body.append(d);
    const form = $('form', d);
    d.addEventListener(
      'close',
      () => {
        d.remove();
        if (focus?.isConnected) focus.focus({ preventScroll: true });
      },
      { once: true }
    );
    let outside = false;
    d.onpointerdown = (e) => (outside = e.target === d);
    d.onclick = (e) => {
      if ((outside && e.target === d) || e.target.closest('[data-back]')) d.close();
    };
    form.onsubmit = (e) => {
      e.preventDefault();
      for (let el of $$('[required]', form)) {
        if (!el.disabled && !el.value.trim()) {
          toast('请填写' + el.name, true);
          el.focus();
          return;
        }
      }
      if (save && save(values(form), form, d) !== false) d.close();
    };
    d.showModal();
    init?.(form, d);
    fit(d);
    return d;
  }
  const edit = (title, specs, obj, save, options = {}) =>
    dialog(
      title,
      '<div class="form ' +
        (options.width >= 860 ? 'double' : '') +
        '">' +
        fields(specs, obj) +
        '</div>' +
        (options.after || ''),
      save,
      options
    );
  const confirm = (title, msg, save, ok = '确定') =>
    dialog(title, '<p class="prompt">' + esc(msg) + '</p>', save, { width: 424, modal: true, ok });
  function picker(title, list, value, save, multiple = true) {
    const selected = new Set(
      String(value || '')
        .split('、')
        .filter(Boolean)
    );
    list = split(list);
    return dialog(
      '选择' + title,
      '<div class="tools"><input placeholder="搜索' +
        esc(title) +
        '" aria-label="搜索">' +
        button('搜索', 'primary', 'data-find') +
        button('重置', '', 'data-reset') +
        '</div><div class="picklist"></div><p class="picked"></p>',
      (_, f) => save(Array.from(selected).join('、'), f),
      {
        width: 860,
        init(f) {
          const search = $('input', f);
          const render = () => {
            const visible = list.filter((x) => x.includes(search.value.trim()));
            $('.picklist', f).innerHTML =
              visible
                .map(
                  (x) =>
                    '<label><input type="' +
                    (multiple ? 'checkbox' : 'radio') +
                    '" name="option" value="' +
                    esc(x) +
                    '" ' +
                    (selected.has(x) ? 'checked' : '') +
                    '>' +
                    esc(x) +
                    '</label>'
                )
                .join('') || '<p>暂无符合条件的数据</p>';
            $('.picked', f).textContent = '已选择 ' + selected.size + ' 项　' + [...selected].join('、');
          };
          search.oninput = render;
          search.onkeydown = (e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              render();
            }
          };
          $('[data-find]', f).onclick = render;
          $('[data-reset]', f).onclick = () => {
            search.value = '';
            render();
          };
          $('.picklist', f).onchange = (e) => {
            if (!multiple) selected.clear();
            if (e.target.checked) selected.add(e.target.value);
            else selected.delete(e.target.value);
            render();
          };
          render();
        },
      }
    );
  }
  document.addEventListener('change', (e) => {
    if (!e.target.matches('.quick-select') || !e.target.value) return;
    const area = e.target.closest('.dates');
    $$('[data-date]', area)
      .find((b) => b.dataset.date === e.target.value)
      ?.click();
    e.target.value = '';
  });
  document.addEventListener('click', (e) => {
    if (e.target.matches('.picker input[readonly]')) {
      e.target.nextElementSibling.click();
      return;
    }
    const b = e.target.closest('[data-pick],[data-clear],[data-date]');
    if (!b) return;
    const p = b.closest('.control'),
      input = $('input', p);
    if (b.hasAttribute('data-clear')) {
      input.value = '';
      input.dispatchEvent(new Event('change', { bubbles: true }));
    } else if (b.dataset.pick) {
      const key = b.dataset.pick.replace(/^\+/, '');
      picker(
        input.name,
        choices[key] || people,
        input.value,
        (v) => {
          input.value = v;
          input.dispatchEvent(new Event('change', { bubbles: true }));
        },
        b.dataset.pick.startsWith('+')
      );
    } else {
      const dt = new Date(),
        m = dt.getMonth(),
        y = dt.getFullYear(),
        k = b.dataset.date;
      const [a, z] = {
        上月: [ymd(new Date(y, m - 1, 1)), ymd(new Date(y, m, 0))],
        昨天: [date(-1), date(-1)],
        今天: [date(), date()],
        本周: [date(-((dt.getDay() + 6) % 7)), date(6 - ((dt.getDay() + 6) % 7))],
        本月: [ymd(new Date(y, m, 1)), ymd(new Date(y, m + 1, 0))],
      }[k];
      input.value = a;
      $$('input', p)[1].value = z;
    }
  });
  function download(title, cols, rows) {
    const quote = (x) => {
      const v = String(x ?? '');
      return '"' + (/^[=+@-]/.test(v) && !Number.isFinite(Number(v)) ? "'" : '') + v.replaceAll('"', '""') + '"';
    };
    const csv = [cols, ...rows.map((r, i) => cols.map((c) => (c === '序号' ? i + 1 : r[c])))]
      .map((a) => a.map(quote).join(','))
      .join('\r\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob(['\ufeff', csv], { type: 'text/csv;charset=utf-8' }));
    a.download = title + '.csv';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
  Object.assign(OA, {
    split,
    people,
    depts,
    jobs,
    choices,
    date,
    ymd,
    month,
    pad,
    button,
    action,
    tabBar,
    opts,
    select,
    parse,
    fields,
    field,
    values,
    fit,
    table,
    info,
    dialog,
    edit,
    confirm,
    picker,
    download,
  });
})();
