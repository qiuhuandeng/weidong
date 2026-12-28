'use strict';
(() => {
  const {
    $,
    $$,
    esc,
    icon,
    toast,
    read,
    write,
    page,
    handlers,
    split,
    choices,
    button,
    tabBar,
    fields,
    field,
    values,
    table,
    dialog,
    edit,
    confirm,
    register,
    toggle,
  } = OA;
  const routes = Object.values(OA.routes).slice(1);
  const state = '!状态:~启用|禁用';
  function treeCell(k) {
    return (r, col, c) => {
      if (k !== col) return;
      const parent = c.data.some((x) => x._parent === r._id);
      return (
        '<div class="branch" style="padding-left:' +
        (r._parent ? 22 : 2) +
        'px">' +
        (parent ? button(c.open?.has(r._id) ? '▾' : '▸', 'icon', 'data-act="展开"') : '') +
        esc(r[k]) +
        '</div>'
      );
    };
  }
  const expand = (r, c) => {
    c.open ??= new Set();
    if (c.open.has(r._id)) c.open.delete(r._id);
    else c.open.add(r._id);
    c.render();
  };
  const visible = (r, c) => !r._parent || c.open?.has(r._parent) || Object.values(c.q).some(Boolean);
  function permission(r, c) {
    const tabs = split('页面功能权限 数据权限 表单权限 基础设置');
    const draft = { ...r?._permissions };
    const tree = OA.groups
      .slice(1)
      .map(
        ([name]) =>
          '<details><summary>' +
          name +
          '</summary>' +
          routes
            .filter((x) => x.group === name)
            .map((x) => button(x.name, 'link', 'data-node="' + x.name + '"'))
            .join('') +
          '</details>'
      )
      .join('');
    dialog(
      r ? '编辑角色' : '新增角色',
      '<div class="form">' +
        fields('!角色名称', r || {}) +
        '</div><br><div class="split"><div class="tree"><div class="hstack"><input placeholder="查找" style="width:112px;margin:0">' +
        button('定位', '', 'data-find') +
        '</div>' +
        tree +
        '</div><div>' +
        tabBar(tabs, tabs[0], 'perm') +
        '<h3 data-label></h3><div class="form" data-right></div></div></div>',
      (v, f) => {
        collect(f);
        return c.save(r, {
          ID: r?.ID || 1001 + c.data.length,
          角色名称: v.角色名称,
          备注: draft.基础设置?.备注 || r?.备注 || '',
          状态: draft.基础设置?.状态 || r?.状态 || '启用',
          _permissions: draft,
        });
      },
      {
        width: 1120,
        init(f) {
          f._node = routes[0].name;
          f._tab = tabs[0];
          function show(n, t) {
            collect(f);
            f._node = n;
            f._tab = t;
            const key = t === '基础设置' ? t : OA.permissionKey(n) + t;
            $$('[data-node]', f).forEach((b) => {
              b.classList.toggle('active', b.dataset.node === n);
              if (b.dataset.node === n) b.parentNode.open = true;
            });
            $$('[data-perm]', f).forEach((b) => b.setAttribute('aria-selected', b.dataset.perm === t));
            $('[data-label]', f).textContent = t === '基础设置' ? t : n;
            const specs = [
              '查看:check 新增:check 编辑:check 删除:check 导入:check 导出:check',
              '数据范围:~全部|本部门|本人|自定义 指定部门:@+部门',
              '基本信息:check 工作信息:check 薪资信息:check 劳动合同:check',
              '备注:area ' + state,
            ][tabs.indexOf(t)];
            $('[data-right]', f).innerHTML = fields(specs, draft[key] || r || {});
            f._key = key;
          }
          $$('[data-node]', f).forEach((b) => (b.onclick = () => show(b.dataset.node, f._tab)));
          $$('[data-perm]', f).forEach((b) => (b.onclick = () => show(f._node, b.dataset.perm)));
          $('[data-find]', f).onclick = () => {
            const b = $$('[data-node]', f).find((b) => b.textContent.includes($('.tree input', f).value));
            if (b) b.click();
            else toast('未找到匹配的菜单', true);
          };
          show(f._node, f._tab);
        },
      }
    );
    function collect(f) {
      if (!f._key) return;
      const { 角色名称, 所属角色, ...v } = values(f);
      draft[f._key] = v;
    }
  }
  function menu(r, c, b) {
    const child = b.dataset.act === '新增子菜单',
      org = child ? null : r;
    choices.菜单 = c.data.filter((x) => x !== org).map((x) => x.菜单名称);
    edit(
      org ? '编辑菜单' : '创建',
      '父级菜单:菜单 菜单类型:~菜单|接口 !菜单名称 权限标识 菜单Path api接口 排序:number',
      child ? { 父级菜单: r.菜单名称 } : org || {},
      (v) => {
        const parent = c.data.find((x) => x.菜单名称 === v.父级菜单);
        if (parent) {
          c.open ??= new Set();
          c.open.add(parent._id);
        }
        return c.save(org, {
          ...v,
          _parent: parent?._id || '',
          路由path: v.菜单类型 === '菜单' ? v.菜单Path : '',
          api接口: v.菜单类型 === '接口' ? v.api接口 : '',
        });
      },
      {
        init(f) {
          const show = () => {
            const api = values(f).菜单类型 === '接口';
            f.elements.菜单Path.closest('.field').hidden = api;
            f.elements.api接口.closest('.field').hidden = !api;
          };
          f.onchange = show;
          show();
        },
      }
    );
  }
  register('菜单管理', () => ({
    filters: '菜单名称',
    search: '查看',
    tools: '新增菜单',
    cols: '菜单名称 路由path api接口 权限标识',
    ops: '新增子菜单 编辑 删除',
    filter: visible,
    cell: treeCell('菜单名称'),
    rows: OA.groups
      .slice(1)
      .flatMap(([n, prefix], i) => [
        {
          _id: 'g' + i,
          菜单名称: n,
          菜单类型: '菜单',
          权限标识: prefix,
          路由path: '/' + prefix,
          菜单Path: '/' + prefix,
        },
        ...routes
          .filter((x) => x.group === n)
          .map((x) => ({
            _id: x.url,
            _parent: 'g' + i,
            菜单名称: x.name,
            菜单类型: '菜单',
            路由path: x.url.slice(1),
            菜单Path: x.url.slice(1),
            父级菜单: n,
            权限标识: x.url.split('/').at(-1),
          })),
      ]),
    actions: { 展开: expand, 新增菜单: menu, 新增子菜单: menu, 编辑: menu },
  }));
  register('角色管理', () => ({
    filters: '角色名称',
    search: '查看',
    tools: '新增角色',
    cols: '序号 ID 角色名称 备注 状态',
    ops: '编辑 删除',
    switches: '状态',
    rows: split(choices.角色).map((n, i) => ({
      ID: 1001 + i,
      角色名称: n,
      备注: i === 0 ? '系统管理员' : '',
      状态: '启用',
    })),
    actions: { 新增角色: (r, c) => permission(r, c), 编辑: (r, c) => permission(r, c) },
  }));
  handlers.人员信息字段 = (page = OA.page) => {
    const data = read('required', { 姓名: '是', 手机号: '是', 银行卡号: '是', 身份证: '是' });
    const required = (n) =>
      data[n] ?? data[{ 手机: '手机号', 所属部门: '部门', 入职时间: '入职日期', 银行卡: '银行卡号' }[n]] ?? '否';
    page.innerHTML =
      '<section class="panel padded"><h2>人员信息字段</h2>' +
      Object.entries({
        基本信息: '姓名 手机 身份证 所属部门 岗位 性别 入职时间 状态 银行卡 银行支行 银行行号',
        劳动合同: '有效合同状态',
      })
        .map(
          ([k, arr]) =>
            '<h3>' +
            k +
            '</h3>' +
            table(
              '序号 字段名称 发薪必填字段 操作',
              split(arr).map((n, i) => ({ 序号: i + 1, 字段名称: n, 发薪必填字段: required(n) })),
              (r, col) => (col === '操作' ? button('编辑', 'link', 'data-edit="' + r.字段名称 + '"') : esc(r[col]))
            )
        )
        .join('') +
      '</section>';
    $$('[data-edit]', page).forEach(
      (b) =>
        (b.onclick = () => {
          const n = b.dataset.edit;
          edit('编辑', '字段名称:view !发薪必填字段:~是|否', { 字段名称: n, 发薪必填字段: required(n) }, (v) => {
            const updated = { ...data, [n]: v.发薪必填字段 };
            const previous = { 手机: '手机号', 所属部门: '部门', 入职时间: '入职日期', 银行卡: '银行卡号' }[n];
            if (previous) delete updated[previous];
            if (!write('required', updated)) return false;
            handlers.人员信息字段(page);
          });
        })
    );
  };
})();
