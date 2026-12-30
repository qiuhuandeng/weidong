'use strict';
const OA = (() => {
  const $ = (s, root = document) => root.querySelector(s);
  const $$ = (s, root = document) => Array.from(root.querySelectorAll(s));
  const esc = (s) =>
    String(s ?? '').replace(
      /[&<>"']/g,
      (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]
    );
  const icons = {
    首页: 'M3 10 12 3l9 7v10h-6v-7H9v7H3z',
    招聘管理: 'M15 5V3H9v2M3 7h18v13H3zM3 11q9 4 18 0M12 11v3',
    员工管理: 'M15 21v-2a6 6 0 0 0-12 0v2m10-14a4 4 0 1 1-8 0 4 4 0 1 1 8 0M16 4q6 3 0 7m1 3q5 1 4 7',
    员工关系: 'M9 3h6v5H9zM2 16h7v5H2zM15 16h7v5h-7zM12 8v4m-6 4v-4h12v4',
    考勤管理: 'M3 5h18v16H3zM7 3v4m10-4v4M3 10h18m-13 5 3 3 5-5',
    薪酬管理: 'M21 7H3V5l15-3v5M3 7v13h18V7m0 5h-6v4h6',
    财务: 'M3 8h18l-9-5zM5 11v7m5-7v7m4-7v7m5-7v7M2 21h20',
    绩效计算: 'M3 3v18h18M7 17v-4m5 4v-7m5 7V7M6 9l5-4 3 1 5-4',
    薪资异动审批: 'M8 5H5v16h14V5h-3M8 3h8v4H8zM8 14l3 3 5-6',
    假期管理: 'M2 14q1-9 10-9t10 9q-3-3-6 0-4-3-8 0-3-3-6 0M12 5V2m0 11v6q-1 4-5 1',
    业务账号管理: 'M12 2 3 6v6q1 7 9 10 8-3 9-10V6zM15 10a3 3 0 1 1-6 0 3 3 0 1 1 6 0M7 17q5-6 10 0',
    系统: 'M9 4l1-2h4l1 2 3 2 3 0 1 4-2 2 2 2-1 4-3 0-3 2-1 2h-4l-1-2-3-2H3l-1-4 2-2-2-2 1-4h3zM16 12a4 4 0 1 1-8 0 4 4 0 1 1 8 0',
    fold: 'M3 5h18M3 19h18M3 12l5-4v8zM12 10h9m-9 4h9',
    down: 'm6 9 6 6 6-6',
    close: 'M6 6l12 12M6 18 18 6',
    plus: 'M5 12h14M12 5v14',
    search: 'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0m-2 5 6 6',
    reset: 'M4 5v6h6M4 11a8 8 0 1 1 1 6',
    download: 'M12 2v13m-5-5 5 5 5-5M3 16v5h18v-5',
    upload: 'M12 16V3M7 8l5-5 5 5M3 16v5h18v-5',
  };
  const icon = (key) =>
    '<svg width="18" height="18" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.7" fill="none" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true"><path d="' +
    icons[key] +
    '"/></svg>';
  // 分组名、URL 前缀、业务文件、页面名称与路径
  const groups = [
    ['首页', '', '', '首页:dashboard'],
    [
      '招聘管理',
      'recruitment',
      'recruit',
      '招聘需求:recruitmentNeed 应聘管理:recruitmentDetails 面试日程:interviewSchedule 人才库:talentPool 招聘报表:recruitmentReport 编制管理:establishmentManagement 招聘分工:departmentSystem',
    ],
    [
      '员工关系',
      'staffRelations',
      'people',
      '入职管理:onboardingManagement 调动管理:transferRecord 离职管理:dimissionManagement',
    ],
    ['员工管理', 'staff', 'people', '员工档案:staffProfiles 合同管理:contractManagement'],
    [
      '考勤管理',
      'attendance',
      'attendance',
      '考勤规则:attendanceRule 班次:frequency 考勤组:attendanceTeam 排班管理:scheduling 原始打卡:originalPunch 每日考勤汇总:attendanceSummary 异常考勤统计:attendanceStatistics 假勤审批:attendanceApproval',
    ],
    [
      '薪酬管理',
      'salary',
      'pay',
      '基础包:basePackage 计薪规则:salaryRule 薪酬方案:salaryAccount 社保:socialSecurity 个税:individualTax 算薪员工:salaryCalculation 薪酬核算:accounting 工资单:payStub 工资核对:salaryVerification',
    ],
    [
      '绩效计算',
      'salaryCustomCount',
      'pay',
      '数据源:dataOrigin 绩效方案:emolument 报表数据:statementData 绩效单:performanceSheet 绩效核对:performanceVerification',
    ],
    ['财务', 'finance', 'pay', '底薪发放:baseSalaryCheck 绩效发放:performanceCheck'],
    ['薪资异动审批', 'examineApprove', 'pay', '薪资异动审批:payrollTransactionApproval'],
    ['假期管理', 'vacation', 'leave', '假期类型:vacationType 假期余额:vacationBalanceNew'],
    [
      '业务账号管理',
      'unifiedAccountManagement',
      'system',
      '账号助手:businessAccount 部门关联:systemDepartment 业务岗位:systemPosition 业务角色:systemRole',
    ],
    [
      '系统',
      'system',
      'system',
      '部门管理:department 主体管理:upperLowerEnterprises 账号管理:account 岗位管理:job 菜单管理:menu 角色管理:role 人员信息字段:personalInformation',
    ],
  ];
  const routes = {},
    handlers = {},
    requests = {};
  for (const [group, prefix, file, items] of groups)
    for (const item of items.split(' ')) {
      const [name, path] = item.split(':');
      const module = ['工资单', '工资核对', '绩效单', '绩效核对', '底薪发放', '绩效发放'].includes(name)
        ? 'sheets'
        : ['绩效方案', '数据源', '报表数据'].includes(name)
          ? 'performance'
          : ['部门管理', '主体管理'].includes(name)
            ? 'organization'
            : file;
      routes[name] = { group, file: module, name, url: '#/' + (prefix ? prefix + '/' : '') + path };
    }
  // 二级页面共用所属菜单的业务脚本，不进入左侧导航与权限树。
  const children = {
    档案详情: ['员工档案', 'staff/staffProfileInfo'],
    新增计薪规则: ['计薪规则', 'salary/addSalaryRule'],
    排班: ['排班管理', 'attendance/addScheduling'],
    排班详情: ['排班管理', 'attendance/schedulingInfo'],
  };
  const links = { ...routes };
  for (const [name, [parent, path]] of Object.entries(children))
    links[name] = { ...routes[parent], name, parent, url: '#/' + path };
  const lastUrl = { 首页: routes.首页.url };
  const page = $('#page'),
    nav = $('nav'),
    historyBar = $('#history');
  let timer;
  function toast(msg, err = false) {
    const box = $('#toast');
    box.textContent = msg;
    box.className = err ? 'error' : '';
    box.showPopover();
    clearTimeout(timer);
    timer = setTimeout(() => box.hidePopover(), 2600);
  }
  const key = (k) => 'weid.oa.v1.' + k;
  // 旧档案、列偏好和 CSV 共用编号别名，只映射字段名，不改员工编号或备注。
  const oldNumberFields = ['集团人员号', '人员号'];
  const columnName = name => oldNumberFields.includes(name) ? 'OA编号' : name;
  function normalizeRecord(_, value) {
    if (value && typeof value === 'object' && !Array.isArray(value)) {
      for (const field of oldNumberFields) {
        if (!Object.hasOwn(value, field)) continue;
        value.OA编号 ??= value[field];
        delete value[field];
      }
    }
    return value;
  }
  function read(k, fallback) {
    try {
      const raw = localStorage.getItem(key(k));
      if (raw == null) return fallback;
      const data = JSON.parse(raw, raw.includes('人员号') ? normalizeRecord : undefined);
      return k.startsWith('columns.') && Array.isArray(data) ? data.map(columnName) : data ?? fallback;
    } catch {
      return fallback;
    }
  }
  function write(k, val) {
    try {
      localStorage.setItem(key(k), JSON.stringify(val));
      return true;
    } catch (e) {
      toast('本地保存失败，' + e.message, true);
      return false;
    }
  }
  let recent = ['首页'],
    current,
    expanded = new Set(read('nav', []));
  const mobile = matchMedia('(max-width:760px)');
  document.body.classList.toggle('compact', mobile.matches || read('compact', false));
  function navigation() {
    nav.innerHTML = groups
      .map(([group]) => {
        const title = icon(group) + '<span>' + group + '</span>';
        const kids = Object.values(routes).filter((r) => r.group === group);
        const link = (r, cls, html) =>
          '<a href="' +
          r.url +
          '" title="' +
          r.name +
          '" class="' +
          cls +
          (current === r || current.parent === r.name ? ' active' : '') +
          '" ' +
          (current === r || current.parent === r.name ? 'aria-current="page"' : '') +
          '>' +
          html +
          '</a>';
        return group === kids[0].name
          ? link(kids[0], 'group', title)
          : '<button class="group" data-group="' +
              group +
              '" aria-expanded="' +
              expanded.has(group) +
              '" title="' +
              group +
              '">' +
              title +
              icon('down') +
              '</button><div class="children">' +
              kids.map((r) => link(r, 'item', r.name)).join('') +
              '</div>';
      })
      .join('');
    historyBar.innerHTML = recent
      .map(
        (n) =>
          '<a class="' +
          (current.name === n ? 'selected' : '') +
          '" href="' +
          esc(lastUrl[n] || links[n].url) +
          '">' +
          n +
          (n === '首页'
            ? ''
            : '<button aria-label="关闭' + n + '" data-close="' + n + '">' + icon('close') + '</button>') +
          '</a>'
      )
      .join('');
    $('.selected', historyBar)?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }
  $('#toggle').innerHTML = icon('fold');
  function toggle() {
    const v = document.body.classList.toggle('compact');
    if (!mobile.matches) write('compact', v);
    $('#toggle').title = v ? '展开菜单' : '折叠菜单';
    $('#toggle').setAttribute('aria-label', $('#toggle').title);
  }
  $('#toggle').onclick = toggle;
  nav.onclick = (e) => {
    let g = e.target.closest('[data-group]')?.dataset.group;
    if (g) {
      if (document.body.classList.contains('compact')) {
        toggle();
        expanded.add(g);
      } else if (expanded.has(g)) expanded.delete(g);
      else expanded.add(g);
      write('nav', [...expanded]);
      navigation();
    }
    if (e.target.closest('a') && mobile.matches) document.body.classList.add('compact');
  };
  historyBar.onclick = (e) => {
    const name = e.target.closest('button')?.dataset.close;
    if (!name) return;
    e.preventDefault();
    const i = recent.indexOf(name);
    recent.splice(i, 1);
    if (current.name === name) location.hash = lastUrl[recent[i] || recent[i - 1]];
    navigation();
  };
  $('#user').insertAdjacentHTML('beforeend', icon('down'));
  $('#profile').onclick = () => $('#profile').hidePopover();
  // 组织对比与调动检查的界面、数据和样式使用同一入口版本。
  const checkVersion = new URL(document.currentScript.src).search;
  const orgFiles = new Set(['js/business-accounts.js','js/recruitment.js','css/recruit.css','pages/performance-inputs.js','css/performance.css','js/policy.js','css/policy.css','pages/attendance.js','pages/leave.js','pages/pay-forms.js','pages/performance.js','js/positions.js','pages/jobs.js','css/jobs.css','js/list.js','css/ui.css','css/account.css','js/permissions.js','pages/account.js','pages/system.js','pages/contracts.js','css/records.css','js/records.js','js/transfer-review.js','js/transfers.js','pages/transfer-checks.js','pages/transfers.js','pages/handovers.js',
    'css/organization.css','js/organization.js','js/directory.js','js/org-tree.js','js/handovers.js','pages/directory.js','pages/organization.js','pages/recruit.js',
    'js/pay-ui.js','js/payroll.js','pages/pay-flow.js','js/ui.js','js/worktime.js','pages/worktime.js','js/settlement.js','pages/pay.js','pages/settlement.js','pages/sheets.js','js/support.js','pages/weid-scheduling.js','pages/people.js']);
  function load(src) {
    return (requests[src] ||= new Promise((ok, fail) => {
      const css = src.endsWith('.css');
      const url = orgFiles.has(src) ? src + checkVersion : src;
      const el = document.createElement(css ? 'link' : 'script');
      if (css) {
        el.rel = 'stylesheet';
        el.href = url;
      } else {
        el.async = false;
        el.src = url;
      }
      el.onload = ok;
      el.onerror = () => {
        delete requests[src];
        fail(Error('无法加载 ' + src));
      };
      document.head.append(el);
    }));
  }
  const welcome =
    '<section class="welcome"><div><svg width="82" height="82" viewBox="0 0 80 80" fill="none" aria-hidden="true"><path d="M3 52 40 72 77 52V60L40 80 3 60Z" fill="#b4ddff"/><path d="M3 35 40 55 77 35V46L40 66 3 46Z" fill="#69b9ff"/><path d="M3 23 40 3 77 23 40 43Z" fill="#3796fa"/><path d="M40 3 77 23 40 43Z" fill="#2181ea"/></svg><h1>欢迎使用 OA系统</h1><p>从左侧菜单开始今天的工作</p></div></section>';
  const recordFiles = ['js/directory.js', 'js/records.js', 'js/worktime.js', 'js/transfer-review.js', 'js/transfers.js', 'js/handovers.js', 'pages/worktime.js', 'css/records.css'];
  const transferFiles = ['css/organization.css','js/org-tree.js','pages/transfer-checks.js','pages/transfers.js'];
  const settlementFiles = ['js/payroll.js','js/settlement.js','pages/settlement.js','pages/pay-flow.js'];
  let seq = 0;
  async function route() {
    const step = ++seq;
    let [path, query] = location.hash.split('?');
    if (path === '#/system/orgChanges') {
      path = '#/system/department';
      query = 'tab=操作日志';
    }
    if (path === '#/staffRelations/storeHandover') {
      path = '#/staffRelations/transferRecord';
      const args = new URLSearchParams(query);
      args.set('tab','组织调整');
      query = args.toString();
    }
    if (path === '#/system/employers') path = '#/staff/staffProfiles';
    if (path === '#/salary/addSalaryAccount') {
      location.replace(routes.薪酬方案.url);
      return;
    }
    const profile = path.match(/^#\/staff\/staffProfileInfo\/([^/]+)\/\d+$/);
    const r = (current = profile ? links.档案详情 : Object.values(links).find((x) => x.url === path) || routes.首页);
    lastUrl[r.name] = path === r.url || profile ? location.hash : r.url;
    api.params = new URLSearchParams(query);
    if (profile) api.params.set('id', profile[1]);
    $$('dialog')
      .reverse()
      .forEach((d) => d.close());
    if (!recent.includes(r.name)) recent.push(r.name);
    if (r.group !== r.name) expanded.add(r.group);
    const title = r.parent && r.file === 'pay' && api.params.has('id') ? r.name.replace(/^新增/, '修改') : r.name;
    document.title = title + ' - OA系统';
    $('#crumb').innerHTML = r.file
      ? '<a href="#/dashboard">OA</a><i>/</i>' +
        (r.group === r.name ? '' : r.group + '<i>/</i>') +
        '<span>' +
        title +
        '</span>'
      : '首页';
    navigation();
    $('.active', nav)?.scrollIntoView({ block: 'nearest' });
    page.scrollTop = 0;
    page.onclick = page.onchange = page.onsubmit = null;
    page.innerHTML = r.file ? '' : welcome;
    try {
      // 组织快照在业务脚本初始化时就会读取调整单，先完成旧版数据迁移。
      await load('js/batch-store.js');
      await api.batchStore.ready;
      if (step!==seq) return;
      // 并行取回资源，经典脚本保持插入顺序，支持 file 协议。
      const paths = ['css/ui.css', 'js/ui.js', 'js/list.js', 'js/organization.js'];
      if (r.file) paths.push('js/positions.js','js/policy.js');
      if (['attendance','pay','sheets','performance','leave'].includes(r.file) || ['岗位管理','招聘分工'].includes(r.name))
        paths.push('css/organization.css','js/org-tree.js','css/policy.css');
      if (r.name==='岗位管理') paths.push('css/jobs.css','pages/jobs.js');
      const settlement = ['薪酬核算','工资单','绩效单','底薪发放','绩效发放','薪酬方案','算薪员工','薪资异动审批','工资核对','绩效核对'].includes(r.name);
      if (['organization', 'people', 'attendance'].includes(r.file) || r.name==='社保' || settlement || r.name === '账号管理')
        paths.push(...recordFiles);
      if (['performance','leave'].includes(r.file)) paths.push('js/records.js');
      if (['people','recruit','performance'].includes(r.file)) paths.push('js/recruitment.js');
      if (r.name==='账号助手') paths.push('css/account.css');
      if (r.group==='业务账号管理' || r.file==='people') paths.push('js/business-accounts.js');
      if (r.file==='recruit') paths.push('css/recruit.css');
      if (['pay','sheets','performance','leave'].includes(r.file)) paths.push('js/pay-ui.js');
      if (r.file==='performance') paths.push('js/worktime.js','pages/performance-inputs.js','css/performance.css');
      if (r.file === 'people' || settlement) paths.push(...settlementFiles);
      if (['people','organization'].includes(r.file) || r.name === '账号管理') paths.push(...transferFiles);
      if (r.name === '调动管理' || r.file === 'organization') paths.push('pages/handovers.js');
      if (r.file === 'organization') paths.push('pages/directory.js');
      if (r.file === 'sheets') paths.push('pages/pay.js');
      if (!r.file || r.file==='people') paths.push('pages/contracts.js');
      if (r.file) paths.push('pages/' + r.file + '.js');
      if (['原始打卡','每日考勤汇总','异常考勤统计','排班管理','排班','排班详情'].includes(r.name)) paths.push('js/support.js');
      if (r.name==='考勤组') paths.push('js/support.js','pages/weid-scheduling.js');
      if (['角色管理','账号管理'].includes(r.name))
        paths.push('css/organization.css','js/org-tree.js','css/account.css','js/permissions.js');
      if (r.name === '账号管理') paths.push('pages/account.js');
      if (r.name === '新增计薪规则' || r.name === '薪酬方案') paths.push('pages/pay-forms.js');
      await Promise.all(paths.map(load));
      if (step!==seq) return;
      if (r.file) handlers[r.name]();
      if (r.name==='首页' || r.name==='员工档案') api.contractUI.remind();
    } catch (e) {
      if (step!==seq) return;
      if (r.file) page.textContent = '页面加载失败，请刷新重试。' + e.message;
      else toast('合同提醒加载失败，请刷新重试',true);
      console.error(e);
    }
  }
  window.addEventListener('hashchange', route);
  const api = {
    $,
    $$,
    esc,
    icon,
    toast,
    columnName,
    read,
    write,
    page,
    routes,
    // 菜单改名后沿用已保存的账号和角色权限键。
    permissionKey: name => ({业务账号管理:'统一账户管理',账号助手:'业务账号助手',部门关联:'业务系统部门',业务岗位:'业务系统岗位',业务角色:'业务系统角色',绩效方案:'薪酬包',应聘管理:'招聘明细',招聘分工:'部门设置',排班管理:'排班组',部门管理:'集团组织架构',主体管理:'钉钉主体管理'})[name] || name,
    handlers,
    groups,
    async openModule(file, run) {
      try {
        if (file === 'people' || file === 'handovers') {
          await Promise.all(['js/positions.js','js/policy.js', ...recordFiles, ...settlementFiles, ...transferFiles].map(load));
        }
        if (file==='people' || file==='recruit') await load('js/recruitment.js');
        if (file==='recruit') await load('css/recruit.css');
        if (file==='people') await Promise.all([load('js/business-accounts.js'), load('pages/contracts.js')]);
        await load('pages/' + file + '.js');
        run();
      } catch (err) {
        toast('打开失败，' + err.message, true);
      }
    },
    navigate: (n, params) => {
      if (n === '档案详情' && params?.id) {
        const { id, ...other } = params;
        location.hash =
          links[n].url +
          '/' +
          encodeURIComponent(id) +
          '/0' +
          (Object.keys(other).length ? '?' + new URLSearchParams(other) : '');
      } else location.hash = links[n].url + (params ? '?' + new URLSearchParams(params) : '');
    },
  };
  queueMicrotask(route);
  return api;
})();
