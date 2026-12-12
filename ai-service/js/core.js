const icons = {
    bot: '<rect x="3" y="7" width="18" height="13" rx="5"/><path d="M12 7V4m-2 0h4M7 12v2m10-2v2m-7 3h4"/>', monitor: '<path d="M4 4h16v13H9l-5 4z"/><path d="M8 9h8m-8 4h5"/>', people: '<circle cx="9" cy="8" r="3"/><path d="M3 20v-2a6 6 0 0 1 12 0v2m1-14a3 3 0 0 1 0 6m1 3a5 5 0 0 1 4 5"/>', book: '<path d="M3 4q5-1 9 2 4-3 9-2v15q-5-1-9 2-4-3-9-2zm9 2v15"/>', sliders: '<path d="M4 6h6m4 0h6M4 12h10m4 0h2M4 18h2m4 0h10"/><circle cx="12" cy="6" r="2"/><circle cx="16" cy="12" r="2"/><circle cx="8" cy="18" r="2"/>', headset: '<path d="M4 15v-3a8 8 0 0 1 16 0v5a4 4 0 0 1-4 4h-3"/><rect x="3" y="11" width="4" height="7" rx="2"/><rect x="17" y="11" width="4" height="7" rx="2"/>', chart: '<path d="M3 3v18h18M7 17v-5m5 5V7m5 10v-8"/>', grid: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>', menu: '<rect x="3" y="4" width="18" height="16" rx="3"/><path d="M9 4v16"/>', chev: '<path d="m9 5 7 7-7 7"/>', down: '<path d="m6 9 6 6 6-6"/>', arrow: '<path d="M4 12h15m-6-6 6 6-6 6"/>', external: '<path d="M6 18 18 6M7 6h11v11"/>', clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v6l4 2"/>', activity: '<path d="M2 13h5l3-8 4 14 3-8h5"/>', alert: '<path d="m12 3 10 17H2zM12 8v5m0 3v1"/>', spark: '<path d="m12 3 2 6 6 3-6 2-2 7-2-7-6-2 6-3zm7 0v4m-2-2h4"/>', search: '<circle cx="10" cy="10" r="6.5"/><path d="m15 15 6 6"/>', filter: '<path d="M3 6h18M6 12h12m-9 6h6"/>', layers: '<path d="m12 3 10 5-10 5L2 8zm-9 9 9 5 9-5m-18 5 9 5 9-5"/>', target: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1"/>', send: '<path d="m3 11 18-8-7 18-3-8zM11 13 21 3"/>', edit: '<path d="m4 15 11-11 5 5L9 20l-6 1zm9-9 5 5"/>', plus: '<path d="M12 4v16M4 12h16"/>', x: '<path d="m6 6 12 12M18 6 6 18"/>', user: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>', log: '<rect x="4" y="3" width="16" height="18" rx="2"/><path d="M8 8h8m-8 4h8m-8 4h5"/>', mark: '<path d="M5 21V3m0 1h14l-3 5 3 5H5"/>', check: '<path d="m4 12 5 5L20 6"/>', link: '<path d="m9 15 6-6m-6-1 3-3a4 4 0 0 1 6 6l-2 2m-1 3-3 3a4 4 0 0 1-6-6l2-2"/>', time: '<path d="M3 10a9 9 0 1 1 1 7M3 4v6h6m3-3v6l4 2"/>', flow: '<rect x="9" y="2" width="6" height="5" rx="1"/><path d="M12 7v5m-7 4v-4h14v4"/><rect x="2" y="16" width="6" height="5" rx="1"/><rect x="16" y="16" width="6" height="5" rx="1"/>', flask: '<path d="M9 3h6m-5 0v6L4 19q0 2 2 2h12q2 0 2-2l-6-10V3M7 15h10"/>', tag: '<path d="M3 3h9l9 9-9 9-9-9z"/><circle cx="8" cy="8" r="1"/>', back: '<path d="m14 5-7 7 7 7"/>', cal: '<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M7 3v5m10-5v5M3 11h18"/>', pin: '<path d="M12 21s7-8 7-13A7 7 0 0 0 5 8c0 5 7 13 7 13z"/><circle cx="12" cy="8" r="2"/>', database: '<ellipse cx="12" cy="5" rx="8" ry="3"/><path d="M4 5v13c0 4 16 4 16 0V5M4 12c0 4 16 4 16 0"/>'
};
const lucideNames = {
    monitor: 'message-square', people: 'users', book: 'book-open', sliders: 'settings-2', headset: 'headset', chart: 'chart-no-axes-column', grid: 'layout-grid', menu: 'panel-left', chev: 'chevron-right', down: 'chevron-down', arrow: 'arrow-right', external: 'arrow-up-right', alert: 'triangle-alert', spark: 'sparkles', filter: 'list-filter', edit: 'pencil', log: 'file-text', mark: 'flag', time: 'history', flow: 'workflow', flask: 'flask-conical', back: 'chevron-left', cal: 'calendar-days', pin: 'map-pin', bell: 'bell'
};
icons.bell = '<path d="M4 17h16l-2-4V9a6 6 0 0 0-12 0v4zm6 3a2 2 0 0 0 4 0"/>';
function ic(n, s = 17) {
    if (window.lucide)
        return '<i aria-hidden="true" width="' + s + '" height="' + s + '" data-lucide="' + (lucideNames[n] || n) + '"></i>';
    return '<svg aria-hidden="true" width="' + s + '" height="' + s + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round">' + (icons[n] || icons.grid) + '</svg>';
}
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
}[c]));
const modules = {
    monitor: ['对话监控中心', 'monitor', '实时追踪销售对话，识别需要介入的客户。', ['实时大盘']], customers: ['客户画像中心', 'people', '查看客户需求、行为信号与成交前的关键缺口。', ['客户档案', '客户分层', '画像抽取规则']], knowledge: ['知识与话术中心', 'book', '维护销售知识与应对话术，验证不同场景下的表达效果。', ['知识库', '三维话术矩阵', '卡点管理', 'A/B 实验']], strategy: ['策略配置中心', 'sliders', '定义销售推进条件、人工介入边界与回复风格。', ['销售阶段', '推进策略', '风控边界', '人设与风格']], team: ['人机协同工作台', 'headset', '处理销售待办，承接高价值和高风险会话。', ['销售待办', '接管工作台', '交接与回流']], analytics: ['数据分析与归因', 'chart', '从转化结果追溯到客户原话和关键动作。', ['转化漏斗', '卡点分析', '话术排行', '人机对照', '质量抽检', '归因回溯']]
};
const views = {}, actions = {}, inputs = {};
const ui = {
    mod: 'monitor', tab: 0, cid: 'C101', r: null, signal: '全部', mq: '', stage: '全部阶段', channel: '全部渠道', mode: '全部模式', collapsed: false, todo: '待确认', profileQ: '', kind: '事实知识', matrixStage: '异议处理', teamId: null
};
const contact = id => db.contacts.find(c => c.id === id), current = () => contact(ui.cid), active = () => db.contacts.filter(c => !c.history), cohort = () => db.contacts.filter(c => c.history), last = c => c.rounds.at(-1);
const nowTime = () => Math.max(db.now, Date.now()), fmt = (t, opt = {
    month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit'
}) => new Date(t).toLocaleString('zh-CN', {
    hour12: false, ...opt
}), hm = t => fmt(t, {
    hour: '2-digit', minute: '2-digit'
}), ago = t => {
    let m = Math.max(0, Math.floor((nowTime() - t) / minute));
    return m < 1 ? '刚刚' : m < 60 ? m + ' 分钟前' : m < 1440 ? Math.floor(m / 60) + ' 小时前' : Math.floor(m / 1440) + ' 天前';
};
const pct = (a, b) => b ? (100 * a / b).toFixed(1) + '%' : '—';
function signals(c) {
    return [...(c.fail >= 2 ? ['推进受阻'] : []), ...(c.negative ? ['负面情绪'] : []), ...(c.wait && nowTime() - c.time >= day ? ['超时未回'] : []), ...(c.high ? ['高意向'] : [])];
}
const signalColors = {
    '推进受阻': 'red', '负面情绪': 'purple', '超时未回': 'amber', '高意向': 'green'
};
function badge(s, color = 'gray') {
    return '<span class="badge ' + color + '">' + esc(s) + '</span>';
}
function dot(s) {
    return '<span class="sig ' + (signalColors[s] || 'gray') + '"><i></i>' + esc(s) + '</span>';
}
function av(c, size = '') {
    return '<span class="avatar av' + (c.seq % 8) + ' ' + size + '">' + esc(c.name.slice(-2)) + '</span>';
}
function btn(label, action, arg = '', cls = '', icon = '') {
    return '<button type="button" class="btn ' + cls + '" data-action="' + action + '" data-arg="' + esc(arg) + '">' + (icon ? ic(icon, 15) : '') + esc(label) + '</button>';
}
function link(label, action, arg = '') {
    return btn(label, action, arg, 'link');
}
function pill(label, action, arg, on) {
    return btn(label, action, arg, 'pill' + (on ? ' on' : ''));
}
function nav(mod, tab = 0, cid = '') {
    location.href = hrefFor(mod, tab, cid);
}
function route() {
    for (const [m, items] of Object.entries(pages)) {
        const t = items.findIndex(([slug]) => slug === filePage);
        if (t >= 0) {
            ui.mod = m;
            ui.tab = t;
            break;
        }
    }
    const id = params.get('cid');
    if (contact(id)) {
        ui.cid = id;
        ui.teamId = id;
    }
    if (params.get('type') === 'examples')
        ui.kind = '话术示例';
    ui.r = params.get('round');
    ui.expanded = filePage === 'index' || filePage === 'layout' ? '' : ui.mod;
    closeLayer();
    render();
    if (filePage === 'conversation-detail') {
        const log = document.querySelector('.deepchat'), sel = log?.querySelector('.roundpicked');
        if (sel)
            log.scrollTop = Math.max(0, sel.offsetTop - 12);
    }
}
function toast(msg) {
    let el = document.querySelector('#toast');
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toast.timer);
    toast.timer = setTimeout(() => el.classList.remove('show'), 3200);
}
function persist() {
    try {
        localStorage.setItem(KEY, JSON.stringify(db));
        return true;
    }
    catch {
        toast('浏览器存储不可用，本次修改仅在当前窗口保留');
        return false;
    }
}
function changed(msg) {
    let saved = persist();
    closeLayer();
    render();
    if (saved && msg)
        toast(msg);
}
function empty(msg = '暂无符合条件的记录') {
    return '<div class="empty">' + ic('layers', 28) + '<p>' + esc(msg) + '</p></div>';
}
function table(headers, rows) {
    return rows.length ? '<div class="tablebox"><table><thead><tr>' + headers.map(h => '<th>' + esc(h) + '</th>').join('') + '</tr></thead><tbody>' + rows.map(cells => '<tr>' + cells.map(v => '<td>' + v + '</td>').join('') + '</tr>').join('') + '</tbody></table></div>' : empty();
}
function panel(title, body, tail = '', cls = '') {
    return '<section class="panel ' + cls + '"><div class="panelhead"><h2>' + title + '</h2>' + tail + '</div>' + body + '</section>';
}
function field(label, name, value = '', kind = 'text', opts = []) {
    const at = ' name="' + esc(name) + '" required';
    let el;
    if (kind === 'select')
        el = '<select' + at + '>' + opts.map(o => '<option' + (String(o) === String(value) ? ' selected' : '') + '>' + esc(o) + '</option>').join('') + '</select>';
    else if (kind === 'textarea')
        el = '<textarea' + at + ' rows="3">' + esc(value) + '</textarea>';
    else
        el = '<input' + at + ' type="' + kind + '" value="' + esc(value) + '">';
    return '<label class="field"><span>' + esc(label) + '</span>' + el + '</label>';
}
function selectUI(key, values, sel) {
    return '<select aria-label="' + esc(values[0]) + '" data-input="' + key + '">' + values.map(s => '<option' + (s === sel ? ' selected' : '') + '>' + esc(s) + '</option>').join('') + '</select>';
}
function searchUI(key, value, placeholder) {
    return '<label class="search">' + ic('search', 15) + '<input aria-label="' + esc(placeholder) + '" data-input="' + key + '" placeholder="' + esc(placeholder) + '" value="' + esc(value) + '"></label>';
}
function info(k, v) {
    return '<div class="info"><span>' + esc(k) + '</span><strong>' + esc(v) + '</strong></div>';
}
let submitLayer = null, returnFocus = null;
function layer(title, body, opts = {}) {
    if (!document.querySelector('#layer').innerHTML)
        returnFocus = document.activeElement;
    submitLayer = opts.save || null;
    document.querySelector('#layer').innerHTML = '<div class="shade" data-action="dismiss"></div><section role="dialog" aria-modal="true" aria-label="' + esc(title) + '" class="drawer ' + (opts.wide ? 'wide' : '') + '"><div class="drawerhead"><h2>' + esc(title) + '</h2>' + btn('关闭', 'dismiss', '', 'icon', 'x') + '</div><form id="layerForm"><div class="drawerbody">' + body + '</div><div class="drawerfoot">' + btn(opts.save ? '取消' : '关闭', 'dismiss') + (opts.save ? '<button class="btn primary" type="submit">' + esc(opts.submit || '保存') + '</button>' : '') + '</div></form></section>';
    upgradeUI();
    document.body.classList.add('locked');
    document.querySelector('.drawerhead button').focus();
}
function closeLayer() {
    document.querySelector('#layer').innerHTML = '';
    document.body.classList.remove('locked');
    submitLayer = null;
    if (returnFocus?.isConnected)
        returnFocus.focus({
            preventScroll: true
        });
    returnFocus = null;
}
function plot(values, color = 'indigo', width = 100, height = 36) {
    const low = Math.min(...values) - 1, max = Math.max(...values) + 1, pts = values.map((v, i) => [2 + i * (width - 4) / (values.length - 1), height - 4 - (v - low) / (max - low) * (height - 8)]);
    const path = pts.map((p, i) => (i ? 'L' : 'M') + p.join(' ')).join(' ');
    return '<svg class="sparkline ' + color + '" aria-hidden="true" viewBox="0 0 ' + width + ' ' + height + '"><path d="' + path + ' L' + (width - 2) + ' ' + height + ' L2 ' + height + ' Z" fill="currentColor" opacity=".08"/><path d="' + path + '" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/></svg>';
}
function audit(c, text) {
    c.notes.push({
        time: nowTime(), text
    });
}
function taskFor(c, type, reason) {
    if (db.tasks.some(t => t.cid === c.id && t.type === type && !t.done))
        return false;
    db.tasks.unshift({
        id: uid('t'), cid: c.id, type, reason, done: false
    });
    return true;
}
function mapView() {
    return '<section class="maphero"><div><b class="heroicon">' + ic('activity', 30) + '</b><section><h2>实时对话大盘</h2><p>' + active().length + ' 通活跃会话 · ' + db.tasks.filter(t => !t.done).length + ' 项销售待办</p></section></div>' + anchor('进入实时大盘', 'dashboard.html', 'btn', 'arrow') + '</section><div class="mapgrid">' + Object.entries(pages).map(([m, items]) => '<article class="card mapcard"><header><b>' + ic(modules[m][1], 20) + '</b><h2>' + modules[m][0] + '</h2></header><div class="maplinks">' + items.map(([slug, name]) => '<a href="' + slug + '.html">' + name + ic('chev', 12) + '</a>').join('') + '</div></article>').join('') + '</div>';
}
function render() {
    const home = filePage === 'index', layout = filePage === 'layout', m = modules[ui.mod], title = home ? '运营工作台' : layout ? '主框架' : pages[ui.mod][ui.tab][1], tabCount = modules[ui.mod][3].length;
    document.title = title + ' · 微动 AI 客服';
    const sidebar = keys => keys.map(k => '<button class="navitem ' + (!home && !layout && ui.mod === k ? 'selected' : '') + '" aria-expanded="' + (ui.expanded === k) + '" title="' + modules[k][0] + '" data-action="expand" data-arg="' + k + '">' + ic(modules[k][1], 19) + '<span>' + modules[k][0] + '</span>' + ic(ui.expanded === k ? 'down' : 'chev', 13) + '</button>' + (ui.expanded === k ? '<div class="navsub">' + pages[k].map(([slug, n]) => anchor(n, slug + '.html', slug === filePage ? 'here' : '')).join('') + '</div>' : '')).join('');
    const top = '<header class="topbar">' + btn('切换导航', 'collapse', '', 'icon', 'menu') + anchor('工作台', 'index.html', 'crumb') + ic('chev', 11) + (home || layout ? '' : anchor(m[0], hrefFor(ui.mod), 'crumb') + ic('chev', 11)) + '<strong>' + title + '</strong><span class="topright"><button class="topsearch" data-action="siteSearch">' + ic('search', 14) + '<span>搜索工作台</span></button>' + btn('待办通知', 'notifications', '', 'icon', 'bell') + '<button class="accountMini" data-action="account" aria-label="当前账号">林</button></span></header>';
    const tabs = !home && !layout && ui.mod !== 'monitor' && ui.tab < tabCount ? '<div class="tabs">' + pages[ui.mod].slice(0, tabCount).map(([slug, n], i) => anchor(n, hrefFor(ui.mod, i), i === ui.tab ? 'btn active' : 'btn')).join('') + '</div>' : '';
    document.querySelector('#shell').innerHTML = '<div class="layout ' + (ui.collapsed ? 'compact' : '') + '"><aside class="sidebar"><a href="index.html" class="brand"><b>' + ic('bot', 25) + '</b><div>微动 <em>AI 客服</em><small>WEID SERVICE</small></div></a><div class="navscroll"><div class="navgroup">运营工作区</div>' + sidebar(['monitor', 'customers', 'team']) + '<div class="navgroup">配置与分析</div>' + sidebar(['knowledge', 'strategy', 'analytics']) + '</div><div class="sidebottom"><div class="env"><i></i><span>本地演示空间</span></div><div class="account"><b>林</b><div>林悦<small>运营管理员</small></div></div></div></aside><main>' + top + '<div id="content" class="content"><div class="pagetitle"><div><h1>' + title + '</h1><p>' + (home ? '查看销售会话、处理人工待办，持续优化 AI 接待效果。' : layout ? '' : m[2]) + '</p></div><div class="titleactions flex items-center gap-2">' + (filePage === 'dashboard' ? anchor('销售待办', 'sales-worktable.html', 'btn', 'headset') + btn('筛选会话', 'filters', '', 'primary', 'filter') : home ? anchor('主框架模板', 'layout.html', 'btn', 'layers') : layout ? '' : anchor('返回' + (ui.tab ? '列表' : '首页'), ui.tab ? hrefFor(ui.mod) : 'index.html', 'btn', 'back')) + '</div></div>' + tabs + '<div id="workspace">' + (home ? mapView() : layout ? '<div class="card panel pad">内容区占位</div>' : views[ui.mod]()) + '</div></div></main></div>';
    upgradeUI();
}
function upgradeUI() {
    window.lucide?.createIcons();
    document.querySelectorAll('.panel,.metric').forEach(el => el.classList.add('card'));
    document.querySelectorAll('.tablebox table').forEach(el => el.classList.add('table'));
    if (typeof drawCharts === 'function')
        drawCharts();
}
actions.expand = k => {
    ui.collapsed = false;
    ui.expanded = ui.expanded === k ? '' : k;
    render();
};
actions.account = () => layer('当前账号', info('姓名', '林悦') + info('角色', '运营管理员') + info('空间', '本地演示空间'));
actions.notifications = () => layer('待办通知', db.tasks.filter(t => !t.done).map(t => '<div class="audit">' + anchor(contact(t.cid).name + ' · ' + t.type, hrefFor('team', 0, t.cid), 'btn link') + '<p>' + esc(t.reason) + '</p></div>').join('') || empty('全部待办已处理'));
actions.siteSearch = () => {
    layer('搜索工作台', searchUI('globalQ', '', '输入页面或模块名称') + '<div id="matches" class="maplinks"></div>');
    inputs.globalQ('');
    document.querySelector('[data-input=globalQ]').focus();
};
inputs.globalQ = q => {
    document.querySelector('#matches').innerHTML = Object.entries(pages).flatMap(([m, items]) => items.filter(([, n]) => (modules[m][0] + n).includes(q)).map(([slug, n]) => anchor(n, slug + '.html', ''))).join('') || empty();
};
Object.assign(actions, {
    nav: k => nav(k), tab: t => nav(ui.mod, +t), todos: () => nav('team'), dismiss: closeLayer, collapse: () => {
        ui.collapsed = !ui.collapsed;
        render();
    }, openchat: id => {
        ui.r = null;
        ui.mq = '';
        ui.signal = '全部';
        ui.stage = '全部阶段';
        ui.mode = '全部模式';
        ui.channel = '全部渠道';
        nav('monitor', 0, id);
    }
});
function startApp() {
    if (typeof dailySamples === 'function')
        dailySamples();
    persist();
    route();
    window.addEventListener('pageshow', e => {
        if (e.persisted) {
            db = readState();
            render();
        }
    });
    window.addEventListener('storage', e => {
        if (e.key === KEY && e.newValue) {
            db = readState();
            closeLayer();
            render();
            toast('已同步其他窗口的修改');
        }
    });
    document.addEventListener('click', e => {
        const b = e.target.closest('[data-action]');
        if (b && !b.disabled)
            actions[b.dataset.action]?.(b.dataset.arg, b);
    });
    document.addEventListener('change', e => {
        if (e.target.matches('select[data-input]'))
            inputs[e.target.dataset.input]?.(e.target.value);
    });
    document.addEventListener('input', e => {
        const el = e.target;
        if (el.matches('input[data-input],textarea[data-input]')) {
            const key = el.dataset.input, pos = el.selectionStart;
            inputs[key]?.(el.value);
            if (!el.isConnected) {
                const fresh = document.querySelector('[data-input="' + key + '"]');
                fresh?.focus();
                fresh?.setSelectionRange?.(pos, pos);
            }
        }
    });
    document.addEventListener('submit', e => {
        if (e.target.id === 'layerForm') {
            e.preventDefault();
            const data = Object.fromEntries(new FormData(e.target));
            for (const k of Object.keys(data)) {
                data[k] = data[k].trim();
                if (!data[k] && e.target.elements[k]?.required) {
                    toast('请完整填写表单');
                    return;
                }
            }
            submitLayer?.(data);
        }
    });
    document.addEventListener('keydown', e => {
        if (!document.querySelector('.drawer'))
            return;
        if (e.key === 'Escape')
            closeLayer();
        if (e.key === 'Tab') {
            const elems = [...document.querySelectorAll('.drawer :is(button,input,select,textarea,a[href])')].filter(el => !el.disabled);
            if (e.shiftKey && document.activeElement === elems[0]) {
                e.preventDefault();
                elems.at(-1).focus();
            }
            else if (!e.shiftKey && document.activeElement === elems.at(-1)) {
                e.preventDefault();
                elems[0].focus();
            }
        }
    });
}
