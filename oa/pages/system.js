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
    people,
    depts,
    jobs,
    choices,
    date,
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
    seed,
    cycle,
    person,
    dataset,
    toggle,
  } = OA;
  const routes = Object.values(OA.routes).slice(1);
  const state = '!状态:~启用|禁用';
  const sync = { search: '查看', tools: '一键同步' };
  register('业务系统角色', () => ({
    ...sync,
    filters: '业务系统 角色:text 状态',
    defaults: { 业务系统: '微动' },
    cols: '序号 ID 角色名称 备注 状态',
    rows: seed(18, (i) => ({
      ID: 310 + i,
      业务系统: cycle(choices.业务系统, Math.floor(i / 6)),
      角色名称: cycle(choices.角色, i),
      备注: i % 3 ? '' : '系统角色',
      状态: i % 4 ? '启用' : '禁用',
    })),
  }));
  register('业务系统岗位', () => ({
    ...sync,
    filters: '业务系统 老师岗位名称',
    defaults: { 业务系统: '微动老师岗位' },
    cols: '序号 ID 老师岗位名称',
    rows: seed(24, (i) => ({
      ID: 100 + i,
      业务系统: cycle(choices.业务系统, Math.floor(i / 8)),
      老师岗位名称: cycle('现场咨询助理 美牙师 项目主管 项目总监 美容师 门店顾问 市场主管 店长', i),
    })),
  }));
  register('业务系统部门', () => ({
    ...sync,
    filters: '业务系统 部门名称 状态 关联OA部门:@部门',
    defaults: { 业务系统: '微动' },
    cols: '部门名称 状态 关联OA主体 关联OA部门',
    ops: '编辑',
    rows: seed(36, (i) => ({
      业务系统: cycle(choices.业务系统, Math.floor(i / 12)),
      部门名称: cycle(depts, i),
      状态: '启用',
      关联OA主体: '贝颜',
      关联OA部门: cycle(depts, i),
    })),
    form: '部门名称:view !关联OA主体:贝颜|微动 !关联OA部门:@部门',
  }));
  function assistant(r, c) {
    const steps = ['数字资产中点击开通账户', '创建账号', '配置权限'];
    const draft = { ...r };
    dialog(
      r ? '编辑' : '新建',
      '<div class="split"><div class="tree panel">' +
        steps
          .map(
            (n, i) =>
              (i === 0
                ? '<h3>如果发生以下情况</h3>'
                : i === 1
                  ? '<h3>就执行以下动作</h3><p class="note">按人员与所属钉钉企业匹配账号，绑定冲突时保留原账号并交由管理员核实。</p>'
                  : '') + button('步骤' + (i + 1) + ' · ' + n, 'link', 'data-step="' + i + '"')
          )
          .join('') +
        '</div><div><h3 data-step-title></h3><div class="form" data-config></div><br>' +
        button('下一步', 'primary', 'data-next') +
        '</div></div>',
      (v, f) => {
        Object.assign(draft, v);
        if (!draft.设置岗位 || !draft.运用业务系统 || !draft.业务系统角色) {
          toast('请完成三个步骤的配置', true);
          return false;
        }
        return c.save(r, { 开关: '启用', 创建时间: date(), 创建人: people[0], ...draft, 更新时间: date() });
      },
      {
        width: 1120,
        init(f) {
          let i = 0;
          function show(k) {
            Object.assign(draft, values(f));
            i = k;
            const spec = [
              '!设置岗位:@+岗位',
              '!运用业务系统:业务系统 账号来源:~钉钉ID|手机号',
              '!业务系统角色:@+角色 开关:~启用|禁用',
            ][i];
            $('[data-step-title]', f).textContent = (i ? '微动系统' : 'OA系统') + ' · ' + steps[i];
            $('[data-config]', f).innerHTML = fields(spec, draft);
            $$('[data-step]', f).forEach((b, j) => b.classList.toggle('active', i === j));
            $('[data-next]', f).hidden = i === 2;
          }
          $$('[data-step]', f).forEach((b, j) => (b.onclick = () => show(j)));
          $('[data-next]', f).onclick = () => show(i + 1);
          show(0);
        },
      }
    );
  }
  register('业务账号助手', () => ({
    filters: '设置岗位:text 状态',
    alias: { 状态: '开关' },
    search: '查看',
    tools: '新建',
    hint: '<p class="note">设置岗位后自动配置业务系统角色，已删除的角色将跳过。</p>',
    cols: '序号 开关 设置岗位 运用业务系统 业务系统角色 创建时间 创建人 更新时间',
    switches: '开关',
    ops: '编辑 删除',
    rows: seed(7, (i) => ({
      开关: i ? '启用' : '禁用',
      设置岗位: jobs[i],
      运用业务系统: '微动',
      业务系统角色: cycle(choices.角色, i),
      创建时间: date(-20 - i),
      创建人: people[0],
      更新时间: date(-i),
    })),
    actions: { 新建: assistant, 编辑: assistant },
  }));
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
  function permission(r, c, account = false) {
    const tabs = split('页面功能权限 数据权限 表单权限' + (account ? '' : ' 基础设置'));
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
    const config = account ? '!所属角色:@+角色' : '!角色名称';
    dialog(
      account ? '编辑' + r.姓名 + '的权限' : r ? '编辑角色' : '新增角色',
      '<div class="form">' +
        fields(config, r || {}) +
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
          状态: r?.状态 || '启用',
          ...(account
            ? { 所属角色: v.所属角色 }
            : {
                角色名称: v.角色名称,
                备注: draft.基础设置?.备注 || r?.备注 || '',
                状态: draft.基础设置?.状态 || r?.状态 || '启用',
              }),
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
            const key = t === '基础设置' ? t : n + t;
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
  // 演示账号来自同一批集团人员，独立新增的账号需要显式关联。
  function accounts() {
    const db = OA.org.snapshot(), team = OA.org.staff(db);
    const rows = OA.org.accountRows(team);
    return rows.map((a) => {
      const matches = team.filter((p) => p.集团人员号 === a._staff);
      const p = matches.length === 1 && rows.filter((x) => x._staff === a._staff).length === 1 && matches[0];
      if (!p) return {...a,员工状态:'待关联',所属部门:'—',岗位:'—',钉钉主体:'—'};
      const current = OA.records.periods(p).find((r) => r.状态 === '在职');
      return { ...a,_person:p._id,_active:p._active,集团人员号:p.集团人员号,姓名:p.姓名,
        手机号:a.手机号 || p.手机号,所属部门:p.部门,岗位:p.岗位,入职日期:p.入职时间,
        钉钉主体:current?.co ? OA.org.shortName(db,current.co) : '—',钉钉ID:current?.企业用户ID || '—',
        员工状态:p._active ? p.状态 : '离职',_path:p.组织路径,_node:p._node };
    });
  }
  function accountForm(r, c) {
    const team = OA.org.staff().filter((p) => p._active && !c.data.some((x) => x._staff === p.集团人员号 && x._id !== r?._id));
    const linked = r?._person;
    const choice = linked ? fields('姓名:view 集团人员号:view',r) :
      OA.org.select('关联员工',team.map((p) => [p.集团人员号,p.姓名 + ' · ' + p.集团人员号 + ' · ' + p.部门]),'','暂不关联',false) +
      fields('!姓名' + (r ? '' : ' 密码:password:仅演示，不保存密码'),r || {});
    dialog(r ? '编辑账号' : '新增账号',OA.org.form(choice + fields('!手机:tel 工作机:tel 头像:file',{...r,手机:r?.手机号}) +
      '<div class="form" data-employment></div>'),
      (v) => {
        const staff = linked ? r._staff : v.关联员工;
        const person = OA.org.staff().find((p) => p.集团人员号 === staff);
        if (staff && (!person || accounts().some((x) => x._staff === staff && x._id !== r?._id))) return OA.org.problem('关联关系已更新，请重新核对员工');
        return c.save(r,{
          ...(!r ? { ID:Math.max(1000,...c.data.map((a) => +a.ID || 0)) + 1, 状态:'启用',所属角色:'员工' } : {}),
          姓名:person?.姓名 || v.姓名,手机:v.手机,手机号:v.手机,工作机:v.工作机,_staff:staff,...(v.头像 ? {头像:v.头像} : {}),
        });
      },{ok:'保存',init(f) {
        function render(p) {
          $('[data-employment]',f).innerHTML = p ? fields('所属部门:view 岗位:view 钉钉主体:view 入职日期:view',{
            所属部门:p._path || p.组织路径,岗位:p.岗位,钉钉主体:p.钉钉主体 || p.在岗主体,入职日期:p.入职时间 || p.入职日期,
          }) : '<p class="note">未关联员工的独立账号不能办理调动。</p>';
        }
        render(linked ? r : null);
        if (!linked) f.elements.关联员工.onchange = () => {
          const p = team.find((x) => x.集团人员号 === f.elements.关联员工.value);
          f.elements.姓名.value = p?.姓名 || r?.姓名 || '';
          f.elements.姓名.readOnly = !!p;
          if (!r) f.elements.手机.value = p?.手机号 || '';
          render(p);
        };
      }});
  }
  const superUser = (r, c) =>
    confirm(
      r._admin ? '取消超管' : '设置超管',
      '确定' + (r._admin ? '取消' : '设置') + r.姓名 + '的本地超级管理员权限吗？',
      () => c.save(r, { _admin: !r._admin })
    );
  register('账号管理', () => ({
    all:accounts, tree:true,
    filter:(r,c) => !c.dept || c.dept === '全部部门' || OA.org.within(c.orgDb,c.orgDb.nodes[r._node],c.dept),
    filters:'关键字:text:姓名、手机号、人员号、部门或岗位 钉钉ID 角色 员工状态:试用|在职|转正|离职|待关联 状态',
    alias:{ 角色:'所属角色',关键字:(r) => [r.姓名,r.手机号,r.集团人员号,r._path,r.岗位,r.钉钉主体].join(' ') },
    cols:'序号 ID 姓名 手机号 所属部门 岗位 钉钉主体 所属角色 入职日期 钉钉ID 员工状态 状态',
    tools:'添加账号',
    ops:(r) => ['编辑',r._active && '调动',r._admin ? '取消超管' : '权限','删除',!r._admin && '设置超管'].filter(Boolean).join(' '),
    switches:'状态',
    ready(c) {
      OA.transfers.watch($('.listing',page),c.render);
      const tree = $('.tree',page);
      const db = c.orgDb = OA.org.snapshot();
      tree.querySelectorAll('button:not([data-dept="全部部门"])').forEach((x) => x.remove());
      const draw = (parent) => OA.org.nodes(db).filter((n) => n.parent === parent).map((n) =>
        button('　'.repeat(Math.max(0,OA.org.path(db,n).length-1)) + n.name,'link ' + (c.dept===n.id?'active':''),
          'title="' + esc(OA.org.label(db,n)) + '" data-dept="' + esc(n.id) + '"') + draw(n.id)).join('');
      tree.insertAdjacentHTML('beforeend',draw(''));
    },
    actions:{
      添加账号:accountForm, 编辑:accountForm,
      调动:(r,c) => OA.transferUI.start(r._person,c.render),
      权限:(r,c) => permission(r,c,true),
      取消超管:superUser,设置超管:superUser,
    },
  }));
  const structure = '基本工资 岗位薪资 社保补贴 加班费 保密费 其他薪资';
  function job(r, c) {
    let levels = r?._levels || [r || {}];
    dialog(
      r ? '编辑岗位' : '新增岗位',
      '<div class="form double">' +
        fields('!岗位名称 !所属部门:@+部门 ' + state, r || {}) +
        '</div><h3>标准薪资</h3><div class="grid"><table><thead><tr>' +
        split('级别 ' + structure + ' 合计 绩效 操作')
          .map((k) => '<th>' + k + '</th>')
          .join('') +
        '</tr></thead><tbody></tbody></table></div><br>' +
        button('添加级别', 'link', 'data-add', 'plus'),
      (v, f) => {
        let rows = $$('tbody tr', f).map((tr) =>
          Object.fromEntries($$('input', tr).map((x) => [x.dataset.key, x.value]))
        );
        const total = rows.map((row) => split(structure).reduce((s, k) => s + Number(row[k]), 0));
        return c.save(r, {
          ...v,
          ...rows[0],
          级别: rows.map((row) => row.级别).join('、'),
          薪资标准: total.join(' / '),
          _levels: rows,
          更新时间: date(),
        });
      },
      {
        width: 1120,
        init(f) {
          const add = (data) => {
            const body = $('tbody', f),
              tr = body.insertRow();
            tr.innerHTML =
              split('级别 ' + structure + ' 合计 绩效')
                .map((k) =>
                  k === '合计'
                    ? '<td data-total></td>'
                    : '<td><input style="width:84px" aria-label="' +
                      k +
                      '" data-key="' +
                      k +
                      '" type="' +
                      (k === '级别' ? 'text' : 'number') +
                      '" value="' +
                      esc(data[k] ?? (k === '级别' ? 'P' + body.rows.length : 0)) +
                      '"></td>'
                )
                .join('') +
              '<td>' +
              button('移除', 'link danger', 'data-del') +
              '</td>';
            $('[data-del]', tr).onclick = () => {
              if (body.rows.length > 1) tr.remove();
              else toast('请保留一个级别', true);
            };
            tr.oninput = () =>
              ($('[data-total]', tr).textContent = $$('input[type=number]', tr)
                .slice(0, -1)
                .reduce((s, x) => s + Number(x.value), 0));
            tr.oninput();
          };
          levels.forEach(add);
          $('[data-add]', f).onclick = () => add({});
        },
      }
    );
  }
  OA.createPosition = (done) =>
    job(null, {
      save: (_, patch) => {
        if (!OA.dataset('岗位管理', []).change([null], patch)) return false;
        done();
        OA.toast('已新增岗位');
      },
    });
  register('岗位管理', () => ({
    filters: '部门:@部门 岗位名称',
    alias: { 部门: '所属部门' },
    search: '查看',
    tools: '新增岗位',
    cols: '岗位名称 级别 薪资标准 ' + structure + ' 绩效 更新时间 状态',
    groups: { 薪资标准结构: structure },
    ops: '编辑',
    switches: '状态',
    rows: jobs.map((n, i) => ({
      岗位名称: n,
      所属部门: depts[i],
      级别: 'P1',
      薪资标准: 6100,
      基本工资: 3500,
      岗位薪资: 1800,
      社保补贴: 500,
      加班费: 100,
      保密费: 100,
      其他薪资: 100,
      绩效: 600,
      更新时间: date(-i),
      状态: '启用',
    })),
    actions: { 新增岗位: job, 编辑: job },
  }));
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
