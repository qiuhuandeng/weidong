'use strict';
(() => {
  const {
    $,
    page,
    esc,
    button,
    fields,
    dialog,
    confirm,
    table,
    info,
    status,
    values,
    tabBar,
    register,
    fit,
    icon,
  } = OA;
  const O = OA.org;
  const {
    nodes,
    snapshot,
    path,
    label,
    within,
    staff,
    leader,
    commit,
    problem,
    select,
    orgOptions,
    personOptions,
    options,
    checked,
    form,
    cname,
    coName,
    corp,
    source,
    now,
  } = O;
  const corpOptions = (db) => O.corpOptions(db,true);
  const badge = OA.directoryBadge;
  const D = OA.deptSync;
  const chosenDept = (value) => value && value !== 'auto' ? value : '';
  function bindDepartment(f,db,n,change,previous='') {
    const company = f.elements.钉钉主体, area = $('[data-dept-choice]',f);
    if (!company || !area) return;
    const choices = new Map([[n.通讯录,D.target(n)]]);
    function render() {
      const co = company.value;
      area.innerHTML=previous && co && previous!==co ? locked('钉钉部门','','目标钉钉部门') :
        co ? select('对应钉钉部门',D.targets(db,co,n.id),choices.get(co) || 'auto','') : '';
      if (previous && co===previous && D.target(n)==='auto' && D.lookup(n.id))
        f.elements.对应钉钉部门.options[0].text='沿用 · '+D.lookup(n.id).name;
      if (f.elements.对应钉钉部门) f.elements.对应钉钉部门.onchange = () => {
        choices.set(co,f.elements.对应钉钉部门.value);
        change();
      };
      change();
    }
    company.onchange = render;
    render();
  }
  function bindingHint(f,db,n) {
    const co = f.elements.钉钉主体?.value;
    if (!co) return '未绑定主体，仅在 OA 保存。';
    const id = f.elements.对应钉钉部门.value;
    const restricted = D.targets(db,co,n.id).length < 5;
    const note = id === 'auto' ? '本级与同名钉钉部门同步，下级自动继承。' :
      '以所选部门为同步起点，保留两端各自的名称，仅同步下级。';
    return note + (restricted ? '已排除与其他绑定范围重叠的部门。' : '');
  }
  const btn = (title, action, key = '', cls = 'link', symbol = '') =>
    button(title, cls, 'data-org="' + action + '" data-key="' + esc(key) + '"', symbol);
  const titleFor = (items, id) => items.find((r) => r._id === id)?.姓名 || '—';
  const stamp = (at) => at?.replace('T', ' ') || '—';
  function bindingLabel(db, n) {
    if (n.通讯录) return '本级设置';
    const { parent, below } = O.binding(db, n);
    if (parent) return '继承自' + parent.name + '（只读）';
    return below.length ? '由下级分别设置（' + below.length + ' 个节点）' : '未绑定';
  }
  const showTable = (cols, rows, custom) =>
    table(
      cols,
      rows,
      (r, k, i) =>
        custom?.(r, k, i) ?? (k === '序号' ? i + 1 : k === '状态' ? status(r[k]) : esc(r[k] || r[k] === 0 ? r[k] : '—'))
    );
  function describeField({field,from,to}) {
    if (field === '组织名称') return '将组织名称改为「' + to + '」';
    if (field === '状态') return to + '组织';
    if (field === '备注') return (to === '—' ? '清空' : '修改') + '备注';
    if (field === '钉钉主体' && from === '—') return '绑定钉钉主体「' + to + '」';
    if (field === '钉钉主体' && to === '—') return '解除与钉钉主体「' + from + '」的绑定';
    if (from === '—') return '设置' + field + '为' + to;
    if (to === '—') return '移除' + field + '「' + from + '」';
    return field + '由' + from + '改为' + to;
  }
  function describeAction(event, trace) {
    const {changes,oldPath} = trace;
    const parent = changes.find((x) => x.field === '上级组织');
    if (!oldPath && parent) return '在' + parent.to + '下添加组织';
    if (!changes.length) return event.after && !event.patches.length ? event.type + '（' + event.after + '）' : event.type;
    if (changes.length > 2) return describeField(changes[0]) + '，同时修改' + changes.slice(1).map((x) => x.field).join('、');
    return changes.map(describeField).join('，');
  }
  // 业务时间线只用于还原组织。操作日志按每次动作发生的时间排列，不写回业务版本。
  function logs(until) {
    const list = O.events(), result = [], current = now();
    function append(e, trace, action, by, issue) {
      const time = by.time || '';
      if (until && time.slice(0,16) > until) return;
      const batch = OA.handovers.find(e.id);
      const store = !!batch || ['门店交割','组织调整'].includes(e.type);
      if (store) e = {...e,type:'组织调整',reason:e.reason?.replaceAll('竞拍','归属').replaceAll('交割','调整'),
        summary:e.summary?.竞拍编号 ? {涉及人数:e.summary.随店人数} : e.summary};
      const company = e.ding && (e.ding.company || e.reason?.split(' · ')[0] || '钉钉');
      const type = action || (e.ding ? '钉钉同步' : e.type);
      const source = e.origin || (e.ding ? '钉钉同步 · ' + company : store ? 'OA 组织架构' :
        action === '自动生效' ? '系统自动执行' : !e.patches.length ? '系统' : 'OA 组织架构');
      let text = describeAction(e,trace);
      if (e.ding) text = '从' + company + '同步，' + text;
      if (action === '提交调整') text = '提交组织调整，' + text;
      if (action === '预约变更') text = '预约 ' + stamp(e.at) + (store ? ' 调整，' : ' 生效，') + text;
      if (action === '撤销计划') text = '撤销原定 ' + stamp(e.at) + (store ? ' 的调整，' : ' 生效的计划，') + text;
      if (action === '暂停调整') text = '调整复核未通过，已暂停原定 ' + stamp(e.at) + ' 的调整';
      if (action === '自动生效') text = (store ? '组织调整' : '计划') + '自动生效，' + text;
      if (!action && store) text = '组织调整，' + text;
      result.push({e, trace, type, source, batch, issue, time,
        操作时间:stamp(time.slice(0,19)), 操作人:by.actor || (e.ding ? '未提供' : '未记录'),
        组织名称:trace.name || e.label, 操作内容:text});
    }
    for (const [index,e] of list.entries()) {
      if (O.archived(e) || !e.node || (e.patches.length && !e.patches.some(([k]) => k === 'nodes' || k === 'manager'))) continue;
      // 老数据逐笔按事件顺序还原。同一分钟多次编辑也只比较本次变动。
      const reconstruct = () => {
        const prior = list.slice(0,index);
        return O.auditChange(e.node,snapshot(e.at,prior),snapshot(e.at,[...prior,{...e,cancelled:false}]));
      };
      const trace = e.audit || reconstruct();
      const by = e.audit || {time:e.created,actor:e.actor || e.ding?.operator};
      const batch = OA.handovers.find(e.id);
      if (!batch && e.at > e.created) {
        append(e,trace,'预约变更',by);
        if (e.cancelled) append(e,trace,'撤销计划',e.revoked || { time:e.cancelled });
        else if (e.at <= current) append(e,reconstruct(),'自动生效',{time:e.at,actor:'系统'});
      } else {
        append(e,trace,batch?.scheduled ? '自动生效' : '',by);
      }
    }
    // 提交、预约与撤销随调整单保存，未生效的变更不写入组织时间线。
    for (const b of O.batches()) {
      let plan;
      for (const original of [...b.log].reverse()) {
        const r={...original,操作:original.操作.replace('交割','调整')};
        if (r.操作==='提交调整' && (b.held || !b.event)) {
          plan=r.orgAction;
          if (plan) append({...b.change,id:b.id,type:'组织调整'},plan,'提交调整',plan);
        }
        if (r.操作 === '预约调整') {
          plan = r.orgAction;
          if (!plan && b.scheduled) {
            const before = snapshot(b.at,list.filter((e) => e.id !== b.id));
            const after = structuredClone(before);
            if (!after.nodes[b.store]) continue;
            after.nodes[b.store].parent = b.target;
            plan = { ...O.auditChange(b.store,before,after), node:b.store, at:b.at, reason:b.why,
              bid:b.bid,count:b.members.length,time:r.时间.replace(' ','T') };
          }
        }
        if (!plan || !['预约调整','撤销调整','暂停调整'].includes(r.操作)) continue;
        const e = { id:b.id, node:plan.node, type:'组织调整', at:plan.at, reason:plan.reason, patches:[],
          summary:{涉及人数:plan.count} };
        if (r.操作 === '预约调整') append(e,plan,'预约变更',plan);
        else {
          append(e,plan,r.操作 === '撤销调整' ? '撤销计划' : '暂停调整',
            r.orgAction || {time:r.时间.replace(' ','T')},r.结果);
          plan = null;
        }
      }
    }
    const planKey = (r) => r.e.id + '/' + r.e.at;
    const appointments = new Map(result.filter((r) => r.type === '预约变更').map((r) => [planKey(r),r]));
    for (const r of result) {
      if (!['自动生效','撤销计划','暂停调整'].includes(r.type)) continue;
      const original = appointments.get(planKey(r));
      if (original) {
        r.booking = {预约人:original.操作人,预约时间:original.操作时间};
        original.outcome = {自动生效:'已生效',撤销计划:'已撤销',暂停调整:'已暂停'}[r.type];
      }
    }
    return result.reverse().sort((a,b) => b.time.localeCompare(a.time));
  }
  function historyDetail(row, cancel) {
    const {e,trace,type,batch} = row;
    const planned = ['提交调整','预约变更','撤销计划','暂停调整'].includes(type);
    const cancellable = cancel && !batch && type === '预约变更' && !e.cancelled && e.at > now();
    const base = {
      操作时间:row.操作时间, 操作人:row.操作人, 组织名称:row.组织名称, 操作类型:type,
      操作来源:row.source, [planned ? '计划生效时间' : '生效时间']:stamp(e.at),
    };
    if (e.reason && e.reason !== e.type && !e.ding) base[planned ? '计划原因' : '操作原因'] = e.reason;
    if (type === '预约变更') base.计划状态 = row.outcome || '待生效';
    if (row.issue) base.处理结果 = row.issue;
    const related = {
      ...row.booking, ...(batch ? {调整单号:e.id} : {}), ...e.summary,
      ...(e.ding ? {钉钉部门ID:e.ding.deptId} : {}),
    };
    const changes = trace.changes.map((c) => ({变更字段:c.field,变更前:c.from,变更后:c.to}));
    const paths = trace.oldPath && trace.oldPath !== trace.newPath
      ? {原组织路径:trace.oldPath,[planned ? '计划组织路径' : '新组织路径']:trace.newPath}
      : {组织路径:trace.newPath || trace.oldPath};
    dialog('操作日志详情','<h3>基本信息</h3>' + info(base) +
      '<h3>' + (planned ? '计划变更内容' : '变更内容') + '</h3>' +
      (changes.length ? '<div class="org-diff">' + showTable('变更字段 变更前 变更后',changes) + '</div>' :
        '<p>' + esc(row.操作内容) + '</p>') +
      (trace.newPath || trace.oldPath ? '<div class="org-log-paths">' + info(paths) + '</div>' : '') +
      (Object.keys(related).length ? '<h3>关联信息</h3>' + info(related) : '')+
      (batch?.log?.length?'<details class="org-audit-trail"><summary>调整操作记录（'+batch.log.length+'）</summary>'+
        showTable('时间 操作人 操作 结果',batch.log)+'</details>':''),null,{
        width:860,
        footer:batch ? btn('查看调整单','batch',e.id,'') : cancellable ? btn('撤销计划','cancel',e.id,'danger') : '',
        init(f,d) {
          if (batch) $('[data-org=batch]',f).onclick = () => OA.openModule('handovers',() => OA.handoverUI.detail(e.id));
          if (cancellable) $('[data-org=cancel]',f).onclick = () =>
            confirm('撤销计划','确认撤销“' + row.组织名称 + '”原定于 ' + stamp(e.at) + ' 生效的计划？',
              () => commit({cancel:e.id},() => { d.close(); cancel(); }),'确认撤销');
        },
      });
  }
  function corpEditor(old, done) {
    const db = snapshot();
    dialog(
      old ? '编辑钉钉主体' : '接入钉钉主体',
      form(
        fields('!企业名称 !CorpId !企业简称 !状态:~启用|停用', {
          企业名称: old?.name,
          CorpId: old?.corpId,
          企业简称: old?.label,
          状态: old?.enabled === false ? '停用' : '启用',
        }) + select('接入负责人', personOptions(db), old?.owner)
      ) +
        '<h3>演示授权范围</h3>' +
        options(
          O.capabilities.map((k) => [k, k]),
          '授权',
          old?.cap || O.capabilities
        ) +
        '<h3>跨主体办理能力</h3>' +
        options(O.transferOptions.map((k)=>[k,k]),'办理能力',O.transferCaps(old)) +
        '<p class="note">未授权的离职交接由原企业 HR 办理。未开放的待办明细或余额由管理员核实。</p>' +
        '<p class="note">使用虚构企业标识即可。授权和核验仅在本机演示。</p>',
      (v, f) => {
        if (Object.values(db.corp).some((c) => c.id !== old?.id && (c.corpId === v.CorpId || c.name === v.企业名称)))
          return problem('企业名称或 CorpId 重复，请复用已有记录');
        if (Object.values(db.corp).some((c) => c.id !== old?.id && O.shortName(db,c.id) === v.企业简称))
          return problem('企业简称已被使用，请换一个简称');
        const next = {
          name: v.企业名称,
          corpId: v.CorpId,
          label: v.企业简称,
          owner: v.接入负责人,
          enabled: v.状态 === '启用',
          cap: checked(f, '授权'),transferCaps:checked(f,'办理能力'),
        };
        const k = old?.id || O.id(),
          patches = [['corp', k, next]];
        if (old && !next.enabled && nodes(db).some((n) => n.enabled && corp(db, n) === k))
          return problem('请先调整使用该主体的组织');
        return commit(
          {
            type: old ? '编辑钉钉主体' : '接入钉钉主体',
            label: next.name,
            before: old?.cap.join('、'),
            after: v.状态 + ' · ' + next.cap.join('、'),
            patches,
          },
          done
        );
      },
      {
        ok: '保存',
        init(f) {
          if (old) f.elements.CorpId.readOnly = true;
        },
      }
    );
  }
  function corpRows() {
    const db = snapshot(),
      rows = staff(db);
    return Object.values(db.corp).map((r) => {
      const linked = nodes(db).filter((n) => n.enabled && corp(db, n) === r.id);
      const missing = O.capabilities.filter((k) => !r.cap.includes(k));
      return {
        ...r,
        _id: r.id,
        企业名称: r.name,
        企业简称: O.shortName(db,r.id),
        CorpId: r.corpId,
        负责人: titleFor(rows, r.owner),
        直接绑定组织: linked
          .filter((n) => n.通讯录 === r.id)
          .map((n) => n.name)
          .join('、'),
        覆盖门店: linked.filter((n) => O.linkedStore(n.id)).length,
        状态: !r.enabled ? '停用' : missing.length ? '待补权限' : '已接入',
        缺少权限: missing.join('、') || '无',
        linked,
        最近核验: r.checked || '—',
      };
    });
  }
  function corpDetail(r) {
    const db = snapshot();
    dialog(
      '钉钉主体详情',
      info(r, '企业名称 企业简称 CorpId 负责人 状态 缺少权限 最近核验') +
        '<h3>本地能力核验</h3>' +
        showTable(
          '能力 状态',
          O.capabilities.map((能力) => ({ 能力, 状态: r.cap.includes(能力) ? '已授权' : '待配置' })).concat(O.transferOptions.map((能力)=>({能力,状态:O.transferCaps(r).includes(能力)?'已授权':'人工核实'})))
        ) +
        '<h3>有效映射</h3>' +
        showTable(
          '组织名称 绑定方式 组织路径',
          r.linked.map((n) => ({
            组织名称: n.name,
            绑定方式: bindingLabel(db, n),
            组织路径: label(db, n),
          }))
        ),
      null,
      { width: 860 }
    );
  }
  register('钉钉主体管理', () => ({
    all: corpRows,
    filters: '关键词:text:企业名称、简称、CorpId、负责人 直接绑定组织 状态:已接入|待补权限|停用',
    alias: { 关键词: (r) => [r.name, r.corpId, r.负责人, r.label].join(' ') },
    tools: '接入钉钉主体',
    hint: '<span class="note">本地演示 · 不连接真实企业</span>',
    cell: (r,k) => k === '企业简称' ? badge(snapshot(),r.id) : undefined,
    cols: '序号 企业名称 企业简称 CorpId 负责人 直接绑定组织 覆盖门店 状态 最近核验',
    ops: (r) => '查看 编辑' + (r.enabled ? ' 关联组织 核验' : ''),
    actions: {
      接入钉钉主体: (_, c) => corpEditor(null, c.render),
      查看: corpDetail,
      编辑: (r, c) => corpEditor(r, c.render),
      核验: (r, c) => {
        if (
          commit(
            { type: '核验权限', label: r.name, after: r.状态, patches: [['corp', r.id, { checked: stamp(now()) }]] },
            c.render
          )
        )
          corpDetail(c.find(r.id));
      },
      关联组织: (r, c) => {
        const db = snapshot();
        const targets = orgOptions(db, (n) => n.通讯录 !== r.id && !O.binding(db, n).reason);
        if (!targets.length) return problem('暂无可关联的组织，上下级不能同时绑定主体');
        return dialog(
          '选择关联组织',
          form(select('目标组织', targets)),
          (v, f, d) => {
            mapping(
              v.目标组织,
              () => {
                d.close();
                c.render();
              },
              r.id
            );
            return false;
          },
          { ok: '下一步' }
        );
      },
    },
  }));
  // 预览与提交共用同一组变更，避免用户确认的内容与实际落地不一致。
  const revision = () => {
    const at = now();
    return JSON.stringify([OA.read('org.events',[]).map((e) => [e,e.at <= at]),
      O.batches().map((b)=>[b.id,b.version]), OA.read('rows.员工档案',{})]);
  };
  const { parentField,parentPicker,parentTitle,glyph,arrow,flatten,lineage,flip } = OA.orgTree;
  const { locked,sides } = OA.transferUI;
  function mapping(node,done,preset) {
    const db=snapshot(), n=db.nodes[node], reason=O.binding(db,n).reason;
    if (reason) return problem(reason);
    adjustNode(n,done,preset);
  }
  // 编辑只维护日常资料。组织名称、上级与钉钉映射统一在调整中变更。
  function editNode(n,add,done) {
    const db=snapshot(), revisionAtOpen=revision(), node=add ? 'D'+O.id().slice(0,6).toUpperCase() : n.id;
    const head=!add && leader(db,node);
    if (add && !n.enabled) return problem('请先启用上级组织');
    const content=(add ? parentField(db,n)+fields('!组织名称') : locked('组织名称',n.name)) +
      select('负责人',personOptions(db),head?.person,'暂不指定',false) +
      (add ? '<div data-assignment></div>' : '') +
      fields('排序:number 备注:area',{排序:add?0:n.sort || 0,备注:add?'':n.memo || ''});
    dialog(add?'添加组织':'编辑组织',form(content),(v)=>{
      if (revisionAtOpen!==revision()) return problem('组织或人员已有更新，请关闭后重新编辑');
      const at=now(), name=add?v.组织名称:n.name;
      const changes={sort:Number(v.排序 || 0),memo:v.备注};
      if (add) {
        if (nodes(db).some((x)=>x.enabled && x.parent===v.上级组织 && x.name===name))
          return problem('同一上级已有同名组织，请更换名称');
        if (!db.nodes[v.上级组织]?.enabled) return problem('所选上级组织不可用');
        Object.assign(changes,{name,parent:v.上级组织,code:node,enabled:true,created:at.slice(0,10),
          通讯录:v.钉钉主体 || '',dingDept:chosenDept(v.对应钉钉部门)});
      } else {
        if (changes.sort===(n.sort || 0)) delete changes.sort;
        if (changes.memo===(n.memo || '')) delete changes.memo;
      }
      const patches=[];
      if (Object.keys(changes).length) patches.push(['nodes',node,changes]);
      if (v.负责人!==undefined && (head?.person || '')!==v.负责人) {
        if (head) patches.push(['manager',head.id,null]);
        if (v.负责人) {
          if (!staff(db).some((p)=>p._id===v.负责人 && p._active)) return problem('该负责人已不在职，请重新选择');
          patches.push(['manager',O.id(),{node,person:v.负责人,role:'负责人',from:at.slice(0,10)}]);
        }
      }
      if (!patches.length) return problem('组织信息未变化');
      const type=add?'添加组织':Object.keys(changes).length?'编辑组织':'修改负责人';
      return commit({type,node,label:name,at,patches,reason:type},()=>done(node));
    },{ok:add?'确定':'保存',init(f){
      if (!add) {
        if (!n.enabled) f.elements.负责人.disabled=true;
        return;
      }
      const area=$('[data-assignment]',f);
      let own='';
      function renderCorp() {
        const inherited=corp(db,db.nodes[f.elements.上级组织.value]);
        if (inherited) {
          area.innerHTML=locked('钉钉主体',O.shortName(db,inherited),'继承主体',cname(db,inherited));
          return;
        }
        area.innerHTML=select('钉钉主体',corpOptions(db),own,'未绑定',false)+'<div data-dept-choice></div>';
        bindDepartment(f,db,{id:node},()=>{own=f.elements.钉钉主体.value;});
      }
      parentPicker(f,db,'',renderCorp);
      renderCorp();
    }});
  }
  function adjustNode(n,done,preset) {
    const db=snapshot(), opened=now();
    let custom=false, immediate=true;
    const node=n.id, parent=db.nodes[n.parent], editableParent=parent && !preset;
    const source=corp(db,n), dept=D.lookup(node);
    const existing=dept && dept.co===source ? dept.name+'（ID '+dept.deptId+'）' : source?'待同步':'未绑定';
    const before=locked('上级组织',parentTitle(db,parent),'原上级组织',label(db,parent)) +
      locked('组织名称',n.name,'原组织名称') +
      locked('钉钉主体',O.shortName(db,corp(db,n)),'原钉钉主体',coName(db,n)) +
      (source?locked('钉钉部门',existing,'原钉钉部门'):'');
    const after=(editableParent ? parentField(db,parent) : locked('上级组织',parentTitle(db,parent),'目标上级组织',label(db,parent)))+
      (preset ? locked('组织名称',n.name,'目标组织名称') : fields('!组织名称',{组织名称:n.name}))+
      '<div data-assignment></div>';
    let draft, own=preset || n.通讯录 || '';
    const selectedParent=(f)=>editableParent?f.elements.上级组织.value:n.parent;
    dialog(preset?'设置钉钉主体':'调整组织',sides(before,after)+
      '<p class="note" data-sync-hint hidden></p>'+
      '<div class="form double transfer-form">'+fields('!生效时间:datetime-local !变更原因',
        {生效时间:opened,变更原因:preset?'调整钉钉主体':'组织调整'})+'</div>'+
      '<div class="tools adjust-time">'+OA.button('现在','link','data-when="now"')+OA.button('次日零点','link','data-when="tomorrow"')+'</div>'+
      '<div data-impact aria-live="polite"></div>',(v,f)=>{
        if (!draft || !draft.immediate && draft.at!==v.生效时间 || draft.change.label!==(preset?n.name:v.组织名称) || draft.target!==selectedParent(f))
          return problem('请先核对调整内容');
        return OA.handoverUI.submit(draft,v,done,f);
      },{width:860,ok:'确认调整',init(f){
        const el=f.elements, assignment=$('[data-assignment]',f), hint=$('[data-sync-hint]',f);
        const at=()=>immediate ? now() : el.生效时间.value;
        const current=()=>snapshot(at() || now());
        const show=(change,error)=>{draft=OA.handoverUI.preview(f,change,error,()=>{
          refreshPicker?.(current());
          update();
        });};
        function update() {
          if (!custom) {
            const db=snapshot(), dest=el.钉钉主体?.value || corp(db,db.nodes[selectedParent(f)]);
            immediate=!source || !dest || dest===source;
            el.生效时间.value=immediate?now():OA.date(1)+'T00:00';
          }
          const time=at();
          if (!time || time<now()) return show(null,'请选择现在或未来的生效时间');
          const view=current(), old=view.nodes[node], parentId=selectedParent(f), up=view.nodes[parentId];
          const name=preset?n.name:el.组织名称.value.trim();
          const company=el.钉钉主体?.value || corp(view,up);
          if (el.目标钉钉部门) {
            const path=el.钉钉主体?'企业根部门':D.lookup(parentId)?.name || up?.name || '';
            const value=!company?'未绑定':company!==source?'新建 · '+path+' / '+name:
              name+(dept?.deptId?'（ID '+dept.deptId+'）':'');
            el.目标钉钉部门.value=value;
            el.目标钉钉部门.title=value;
          }
          if (!name) return show(null,'请填写组织名称');
          if (parent && !up?.enabled) return show(null,'请选择可用的上级组织');
          if (!old) return show(null,'该组织已不存在');
          if (up && within(view,up,node)) return show(null,'上级不能是当前组织或其下级');
          if (corp(view,up) && O.binding(view,old).below.length)
            return show(null,'下级已有直接绑定，请选择未绑定主体的上级');
          if (nodes(view).some((x)=>x.id!==node && x.enabled && x.parent===parentId && x.name===name))
            return show(null,'同一上级已有同名组织，请更换名称');
          const patch={name,parent:parentId,通讯录:el.钉钉主体?.value || '',dingDept:chosenDept(el.对应钉钉部门?.value)};
          for (const k in patch) if (patch[k]===(old[k] || '')) delete patch[k];
          if (!Object.keys(patch).length && !O.batches().some((b)=>b.store===node && b.event)) return show(null);
          show({type:'组织调整',node,label:name,at:time,origin:preset?'OA 钉钉主体管理':'OA 组织架构',
            reason:el.变更原因.value.trim(),patches:[['nodes',node,patch]]});
        }
        function renderCorp() {
          const view=current(), inherited=corp(view,view.nodes[selectedParent(f)]), below=O.binding(view,n).below;
          hint.hidden=true;
          if (inherited || below.length) {
            assignment.innerHTML=locked('钉钉主体',inherited?O.shortName(view,inherited):'下级分别绑定',
              '目标钉钉主体',inherited?cname(view,inherited):'下级分别绑定')+
              (source?locked('钉钉部门','','目标钉钉部门'):'');
            update();
          } else {
            assignment.innerHTML=select('钉钉主体',corpOptions(view),own,n.通讯录?'解除绑定':'未绑定',false) +
              '<div data-dept-choice></div>';
            bindDepartment(f,view,n,()=>{
              own=el.钉钉主体.value;
              hint.hidden=!own || !el.对应钉钉部门 || el.对应钉钉部门.value==='auto';
              if (!hint.hidden) hint.textContent=bindingHint(f,view,n);
              update();
            },source);
          }
        }
        const refreshPicker=parentPicker(f,db,node,renderCorp);
        if (!preset) el.组织名称.oninput=update;
        const when=()=>{custom=true;refreshPicker?.(current());renderCorp();};
        el.生效时间.onchange=()=>{immediate=false;when();};
        f.querySelectorAll('[data-when]').forEach((x)=>x.onclick=()=>{
          immediate=x.dataset.when==='now';
          el.生效时间.value=immediate?now():OA.date(1)+'T00:00';
          when();
        });
        renderCorp();
      }});
  }

  // 生效时重读当前组织与已打开的名单，历史快照保持原时点。
  let nextChange;
  function watchPlan(container) {
    clearTimeout(nextChange);
    const at = now();
    const next = O.events().find((e) => !e.cancelled && !O.archived(e) && e.at > at);
    if (next) nextChange = setTimeout(() => {
      if (container.isConnected) OA.transfers.refresh();
    }, Math.min(2147483647, Math.max(1000, Date.parse(next.at) - Date.now() + 100)));
  }
  window.addEventListener('storage', (e) => {
    if (e.key?.endsWith('org.events') && $('.org-list',page)) OA.transfers.refresh();
  });
  OA.handlers.集团组织架构 = () => {
    const initial = OA.params.get('node'), point = OA.params.get('at') || '';
    const expanded = new Set(['G001','ONLINE','BEAUTY','SOUTH','GZ1','HQ']);
    let q = {}, searchSet, db, rows, all, live;
    let asOf = point.length === 10 ? point + 'T23:59' : point.slice(0,16).replace(' ','T');
    const drawHere = () => draw();
    function refresh(key) {
      const current = snapshot();
      if (key && current.nodes[key]) {
        for (const n of path(current,current.nodes[key]).slice(0,-1)) {
          expanded.add(n.id);
          searchSet?.add(n.id);
        }
      }
      draw();
    }
    const managerOf = (x) => {
      const id = leader(db, x.id)?.person;
      return rows.find((p) => p._id === id && p._active);
    };
    const managerName = (x) => managerOf(x)?.姓名 || '—';
    const staffOf = (x, direct = false) =>
      rows.filter((r) => r._active && (direct ? r._node === x.id : within(db, db.nodes[r._node], x.id)));
    const countLink = (x, direct = false) =>
      btn(staffOf(x, direct).length + ' 人', direct ? 'directStaff' : 'allStaff', x.id);
    function openStaff(id, after) {
      const revision = JSON.stringify(OA.read('rows.员工档案', {}));
      OA.openModule('people', () =>
        OA.openProfile(id, '任职概览', () => {
          if (!live || revision === JSON.stringify(OA.read('rows.员工档案', {}))) return;
          drawHere();
          after?.();
        }, live ? '' : db.at)
      );
    }
    function showRoster(id, direct) {
      const title = label(db, db.nodes[id]);
      const scope = direct ? '直属在职人员' : '全部在职人员（含下级）';
      dialog(
        '在职人员明细',
        '<h3>' + esc(title) + '</h3><p class="note">' + scope + '　·　' + esc(live ? db.day : stamp(db.at)) +
          '</p><div class="tools"><input type="search" name="关键词" aria-label="搜索在职人员" size="36" ' +
          'placeholder="集团人员号、姓名、所属组织、岗位">' +
          button('搜索', 'primary', 'data-search', 'search') + button('重置', '', 'data-reset', 'reset') +
          '</div><div data-roster></div>',
        null,
        {
          width: 860,
          init(f) {
            const input = f.elements.关键词, result = $('[data-roster]', f);
            const size = 10;
            let keyword = '', index = 1;
            function render() {
              const people = staffOf(db.nodes[id], direct).filter((p) =>
                [p.集团人员号, p.姓名, p.组织路径, p.岗位].join(' ').toLowerCase().includes(keyword)
              );
              const total = Math.max(1, Math.ceil(people.length / size));
              index = Math.min(index, total);
              const subset = people.slice((index - 1) * size, index * size);
              result.innerHTML =
                showTable(
                  '集团人员号 姓名 所属组织 岗位 入职日期 操作',
                  subset.map((p) => ({
                    id: p._id, 集团人员号: p.集团人员号, 姓名: p.姓名, 所属组织: p.部门,
                    岗位: p.岗位, 入职日期: p.入职时间,
                  })),
                  (r, k) => k === '操作' ? btn('查看档案', 'staff', r.id) : undefined
                ) +
                '<div class="pager">共 ' + people.length + ' 人' +
                (total > 1
                  ? button('‹', '', 'data-step="-1" aria-label="上一页" ' + (index === 1 ? 'disabled' : '')) +
                    '<span>' + index + ' / ' + total + '</span>' +
                    button('›', '', 'data-step="1" aria-label="下一页" ' + (index === total ? 'disabled' : ''))
                  : '') + '</div>';
            }
            function search() {
              keyword = input.value.trim().toLowerCase();
              index = 1;
              render();
            }
            f.onsubmit = (e) => {
              e.preventDefault();
              search();
            };
            $('[data-search]', f).onclick = search;
            $('[data-reset]', f).onclick = () => {
              input.value = '';
              search();
            };
            input.onsearch = search;
            result.onclick = (e) => {
              const b = e.target.closest('button');
              if (!b) return;
              if (b.dataset.org === 'staff') return openStaff(b.dataset.key, render);
              if (b.dataset.step) {
                index += Number(b.dataset.step);
                render();
              }
            };
            if (live) OA.transfers.watch(result, render);
            render();
          },
        }
      );
    }
    function details(key, initialTab = '基本信息') {
      let tab = key ? initialTab : '操作日志', query = {}, draft = {}, descendants = false, index = 1;
      const size = 10;
      dialog(key ? '组织详情' : '操作日志','<div class="org-info"></div>',null,{ width:key ? 860 : 1120,init(f) {
        const body = $('.org-info',f);
        let entries = [], visible = [];
        function history() {
          entries = logs(live ? '' : db.at);
          const types = new Set(['添加组织','编辑组织','修改负责人','调整上级组织','调整钉钉主体','调整对应钉钉部门',
            '启用组织','禁用组织','组织调整','钉钉同步','预约变更','撤销计划','自动生效',...entries.map((r) => r.type)]);
          return '<div class="filters org-log-filters"><div class="conditions">' +
            fields('操作时间:range 组织名称:text:组织名称或编码 操作人:text:请输入操作人',draft,true) +
            select('操作类型',[...types].map((type) => [type,type]),draft.操作类型,'全部',false) +
            '</div><div class="tools"><button type="submit" class="btn primary">' + icon('search') + '搜索</button>' +
            btn('重置','reset-log','','','reset') +
            (key ? '<label class="check"><input type="checkbox" data-descendants' + (descendants ? ' checked' : '') +
              '>包含下级组织</label>' : '') + '</div></div><div class="org-log-results"></div>';
        }
        function results() {
          const matches = entries.filter((r) => {
            const day = r.time.slice(0,10);
            return (!key || r.e.node === key || descendants && r.trace.scope.includes(key)) &&
              (!query.操作时间 || day >= query.操作时间) && (!query.操作时间止 || day && day <= query.操作时间止) &&
              (!query.组织名称 || [r.组织名称,r.trace.newName,r.e.node].join(' ').toLowerCase().includes(query.组织名称.toLowerCase())) &&
              (!query.操作人 || r.操作人.toLowerCase().includes(query.操作人.toLowerCase())) &&
              (!query.操作类型 || r.type === query.操作类型);
          });
          const total = Math.max(1,Math.ceil(matches.length / size));
          index = Math.min(index,total);
          visible = matches.slice((index - 1) * size,index * size);
          $('.org-log-results',body).innerHTML =
            showTable('操作时间 操作人 组织名称 操作内容 操作',visible,(r,k,i) => {
              if (k === '组织名称') return '<span title="' + esc(r.trace.oldPath || r.trace.newPath) + '">' + esc(r[k]) + '</span>';
              if (k === '操作') return btn('详情','log',String(i));
            }) + '<div class="pager">共 ' + matches.length + ' 条' +
            (total > 1 ? button('‹','','data-step="-1" aria-label="上一页" ' + (index === 1 ? 'disabled' : '')) +
              '<span>' + index + ' / ' + total + '</span>' +
              button('›','','data-step="1" aria-label="下一页" ' + (index === total ? 'disabled' : '')) : '') + '</div>';
        }
        function render() {
          if ($('.org-log-filters',body)) draft = values(f);
          const n = db.nodes[key];
          body.innerHTML = n ? '<h3>' + esc(n.name) + '</h3><p class="note">' + esc(label(db,n)) + '</p>' +
            tabBar('基本信息 操作日志',tab,'section') : '';
          if (tab === '操作日志') {
            body.insertAdjacentHTML('beforeend',history());
            fit(f);
            results();
            return;
          }
          const base = {
            组织编码:n.code, 上级组织:db.nodes[n.parent]?.name || '—', 负责人:managerName(n),
            状态:n.enabled ? '启用' : '禁用', 直属在职人数:() => countLink(n,true),
            '在职人数（含下级）':() => countLink(n), 钉钉主体:coName(db,n), 主体来源:bindingLabel(db,n),
            排序:n.sort || 0, 生效日期:n.created, 备注:n.memo || '—',
          };
          if (!live && corp(db,n)) {
            const mapping=D.load().rows.find((x)=>x.node===n.id && x.co===corp(db,n) && !x.staged);
            if (mapping) base.钉钉部门=mapping.name+'（ID '+mapping.deptId+'）';
          }
          if (live && corp(db,n)) {
            const match = OA.deptSync.lookup(n.id);
            base.钉钉部门 = match ? match.name + '（' + match.deptId + '）' : '—';
            base.同步状态 = OA.deptSync.state(db,n);
          }
          body.insertAdjacentHTML('beforeend','<dl>' + Object.entries(base).map(([k,v]) => '<dt>' + k + '</dt><dd>' +
            (typeof v === 'function' ? v() : esc(v)) + '</dd>').join('') + '</dl>');
        }
        f.onsubmit = (e) => {
          e.preventDefault();
          if (tab !== '操作日志') return;
          const search = values(f);
          if (search.操作时间止 && search.操作时间 > search.操作时间止)
            return problem('操作时间的开始日期不能晚于结束日期');
          query = search;
          index = 1;
          results();
        };
        f.onchange = (e) => {
          if (!e.target.matches('[data-descendants]')) return;
          descendants = e.target.checked;
          index = 1;
          results();
        };
        f.onclick = (e) => {
          const b = e.target.closest('button');
          if (!b) return;
          const { section,org:a,key:k,step } = b.dataset;
          if (section) { tab = section; render(); }
          if (a === 'directStaff' || a === 'allStaff') showRoster(k,a === 'directStaff');
          if (a === 'reset-log') {
            for (const input of body.querySelectorAll('input[name],select[name]')) input.value = '';
            query = {};
            descendants = false;
            if (key) $('[data-descendants]',body).checked = false;
            index = 1;
            results();
          }
          if (step) { index += Number(step); results(); }
          if (a === 'log') historyDetail(visible[Number(k)],live ? () => { draw(); render(); } : null);
        };
        if (live) OA.transfers.watch(body,render);
        render();
      } });
    }

    const locked = (n) => !n.parent ? '集团根组织始终启用' : '';
    function switchState(n) {
      const reason = locked(n);
      if (reason) return problem(reason);
      const enable = !n.enabled, action = enable ? '启用' : '禁用';
      const children = all.filter((x) => x.enabled && x.parent === n.id);
      const count = staffOf(n,true).length;
      const previous = leader(db,n.id);
      const blockers = [];
      if (enable && !db.nodes[n.parent]?.enabled) blockers.push('请先启用上级组织“' + db.nodes[n.parent].name + '”');
      if (!enable && children.length) blockers.push('仍有 ' + children.length + ' 个启用中的直属下级，请先调整或禁用下级');
      if (!enable && count) blockers.push('仍有 ' + count + ' 名直属在职员工，请先安排人员调动');
      if (blockers.length) return dialog('暂不能' + action,'<p class="prompt">' + esc(n.name + '\n' + blockers.join('。\n')) +
        '。</p>',null,{modal:true,width:424});
      const changes = [['nodes',n.id,{enabled:enable}]];
      if (!enable && previous) changes.push(['manager',previous.id,null]);
      const rev = revision();
      confirm(action + '组织','确认' + action + '“' + n.name + '”？' +
        (!enable ? '禁用后无法添加下级或安排员工任职，历史记录保留。' + (previous ? '现有负责人将解除关联。' : '') : ''),
        () => {
          if (rev !== revision()) return problem('组织或人员已有更新，请刷新后核对');
          return commit({ type:action + '组织', label:n.name, node:n.id, patches:changes, reason:action + '组织',
            before:enable ? '禁用' : '启用', after:action },drawHere);
        },action);
    }
    function controls(filters) {
      return '<section class="panel"><form class="filters org-query"><div class="conditions">' +
        fields('组织名称:text:组织名称或编码 负责人:text:姓名或人员号',filters,true) +
        select('钉钉主体',[...corpOptions(db),['unbound','未绑定']],filters.钉钉主体,'全部',false) +
        select('状态',[['启用','启用'],['禁用','禁用']],filters.状态,'全部',false) +
        '</div><div class="tools"><button class="btn primary">' + icon('search') + '搜索</button>' +
        btn('重置','reset','','','reset') + '</div></form></section>';
    }
    function renderTable() {
      const matches = all.filter((x) => {
        const p = managerOf(x);
        return (!q.组织名称 || [x.name,x.code].join(' ').toLowerCase().includes(q.组织名称.toLowerCase())) &&
          (!q.负责人 || p && [p.姓名,p.集团人员号].join(' ').toLowerCase().includes(q.负责人.toLowerCase())) &&
          (!q.状态 || (x.enabled ? '启用' : '禁用') === q.状态) &&
          (!q.钉钉主体 || (corp(db,x) || 'unbound') === q.钉钉主体);
      });
      const hits = new Set(matches.map((n) => n.id));
      const flat = db.day < O.start ? [] : flatten(all,searchSet || expanded,lineage(db,matches));
      const counts = new Map();
      for (const p of rows) if (p._active)
        for (const x of path(db,db.nodes[p._node])) counts.set(x.id,(counts.get(x.id) || 0) + 1);
      const cols = ['组织名称','负责人','在职人数','钉钉主体','排序','状态',...(live ? ['操作'] : [])];
      return '<div class="grid org-grid"><table><thead><tr>' +
        cols.map((k) => '<th>' + k + '</th>').join('') + '</tr></thead><tbody>' +
        (flat.length ? flat.map((r) => {
          const n = r.n, key = esc(n.id), from = source(db,n,'通讯录');
          const mode = from ? from.id === n.id ? '本级设置' : '继承自' + from.name : '未绑定钉钉主体';
          const desc = locked(n);
          const state = live ? '<button type="button" role="switch" class="switch" data-org="state" data-key="' +
            key + '" aria-checked="' + n.enabled + '" aria-label="' + esc(n.name + '状态') + '" title="' +
            esc(desc || (n.enabled ? '点击禁用' : '点击启用')) + '"' + (desc ? ' aria-disabled="true"' : '') + '></button>' :
            status(n.enabled ? '启用' : '禁用');
          return '<tr data-row="' + key + '"' + (hits.has(n.id) ? '' : ' class="org-context"') + '><td>' +
            '<div class="org-line" style="--depth:' + r.depth + '">' + arrow(r,'fold') +
            '<button type="button" data-org="node" data-key="' + key + '" title="' + esc(label(db,n)) + '">' +
            glyph(n) + esc(n.name) + '</button></div></td><td>' + esc(managerName(n)) + '</td><td>' +
            btn((counts.get(n.id) || 0) + ' 人','allStaff',n.id) + '</td><td>' +
            badge(db,from?.通讯录,mode) + '</td><td>' + esc(n.sort || 0) +
            '</td><td>' + state + '</td>' + (live ? '<td><div class="row-actions">' +
              btn('添加','add',n.id) + btn('编辑','edit',n.id) + btn('调整','adjust',n.id) + '</div></td>' : '') + '</tr>';
        }).join('') : '<tr><td class="empty" colspan="' + cols.length + '">' +
          (db.day < O.start ? '无可核验的历史版本，演示档案从 ' + O.start + ' 起可查。' : '暂无符合条件的组织') +
          '</td></tr>') + '</tbody></table></div>';
    }
    function draw(reset = false) {
      const grid = $('.org-grid',page), y = reset ? 0 : grid?.scrollTop || 0, x = reset ? 0 : grid?.scrollLeft || 0;
      const scroll = page.scrollTop;
      const draft = !reset && grid ? values($('.org-query',page)) : q;
      live = !asOf;
      if (live) OA.deptSync.sync();
      db = snapshot(asOf || now());
      rows = staff(db);
      all = nodes(db);
      const mode = live ? '' : '<span class="note">' + (asOf > now() ? '计划预览' : '历史视图') +
        '　' + esc(stamp(asOf)) + '　只读</span>' + btn('回到当前','today');
      page.innerHTML = controls(draft) + '<section class="panel org-list"><div class="toolbar">' +
        btn('展开全部','open','','') + btn('收起全部','close','','') + mode +
        '<span class="push"></span>' + (live ? btn('组织同步','directory','','') : '') + btn('操作日志','history','','') +
        '</div>' + renderTable() + '</section>';
      fit(page);
      if (live) {
        const container = $('.org-list',page);
        OA.transfers.watch(container, drawHere);
        watchPlan(container);
      }
      const box = $('.org-grid',page);
      box.scrollTop = y;
      box.scrollLeft = x;
      page.scrollTop = reset ? 0 : scroll;
    }
    function search() {
      searchSet = Object.values(q).some(Boolean) ? new Set(nodes(snapshot(asOf || now())).map((n) => n.id)) : null;
      draw(true);
    }
    page.onsubmit = (e) => {
      e.preventDefault();
      q = values(e.target);
      search();
    };
    page.onclick = (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      const {org:a,key:k,fold} = b.dataset;
      if (fold) { flip(searchSet || expanded,fold); draw(); return; }
      if (!a) return;
      if (a === 'reset') { q = {}; search(); return; }
      if (a === 'today') { asOf = ''; search(); return; }
      if (live && a === 'directory') return OA.openDirectory(refresh);
      if (a === 'history') return details();
      if (a === 'allStaff') return showRoster(k,false);
      if (a === 'node') return details(k);
      if (a === 'open' || a === 'close') {
        const set = searchSet || expanded;
        set.clear();
        for (const x of all) if (a === 'open' || !x.parent) set.add(x.id);
        draw();
        return;
      }
      if (!live || !db.nodes[k]) return;
      if (a === 'state') return switchState(db.nodes[k]);
      if (a === 'adjust') return adjustNode(db.nodes[k],refresh);
      if (a === 'add' || a === 'edit') editNode(db.nodes[k],a === 'add',refresh);
    };
    draw(true);
    const openLogs = ['操作日志','变更记录'].includes(OA.params.get('tab'));
    if (initial && db.nodes[initial]) {
      for (const x of path(db,db.nodes[initial]).slice(0,-1)) expanded.add(x.id);
      draw();
      Array.from(page.querySelectorAll('[data-row]')).find((x) => x.dataset.row === initial)?.scrollIntoView({block:'nearest'});
      details(initial,openLogs ? '操作日志' : '基本信息');
    } else if (openLogs) details();
  };
})();
