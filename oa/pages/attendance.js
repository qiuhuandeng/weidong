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
  const P=OA.policy,O=OA.org;
  const parts=value=>String(value || '').split('、').filter(Boolean);
  const deptIds=(db,node)=>O.path(db,db.nodes[node]).map(n=>n.id);
  // 按标识筛选，展示简称。历史记录使用当时的部门路径，不按现有通讯录重新归属。
  function attendanceFilters(cfg){
    return {...cfg,alias:{部门:r=>r._deptIds.join('、'),钉钉主体:r=>r._companies?.join('、') || r.co,
      来源主体:r=>r._corp || r.来源企业,...cfg.alias},
      ready(c){
        const form=$('.filters',page),db=O.snapshot();
        const mount=(key,items,placeholder)=>OA.choicePicker(form.elements[key].closest('.control'),key,items,c.q[key],{placeholder});
        for(const key of ['钉钉主体','来源主体']) if(form?.elements[key]){
          mount(key,Object.values(db.corp).map(x=>({id:x.id,name:O.shortName(db,x.id),title:x.name})),'全部');
        }
        if(form?.elements.部门){
          const used=new Set(c.data.flatMap(r=>r._deptIds || []));
          mount('部门',O.nodes(db).filter(n=>n.enabled || used.has(n.id)).map(n=>({
            id:n.id,parent:n.parent,name:OA.orgTree.parentTitle(db,n),code:n.code,title:O.label(db,n)
          })),'全部（含下级）');
        }
        cfg.ready?.(c);
      }};
  }
  // 人数按同一天最终命中的规则或考勤组统计，避免重复计算覆盖范围重叠的员工。
  function applicable(rows,day){
    const db=O.snapshot(day===date()?O.now():day+'T23:59'), byId=new Map();
    const rules=rows.filter(r=>r.来源!=='钉钉考勤组').map(r=>({...r,_range:P.range(r,db)}));
    for(const p of O.staff(db)){
      if(!p._active) continue;
      const rule=P.best(rules,p,day,db);
      if(!rule) continue;
      if(!byId.has(rule._id)) byId.set(rule._id,[]);
      byId.get(rule._id).push({...p,钉钉主体:O.shortName(db,p._workCo)});
    }
    return byId;
  }
  function roster(rows,day){
    return {rows,open:()=>dialog('适用人员', '<p class="note">'+esc(day)+'　共 '+rows.length+' 人</p>'+
      table('OA编号 姓名 部门 钉钉主体 岗位',rows),null,{width:860})};
  }
  function countCell(r,k,c){
    if(k!=='适用人数') return P.cell(r,k);
    if(c.counted!==c.data){
      c.counted=c.data;
      c.members=applicable(c.data,date());
    }
    return action((c.members.get(r._id)?.length || 0)+' 人','link','适用人员');
  }
  const viewMembers=(r,c)=>roster(c.members.get(r._id) || [],date()).open();
  function mountRange(form,r,c){
    P.mountTyped(form,r,a=>{
      const day=a.start>date()?a.start:date();
      const draft={...r,_id:r?._id || 'draft',_range:a,状态:r?.状态 || '启用'};
      const rows=r?c.data.map(x=>x._id===r._id?draft:x):[draft,...c.data];
      return roster(applicable(rows,day).get(draft._id) || [],day);
    });
  }
  function ruleEdit(r,c){
    edit(r?'编辑考勤规则':'新增考勤规则','!规则名称 !迟到宽限分钟:number !早退宽限分钟:number',
      r || {迟到宽限分钟:0,早退宽限分钟:0},(v,f)=>{
        const data=P.patch(f,r,v);
        if (!data) return false;
        if ([v.迟到宽限分钟,v.早退宽限分钟].some(x=>!Number.isInteger(+x)||+x<0)) return O.problem('宽限分钟须为非负整数');
        return c.save(r,{...data,状态:r?.状态 || '启用'});
      },{width:860,init:f=>mountRange(f,r,c)});
  }
  handlers.考勤规则=()=>OA.views('考勤规则',{
    考勤规则:()=>({store:'考勤规则',tools:'新增',rows:P.attendanceDefaults(),
      cols:'规则名称 适用范围 适用人数 迟到宽限分钟 早退宽限分钟 有效期 状态',cell:countCell,switches:'状态',
      ops:'编辑 版本记录',actions:{新增:ruleEdit,编辑:ruleEdit,版本记录:P.history,适用人员:viewMembers}}),
    特殊设置:({tabs,tab,switchTab})=>{
      specials();
      page.insertAdjacentHTML('afterbegin','<div class="panel">'+OA.tabBar(tabs,tab)+'</div>');
      $$('[data-tab]',page).forEach(el=>el.onclick=()=>switchTab(el.dataset.tab));
    },
  });
  function specials() {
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
  const shifts = () => {
    const base=seed(3, (i) => ({
      班次名称: cycle('常规班 早班 晚班', i),
      工作时间范围: cycle('09:00-18:00 08:00-17:00 13:00-22:00', i),
      上班时间: cycle('09:00 08:00 13:00', i),
      下班时间: cycle('18:00 17:00 22:00', i),
      来源:'班次',
      休息开始: '12:00',
      休息结束: '13:00',
    }));
    const db=O.snapshot();
    const external=O.corpOptions(db,true).flatMap(([co,label])=>base.map((shift,i)=>({
      ...shift,来源:'钉钉班次',_id:co==='H'?String(i+4):'dd-'+co+'-'+i,
      co,钉钉主体:label,钉钉班次ID:'SHIFT-'+(i+1),_local:String(i+1)
    })));
    return [...base,...external];
  };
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
  register('班次', () => attendanceFilters({
    tabs: '班次 钉钉班次',
    filters:c=>c.tab==='钉钉班次'?'钉钉主体:@+主体':'',
    filter: (r, c) => r.来源 === c.tab,
    rows: shifts(),
    cols:c=>c.tab==='班次'?'序号 班次名称 工作时间范围':'序号 钉钉主体 钉钉班次ID 班次名称 工作时间范围 对应班次',
    cell:(r,k)=>k==='对应班次'?esc(regularShifts().find(x=>x._id===r._local)?.班次名称 || '未关联'):undefined,
    tools: (c) => (c.tab === '班次' ? '新增' : '一键同步'),
    ops: (r, c) => (c.tab === '班次' ? '修改' : '关联班次'),
    actions: { 新增:editShift, 修改:editShift,
      一键同步:(_,c)=>{c.render();toast('已刷新各主体班次示例，仅本地模拟');},
      关联班次:(r,c)=>{
        const local=regularShifts();
        choices.对应班次=local.map(x=>x.班次名称);
        edit('关联班次','钉钉主体:view 班次名称:view !对应班次:对应班次',
          {...r,对应班次:local.find(x=>x._id===r._local)?.班次名称},
          v=>c.save(r,{_local:local.find(x=>x.班次名称===v.对应班次)?._id}));
      },
    },
  }));
  const regularShifts = () =>
    dataset('班次', shifts())
      .all()
      .filter((r) => r.来源 === '班次');
  function refreshShifts() {
    choices.班次 = [...new Set([...regularShifts().map((x) => x.班次名称), '休息', '带薪休假'])];
  }
  const teamNames = split(choices.考勤组);
  const teams = () => [
    ...seed(6, (i) => ({
      考勤组名称: cycle(teamNames, i),
      考勤组时间: '09:00-18:00',
      班次时间: '常规班',
      _shift: '1',
      适用对象: i < 3 ? depts.filter((_, j) => j % 3 === i).join('、') : depts[i],
      状态: '启用',
      来源: i < 3 ? '考勤组' : '钉钉考勤组',
      ...(i >= 3 ? { co: ['H', 'A', 'B'][i - 3] } : {}),
    })),
    ...O.stores.map(store=>({_id:'store-'+store.id,考勤组名称:store.name+'考勤组',班次时间:'常规班',_shift:'1',
      _range:{...P.globalScope(),nodes:[store.id]},来源:'考勤组',状态:'启用'}))
  ];
  function editTeam(r,c){
    const rows=regularShifts();
    choices.班次时间=rows.map(x=>x.班次名称+' '+x.工作时间范围);
    edit(r?'修改考勤组':'新增考勤组','!考勤组名称 !班次时间',
      {...r,班次时间:choices.班次时间[rows.findIndex(x=>x._id===r?._shift)]},(v,f)=>{
        const shift=rows[choices.班次时间.indexOf(v.班次时间)];
        const patch=P.patch(f,r,{...v,_shift:shift._id,班次时间:shift.班次名称,考勤组时间:shift.工作时间范围,状态:r?.状态 || '启用',来源:'考勤组'});
        return patch && c.save(r,patch);
      },{width:860,init:f=>mountRange(f,r,c)});
  }
  function regularTeams(){
    const shifts=regularShifts(),db=O.snapshot();
    const mapped=OA.support.groupList(teams());
    return {
      store:'考勤组',rows:teams(),filter:r=>r.来源==='考勤组',
      filters:'考勤组名称 状态',cols:'考勤组名称 适用范围 适用人数 默认班次 钉钉考勤组 有效期 状态',
      tools:'新增',ops:'修改 排班 版本记录',switches:'状态',
      cell:(r,k,c)=>{
        if(k==='默认班次'){
          const shift=shifts.find(x=>x._id===r._shift);
          return esc(shift?shift.班次名称+' '+shift.工作时间范围:r.班次时间);
        }
        if(k==='钉钉考勤组') {
          const ids=P.range(r,db).nodes.filter(id=>O.linkedStore(id));
          return ids.map(id=>{
            const co=O.corp(db,db.nodes[id]);
            const group=mapped.filter(x=>x.co===co && x.storeId===id && x.用途==='常规考勤' && x.状态==='启用');
            return esc(O.shortName(db,co)+' · '+(group.length===1?group[0].考勤组名称:group.length?'待核对':'未关联'));
          }).join('<br>') || '—';
        }
        return countCell(r,k,c);
      },
      actions:{新增:editTeam,修改:editTeam,版本记录:P.history,适用人员:viewMembers,排班:r=>OA.navigate('排班',{id:r._id})},
    };
  }
  handlers.考勤组 = () => OA.views('考勤组', {
    OA考勤组: regularTeams,
    钉钉考勤组: () => attendanceFilters(OA.supportUI.groups(teams())),
  }, OA.params?.get('tab'));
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
  function groups(today=date()){
    const db=O.snapshot(today+'T23:59');
    const list=activeTeams().map(x=>P.effective(x,today)).filter(Boolean).map(t=>({
      ...t,_range:P.range(t,db),名称:t.考勤组名称,关联考勤组:t.考勤组名称,members:[],
    }));
    const directory=OA.directory(), staff=new Map(O.staff(db).map(p=>[p._id,p]));
    for(const entry of directory){
      const p=staff.get(entry.staff);
      if(!p?._active) continue;
      const team=P.best(list,p,today,db);
      if(team) team.members.push({...entry,dept:p.部门,job:p.岗位,co:p._workCo,
        钉钉主体:O.shortName(db,p._workCo),_deptIds:deptIds(db,p._node)});
    }
    choices.考勤组=list.map(t=>t.名称);
    return list;
  }
  function monthRows(m, group) {
    const asOf=m===month()?date():m+'-'+(m<month()?days(m).at(-1):'01');
    const all=groups(asOf).filter(g=>!group || group._id===g._id), shifts=regularShifts();
    // 个人排班按月份和人员分别保存。不能用 seed 覆盖复合标识。
    const initial = all.flatMap(g=>g.members)
      .map((employee, i) => {
        const p = { ...person(employee.index), ID: employee.id, 姓名: employee.name, 部门: employee.dept, 岗位: employee.job },
          g = all.find((x) => x.members.some((y) => y.id === employee.id)),
          t = g;
        const normal = shifts.find((x) => x._id === t?._shift)?.班次名称 || '常规班';
        const detail = Object.fromEntries(days(m).map((d) => [d, weekend(m, d) ? '休息' : normal]));
        return {
          ...p,
          ...detail,
          _id: m + '-' + employee.index,
          月份: m,
          日期: m,
          考勤组: t?.考勤组名称,钉钉主体:employee.钉钉主体,co:employee.co,_deptIds:employee._deptIds,
          _team:g?._id,
          应出勤: countDays(detail, m),
          _scheduled:false,
        };
      })
      .filter(x=>!!x._team);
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
  function groupList(){
    const go=(r,_,b)=>OA.navigate(b.dataset.act==='排班'?'排班':'排班详情',{id:r._id});
    return attendanceFilters({
      filters:'钉钉主体:@+主体 部门:@+部门 考勤组名称:text',
      cols:'考勤组名称 适用范围 班次时间 当前人数 当月未排班人数',cell:P.cell,
      all:()=>{
        const saved=read('rows.排班组',{}),db=O.snapshot();
        return groups().map(g=>{
          // 空组按配置归属查找，不能因尚未排入人员而从对应部门消失。
          const scope=g.members.length?g.members:[
            ...g._range.nodes.map(id=>({co:O.corp(db,db.nodes[id]),_deptIds:deptIds(db,id)})),
            ...(g._range.companies || []).map(co=>({co,_deptIds:[]})),
          ];
          return {...g,当前人数:g.members.length,_scopeRows:scope,
            _companies:[...new Set(scope.map(x=>x.co))],_deptIds:[...new Set(scope.flatMap(x=>x._deptIds))],
            当月未排班人数:g.members.filter(x=>!saved[month()+'-'+x.index]?._scheduled).length};
        });
      },
      // 组合查询的两项条件须同时满足，排班操作仍面向完整考勤组。
      filter:(g,c)=>!c.q.钉钉主体 || !c.q.部门 || g._scopeRows.some(x=>
        parts(c.q.钉钉主体).includes(x.co) && parts(c.q.部门).some(id=>x._deptIds.includes(id))),
      ops:'排班 排班明细',actions:{排班:go,排班明细:go},
    });
  }
  function scheduleList(group) {
    groups();
    refreshShifts();
    const cfg={
      filters: group?'排班时间:month 考勤组 部门:@部门 关键词':'排班时间:month 钉钉主体:@+主体 部门:@+部门 考勤组:@+考勤组 关键词',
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
          ? ['姓名', '月份', '考勤组', ...days(m), '应出勤']
          : ['姓名', '部门', '钉钉主体', '考勤组', '日期', '应出勤', ...days(m)];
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
    return group?cfg:attendanceFilters(cfg);
  }
  const backToGroups = () => OA.navigate('排班管理', { tab: '按考勤组排班' });
  handlers.排班管理 = () =>
    OA.views('排班管理', {
      排班列表: () => scheduleList(),
      按考勤组排班: groupList,
    }, OA.params?.get('tab')==='排班组'?'按考勤组排班':OA.params?.get('tab'));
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
        '</div><div class="toolbar">排班人数　' + rows.length +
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
  const R = OA.records;
  function originalPunch(r) {
    dialog('原始打卡记录',
      '<h3>打卡信息</h3>' + info(r,'姓名 OA编号 考勤日期 来源主体 部门 职位 上班打卡时间 下班打卡时间 打卡结果 无效原因 关联的审批单 日期') +
      (r.微动排班号 ? '<h3>微动排班</h3>' + info(r,'微动排班号 考勤组 应到门店 实际打卡门店 打卡距离 定位范围 钉钉排班ID') : '') +
      '<h3>班次与凭证</h3>' + info(r,'计划上班 计划下班 班段编号 上班打卡照片 下班打卡照片') +
      '<h3>来源信息</h3>' + info(r,'企业用户ID 明细ID 写入方式 同步时间 手机号'), null, { width:860 });
  }
  const keywords = (r) => [r.OA编号, r.姓名, r.手机号, r.部门, r.审批单号, r.关联的审批单, r.企业用户ID, r.调整单号, r.明细ID, r.任职编号, r.微动排班号, r.服务组织, r.应到门店, r.支援门店,
    ...(r._cards || []).flatMap(c=>[c.企业用户ID,c.明细ID,c.部门])].join(' ');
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
        const feed=OA.worktime.receipts();
        const keys = [...new Set(rows.map(r=>OA.worktime.pendingReceipt(r,feed)).filter(Boolean))];
        if (keys.length) {
          const pending=keys.includes('approved33')?'补卡审批通过后，仍需单独同步考勤回执。':'';
          confirm('核对同步范围', '所选范围有 ' + keys.length + ' 条新回执，确认同步并重新核对受影响的工时？'+pending, () => {
            if (!OA.worktime.receive(keys)) return false;
            toast('已更新 ' + keys.length + ' 条回执');
          });
          return true;
        }
        return c.update(rows, { 同步时间: OA.transfers.stamp(OA.org.now()) }, '已核对 ' + rows.length + ' 条记录，没有新回执');
      },
      { after: '<p class="note">仅更新所选范围内的本地记录，不连接钉钉。</p>' }
    );
  }
  const changes = (r) =>
    dialog('打卡变更记录', table('上班打卡时间 下班打卡时间 变更原因 操作人 操作时间', r._changes || []), null, {
      width: 860,
    });
  const related = (r) => {
    const ids = r._cards || [r];
    const match = (r._slips || R.approvals()).filter((a) =>
      ids.some(
        (x) => a._staff === x._staff && a.审批单号 === x.关联的审批单 && a.来源企业 === (x._approvalCorp || x._corp)
      )
    );
    if (match.length === 1) return R.approvalDetail(match[0]);
    if (match.length) return R.detail(r._review?r:R.daily().find(d=>d._cards.some(x=>x._id===r._id)));
    toast('未匹配到同一员工和来源企业的审批单', true);
  };
  const profileLink = (r,k) => k === 'OA编号' && r._staff && r[k] && r[k] !== '待匹配'
    ? action(r[k],'link','查看档案') : undefined;
  function attendanceProfile(r,c) {
    // 打卡来源可能是出差企业，任职仍按归集班段确定。
    const slots = r._slots || R.daily(R.raw().filter(x => x._staff === r._staff && x.考勤日期 === r.考勤日期))
      .flatMap(day => day._slots).filter(s => s.cards.some(card => card._id === r._id));
    const periods = new Set(slots.filter(s => !s.excluded).map(s => s.job?.id));
    const period = periods.size === 1 && [...periods][0] || 'all';
    OA.openModule('people',() => OA.openProfile(r._staff,'考勤',c.render,'',period));
  }
  const punchCfg = {
    store: '打卡',
    ready: (ctx) => OA.transfers.watch(OA.$('.listing', OA.page), ctx.render),
    search: '查看',
    alias: { 关键词: keywords },
    cell: (r, k) => k === '关联的审批单' && r[k] ? action(r[k], 'link', '关联审批') : profileLink(r,k),
  };
  register('原始打卡', () => attendanceFilters({
      ...punchCfg,
      all: R.raw,
      filters: '日期:quick 来源主体:@+主体 部门:@+部门 关键词:text:OA编号、姓名、审批单号或微动排班号',
      cols: '序号 OA编号 姓名 考勤日期 来源主体 部门 上班打卡时间 下班打卡时间 打卡结果 关联的审批单',
      tools: '导入原始打卡 同步考勤数据',
      ops: (r) => '归集明细 原始记录' + (r._changes?.length ? ' 打卡变更记录' : ''),
      actions: {
        查看档案: attendanceProfile,
        关联审批: related,
        同步考勤数据: syncAttendance,
        打卡变更记录: changes,
        原始记录: originalPunch,
        归集明细: (r) => R.detail(R.daily().find((d) => d._cards.some((x) => x._id === r._id))),
        导入原始打卡: (_, c) =>
          importRows('导入原始打卡', c, {
            cols: ['OA编号', '来源主体', '日期', '上班打卡时间', '下班打卡时间'],
            optionalCols: ['明细ID','考勤日期','班段编号','计划上班','计划下班','应到门店','企业用户ID','关联的审批单','审批主体'],
            before: '<p class="note">日期填实际打卡日，时间填 HH:mm。保留原五列时默认日班 09:00–18:00。多段班分行填写不同班段编号，跨夜卡的考勤日期填起班日，计划上下班成对填写。跨主体出差可填写关联的审批单和审批主体。企业用户 ID 按实际打卡时间核对。</p>',
            commit: (rows) => {
              const db = OA.org.snapshot(),
                staff = OA.org.staff(db),
                items = [];
              const jobs = new Map(staff.map((p) => [p._id,R.periods(p)]));
              const members = new Map(staff.map(p=>[p._id,R.memberships(p,jobs.get(p._id))]));
              for (const [i, r] of rows.entries()) {
                const person = staff.find((p) => p.OA编号 === r.OA编号),
                  co = OA.org.findCorp(db,r.来源主体),
                  approvalCo = r.审批主体 ? OA.org.findCorp(db,r.审批主体) : co;
                if (r.审批主体 && (!approvalCo || !r.关联的审批单))
                  return OA.org.problem('第 '+(i+1)+' 条记录请核对审批主体和审批单号');
                const times = [r.上班打卡时间, r.下班打卡时间].filter(Boolean);
                const validDate = (d) => /^\d{4}-\d{2}-\d{2}$/.test(d) && Number.isFinite(Date.parse(d)) && new Date(d).toISOString().slice(0,10) === d;
                const workday = r.考勤日期 || r.日期;
                const next = r.计划上班 > r.计划下班 && Date.parse(r.日期) - Date.parse(workday) === 86400000;
                if (
                  !person ||
                  !co ||
                  !validDate(r.日期) || !validDate(workday) || (r.日期 !== workday && !next) ||
                  !!r.计划上班 !== !!r.计划下班 || (r.计划上班 && r.计划上班 === r.计划下班) ||
                  !times.length ||
                  [...times,r.计划上班,r.计划下班].filter(Boolean).some((t) => !/^([01]\d|2[0-3]):[0-5]\d$/.test(t))
                )
                  return OA.org.problem('请核对第 ' + (i + 1) + ' 条记录的OA编号、主体和日期时间');
                const timesAt = [r.上班打卡时间 && R.punchTime(r),
                  r.下班打卡时间 && R.punchTime({...r,上班打卡时间:''})].filter(Boolean);
                const start = workday + 'T' + (r.计划上班 || '09:00');
                const ids = timesAt.map((t,i)=>R.identityAt(members.get(person._id),co.id,t,
                  r.下班打卡时间 && i===timesAt.length-1?start:''));
                if (new Set(ids).size>1)
                  return OA.org.problem('第 '+(i+1)+' 条记录跨越成员变更，请按实际来源拆分上下班卡');
                const member=ids[0];
                if (r.企业用户ID && member && member!==r.企业用户ID ||
                    (r.企业用户ID || member) && staff.some(p=>p._id!==person._id && timesAt.some(t=>
                      R.identityAt(members.get(p._id),co.id,t)===(r.企业用户ID || member))))
                  return OA.org.problem('第 ' + (i + 1) + ' 条记录的企业用户 ID 与该时点的人员归属冲突');
                const ref = R.attribution(jobs.get(person._id),{},start);
                items.push({ ...r, ...ref, _approvalCorp:r.关联的审批单?approvalCo.id:'', 企业用户ID:r.企业用户ID || member, _staff:person._id, _corp:co.id, 写入方式:'手动导入' });
              }
              return c.update(items, (r) => r, '已导入 ' + items.length + ' 条，按OA编号自动归集');
            },
          }),
      },
  }));
  function dayCell(r,k) {
    if (k==='部门') return esc(dayDepartments(r) || '—');
    if (k==='任职主体') return R.corpText(r.任职主体);
    if (k==='上班首卡' || k==='下班末卡') {
      const dir=k.slice(0,2), t=r[dir+'打卡时间'];
      return t ? esc(t)+' · '+R.corpText(r[dir+'来源']) : '<span class="muted">—</span>';
    }
    if (k==='考勤场景') return esc(r.考勤场景).split('、').join('、<wbr>');
    if (k==='核对原因' && !r.核对原因 && r._review.pendingReceipt==='make34') return '<span class="time-issue">撤销回执待同步</span>';
    if (k==='核对原因' && r.核对原因) return '<span class="time-issue">'+esc(r.核对原因)+'</span>';
    return profileLink(r,k);
  }
  const dayDepartments=r=>unique([...parts(r.部门),...r._slots.filter(s=>!s.excluded).flatMap(s=>[s.position?.部门,s.next?.部门])]);
  const dayJobs=r=>unique(r._slots.filter(s=>!s.excluded).flatMap(s=>[s.position?.岗位,s.next?.岗位])) || r.岗位;
  const W=OA.worktime;
  const dayGroups={'加班(小时)':W.overtimeTypes,'缺卡(次数)':'上班 下班','请假(小时)':W.leaveTypes};
  const dayColumns=[
    ...split('序号 姓名 考勤日期 班次 钉钉主体 入职时间 考勤组 岗位 部门 上班打卡时间 下班打卡时间 关联的审批单 变更上班打卡 变更下班打卡 出勤(天) 工作时长(分钟)'),
    ...W.overtimeTypes,...split('外出(小时) 迟到(分钟) 早退(分钟) 旷工(天) 上班 下班'),...W.leaveTypes,'出差(小时)',
    ...split('考勤场景 支援门店 归集方式 打卡结果 核对状态 核对原因 可计薪(分钟) 考勤规则'),
  ];
  const dayExport=['OA编号',...dayColumns.slice(1),...split('任职主体 任职编号 上班来源 下班来源 未核班段 调整单号 服务组织 微动排班号 加班(小时)')];
  const unique=items=>[...new Set(items.filter(Boolean))].join('、');
  // 先归集再筛选，包含支援、出差卡的来源，以及跨任职前后的主体。
  function attendanceScope(days){
    const slots=days.flatMap(d=>d._slots.filter(s=>!s.excluded));
    const companies=new Map(), departments=new Set();
    function add(co,name){
      if(co && !companies.has(co)) companies.set(co,name);
    }
    for(const s of slots){
      add(s.job?.co,s.job?.钉钉主体);
      add(s.next?.co,s.next?.钉钉主体);
      for(const card of s.cards){
        add(card._corp,card.来源主体);
        card._deptIds.forEach(id=>departments.add(id));
      }
      for(const [job,at] of [[s.position,W.label(s.start).replace(' ','T')],[s.next,s.next?.from]]){
        if(job?.node && !departments.has(job.node)) deptIds(O.snapshot(at),job.node).forEach(id=>departments.add(id));
      }
    }
    return {_companies:[...companies.keys()],钉钉主体:unique([...companies.values()]) || '待核对',_deptIds:[...departments]};
  }
  function companyTags(r){
    const db=O.snapshot();
    return r._companies.map(id=>'<span class="org-tag" data-brand="'+esc(id)+'" title="'+esc(O.cname(db,id))+'">'+
      esc(O.shortName(db,id))+'</span>').join('、') || esc(r.钉钉主体);
  }
  function summaryRow(r) {
    const slots=r._slots.filter(s=>!s.excluded);
    // 列表按每段有效首末卡计算经过时间，班间空档和重叠待核班段不累计。计薪沿用核定结果。
    const elapsed=slots.reduce((n,s)=>{
      if (s.invalid || !s.first || !s.last || (s.overlaps.length && s.reason)) return n;
      return n+Math.max(0,s.last.at-s.first.at);
    },0);
    const shifts=slots.map(s=>W.clock(s.start,r.日期)+' – '+W.clock(s.end,r.日期));
    const corrections=slots.flatMap(s=>[s.first,s.last].filter(p=>p?.slip).map(p=>({
      [p.kind+'打卡时间']:W.clock(p.at,r.日期),变更原因:'审批补卡 · '+p.slip.审批单号,
      操作人:'钉钉',操作时间:p.slip.审批完成时间,
    })));
    const changes=[...r._changes,...corrections].sort((a,b)=>String(b.操作时间).localeCompare(String(a.操作时间)));
    const changed=dir=>changes.find(x=>x[dir+'打卡时间'])?.[dir+'打卡时间'] || '';
    return {...r,...attendanceScope([r]),_changes:changes,部门:dayDepartments(r),班次:unique(shifts),
      入职时间:unique(slots.map(s=>s.job?.spell.入职时间)) || r.入职时间,
      岗位:dayJobs(r),
      考勤组:unique(slots.map(s=>unique(s.cards.map(x=>x.考勤组)) ||
        (s.position?.所属门店 && s.position.所属门店+'考勤组'))),
      变更上班打卡:changed('上班'),变更下班打卡:changed('下班'),
      '出勤(天)':Number(elapsed>0),'工作时长(分钟)':elapsed};
  }
  function summaryCell(r,k) {
    if (k==='姓名') return r._staff?action(r.姓名,'link','查看档案')+'<small>'+esc(r.OA编号)+'</small>':esc(r.姓名 || '待匹配');
    if (k==='考勤日期') return esc(r.日期)+'（周'+'日一二三四五六'[new Date(r.日期).getUTCDay()]+'）';
    if (k==='班次') return esc(r.班次).split('、').join('<br>');
    if (k==='钉钉主体') return companyTags(r);
    if (k==='上班打卡时间' || k==='下班打卡时间') {
      const source=r[k.slice(0,2)+'来源'];
      if (!r[k]) return '<span class="time-issue">'+(r.打卡结果==='待同步'?'待同步':'缺卡')+'</span>';
      return esc(r[k])+(source && (r._companies.length>1 || source!==r.任职主体)?'<small>'+R.corpText(source)+'</small>':'');
    }
    if (k==='关联的审批单' && r[k]) {
      const text=r._slips.map(a=>[a.子类型 || a.类型,a.状态==='已通过'?'':a.状态,a.日期,
        a.补卡时间 || [a.开始时间,a.结束时间].filter(Boolean).join('–'),a.审批单号].filter(Boolean).join(' ')).join('、') || r[k];
      return button(text,'link daily-approval','data-act="关联审批" title="'+esc(text)+'"');
    }
    if (k==='变更上班打卡' || k==='变更下班打卡') return r[k]?action(r[k],'link','打卡变更记录'):'';
    if (r[k]===0 && !['上班','下班','可计薪(分钟)','工作时长(分钟)','出勤(天)'].includes(k)) return '';
    return dayCell(r,k);
  }
  function updateDay(r,c) {
    const key=r._review.pendingReceipt;
    if (!key) { c.render();return toast('已重新核算该员工当日考勤，暂无新回执'); }
    confirm('更新考勤',r.姓名+' · '+r.考勤日期+'，'+W.changes[key]+'。确认按新回执重新核算当天考勤？',()=>{
      if (!W.receive(key,true)) return false;
      toast('当日考勤已更新（本地模拟）');
    });
  }
  function summaryReady(c) {
    punchCfg.ready(c);
    const grid=$('.listing .grid',page),table=$('table',grid);
    grid.classList.add('daily-grid');
    const fixed=Array.from(table.tHead.rows[0].cells).slice(0,5);
    const pin=()=>{
      let left=0;
      const room=grid.clientWidth-table.tHead.rows[0].lastElementChild.offsetWidth-185;
      fixed.forEach((th,i)=>{
        left+=th.offsetWidth;
        grid.style.setProperty('--day-left-'+i,left<=room?(left-th.offsetWidth)+'px':'auto');
      });
    };
    const obs=new ResizeObserver(()=>{
      if (!grid.isConnected) return obs.disconnect();
      pin();
    });
    fixed.forEach((th,i)=>{
      for (const tr of [table.tHead.rows[0],...table.tBodies[0].rows]) {
        tr.cells[i].classList.add('firstcol');
        tr.cells[i].style.left='var(--day-left-'+i+')';
      }
      obs.observe(th);
    });
    obs.observe(grid);
    pin();
  }
  register('每日考勤汇总', () => {
    const batch=OA.org.batches().find(b=>b.id===OA.params.get('migration') && b.event);
    const memberMonths=new Map(batch?.members.filter(m=>m.order?.stage==='已生效').map(m=>[m.person,m.order.at.slice(0,7)]));
    return attendanceFilters({
      ...punchCfg,
      // 任职主体和部门只筛选命中的员工日，首末卡、明细与导出始终保留全天。
      all:()=>R.daily().map(summaryRow).sort((a,b)=>b.日期.localeCompare(a.日期) || a.OA编号.localeCompare(b.OA编号)),
      defaults:batch?{关键词:batch.id}:{},
      alias:{关键词:r=>keywords(r)+(batch && r.考勤日期 && memberMonths.get(r._staff)===r.考勤日期.slice(0,7)?' '+batch.id:'')},
      columnKey:'每日考勤汇总.全天明细',
      filters:'日期:quick 钉钉主体:@+主体 部门:@+部门 岗位:@+岗位 关键词:text:姓名、OA编号、门店或单号 归集方式:单主体|跨主体 考勤场景:跨主体支援|同主体支援|微动排班|出差|多班段|跨夜班|调整日|跨任职|班段重叠|重复卡|缺卡|补卡|待同步|常规班 核对状态:待核对|已核对|自动核定',
      tools:'考勤清洗 导出 导出计薪明细',
      ready:summaryReady,
      minWidths:{序号:54,姓名:100,考勤日期:152,班次:139,钉钉主体:118,入职时间:116,考勤组:144,岗位:100,部门:116,
        上班打卡时间:88,下班打卡时间:88,关联的审批单:198,变更上班打卡:86,变更下班打卡:86,'工作时长(分钟)':90},
      hint: (c) => '<span class="note">'+(batch && c.q.关键词===batch.id?esc(batch.name)+' · '+[...new Set(memberMonths.values())].sort().join('、')+' · 迁移 '+memberMonths.size+' 人，缺少日记录 '+(memberMonths.size-new Set(c.filtered.map(r=>r._staff)).size)+' 人　':'')+'共 ' + c.filtered.length + ' 条日记录　待核对 ' +
        c.filtered.filter((r) => r.未核班段).length + ' 条　可计薪 ' +
        c.filtered.reduce((n,r) => n+r['可计薪(分钟)'],0) + ' 分钟</span>',
      cols:dayColumns, groups:dayGroups, cell:summaryCell,
      ops:'详情 打卡变更记录 更新',
      actions: {
        查看档案: attendanceProfile,
        关联审批: related,
        打卡变更记录:changes,
        详情: (r) => R.detail(r),
        更新:updateDay,
        导出: (_,c) => OA.download('每日考勤汇总',dayExport,c.filtered),
        导出计薪明细: (_,c) => {
          // 日汇总保留全天，分主体导出的计薪明细仍按起班任职分配。
          const companies=parts(c.q.钉钉主体);
          const rows = W.payroll(companies.length?c.filtered.map(r=>({...r,
            _slots:r._slots.filter(s=>companies.includes(s.job?.co))})):c.filtered);
          if (!rows.length) return toast('当前筛选范围内没有可计薪班段', true);
          OA.download('计薪班段明细', Object.keys(rows[0]), rows);
          toast('已导出 ' + rows.length + ' 个已核定班段，每个班段只计一次');
        },
        考勤清洗: (_, c) => {
          c.render();
          toast('已按OA编号归集 ' + c.filtered.length + ' 条日记录');
        },
      },
    });
  });
  // 按归集后的考勤日汇总。次数取有效班段或审批单，跨主体原始卡不再计次。
  function exceptionStats(days) {
    const slots=days.flatMap(d=>d._slots.filter(s=>!s.excluded));
    const leaves=new Map(), corrections=new Set();
    for (const day of days) {
      for (const a of day._activeSlips) {
        if (a.类型!=='请假' || a.子类型==='正常休息') continue;
        const minutes=W.approvalMinutes(a,day.日期);
        if (minutes) leaves.set(a.来源企业+'/'+a.审批单号,minutes);
      }
    }
    for (const s of slots) {
      for (const p of [s.first,s.last]) if (p?.slip) corrections.add(p.co+'/'+p.slip.审批单号);
    }
    const amount=(count,unit='次')=>({count,text:count+' '+unit});
    const duration=(count,minutes,unit='分钟')=>{
      const total=(unit==='小时' ? +(minutes/60).toFixed(2) : minutes)+' '+unit;
      return {count,total,text:count+' 次，共 '+total};
    };
    const delays=k=>duration(slots.filter(s=>s[k]>0).length,slots.reduce((n,s)=>n+s[k],0));
    return {
      迟到:delays('late'), 早退:delays('early'),
      缺卡:amount(slots.reduce((n,s)=>n+s.missingIn+s.missingOut,0)),
      旷工:amount(days.reduce((n,d)=>n+Number(d['旷工(天)'] || 0),0),'天'),
      请假:duration(leaves.size,[...leaves.values()].reduce((a,b)=>a+b,0),'小时'),
      补卡:amount(corrections.size),
    };
  }
  // 月报仅在本次演示中保留发送结果，不向原始打卡写入月度记录。
  const monthSends=new Map();
  const timestamp=()=>date()+' '+new Date().toTimeString().slice(0,8);
  function exceptionMonths() {
    const staff=new Map(O.staff().map(p=>[p._id,p]));
    const months=new Map();
    for (const d of R.daily()) {
      const key=(d._staff ? d.OA编号 : 'unknown-'+d._id)+'/'+d.月份;
      if (!months.has(key)) months.set(key,{all:[],days:[]});
      const group=months.get(key);
      group.all.push(d);
      const stats=exceptionStats([d]);
      if (d.打卡结果!=='正常' || Object.values(stats).some(v=>v.count)) group.days.push({...d,_stats:stats});
    }
    // 任一考勤日涉及的主体都能查到该月月报，异常次数、详情及发送仍只使用异常日。
    return [...months].filter(([,group])=>group.days.length).map(([id,{all,days}])=>{
      days.sort((a,b)=>a.日期.localeCompare(b.日期));
      const last=days.at(-1), person=staff.get(last._staff);
      const sends=monthSends.get(id) || [];
      const prior=days.flatMap(d=>(d._sends || (d.发送记录 && d.发送记录!=='未发送' ?
        [{发送时间:d.发送记录,发送人:people[0],发送方式:'手动发送'}] : [])).map(x=>({...x,范围:d.日期})));
      const stats=days.length===1 ? last._stats : exceptionStats(days);
      return {
        _id:id, _staff:last._staff, _days:days, _stats:stats,...attendanceScope(all),
        OA编号:last.OA编号, 姓名:last.姓名, 考勤月份:last.月份, 异常天数:days.length,
        待核对天数:days.filter(d=>d.未核班段).length,
        手机号:String(person?.手机号 || last.手机号 || '—').replace(/^(\d{3})\d{4}(\d{4})$/,'$1****$2'),
        在职状态:person?.状态 || '待匹配', 入职时间:person?.入职时间, 离职时间:person?.离职时间,
        部门:unique(all.flatMap(d=>parts(dayDepartments(d)))), 岗位:unique(all.flatMap(d=>parts(dayJobs(d)))),
        薪酬方案:unique(days.map(d=>d.薪酬方案)), 考勤组:unique(days.flatMap(d=>d.考勤组.split('、'))),
        月报发送时间:sends[0]?.发送时间 || '未发送',
        _sends:[...sends,...prior.sort((a,b)=>b.发送时间.localeCompare(a.发送时间))],
      };
    }).sort((a,b)=>b.考勤月份.localeCompare(a.考勤月份));
  }
  function send(row,c,after) {
    const reports=row ? [row] : c.selected;
    if (!reports.length) return toast('请勾选月度异常考勤记录',true);
    const subject=reports.length===1 ? reports[0].姓名+'（'+reports[0].考勤月份+'）' : reports.length+' 份月报';
    confirm('发送异常考勤',subject+'，按每人每月一份生成本地发送记录，不发送真实通知。',()=>{
      const time=timestamp();
      for (const r of reports) {
        const record={发送时间:time,发送人:people[0],发送方式:'手动发送',范围:r.考勤月份};
        monthSends.set(r._id,[record,...(monthSends.get(r._id) || [])]);
      }
      c.checked.clear();
      c.render();
      if (typeof after==='function') after();
      toast('已生成 '+reports.length+' 份月报发送记录');
    });
  }
  function exceptionDetail(row,c) {
    return R.exceptionDetail(row,()=>c.find(row._id),(report,refresh)=>send(report,c,refresh));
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
      异常考勤统计: () => attendanceFilters({
        filters: '考勤月份:month 钉钉主体:@+主体 部门:@+部门 岗位:@+岗位 薪酬方案 关键字',
        search: '查看',
        all: exceptionMonths,
        ready: punchCfg.ready,
        tools: '批量发送',
        multi: true,
        alias:{关键字:r=>r._days.map(keywords).join(' ')},
        cols: 'OA编号 姓名 考勤月份 异常天数 待核对天数 迟到 早退 缺卡 旷工 请假 补卡 月报发送时间 部门 钉钉主体 岗位 考勤组 薪酬方案',
        minWidths:{迟到:139,早退:139,请假:150,月报发送时间:160},
        cell: (r,k)=>k==='钉钉主体'?companyTags(r):r._stats[k] ? '<span class="'+(r._stats[k].count?'time-issue':'muted')+'">'+esc(r._stats[k].text)+'</span>' : profileLink(r,k),
        ops: '详情 发送',
        actions: {
          查看档案: (r,c)=>OA.openModule('people',()=>OA.openProfile(r._staff,'考勤',c.render,'','all')),
          详情: exceptionDetail, 发送: send, 批量发送: send,
        },
      }),
      自动发送设置: autoRule,
    });
  register('假勤审批', () => {
    choices.假勤类型=['请假','出差','外出','加班','补卡'];
    choices.假勤审批状态=['已通过','审批中','已撤销','已拒绝'];
    return attendanceFilters({
      all: () => {
        const days = R.daily(), index = OA.worktime.approvalDayIndex(days);
        return R.approvals().map(a => {
          const db=O.snapshot(a.日期+'T'+(a.开始时间 || a.补卡时间 || '00:00'));
          const node=O.initialId(a.部门,db);
          return {...a,_deptIds:deptIds(db,node),_day:days[index.get(a._id)]};
        });
      },
      ready: punchCfg.ready,
      filters:
        '假勤时间:range 来源主体:@+主体 部门:@+部门 类型:@+假勤类型 状态:@+假勤审批状态 关键词:text:OA编号、姓名、审批单号',
      alias: { 关键词: keywords },
      search: '查看',
      tools: '刷新 导出',
      hint: '<span class="note">来自钉钉 OA 审批 · 本地只读演示</span>',
      cols: '序号 OA编号 姓名 来源主体 审批单号 类型 状态 日期 补卡方向 补卡时间 开始时间 结束时间 时长 目的地 部门 岗位 审批完成时间',
      cell: (r, k) => k === '审批单号' ? action(r[k], 'link', '详情') : profileLink(r,k),
      ops: (r) => r._day ? '详情 查看考勤' : '详情',
      actions: {
        详情: R.approvalDetail,
        查看考勤: (r) => R.detail(r._day),
        查看档案: (r,c) => {
          const person = OA.org.staff().find(x => x._id === r._staff);
          const period = person && R.owner(R.periods(person),r,r.日期 + (r.开始时间 ? 'T' + r.开始时间 : ''));
          OA.openModule('people',() => OA.openProfile(r._staff,'假勤审批',c.render,'',period?.id || 'all'));
        },
      },
    });
  });
})();
