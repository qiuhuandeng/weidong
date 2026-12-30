'use strict';
(() => {
  const {
    $,
    $$,
    page,
    esc,
    icon,
    toast,
    read,
    write,
    split,
    people,
    depts,
    jobs,
    choices,
    date,
    pad,
    month,
    button,
    action,
    tabBar,
    parse,
    fields,
    values,
    fit,
    table,
    info,
    dialog,
    edit,
    confirm,
    picker,
    download,
  } = OA;
  const cycle = (arr, i) => split(arr)[i % split(arr).length];
  function person(i) {
    const p = cycle(people, i),
      d = cycle(depts, i),
      j = cycle(jobs, i),
      tel = '139****' + (6001 + i),
      id = 'DT' + (100081 + i);
    return {
      ID: 1001 + i,
      姓名: p,
      名字: p,
      手机: tel,
      手机号: tel,
      部门: d,
      所属部门: d,
      岗位: j,
      职位: j,
      钉钉ID: id,
      钉钉id: id,
      入职时间: date(-360 - i * 20),
      入职日期: date(-360 - i * 20),
      转正时间: date(-270 - i * 20),
      离职时间: '',
      状态: '在职',
      员工状态: '在职',
      创建时间: date(-180 - i),
      更新时间: date(-i),
      操作时间: date(-i),
      操作人: people[0],
      备注: '',
      月份: month(),
      日期: date(-i % 7),
      身份证: '4401**********' + (1010 + i),
      银行卡号: '**** **** **** ' + (5301 + i),
    };
  }
  function staffBase(i) {
    return {
      ...person(i),
      性别: i % 3 ? '女' : '男',
      状态: cycle('在职 试用 转正 在职 离职', i),
      离职时间: i % 5 === 4 ? date(-i) : '',
      转正时间: i % 5 === 1 ? '' : date(-270 - i * 20),
      开户银行: '招商银行',
      开户支行: '广州分行',
      银行行号: '****2080',
    };
  }
  // 按稳定的员工标识保存范围，旧版按名称保存的配置仍可读取。
  function directory() {
    const db = OA.org.snapshot(),
      rows = OA.org.staff(db),
      labels = OA.org.departmentChoices(db);
    return rows.map((p) => ({
      original: OA.org.names[Number(p._id) - 1] || p.姓名,
      id: String(p.ID || p._id),
      staff: p._id,
      name: rows.some((x) => x.姓名 === p.姓名 && x._id !== p._id) ? p.姓名 + '（' + p.OA编号 + '）' : p.姓名,
      dept: labels.has(p.部门) ? p.部门 : db.nodes[p._node] ? p.部门 + '（' + db.nodes[p._node].code + '）' : p.部门,
      index: Number.isInteger(Number(p._id)) ? Number(p._id) - 1 : p._id,
      job: p.岗位,
    }));
  }
  function scopeKeys(value) {
    const rows = directory(),
      db = OA.org.snapshot();
    return (value || '')
      .split('、')
      .filter(Boolean)
      .map((n) => {
        const found = rows.find((p) => p.name === n) || rows.find((p) => p.original === n);
        return found ? { id: found.id } : { dept: n, node: OA.org.initialId(n, db) };
      });
  }
  function scopeValue(r, fallback, rows = directory()) {
    const db = r?._scope && OA.org.snapshot();
    const labels = db && OA.org.departmentChoices(db);
    return r?._scope
      ? r._scope
          .map((x) => {
            const n = db.nodes[x.node];
            if (n) return labels.has(n.name) ? n.name : n.name + '（' + n.code + '）';
            return x.dept || rows.find((p) => p.id === x.id)?.name;
          })
          .filter(Boolean)
          .join('、')
      : fallback;
  }
  function seed(n, fn) {
    return Array.from({ length: n }, (_, i) => ({ ...fn(i), _id: String(i + 1) }));
  }
  // 只记录新增、修改和删除的行。示例数据由页面初次访问时生成。
  function dataset(id, initial) {
    const key = 'rows.' + id;
    const base = initial.map((x, i) => ({ _id: String(i + 1), ...x }));
    function all() {
      const patches = id==='员工档案' && OA.org ? OA.org.staffPatches() : read(key, {});
      return [
        ...Object.values(patches)
          .filter((r) => r?._id?.startsWith('n'))
          .reverse(),
        ...base.filter((r) => patches[r._id] !== null).map((r) => ({ ...r, ...patches[r._id] })),
      ];
    }
    function change(rows, patch) {
      const db = read(key, {});
      for (const r of rows) {
        const k = r?._id || 'n' + (crypto.randomUUID?.() || Date.now() + '-' + Math.random().toString(36).slice(2));
        const values = typeof patch === 'function' ? patch(r) : patch;
        if (values === null) db[k] = null;
        else {
          db[k] = { ...db[k], ...values, _id: k };
          delete db[k].密码;
        }
      }
      return write(key, db);
    }
    return { all, change };
  }
  const status = (v) => {
    let tone = /^(未|待|已超|超期|试用|迟到|早退|即将|审核中)/.test(v)
      ? '#d9952b'
      : /删除|离职|拒绝|驳回|异常|不合适|旷工|缺卡|过期|停用/.test(v)
        ? '#ef6060'
        : /^(在职|启用|已|通过|正常|转正|是|入职)/.test(v)
          ? '#57b032'
          : /中$/.test(v)
            ? '#409eff'
            : '#909399';
    return '<span class="status" style="--tone:' + tone + '">' + esc(v) + '</span>';
  };
  const toggle = (on, key = '状态') =>
    '<button role="switch" aria-label="' +
    esc(key) +
    '" aria-checked="' +
    on +
    '" data-act="切换" data-key="' +
    esc(key) +
    '" class="switch"></button>';
  const stats = (items, active, attr = 'metric') =>
    '<div class="stats">' +
    Object.entries(items)
      .map(
        ([k, v]) =>
          '<button data-' +
          attr +
          '="' +
          esc(k) +
          '" class="' +
          (active === k ? 'active' : '') +
          '"><b>' +
          esc(v) +
          '</b>' +
          esc(k) +
          '</button>'
      )
      .join('') +
    '</div>';
  const aliases = {
    用户: '姓名',
    名称: '姓名',
    应聘者: '姓名',
    应聘者手机: '手机号',
    生效时间: '生效日期',
    合同状态: '有效合同状态',
    登记表状态: '入职登记表',
    最近登记: '最近登记日期',
    预计入职: '预计入职日期',
    假勤时间: '日期',
    角色: '角色名称',
    薪酬方案: '薪酬方案',
    部门: '部门',
    岗位: '岗位',
    考勤月份: '月份',
    所属税期: '个税税期',
    排班时间: '月份',
    考勤统计时间: '日期',
    统计时间: '操作时间',
    时间: '邀约时间',
    最近核对: '最近核对完成时间',
  };
  function match(r, q, specs, alias = {}) {
    return split(specs).every((f) => {
      let { label: k, type } = parse(f),
        val = q[k],
        end = q[k + '止'];
      if (!val && !end) return true;
      const prop = alias[k] || (k in r ? k : aliases[k] || k);
      let value = typeof prop === 'function' ? prop(r) : (r[prop] ?? '');
      if (val === '全部') return true;
      if (type.startsWith('@+')) return val.split('、').some((v) => String(value).split('、').includes(v));
      if (/^关键[字词]$/.test(k) && !alias[k])
        value = [r.姓名, r.名字, r.手机号, r.手机, r.钉钉ID, r.岗位, r.部门].join(' ');
      if (type === 'range' || type === 'quick')
        return !!value && (!val || value >= val) && (!end || String(value).slice(0, 10) <= end);
      if (type === 'month' || type === 'date') return String(value).startsWith(val);
      if (type === 'number') return Number(value) >= Number(val);
      if ((choices[type] || type.includes('|')) && !String(value).includes('、')) return String(value) === val;
      return String(value).toLowerCase().includes(val.toLowerCase());
    });
  }
  function moreActions(grid,items) {
    let left,top;
    $$('[data-act="更多"]',grid).forEach(trigger=>{
      const menu=document.createElement('div');
      menu.className='row-more-menu';
      menu.popover='auto';
      trigger.closest('td').append(menu);
      trigger.insertAdjacentHTML('beforeend',icon('down'));
      trigger.popoverTargetElement=menu;
      // 由原生弹层处理开合，菜单内各项仍复用当前行的操作。
      trigger.onclick=e=>e.stopPropagation();
      menu.onbeforetoggle=e=>{
        if(e.newState!=='open')return;
        menu.innerHTML=items(trigger.closest('[data-id]').dataset.id);
        left=grid.scrollLeft;
        top=grid.scrollTop;
        const rect=trigger.getBoundingClientRect();
        const above=innerHeight-rect.bottom<menu.childElementCount*32+20;
        Object.assign(menu.style,{
          right:Math.max(8,Math.min(innerWidth-rect.right,innerWidth-168))+'px',
          top:above?'auto':rect.bottom+5+'px',
          bottom:above?innerHeight-rect.top+5+'px':'auto',
        });
      };
      menu.onclick=e=>{
        if (!e.target.closest('button')) return;
        menu.hidePopover();
        trigger.focus({preventScroll:true});
      };
    });
    grid.addEventListener('scroll',()=>{
      if (grid.scrollTop!==top || grid.scrollLeft!==left) $('.row-more-menu:popover-open',grid)?.hidePopover();
    });
  }
  // 页面可在 ready 中先装配带联动的选择器，其余 @+ 筛选使用相同的多选下拉。
  function mountMultiFilters(root) {
    for(const trigger of $$('.filters .picker [data-pick^="+"]',root)){
      const host=trigger.closest('.control'), input=$('input',host), key=trigger.dataset.pick.slice(1);
      let items;
      if(key==='部门')items=OA.departmentItems();
      else{
        const list=key==='人员'?directory().map(p=>p.name):split(choices[key] || people);
        items=list.map(name=>({id:String(name),name:String(name)}));
      }
      OA.choicePicker(host,input.name,items,input.value);
    }
  }
  function list(name, cfg) {
    const store = dataset(cfg.store || name, cfg.rows || []);
    const tabs = split(cfg.tabs),
      states = split(cfg.states),
      checked = new Set();
    const ctx = {
      name,
      cfg,
      store,
      tab: cfg.defaultTab || tabs[0],
      state: states[0],
      metric: cfg.metric || '全部',
      q: { ...cfg.defaults },
      p: 1,
      size: cfg.size || 10,
      checked,
      render,
      run,
      save,
      remove,
      reset,
      update,
      all: cfg.all || store.all,
      find: (id) => ctx.all().find((r) => r._id === id),
    };
    let widths = {},
      visible,
      columns,
      rows,
      filters;
    const get = (k) => (typeof cfg[k] === 'function' ? cfg[k](ctx) : cfg[k]);
    const selectable = r => !cfg.selectable || cfg.selectable(r);
    function reset(clear = true) {
      ctx.p = 1;
      if (clear) checked.clear();
      render();
    }
    function save(r, patch, text = '保存成功') {
      if (!ctx.store.change([r], patch)) return false;
      if (!r) ctx.p = 1;
      render();
      toast(text);
      return true;
    }
    function update(rs, patch, text = '更新成功') {
      if (!ctx.store.change(rs, patch)) return false;
      checked.clear();
      render();
      toast(text);
      return true;
    }
    function remove(r) {
      return confirm(
        '删除',
        '确定删除“' + (r.名称 || r.姓名 || r[columns.find((c) => c !== '序号')] || '当前记录') + '”吗？',
        () => save(r, null, '已删除'),
        '删除'
      );
    }
    function render() {
      const scroll = page.scrollTop,
        x = $('.listing .grid', page)?.scrollLeft || 0,
        y = $('.listing .grid', page)?.scrollTop || 0;
      columns = split(get('cols'));
      filters = get('filters') || '';
      ctx.cols = columns;
      ctx.data = ctx.all();
      const locked = read('columns.' + (cfg.columnKey || name), null);
      visible = columns.filter((c) => !locked || locked.includes(c) || c === '序号');
      const tools = split(get('tools'));
      const toolMenus = get('toolMenus') || {};
      const mainTabs = tabs.length ? tabBar(tabs, ctx.tab) : '';
      const qry = filters
        ? '<form class="filters"><div class="conditions">' +
          fields(filters, ctx.q, true) +
          '</div>' +
          (get('extra') || '') +
          '<div class="tools"><button class="btn primary">' +
          icon('search') +
          (cfg.search || '搜索') +
          '</button>' +
          button('重置', '', 'data-act="重置"', 'reset') +
          '</div></form>'
        : '';
      let data = ctx.data.filter(
        (r) =>
          (!cfg.filter || cfg.filter(r, ctx)) &&
          (!states.length ||
            ctx.state === '全部' ||
            (cfg.byState ? cfg.byState(r, ctx) : r[cfg.stateKey || '状态'] === ctx.state)) &&
          match(r, ctx.q, filters, cfg.alias)
      );
      if (cfg.summarize) data = cfg.summarize(data, ctx);
      ctx.filtered = data;
      if (cfg.selectable && checked.size) {
        const allowed = new Set(data.filter(selectable).map(r => r._id));
        for (const id of checked) if (!allowed.has(id)) checked.delete(id);
      }
      const count = data.length,
        total = Math.max(1, Math.ceil(count / ctx.size));
      ctx.p = Math.min(ctx.p, total);
      rows = data.slice((ctx.p - 1) * ctx.size, ctx.p * ctx.size);
      ctx.rows = rows;
      const toolbar =
        tools.length || get('hint') || cfg.settings
          ? '<div class="toolbar">' +
            (get('hint') || '') +
            tools
              .map((n, i) =>
                toolMenus[n]
                  ? '<select data-tool="' +
                    esc(n) +
                    '" aria-label="' +
                    esc(n) +
                    '">' +
                    OA.opts(toolMenus[n], '', n) +
                    '</select>'
                  : button(
                      n,
                      i === 0 && !cfg.plain ? 'primary' : '',
                      'data-act="' + n + '"',
                      /^(新增|新建|添加|录入|发起调动$|发起迁移$)/.test(n)
                        ? 'plus'
                        : /^(导出|下载|批量导出)/.test(n)
                          ? 'download'
                          : /^(导入|上传|批量导入)/.test(n)
                            ? 'upload'
                            : ''
                    )
              )
              .join('') +
            '</div>'
          : '';
      const actions = !!cfg.ops,
        multi = cfg.multi;
      const available = multi ? rows.filter(selectable) : [];
      const ops = (r) => split(typeof cfg.ops === 'function' ? cfg.ops(r, ctx) : cfg.ops);
      const cell = (r, c, i) => {
        if (c === '序号') return (ctx.p - 1) * ctx.size + i + 1;
        const v = r[c];
        const custom = cfg.cell?.(r, c, ctx, i);
        if (custom !== undefined) return custom;
        if (split(cfg.switches).includes(c)) return toggle(['是', '启用', '开启'].includes(v), c);
        if (v == null || v === '') return '<span class="muted">—</span>';
        if (/状态$|^四要素验证$|^打卡结果$|^离职确认$/.test(c)) return status(String(v));
        return esc(typeof v === 'string' ? v.replace(/^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})/, '$1 $2') : v);
      };
      const head = (c, extra = '') =>
        '<th ' +
        extra +
        ' data-col="' +
        esc(c) +
        '" style="min-width:' +
        (widths[c] || cfg.minWidths?.[c] || Math.max(c.length * 13 + 24, c === '序号' ? 54 : 76)) +
        'px">' +
        esc(cfg.label?.(c, ctx) ?? c) +
        '<span class="drag"></span></th>';
      const groups = get('groups') || {},
        group = (c) => Object.keys(groups).find((k) => split(groups[k]).includes(c));
      const hasGroups = visible.some(group),
        span = hasGroups ? 'rowspan="2"' : '';
      let bodyHead = '',
        sub = '';
      for (let i = 0; i < visible.length;) {
        let c = visible[i],
          g = group(c);
        if (!g) {
          bodyHead += head(c, span);
          i++;
          continue;
        }
        let start = i;
        while (i < visible.length && group(visible[i]) === g) sub += head(visible[i++]);
        bodyHead += '<th colspan="' + (i - start) + '">' + esc(g) + '</th>';
      }
      const tableHtml =
        '<div class="grid"><table class="' +
        (cfg.calendar ? 'calendar' : '') +
        '"><thead><tr>' +
        (multi
          ? '<th ' +
            span +
            '><input type="checkbox" aria-label="全选本页" data-all ' +
            (available.length && available.every((r) => checked.has(r._id)) ? 'checked' : cfg.selectable && !available.length ? 'disabled' : '') +
            '></th>'
          : '') +
        bodyHead +
        (actions ? '<th class="pin" ' + span + '>操作</th>' : '') +
        '</tr>' +
        (sub ? '<tr>' + sub + '</tr>' : '') +
        '</thead><tbody>' +
        rows
          .map(
            (r, i) =>
              '<tr data-id="' +
              esc(r._id) +
              '" class="' +
              (checked.has(r._id) ? 'checked' : '') +
              '">' +
              (multi
                ? '<td><input type="checkbox" aria-label="选择第' +
                  (i + 1) +
                  '行" data-check ' +
                  (!selectable(r) ? 'disabled' : checked.has(r._id) ? 'checked' : '') +
                  '></td>'
                : '') +
              visible.map((c) => '<td>' + cell(r, c, i) + '</td>').join('') +
              (actions
                ? '<td class="pin"><div class="row-actions">' +
                  (ops(r)
                    .map((a) =>
                      cfg.disabled?.(r, a)
                        ? button(a, 'link', 'disabled')
                        : action(a, /删除|停用/.test(a) ? 'link danger' : 'link')
                    )
                    .join('') || '—') +
                  '</div></td>'
                : '') +
              '</tr>'
          )
          .join('') +
        '</tbody></table>' +
        (!rows.length ? '<div class="emptyState">暂无符合条件的数据</div>' : '') +
        '</div>';
      const pager =
        '<div class="pager">' +
        button(cfg.resetWidthLabel || '重置列宽', 'link', 'data-act="重置列宽" ' +
          (cfg.resetWidthLabel ? 'title="重置列宽" ' : '') + (Object.keys(widths).length ? '' : 'disabled')) +
        '共 ' +
        count +
        ' 条 ' +
        button('‹', '', 'data-p="' + (ctx.p - 1) + '" aria-label="上一页" ' + (ctx.p <= 1 ? 'disabled' : '')) +
        Array.from({ length: Math.min(total, 5) }, (_, i) => i + Math.max(1, Math.min(total - 4, ctx.p - 2)))
          .map((n) => button(n, n === ctx.p ? 'current' : '', 'data-p="' + n + '"'))
          .join('') +
        button('›', '', 'data-p="' + (ctx.p + 1) + '" aria-label="下一页" ' + (ctx.p >= total ? 'disabled' : '')) +
        '<select aria-label="每页条数" data-size>' +
        [10, 20, 50, 100]
          .map((n) => '<option value="' + n + '" ' + (ctx.size === n ? 'selected' : '') + '>' + n + '条/页</option>')
          .join('') +
        '</select>前往<input type="number" min="1" max="' +
        total +
        '" value="' +
        ctx.p +
        '" aria-label="跳页" data-jump>页</div>';
      const top = get('top') || '';
      const html =
        (mainTabs || qry ? '<section class="panel">' + mainTabs + qry + '</section>' : '') +
        (get('middle') || '') +
        '<section class="panel">' +
        (states.length && get('showStates') !== false ? tabBar(states, ctx.state, 'state') : '') +
        toolbar +
        '<div class="listing">' +
        tableHtml +
        pager +
        '</div></section>';
      page.innerHTML =
        top +
        (cfg.tree
          ? '<div class="split"><div class="panel tree"><input placeholder="关键字搜索" aria-label="部门搜索">' +
            ['全部部门', ...depts]
              .map((d) => button(d, 'link ' + (ctx.dept === d ? 'active' : ''), 'data-dept="' + d + '"'))
              .join('') +
            '</div><div>' +
            html +
            '</div></div>'
          : html);
      fit(page);
      page.scrollTop = scroll;
      const grid = $('.listing .grid', page);
      grid.scrollLeft = x;
      grid.scrollTop = y;
      if (cfg.tree)
        $('.tree input', page).oninput = (e) =>
          $$('[data-dept]', page).forEach((b) => (b.hidden = !b.textContent.includes(e.target.value)));
      for (const handle of $$('.drag', grid))
        handle.onpointerdown = (e) => {
          const th = handle.parentElement,
            start = e.clientX,
            w = th.offsetWidth;
          handle.setPointerCapture(e.pointerId);
          handle.onpointermove = (event) => {
            widths[th.dataset.col] = Math.max(50, w + event.clientX - start);
            th.style.minWidth = widths[th.dataset.col] + 'px';
            $('[data-act="重置列宽"]', page).disabled = false;
          };
          handle.onpointerup = () => (handle.onpointermove = null);
        };
      if (cfg.more) moreActions(grid,id=>cfg.more(rows.find(r=>r._id===id),ctx));
      OA.mountSinglePickers(page);
      cfg.ready?.(ctx);
      mountMultiFilters(page);
    }
    function run(a, r, el) {
      const selected = ctx.data.filter((x) => checked.has(x._id));
      ctx.selected = selected;
      if (cfg.actions?.[a]) return cfg.actions[a](r, ctx, el);
      if (a === '重置') {
        ctx.q = { ...cfg.defaults };
        ctx.dept = '';
        ctx.area = {};
        return reset();
      }
      if (a === '重置列宽') {
        widths = {};
        return render();
      }
      if (a === '切换') {
        const k = el.dataset.key,
          v = r[k] === '启用' ? '禁用' : '启用';
        return confirm(v, '确定' + v + '这条记录吗？', () => save(r, { [k]: v }));
      }
      if (a === '删除') return remove(r);
      if (a === '自定义列')
        return picker('显示列', columns, visible.join('、'), (v) => {
          if (!v) {
            toast('请至少选择一列', true);
            return false;
          }
          if (!write('columns.' + (cfg.columnKey || name), v.split('、'))) return false;
          render();
        });
      if (/导出|^下载/.test(a)) return download(name + '-' + a, visible, selected.length ? selected : ctx.filtered);
      if (/导入|上传/.test(a)) return importRows(a, ctx);
      if (a === '刷新') {
        render();
        return toast('已刷新');
      }
      if (a === '一键同步' || a === '同步考勤数据' || a === '一键更新')
        return confirm(a, '将更新本地演示记录，不连接业务系统。', () =>
          update(ctx.filtered, { 同步时间: date(), 更新时间: date() }, '已更新 ' + ctx.filtered.length + ' 条本地记录')
        );
      if (['详情', '查看'].includes(a))
        return dialog(
          name + '详情',
          info(
            r,
            columns.filter((x) => x !== '序号')
          ) + (r.同步时间 ? info(r, ['同步时间']) : ''),
          null,
          { width: 860 }
        );
      if (cfg.form)
        return edit(a + name, get('form'), r || cfg.initial || {}, (v) => save(r, { ...cfg.initial, ...v }), {
          width: cfg.width || 560,
        });
      throw Error(name + ' 暂未注册操作 ' + a);
    }
    page.onclick = (e) => {
      const el = e.target.closest('button');
      if (!el) return;
      const d = el.dataset;
      if (d.p) {
        ctx.p = +d.p;
        render();
        $('.listing .grid', page).scrollTop = 0;
      } else if (d.tab || d.state || d.metric) {
        if (d.tab && cfg.switchTab) return cfg.switchTab(d.tab);
        if (d.tab) {
          cfg.selectTab?.(ctx, d.tab);
          ctx.tab = d.tab;
          ctx.q = { ...cfg.defaults };
        }
        if (d.state) ctx.state = d.state;
        if (d.metric) {
          ctx.metric = d.metric;
          cfg.selectMetric?.(ctx, d.metric);
        }
        reset();
      } else if (d.dept) {
        ctx.dept = d.dept;
        reset();
      } else if (d.act) run(d.act, ctx.find(el.closest('[data-id]')?.dataset.id), el);
    };
    page.onsubmit = (e) => {
      e.preventDefault();
      const q = values(e.target);
      for (const k in q) if (q[k + '止'] && q[k] > q[k + '止']) return toast('开始时间不能晚于结束时间', true);
      ctx.q = q;
      reset();
    };
    page.onchange = (e) => {
      let el = e.target;
      if (el.matches('[data-tool]') && el.value) {
        const choice = el.value;
        el.value = '';
        return run(el.dataset.tool, undefined, { dataset: { act: el.dataset.tool, choice } });
      }
      if (el.matches('[data-size]')) {
        ctx.size = +el.value;
        reset(false);
      }
      if (el.matches('[data-jump]')) {
        ctx.p = Math.max(1, Math.floor(+el.value));
        render();
      }
      if (el.matches('[data-all],[data-check]')) {
        const ids = rows.filter(r => selectable(r) && (el.hasAttribute('data-all') || r._id === el.closest('tr').dataset.id)).map(r=>r._id);
        for (let id of ids)
          if (el.checked) checked.add(id);
          else checked.delete(id);
        render();
      }
    };
    render();
    return ctx;
  }
  function importRows(title, ctx, options = {}) {
    const cols = options.cols || ctx.cols.filter((c) => c !== '序号');
    const template = options.optionalCols ? [...cols, ...options.optionalCols] : cols;
    let records = [];
    return dialog(
      title,
      (options.before || '') +
        '<h3>导入上传文件</h3><p class="note">请先 ' +
        button('下载模板', 'link', 'data-template') +
        '，填写后上传 CSV 文件，每次最多 2000 条数据。</p><input type="file" required accept=".csv,text/csv" aria-label="选择文件"><div class="preview"></div>',
      (v, f) => {
        if (!records.length) {
          toast('请上传有效的 CSV 文件', true);
          return false;
        }
        if (options.commit) return options.commit(records, v, f);
        return ctx.update(records, (r) => r, '已导入 ' + records.length + ' 条记录');
      },
      {
        width: 860,
        init(f, d) {
          $('[data-template]', f).onclick = () => download(ctx.name + '模板', template, []);
          const input = $('input[type=file]', f),
            box = $('.preview', f);
          input.onchange = async () => {
            records = [];
            box.textContent = '';
            const file = input.files[0];
            if (!file) return;
            const data = await file.text(),
              rows = [];
            let line = [],
              value = '',
              quoted = false;
            for (let i = 0; i <= data.length; i++) {
              let ch = data[i] ?? '\n';
              if (ch === '"') {
                if (quoted && data[i + 1] === '"') {
                  value += '"';
                  i++;
                } else quoted = !quoted;
              } else if (!quoted && (ch === ',' || ch === '\n')) {
                line.push(value.trim());
                value = '';
                if (ch === '\n') {
                  if (line.some(Boolean)) rows.push(line);
                  line = [];
                }
              } else value += ch;
            }
            const heads = rows.shift()?.map(OA.columnName);
            if (
              !heads ||
              heads.filter(k => k === 'OA编号').length > 1 ||
              quoted ||
              !rows.length ||
              rows.length > 2000 ||
              !cols.every((c) => heads.includes(c)) ||
              rows.some((row) => row.length !== heads.length)
            ) {
              box.textContent = '请使用模板，检查列名、行数和文件编码。';
              return;
            }
            const present = template.filter((c) => heads.includes(c));
            records = rows.map((row) => Object.fromEntries(present.map((c) => [c, row[heads.indexOf(c)]])));
            box.innerHTML = '<h3>预览前 5 条，共 ' + records.length + ' 条</h3>' + table(present, records.slice(0, 5));
          };
          options.init?.(f, d);
        },
      }
    );
  }
  const register = (name, cfg) => (OA.handlers[name] = () => list(name, typeof cfg === 'function' ? cfg() : cfg));
  // 表结构或数据源不同的页签切换时重新创建各自的列表，避免串用筛选、选中行与操作。
  function views(name, sections, initial) {
    const tabs = Object.keys(sections);
    function switchTab(tab) {
      page.onclick = page.onsubmit = page.onchange = null;
      const cfg = sections[tab]({ tabs, tab, switchTab });
      if (cfg) return list(name, { ...cfg, tabs, defaultTab: tab, switchTab });
    }
    return switchTab(tabs.includes(initial) ? initial : tabs[0]);
  }
  Object.assign(OA, {
    views,
    list,
    staffBase,
    directory,
    scopeKeys,
    scopeValue,
    register,
    seed,
    cycle,
    person,
    dataset,
    stats,
    toggle,
    status,
    importRows,
  });
})();
