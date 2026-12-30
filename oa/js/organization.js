'use strict';
(() => {
  const { read, write, date, split, people, depts, esc, toast, dataset } = OA;
  const id = () => crypto.randomUUID?.() || Date.now().toString(36) + Math.random().toString(36).slice(2);
  const now = () => date() + 'T' + new Date().toTimeString().slice(0, 5);
  const key = 'org.events';
  const stores = [
    ['S018', '天河店', '广州'],
    ['S042', '越秀店', '广州'],
    ['S011', '番禺店', '广州'],
    ['S032', '海珠店', '广州'],
    ['S051', '禅城店', '佛山'],
    ['S052', '南海店', '佛山'],
    ['S063', '珠江新城店', '广州'],
    ['S075', '白云店', '广州'],
    ['S083', '江南西店', '广州'],
    ['S091', '顺德店', '佛山'],
    ['S098', '武林店', '杭州'],
    ['S106', '静安店', '上海'],
  ].map(([code, name, city], i) => ({
    id: code,
    code,
    name,
    city,
    state: i === 8 ? '暂停营业' : '营业中',
    storeId: code,
  }));
  // 模拟 PC 绑定表。组织与经营档案可以同名，后续更名互不覆盖。
  const storeLinks = new Map(['S018','S042','S011','S032','S051','S052','S098']
    .map((node) => [node,stores.find((s) => s.id === node)]));
  const linkedStore = (node) => storeLinks.get(node);
  // 简称继续用于主体标签。旧版全称仅用于识别本地保存的示例数据。
  const brands = {
    H:['微动总部','微动美容美发有限公司','微动集团总部'],
    A:['贝颜','贝颜美容美体有限公司','贝颜华南一区'],
    B:['半角','半角美容美发有限公司','半角华南二区'],
    C:['佳创','佳创美容服务有限公司','佳创华东区域'],
    D:['浩跃','浩跃美容管理有限公司','浩跃线上推广'],
    E:['微动销售','微动美容科技有限公司','微动线上销售'],
  };
  const legacyCompanies = new Map(Object.entries(brands).map(([id,brand]) => [brand[2],id]));
  function displayCorpName(name, id) {
    const key = legacyCompanies.get(name);
    return key && (!id || id === key) ? brands[key][1] : name;
  }
  function findCorp(db, value) {
    return Object.values(db.corp).find(c => c.name === value || c.corpId === value) ||
      db.corp[legacyCompanies.get(value)];
  }
  function demoCorp(id, owner) {
    const [label,name] = brands[id];
    return {id, name, label, corpId:'demo-' + id.toLowerCase(), owner, enabled:true,
      cap:id === 'C' ? capabilities.slice(0,3) : capabilities};
  }
  const extra = split(
    '林小满 沈望舒 王晴 陈佳音 徐悦 许妍 郑秋 张敏 李薇 邵宁 谢安琪 胡清 杨莹 许月 华瑶 陆冉 郑姗 黄倩 颜晨 梅婷 许诺 方澜 江萍 陈芷晴 刘嘉 梁琪 周欣 沈悦 李潇 梁嘉'
  );
  const names = [...people, ...extra];
  const start = '2022-01-01';

  const capabilities = ['通讯录读取', '通讯录维护', '考勤排班', '打卡读取', '审批查询', '事件订阅'];

  // 模拟授权随企业配置，基础通讯录权限不包含人事离职及高级审批。
  const migrationRules=(c)=>({reason:'集团内部调动',receiver:c?.owner || '',补卡:'补卡申请',外出:'外出申请',出差免打卡:'出差免打卡申请',
    preentry:true,groups:true,...c?.migration});
  const transferOptions = ['智能人事离职交接','高级审批待办明细','假期余额查询'];
  const transferCaps = (c) => c?.transferCaps ?? (c?.id==='A' ? transferOptions :
    ['H','B','E'].includes(c?.id) ? ['假期余额查询'] : []);
  const baseline = read('org.demoDate', null);
  const moved = baseline || date(-35);
  // 仅新建的演示数据预留一条可绑定分支，已有组织树和历史快照保持不变。
  const sampleBranch=read('org.sampleBranch',!baseline);
  if (!baseline) write('org.sampleBranch',sampleBranch);
  if (!baseline) write('org.demoDate', moved);
  // 演示档案、审批和卡点与首次生成的组织调整事件共用日期基准，跨日重开不会改写历史任职编号。
  const sampleDay = new Date(Date.parse(moved) + 35 * 86400000).toISOString().slice(0,10);
  const sampleOffset = (offset) => new Date(Date.parse(sampleDay) + offset * 86400000).toISOString().slice(0,10);
  // 有历史的原型在升级时点切换展示结构，之前的组织路径仍按原事件还原。
  const treeChange = read('org.treeSince', null) ?? (baseline ? now() : '');
  if (read('org.treeSince', null) === null) write('org.treeSince', treeChange);
  function branches(db, at) {
    const t = db.nodes, old = !!at;
    const add = (id, name, parent, sort, co = '') => {
      t[id] = { id, code:id, name, parent, sort, 通讯录:co, enabled:t[parent].enabled, created:old ? at.slice(0,10) : start };
    };
    const rootCo = t.G001.通讯录;
    add('ONLINE','线上销售','G001',1);
    add('BEAUTY','贝颜事业部','G001',2);
    if (sampleBranch) {
      add('CENTRAL','华中大区','BEAUTY',4);
      add('WUHAN','武汉区域','CENTRAL',1);
      add('CHANGSHA','长沙区域','CENTRAL',2);
    }
    if (t.HQ.sort == null) t.HQ.sort = 3;
    for (const id of ['SOUTH','EA']) if (t[id].parent === 'G001') {
      t[id].parent = 'BEAUTY';
      t[id].sort ??= id === 'SOUTH' ? 1 : 2;
    }
    // 保留原部门编号、已登记人员和原有直接绑定，避免为演示分支重新建档。
    for (const [id, parent] of [['d2','BEAUTY'],['d3','ONLINE']]) {
      const n = t[id];
      if (n.parent !== 'HQ') continue;
      if (!rootCo && !n.通讯录) n.通讯录 = id === 'd3' && !old ? 'D' : t.HQ.通讯录;
      n.parent = parent;
      n.sort ??= id === 'd3' ? 1 : 3;
    }
    if (t.d2.name === '贝颜事业部') t.d2.name = '事业部办公室';
    add('SALES','销售部','ONLINE',2,rootCo ? '' : 'E');
    for (const [prefix, parent, name] of [['PROMO','d3','推广'],['SALE','SALES','销售']]) {
      add(prefix + '1','广州一区',parent,1);
      add(prefix + '2','广州二区',parent,2);
      add(prefix + '11','第一区经',prefix + '1',1);
      add(prefix + '12','第二区经',prefix + '1',2);
      add(prefix + 'A',name + '一组',prefix + '11',1);
      add(prefix + 'B',name + '二组',prefix + '11',2);
    }
    db.corp.D = demoCorp('D','4');
    db.corp.E = demoCorp('E','6');
  }
  // 固定门店编码模拟来自现有门店档案的只读引用。
  function initial(legacyBindings = false) {
    const data = { nodes: {}, corp: {}, units: {}, manager: {}, retained: {} };
    const ranks = new Map();
    const add = (id, name, parent, co) => {
      const rank = (ranks.get(parent) || 0) + 1;
      ranks.set(parent,rank);
      data.nodes[id] = {
        id,
        code: id,
        name,
        parent,
        sort: parent === 'G001' || id === 'd2' || id === 'd3' ? undefined : rank,
        通讯录: co,
        enabled: true,
        created: start,
      };
    };
    add('G001', 'WEID 微动集团', '', legacyBindings ? 'H' : '');
    add('HQ', '集团总部', 'G001', legacyBindings ? '' : 'H');
    add('SOUTH', '华南大区', 'G001', legacyBindings ? 'A' : '');
    add('EA', '华东大区', 'G001', 'C');
    add('OPS', '华南运营部', 'SOUTH', legacyBindings ? '' : 'A');
    add('GZ1', '广州一区', 'SOUTH', legacyBindings ? '' : 'A');
    add('GZ2', '广州二区', 'SOUTH', 'B');
    add('FS', '佛山区域', 'SOUTH', legacyBindings ? '' : 'A');
    add('HZ', '杭州区域', 'EA');
    const legacy = read('rows.部门管理', {});
    depts.forEach((name, i) => {
      const code = 'd' + i;
      const r = legacy[code];
      add(code, r?.部门名称 || name, i === 9 || i === 10 ? 'd0' : i === 11 ? 'd1' : 'HQ');
      data.nodes[code].enabled = r?.状态 !== '禁用';
      for (const j of [0, 1]) {
        const child = code + '-' + j;
        const old = legacy[child];
        if (old) add(child, old.部门名称 || name + (j ? '二组' : '一组'), code);
      }
    });
    for (const [node,parent] of Object.entries({
      S018:'GZ2', S042:'GZ2', S011:'GZ1', S032:'GZ2', S051:'FS', S052:'FS', S098:'HZ',
    })) add(node, linkedStore(node).name, parent);
    for (const [code, owner] of Object.entries({H:'2', A:'7', B:'7', C:'12'}))
      data.corp[code] = demoCorp(code,owner);
    for (const [code, name] of [
      ['U1', '贝颜'],
      ['U2', '微动'],
    ])
      data.units[code] = { id: code, name, code, enabled: true, uses: ['合同', '发薪', '参保', '报税'], from: start };
    for (const [node, user] of Object.entries({
      G001: '1',
      HQ: '2',
      SOUTH: '8',
      EA: '12',
      GZ1: '7',
      GZ2: '7',
      FS: '9',
      S018: '28',
      S042: '51',
    }))
      data.manager[node] = { id: node, person: user, node, role: '负责人', from: start };

    if (!treeChange) branches(data);
    return data;
  }
  const systemEvent = {
    id: 'ORG-001',
    at: moved + 'T00:00',
    created: moved + 'T00:00',
    actor: '总部人力',
    type: '组织调整',
    node: 'S018',
    label: '天河店',
    before: '广州二区 · 半角',
    after: '广州一区 · 贝颜',
    reason: '天河店经营区域变更',
    patches: [['nodes', 'S018', { parent: 'GZ1' }]],
  };
  // 旧版的个人打卡设置只留作审计，既不参与组织快照，也不再作为待执行计划。
  const archived = (e) => e.patches.length > 0 && e.patches.every(([kind]) => kind === 'special');
  const legacyNodeChange = (e) => e.id && !e.bindingRule && e.patches.some(([kind]) => kind === 'nodes');
  const saved = read(key, []);
  const bindingSince = saved.some(legacyNodeChange) ? read('org.bindingSince', '') || now() : '';
  if (bindingSince && !read('org.bindingSince', '')) write('org.bindingSince', bindingSince);
  // 调动与钉钉同步演示只覆盖当前文档中的员工变更和迁移单，读取时合并原有资料。
  const transferEdits=new Map(), migrationEdits=new Map();
  function staffPatches() {
    const rows=read('rows.员工档案',{});
    for (const [id,patch] of transferEdits) {
      if (rows[id]===null) continue;
      const current=structuredClone(patch);
      // 再次入职或收到新的回执后，旧的模拟回传不能覆盖当前身份。
      const request=current._dingHire;
      const original=request?.batchPush?request.previousId:request?.id;
      if (request && (rows[id]?._dingHire?.id!==original || rows[id]?.钉钉ID)) {
        delete current._dingHire;
        delete current.钉钉ID;
      }
      if (Object.keys(current).length) rows[id]={...rows[id],...current,_id:id};
    }
    return rows;
  }
  function previewStaff(id,patch) {
    transferEdits.set(id,{...transferEdits.get(id),...structuredClone(patch)});
  }
  function previewBatch(b) {
    const applied=b.event && !migrationEdits.get(b.id)?.event;
    migrationEdits.set(b.id,b);
    reloadBatches();
    if (applied) OA.deptSync?.previewDirectory();
  }
  let batches, storeEvents, staffOrders, assignments, anchors;
  function reloadBatches() {
    batches = [...migrationEdits.values(),...OA.batchStore.all().filter(b=>!migrationEdits.has(b.id))];
    storeEvents = [];
    staffOrders = new Map();
    assignments = new Map();
    anchors = new Map();
    for (const b of batches) {
      // 预约后固定正式员工及来访样例的业务日期，避免跨日复核时生成一趟新的出差。
      if (b.event || (b.moveAfterExit && b.stage!=='已撤销') || ['待生效', '待复核', '待准备'].includes(b.stage)) {
        for (const id of b.datedPeople || b.members.map((m) => m.person))
          if (!anchors.has(id) || anchors.get(id) > b.day) anchors.set(id, b.day);
      }
      if (b.event) storeEvents.push(b.event);
      else if (!b.change) continue;
      for (const item of b.members) {
        if (!item.order) continue;
        const id = item.person;
        if (!staffOrders.has(id)) staffOrders.set(id, []);
        staffOrders.get(id).push(item.order);
        // 仅在个人任职和组织节点切换之间覆盖主体，保留节点原路径和历史任职。
        if (b.moveAfterExit && b.stage!=='已撤销') {
          const r=item.order, joined=r.stage==='已生效' ? r.at : '', moved=b.event?.at || '';
          if (joined===moved) continue;
          const beforeMove=joined && (!moved || joined<moved);
          if (!assignments.has(id)) assignments.set(id,[]);
          assignments.get(id).push({node:r.to.node,hire:r.hire,co:beforeMove?r.to.co:r.from.co,
            start:beforeMove?joined:moved,end:beforeMove?moved:joined});
        }
      }
    }
    for (const rows of assignments.values()) rows.sort((a,b)=>b.start.localeCompare(a.start));
    return batches;
  }
  reloadBatches();
  const orders = (p) => [...(p?._transfers || []), ...(staffOrders.get(p?._id) || [])]
    .sort((a, b) => b.at.localeCompare(a.at));
  window.addEventListener('storage', (e) => {
    if (e.key?.endsWith('org.handovers')) reloadBatches();
  });
  // 主体接入和绑定仅在本次演示生效，不进入正式组织计划校验和本地存储。
  const bindingEdits=[];
  function previewBinding(item) {
    const at=item.at || now();
    bindingEdits.push({...item,at,id:'ORG-'+id(),bindingRule:1,created:now(),eventOrder:nextEventOrder(at)});
  }
  function events(rows = read(key, []), migrations = storeEvents) {
    const list = [systemEvent, ...rows, ...bindingEdits, ...migrations.slice().reverse()];
    if (bindingSince)
      list.push({
        id: 'ORG-BINDING', at: bindingSince, created: bindingSince, actor: '系统', type: '统一主体继承规则',
        node: 'G001', label: '集团组织架构', after: '下级只读继承上级主体', patches: [],
      });
    if (treeChange) list.push({
      id:'ORG-TREE', at:treeChange, created:treeChange, actor:'系统', type:'调整组织架构', node:'G001', label:'集团组织架构',
      after:'线上销售、贝颜事业部、集团总部', patches:[],
    });
    return list.sort((a, b) => a.at.localeCompare(b.at) || Number(!!a.bindingRule) - Number(!!b.bindingRule) ||
      (a.eventOrder || 0) - (b.eventOrder || 0));
  }
  // 普通组织操作与调整单分开保存，同一分钟生效时按实际写入顺序还原。
  const nextEventOrder = at => events().reduce((last,e)=>e.at===at?Math.max(last,e.eventOrder || 0):last,0)+1;
  function snapshot(at = now(), list = events()) {
    const db = initial(bindingSince && at < bindingSince);
    db.at = at;
    db.relocations = {};
    db.day = at.slice(0, 10);
    for (const e of list) {
      if (e.at > at || e.cancelled) continue;
      for (const [id,move] of Object.entries(e.relocations || {}))
        db.relocations[id]={...move,at:e.at};
      if (e.id === 'ORG-TREE') branches(db,e.at);
      if (e.id === 'ORG-BINDING') {
        // 只在旧配置的过渡时点处理历史冲突，不修改原始变更记录。
        for (const n of nodes(db))
          if (n.通讯录 && source(db, db.nodes[n.parent], '通讯录')) n.通讯录 = '';
      }
      for (const [tableName, k, patch] of e.patches) {
        if (tableName === 'special') continue;
        const t = db[tableName];
        if (!patch) delete t[k];
        else {
          t[k] = { ...t[k], ...patch, id: k };
          if (tableName === 'corp') t[k].name = displayCorpName(t[k].name, k);
        }
      }
      // 正式迁移已切换主体后，即使日后迁回同一分支，也不再使用早先绑定时的任职。
      if (e.type==='组织调整') for (const [person,prior] of Object.entries(db.retained)) {
        if (prior.mapped && prior.mapped!==corp(db,db.nodes[prior.node])) delete db.retained[person];
      }
    }
    return db;
  }
  // 仅调整 OA 层级时，通讯录沿原部门路径继承，直到明确迁移或移回原主体。
  const syncParent = n => n.syncParent || n.parent;
  function path(db, n, directory=false) {
    const arr = [],
      visited = new Set();
    while (n && !visited.has(n.id)) {
      arr.unshift(n);
      visited.add(n.id);
      n = db.nodes[directory ? syncParent(n) : n.parent];
    }
    return arr;
  }
  const label = (db, n) =>
    path(db, n)
      .map((x) => x.name)
      .join(' / ');
  const nodes = (db) => Object.values(db.nodes).sort((a, b) => (a.sort || 0) - (b.sort || 0));
  const within = (db, n, root) => path(db, n).some((p) => p.id === root);
  const storeOf = (db, n) => path(db,n).map((x) => linkedStore(x.id)).find(Boolean);
  const active = (r, day) => !!r && (!r.from || r.from <= day) && (!r.to || r.to >= day);
  const source = (db, n, k) =>
    path(db, n, k==='通讯录')
      .reverse()
      .find((x) => x[k]?.length);
  const corp = (db, n) => source(db, n, '通讯录')?.通讯录 || '';
  const cname = (db, k) => db.corp[k]?.name || '未配置';
  const shortName = (db,k) => db.corp[k]?.label || db.corp[k]?.name || '未绑定';
  const coName = (db, n, k) => cname(db, corp(db, n, k));
  // 部门映射跟随通讯录路径，遇到下级独立绑定就停止继承。
  function inBranch(db,n,root) {
    for (const x of path(db,n,true).reverse()) {
      if (x.id===root) return true;
      if (x.通讯录) break;
    }
    return false;
  }
  const hireSnapshot=day=>snapshot(!day || day===date()?now():day+'T00:00');
  function pushIssue(company) {
    if (!company?.enabled || !company.corpId) return '待推送，请检查部门绑定的钉钉主体。';
    if (!migrationRules(company).preentry) return '待推送，请补充智能人事待入职授权。';
    return '';
  }
  function hireRequest(db,node,v) {
    const co=corp(db,node), company=db.corp[co], error=pushIssue(company);
    return {id:id(),co,corpId:company?.corpId,钉钉主体:company?.name,部门:node.name,
      岗位:v.岗位,岗位职级:v.岗位职级 || v.岗位级别 || '不分级',入职时间:v.入职时间,error,sent:error?'':now()};
  }
  function binding(db, n) {
    const parent = source(db, db.nodes[syncParent(n)], '通讯录');
    const below = nodes(db).filter((x) => x.id !== n.id && x.通讯录 && path(db,x,true).some(a=>a.id===n.id));
    return { parent, below };
  }
  // 列表、档案和保存后的摘要共用当前这次入职的合同，旧档案沿用原来的文件和日期。
  function contracts(spell) {
    if (Array.isArray(spell._contracts)) return spell._contracts;
    return spell.劳动合同 ? [{
      合同甲方主体: '贝颜', 合同: spell.劳动合同, 合同签署时间: spell.合同开始日期,
      开始日期: spell.合同开始日期, 结束日期: spell.合同结束日期,
    }] : [];
  }
  const contractOverlaps = (s,c) => (!c.开始日期 || !s.to || c.开始日期 + 'T00:00' < s.to) &&
    (!c.结束日期 || c.结束日期 >= s.from.slice(0,10));
  // 对应日期在目标月不存在时取月末，例如 12 月 31 日至次年 2 月末。
  function contractLimit(day) {
    const [year,month,d]=day.split('-').map(Number);
    const last=new Date(year,month+2,0);
    last.setDate(Math.min(d,last.getDate()));
    return OA.ymd(last);
  }
  function contractState(c, day) {
    if (!c?.合同) return c ? '未上传' : '未签署';
    if (!c.合同签署时间 || c.合同签署时间 > day) return '未签署';
    if (c.开始日期 > day) return '待生效';
    if (!c.结束日期) return '已签署';
    if (c.结束日期 < day) return '已过期';
    if (c.结束日期 && c.结束日期<=contractLimit(day)) return '即将到期';
    return '已签署';
  }
  function contractOverview(spell, day = date()) {
    const list = contracts(spell);
    const end=c=>c.结束日期 || '9999-12-31';
    const signed=list.filter(c=>c.合同 && c.合同签署时间 && c.合同签署时间<=day)
      .sort((a,b)=>end(b).localeCompare(end(a)));
    const current=signed.find(c=>c.开始日期<=day) || signed.at(-1) || list[0];
    const state=!current && !spell._contracts && spell.合同开始日期 ? '未上传' : contractState(current,day);
    // 只跟进本次入职连续覆盖的最后一份已签合同。未签、未上传或中断的续约不能消除提醒。
    let last=current;
    for (const c of signed.reverse()) {
      if (c.开始日期>day && last?.结束日期 && end(c)>end(last) &&
          Date.parse(c.开始日期)<=Date.parse(last.结束日期)+86400000) last=c;
    }
    const due=['即将到期','已过期'].includes(state) && last.结束日期 && last.结束日期<=contractLimit(day);
    return {current,state,last,due:!!due};
  }
  function contractSummary(spell, day = date()) {
    const {current,state}=contractOverview(spell,day);
    return {
      劳动合同: current?.合同 || '', 合同开始日期: current?.开始日期 || '', 合同结束日期: current?.结束日期 || '',
      有效合同状态: state,
    };
  }
  const sampleExpiry={2:-21,3:5,6:18,7:38,8:-7,10:51,12:29,15:2,18:45,20:-1,22:12,26:0,27:24,50:9,51:56};
  function baseStaff(i) {
    const p = OA.staffBase(i);
    if (i < 12) p.社保方案 = '广州社保';
    p.劳动合同 = i % 4 === 1 ? '' : '劳动合同 ' + (1000 + i);
    p.合同开始日期 = sampleOffset(-320 - i);
    p.合同结束日期 = sampleOffset(sampleExpiry[i] ?? 410 - i);
    p.入职日期 = p.入职时间 = sampleOffset(-360 - i * 20);
    if (p.离职时间) p.离职时间 = sampleOffset(-i);
    if (p.转正时间) p.转正时间 = sampleOffset(-270 - i * 20);
    if (i === 6) Object.assign(p, { 部门: '华南运营部', 岗位: '区总', 状态: '在职', 转正时间: sampleOffset(-270) });
    if (i === 26) {
      p.钉钉ID = 'DT-B-1027';
      // 复聘时定薪，后续天河店迁移不再复制一套标准。
      p._salary = [{
        生效日期:'2024-03-01', 失效日期:'', 岗位:'美容师', 薪资类型:'自定义', 薪资合计:8500,
        基本工资:6000, 岗位薪资:1800, 社保补贴:500, 城市补贴:200, 加班费:0, 其他薪资:0,
        操作说明:'再次入职定薪', 操作人:'林知夏', 创建时间:'2024-03-01',
      }];
    }
    if (i === 49) p.钉钉ID = 'DT-B-1050';
    // 已核实的外企成员回执。授权时间独立于任职和出差审批，不能从打卡反推。
    if ([26,27,28,31,49].includes(i)) {
      const co=i===49?'A':'B', day=[26,49].includes(i)?0:-1;
      p._members=[{co,uid:'DT-'+co+'-'+p.ID,from:sampleOffset(day)+'T00:00',
        to:i===26?'':sampleOffset(day+1)+'T00:00',purpose:'出差打卡'}];
    }
    if (i === 26)
      p._past = [
        {
          入职时间: '2022-04-01',
          离职时间: '2023-09-01',
          _home: 'S011',
          岗位: '美容助理',
          部门: '番禺店',
          钉钉ID: 'DT-OLD-1027',
          状态: '离职',
          社保方案: '广州社保',
          劳动合同: '合同 2022-1027',
          合同开始日期: '2022-04-01',
          合同结束日期: '2023-08-31',
        },
      ];
    if (i >= people.length) {
      const shop = stores[i < 49 ? 0 : i <= 50 ? 1 : i === 55 ? 10 : i - 49];
      Object.assign(p, {
        姓名: names[i],
        名字: names[i],
        部门: shop.name,
        岗位: [27, 50].includes(i) ? '店长' : i % 2 ? '美容顾问' : '美容师',
        状态: '在职',
        离职时间: '',
        入职时间: '2024-03-01',
        入职日期: '2024-03-01',
        转正时间: '2024-06-01',
        性别: '女',
      });
    }
    p.岗位级别=p.岗位==='店长'?'M1':'P1';
    // P1039 在同一考勤日中午转入新主体，保留上午原主体的历史成员身份。
    if (i===38) p._posts=[
      {at:sampleOffset(-1)+'T12:30',node:'S018',job:p.岗位,grade:p.岗位级别},
      {at:p.入职时间+'T00:00',node:'S042',job:p.岗位,grade:p.岗位级别},
    ];
    return p;
  }
  function post(r, db) {
    const latest = (r._posts || []).find((p) => p.at <= db.at);
    // 老档案只保存了原部门名称。改名或新增同名分支后，原任职仍跟随原编号。
    const moved=db.relocations[r._id];
    if (moved && moved.hire===r.入职时间 && (!latest || latest.at<moved.at))
      return {node:moved.node,job:moved.job,grade:latest?.grade ?? r.岗位级别};
    const original = latest?.dept || r.部门, i = depts.indexOf(original);
    const legacy = i >= 0 ? 'd' + i : original === '华南运营部' ? 'OPS' : stores.find((s) => s.name === original)?.id;
    const node = latest?.node || r._home || legacy || initialId(original, db);
    return { node, job: latest?.job || r.岗位, grade:latest?.grade ?? r.岗位级别 };
  }
  function initialId(value, db, code = '') {
    const name = String(value || '').trim(), list = nodes(db).filter(n => n.enabled);
    // 名称只用来核对。重名必须有编码，不能按遍历顺序分配员工。
    const matches = list.filter(n => code
      ? n.code === code && (!name || name === n.name || name === n.name + '（' + n.code + '）')
      : name === n.name + '（' + n.code + '）' || name === n.name || name === n.code);
    return matches.length === 1 ? matches[0].id : undefined;
  }
  function present(r, db, includeAssignments=true) {
    const previous = r._past?.find((x) => x.入职时间 <= db.day && db.day < x.离职时间);
    if (previous) r = { ...r, _posts: [], ...previous };
    const { node, job, grade } = post(r, db),
      n = db.nodes[node];
    const employed = (!r.入职时间 || r.入职时间 <= db.day) && (r.离职时间 ? r.离职时间 > db.day : r.状态 !== '离职');
    // 解绑、重新绑定只调整部门同步。保留原任职，直至明确办理调动或再次入职。
    const prior=db.retained[r._id], mapped=corp(db,n);
    const keep=prior && prior.node===node && prior.hire===r.入职时间 && (prior.mapped || '')===mapped &&
      !r._posts?.some(p=>p.at<=db.at && (p.at>prior.at && p.node!==node ||
        p.at>=prior.at && mapped && p.targetCo===mapped));
    const assignment=includeAssignments && assignments.get(r._id)?.find(x=>x.node===node && x.hire===r.入职时间 &&
      x.start<=db.at && (!x.end || db.at<x.end));
    const correction=r._posts?.find(x=>x.at<=db.at);
    const corrected=correction?.correction && correction.node===node && correction.mapped===mapped;
    const workCo=assignment?.co || (corrected?correction.targetCo:keep?prior.co:mapped);
    const p = {
      ...r,
      _home: node,
      _workCo: workCo,
      岗位: job, 岗位级别:grade,
      部门: n?.name || r.部门,
      _node: node,
      _active: employed,
      OA编号: 'P' + (r.ID || r._id),
      组织路径: label(db, n),
      所属门店: storeOf(db,n)?.name || '',
      在岗主体: cname(db, workCo),
    };
    if (employed && r.状态 === '离职') p.状态 = '在职';
    if (!employed && r.入职时间 > db.day) p.状态 = '待入职';
    return p;
  }
  function staff(db = snapshot()) {
    return dataset('员工档案', OA.seed(names.length, baseStaff))
      .all()
      .map(r => {
        const p = present(r,db);
        return { ...p, 有效合同状态:contractSummary(p,db.day).有效合同状态 };
      });
  }
  // 登录账号以OA编号关联。旧版编辑过身份、没有关联凭证的独立账号保留原值，等待人工核实。
  function accountRows(team = staff()) {
    const patches = read('rows.账号管理',{});
    const base = team.filter((p) => !p._id.startsWith('n')).map((p) => {
      const i = Number(p._id)-1, old = patches[p._id];
      const independent = old && !('_staff' in old) && (old.姓名 || old.手机号 || old.手机 || old.所属部门);
      return { _id:p._id,_staff:independent ? '' : p.OA编号,ID:p.ID,
        所属角色:i < 22 ? OA.cycle(OA.choices.角色,i) : '员工',
        状态:i < 22 && i % 9 === 1 ? '禁用' : '启用',_admin:false };
    });
    // 旧档案可能只有集团离职日期。只补齐该类停用，不把钉钉成员移出当成离职。
    const departed=new Set(team.filter(p=>p.状态==='离职'&&!p._active).map(p=>p.OA编号));
    return dataset('账号管理',base).all().map(a=>departed.has(a._staff)&&a.状态==='启用'
      ? {...a,状态:'禁用',_left:true} : a);
  }
  // 只从组织的直属负责人反查负责组织。旧版协管、代理授权不作为负责人，也不扩展数据权限。
  const leader = (db, node) =>
    Object.values(db.manager).find((r) => r.node === node && r.role === '负责人' && active(r, db.day));
  // 操作时刻与组织版本的生效分钟分开保存，避免改变任职、考勤等模块的时间边界。
  function auditAction(actor = document.querySelector('#profile strong')?.textContent.trim()) {
    const d = new Date();
    const time = new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0,23);
    return { time, actor:actor || '未记录' };
  }
  // 保存操作当时的名称和路径，节点后续更名、转出时仍可从原上级追溯。
  function auditChange(node, before, after) {
    const a = before.nodes[node], b = after.nodes[node];
    const oldPath = path(before,a), newPath = path(after,b);
    const changes = [];
    const add = (field, from, to) => {
      if (from !== to) changes.push({ field, from:from || '—', to:to || '—' });
    };
    const parent = (db,n) => db.nodes[n?.parent];
    const from = parent(before,a), to = parent(after,b);
    if (from?.id !== to?.id) {
      const sameName = from && from.name === to?.name;
      add('上级组织',sameName ? label(before,from) : from?.name,sameName ? label(after,to) : to?.name);
    }
    const left = corp(before,a), right = corp(after,b);
    if (left !== right) add('钉钉主体',left && shortName(before,left),right && shortName(after,right));
    else if (left && !!a.通讯录 !== !!b.通讯录)
      add('绑定方式',a.通讯录 ? '本级绑定' : '继承上级',b.通讯录 ? '本级绑定' : '继承上级');
    add('组织名称',a?.name,b?.name);
    if (a && b && a.enabled !== b.enabled) add('状态',a.enabled ? '启用' : '禁用',b.enabled ? '启用' : '禁用');
    const oldId = leader(before,node)?.person, newId = leader(after,node)?.person;
    if (oldId !== newId) {
      const people = staff(after);
      const name = (id) => id && (people.find((p) => p._id === id)?.姓名 || id);
      const sameName = name(oldId) === name(newId);
      const title = (id) => sameName ? name(id) + '（' + id + '）' : name(id);
      add('负责人',title(oldId),title(newId));
    }
    if (a?.dingDept || b?.dingDept) {
      const dept = (n) => n?.通讯录 && OA.deptSync.departmentName(OA.deptSync.target(n));
      add('对应钉钉部门',dept(a),dept(b));
    }
    if (a || b?.sort) add('排序',a && String(a.sort || 0),b && String(b.sort || 0));
    add('备注',a?.memo || '',b?.memo || '');
    return {
      name:a?.name || b?.name, newName:b?.name, changes,
      scope:[...new Set([...oldPath,...newPath].map((n) => n.id))],
      oldPath:label(before,a), newPath:label(after,b),
    };
  }
  const responsibleNodes = (db, p) =>
    p._active ? nodes(db).filter((n) => n.enabled && leader(db, n.id)?.person === p._id) : [];
  function problem(message) {
    toast(message, true);
    return false;
  }
  // 本地原型的关联写入。后续表保存失败时恢复本次已写入的表，保留表单和失败提示。
  function saveLinked(changes, save) {
    const before = [];
    const undo = () => {
      for (const [k, previous] of before.reverse()) {
        if (!write(k, previous)) return problem('关联记录恢复失败，请核对入离职记录和档案');
      }
      return false;
    };
    for (const [name, key, patch] of changes) {
      const store = 'rows.' + name, previous = read(store, {});
      if (!dataset(name, []).change([key ? { _id:key } : null],patch)) return undo();
      before.push([store,previous]);
    }
    return save() === false ? undo() : true;
  }
  function validate(db) {
    const all = nodes(db),
      rows = staff(db);
    for (const n of all) {
      if (n.id !== 'G001' && !db.nodes[n.parent]) return '请先配置有效上级';
      if (path(db, n)[0]?.id !== 'G001') return '移动会形成组织循环，请重新选择上级';
      if (n.enabled && n.parent && !db.nodes[n.parent].enabled) return '请先处理下级组织或启用上级';
      if (linkedStore(n.id) && storeOf(db,db.nodes[n.parent])) return '该调整会使两份 PC 门店档案的人员范围重叠，请核对归属';
      if (!n.enabled) continue;
      if (n.通讯录 && !db.corp[n.通讯录]?.enabled) return n.name + ' 的钉钉主体不可用';
    }
    const assigned = new Set();
    for (const x of Object.values(db.manager)) {
      if (x.role !== '负责人' || !active(x, db.day)) continue;
      if (!db.nodes[x.node]?.enabled) return '停用组织不能设置负责人';
      if (assigned.has(x.node)) return db.nodes[x.node].name + ' 在该时点已有负责人，请核对生效时间';
      assigned.add(x.node);
    }
    for (const r of rows)
      if ((r._active || r.入职时间 > db.day) && r._node && !db.nodes[r._node]?.enabled)
        return '请先安置在岗及待入职人员';
    for (const t of trips())
      if (
        t.状态 !== '已撤销' &&
        t._legs?.some(
          (l) =>
            (l.day >= db.day || onDay(l, db.day)) &&
            ((db.nodes[l.node] && !db.nodes[l.node].enabled) || (db.corp[l.co] && !db.corp[l.co].enabled))
        )
      )
        return '请先处理未结束的出差行程';
  }
  function checkPlan(all, from, full = false) {
    const times = new Set([from, ...all.filter((e) => !e.cancelled && !archived(e) && e.at >= from).map((e) => e.at)]);
    for (const at of times) {
      const db = snapshot(at, all);
      if (!bindingSince || at >= bindingSince) {
        for (const n of nodes(db)) {
          if (n.syncParent && path(db,n,true)[0]?.id!=='G001') return '请选择有效的通讯录上级';
        }
      }
      const error = OA.deptSync?.checkBinding(db) || (full && validate(db));
      if (error) return error + '（' + db.day + '）';
    }
  }
  function commit(item, done) {
    const rows = read(key, []);
    if (item.cancel) {
      const existing = rows.find((r) => r.id === item.cancel);
      if (!existing || archived(existing) || existing.cancelled || existing.at <= now()) return problem('计划已发生变化，请刷新');
      existing.cancelled = now();
      existing.revoked = auditAction();
    } else {
      const at = item.at || now();
      if (at.slice(0, 10) < start) return problem('生效日期早于演示档案起点');
      if (item.patches.some(([kind]) => kind === 'special')) return problem('该设置已停用');
      const record = { ...item, id: 'ORG-' + id().slice(0, 8), bindingRule: 1, at, eventOrder:nextEventOrder(at), created: now() };
      if (item.node) {
        const before = snapshot(at,events(rows));
        const after = snapshot(at,events([...rows,record]));
        record.audit = { ...auditAction(item.ding ? item.ding.operator || '未提供' : undefined),
          ...auditChange(item.node,before,after) };
      }
      rows.push(record);
    }
    const error = checkPlan(events(rows), item.at || now(), true);
    if (error) return problem(error);
    if (!write(key, rows)) return false;
    const synced = item.ding || !OA.deptSync || OA.deptSync.sync();
    done?.();
    if (!synced) { toast('组织已保存，通讯录同步未完成，请稍后重试', true); return true; }
    toast(item.cancel ? '已撤销计划' : item.at > now() ? '已保存，等待生效' : '已保存');
    return true;
  }
  function select(name, entries, current = '', empty = '请选择', required = true) {
    return (
      '<div class="field"><span class="label' +
      (required ? ' required' : '') +
      '">' +
      esc(name) +
      '：</span><div class="control"><select aria-label="' +
      esc(name) +
      '" name="' +
      esc(name) +
      '" ' +
      (required ? 'required' : '') +
      '>' +
      (empty ? '<option value="">' + esc(empty) + '</option>' : '') +
      entries
        .map(
          ([k, v]) => '<option value="' + esc(k) + '" ' + (k === current ? 'selected' : '') + '>' + esc(v) + '</option>'
        )
        .join('') +
      '</select></div></div>'
    );
  }
  const orgOptions = (db, filter = () => true) =>
    nodes(db)
      .filter((n) => n.enabled && filter(n))
      .map((n) => [
        n.id,
        n.name +
          ' · ' +
          n.code +
          '  /  ' +
          path(db, n)
            .slice(0, -1)
            .map((x) => x.name)
            .join(' / '),
      ]);
  function departmentChoices(db = snapshot()) {
    const list = nodes(db).filter((n) => n.enabled);
    return new Map(
      list.map((n) => {
        const text = list.some((x) => x.id !== n.id && x.name === n.name) ? n.name + '（' + n.code + '）' : n.name;
        return [text, label(db, n) + ' · ' + n.code];
      })
    );
  }
  const corpOptions = (db, brief = false) => Object.values(db.corp).filter((x) => x.enabled)
    .map((x) => [x.id,brief ? shortName(db,x.id) : x.name]);
  const personOptions = (db) =>
    staff(db)
      .filter((p) => p._active)
      .map((p) => [p._id, p.姓名 + ' · ' + p.OA编号 + ' · ' + p.部门]);
  const options = (entries, name, selected = []) =>
    '<div class="picklist">' +
    entries
      .map(
        ([k, v]) =>
          '<label class="check"><input type="checkbox" name="' +
          name +
          '" value="' +
          esc(k) +
          '" ' +
          (selected.includes(k) ? 'checked' : '') +
          '>' +
          esc(v) +
          '</label>'
      )
      .join('') +
    '</div>';
  const checked = (f, name) => new FormData(f).getAll(name);
  const form = (html) => '<div class="form">' + html + '</div>';
  // 发生调动后固定该员工的样例日期，避免跨日重开原型把旧卡、审批和工资滚到新任职。
  function demoDays() {
    const saved = staffPatches();
    return (person, offset = 0) => {
      const anchor = saved[person]?._demoDay || anchors.get(String(person));
      if (!anchor) return sampleOffset(offset);
      const d = new Date(anchor + 'T00:00Z');
      d.setUTCDate(d.getUTCDate() + offset);
      return d.toISOString().slice(0, 10);
    };
  }
  // 假勤审批、门店来访和员工详情引用同一份行程。
  function tripSeeds() {
    const day = demoDays();
    const approvals = OA.seed(18, (i) => ({
      ...OA.person(i),
      _staff: String(i + 1),
      日期: day(i + 1, -i % 7),
      写入方式: '自动同步',
      来源: '钉钉',
      来源企业: 'H',
      审批单号: 'DD' + (90422 + i),
      类型: OA.cycle('请假 出差 外出 加班 补卡', i),
      子类型: i % 5 ? '' : '年假',
      开始时间: '09:00',
      结束时间: '12:00',
      审批完成时间: day(i + 1, -i),
      时长: '3小时',
      状态: '已通过',
    }));
    const trips = [
      ['27', 'S042', 'B'],
      ['50', 'S018', 'A'],
    ].map(([pid, node, co], i) => ({
      ...baseStaff(Number(pid) - 1),
      _id: 'trip' + i,
      _staff: pid,
      姓名: names[pid - 1],
      部门: i ? '越秀店' : '天河店',
      类型: '出差',
      日期: day(pid),
      开始时间: i ? '09:00' : '13:00',
      结束时间: '18:00',
      状态: '已通过',
      来源: '钉钉',
      来源企业: i ? 'B' : 'A',
      审批单号: 'CC20260' + (i + 1),
      审批完成时间: day(pid, -1),
      时长: i ? '9小时' : '5小时',
      写入方式: '钉钉同步',
      _legs: [
        { node, co, day: day(pid), from: i ? '09:00' : '13:00', to: '18:00', mode: '目的企业打卡', state: '已就绪' },
      ],
    }));
    return [...trips, ...(OA.worktime?.slips() || []), ...approvals];
  }
  const approvals = () =>
    dataset('假勤审批', tripSeeds())
      .all()
      .filter((t) => t.来源 === '钉钉' && t.写入方式 !== '本地录入');

  const trips = () => approvals().filter((r) => r.类型 === '出差' && r._legs);
  const onDay = (l, day) =>
    l.day === day || (l.from > l.to && l.to !== '00:00' && Date.parse(day) - Date.parse(l.day) === 86400000);
  function visits(db) {
    return trips()
      .filter((t) => t.状态 === '已通过')
      .flatMap((t) => t._legs.filter((l) => onDay(l, db.day)).map((l) => ({ ...l, person: t._staff, no: t.审批单号 })));
  }
  function recruitmentAreas() {
    const db = snapshot();
    return Object.values(read('rows.部门设置', {}))
      .filter((r) => r?.状态 === '启用')
      .flatMap((r) => r._nodes || [r._node])
      .filter((id) => db.nodes[id]?.enabled)
      .map((id) => db.nodes[id].name);
  }
  // 每次入职独立维护标准。新版本生效后旧版本结束，新版本到期不会恢复旧标准。
  function salaryVersions(spell, periods=[]) {
    const versions=(spell._salary || []).map((record,index)=>{
      const origin=periods.find(p=>p.id===record._period && p.spell===spell);
      const day=record.生效日期;
      const from=record._effectiveAt || (origin?.from.slice(0,10)===day ? origin.from : day+'T00:00');
      const expiry=Date.parse(record.失效日期);
      const until=!record.失效日期 ? '' : Number.isFinite(expiry) ?
        new Date(expiry+86400000).toISOString().slice(0,10)+'T00:00' : from;
      return {record,index,from,until};
    }).filter(x=>x.record.生效日期 && x.record.生效日期>=(spell.入职时间 || '') &&
      (!spell.离职时间 || x.record.生效日期<spell.离职时间))
      .sort((a,b)=>a.from.localeCompare(b.from) || b.index-a.index);
    return versions.map((x,i)=>({...x,to:[x.until,versions[i+1]?.from,spell.离职时间 && spell.离职时间+'T00:00']
      .filter(Boolean).sort()[0] || ''})).filter(x=>!x.to || x.from<x.to);
  }
  function unitNames(use) {
    return Object.values(snapshot().units)
      .filter((u) => u.enabled && active(u, date()) && u.uses.includes(use))
      .map((u) => u.name);
  }
  OA.org = {
    batches: () => batches, reloadBatches, orders, saveLinked, nextEventOrder,
    staffPatches,previewStaff,previewBatch,previewBinding,inBranch,hireSnapshot,pushIssue,hireRequest,
    recruitmentAreas,
    departmentChoices,

    unitNames,
    stores,
    names,
    baseStaff, salaryVersions,
    contracts, contractOverlaps, contractState, contractSummary, contractOverview, contractLimit,
    demoDays, sampleDay, sampleOffset,
    storeOf, linkedStore, shortName,

    capabilities,transferOptions,transferCaps,migrationRules,

    id,
    start,
    now,
    auditAction,
    auditChange,
    events,
    snapshot,
    path,
    syncParent,
    label,
    nodes,
    within,
    source,
    corp,
    cname,
    displayCorpName,
    findCorp,
    coName,
    active,
    staff,
    accountRows,
    present,
    initialId,
    binding,
    checkPlan,
    archived,
    leader,
    responsibleNodes,
    problem,
    commit,
    select,
    orgOptions,
    corpOptions,
    personOptions,
    options,
    checked,
    form,
    visits,
    trips,

    approvals,
  };
})();
