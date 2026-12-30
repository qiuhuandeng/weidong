'use strict';
(() => {
  const {
    $,
    toast,
    split,
    people,
    choices,
    date,
    fields,
    values,
    table,
    dialog,
    edit,
    confirm,
    register,
    dataset,
    importRows,
  } = OA;
  const P=OA.policy, O=OA.org;
  const {scopeRoster,salaryFilters,companyCell}=OA.salaryUI;
  choices.假期状态=['启用','停用'];
  const defaults=()=>split(choices.假期类型).map((假期类型,i)=>({
    _id:String(i+1),假期类型,余额规则:i<4?'手动发放':'不限额',是否限额:i<4?'限额':'不限额',
    状态:i===8?'停用':'启用',时长单位:i===2?'半天':'天',最小请假单位:i===2?'半天':'天',适用范围:'全部',
  }));
  function vacation(r, c) {
    const spec = [
      '#基本信息',
      '!假期类型:text',
      '#请假时长核算规则',
      '!最小请假单位:天|半天|小时',
      '!请假时长核算:按照自然日统计请假时长|按照工作日统计请假时长',
      '是否限额:~限额|不限额',
      '是否抢休:~参与抢休|不参与抢休',
      '#发放规则',
      '余额发放方式:~手动发放|自动发放',
      '有效期:~发放日起|永久有效',
      '失效月数:number',
      '#使用规则',
      '提交申请时间限制:~不限制|最晚在休假开始时间前|最晚在休假结束时间前',
      '提前天数:number',
    ];
    edit(
      r ? '编辑假期' : '新建假期',
      spec,
      { 最小请假单位: '天', 请假时长核算: '按照自然日统计请假时长', 是否抢休: '不参与抢休', 有效期: '永久有效', ...r },
      (v,f) => {
        const patch=P.patch(f,r,v);
        return patch && c.save(r, {
          ...patch,
          状态: r?.状态 || '启用',
          时长单位: v.最小请假单位,
          余额规则: v.是否限额 === '不限额' ? '不限额' : v.余额发放方式,
        });
      },
      {
        width: 860,
        init(f) {
          P.mountTyped(f,r,a=>scopeRoster(r,null,a));
          $('input[value="自动发放"]', f).disabled = true;
          const show = () => {
            const v = values(f);
            for (const [k, hide] of Object.entries({
              余额发放方式: v.是否限额 === '不限额',
              有效期: v.是否限额 === '不限额',
              失效月数: v.是否限额 === '不限额' || v.有效期 === '永久有效',
              提前天数: v.提交申请时间限制 === '不限制',
            }))
              $('[name="' + k + '"]', f).closest('.field').hidden = hide;
          };
          show();
          f.onchange = show;
        },
      }
    );
  }
  const toggleLeave = (r, c, b) =>
    confirm(b.dataset.act + '假期', '确定' + b.dataset.act + '“' + r.假期类型 + '”吗？', () =>
      c.save(r, { 状态: b.dataset.act })
    );
  register('假期类型', () => ({
    filters:'假期类型:text:请输入假期名称 状态:@+假期状态',
    tools: '新增',
    cols: '序号 假期类型 余额规则 状态 时长单位 适用范围 适用人数 有效期',
    cell:(r,k)=>k==='适用人数'?OA.action(scopeRoster(r).rows.length+' 人','link','适用人员'):P.cell(r,k),
    ops: (r) => '编辑 记录 ' + (r.状态 === '启用' ? '停用' : '启用') + ' 删除',
    rows:defaults(),
    actions: { 适用人员:r=>scopeRoster(r).open(),记录:P.history,新增:vacation,编辑:vacation,停用:toggleLeave,启用:toggleLeave },
  }));
  // 余额跟随员工和假期 ID。名称仅作展示，单位不同的余额不直接换算。
  const unit=t=>t.时长单位 || t.最小请假单位;
  const slot=t=>t._id+':'+unit(t);
  const label=t=>t.假期类型+'('+unit(t)+')';
  function columns(rules){
    const used=new Set();
    return rules.filter(t=>t.是否限额==='限额').map(t=>{
      let name=label(t), i=1;
      while(used.has(name)) name=label(t)+'（'+(++i)+'）';
      used.add(name);
      return {key:slot(t),name};
    });
  }
  function balanceRows(db,rules,legacy){
    return O.staff(db).map(p=>{
      const i=Number(p._id)-1, id=Number.isInteger(i)?p._id:'staff-'+p._id;
      const applicable=rules.filter(t=>p._active && P.score(P.range(t,db),p,db)>=0);
      return {_id:id,姓名:p.姓名,OA编号:p.OA编号,手机号:p.手机号,部门:p.部门,_paths:p.组织路径,
        钉钉主体:p.在岗主体,岗位:p.岗位,入职日期:p.入职时间,离职日期:p.离职时间?.slice(0,10),状态:p.状态,
        适用假期:[...new Set(applicable.map(t=>t.假期类型))].join('、') || '—',_eligible:applicable.map(slot),
        ...Object.fromEntries(legacy.map((t,j)=>[t.name,Number.isInteger(i)?(i+j)%8:0]))};
    });
  }
  function balanceView(r,types,legacy){
    const amounts={...r._balances}, row={...r};
    // 原型早期按表头保存的四项余额，仍从原员工记录读取。
    for(const t of legacy) amounts[t.key]??={name:t.name,value:r[t.name]};
    for(const t of types) row[t.name]=amounts[t.key]?.value ?? 0;
    row._balances=amounts;
    return row;
  }
  function changes(r,edits,reason){
    const amounts={...r._balances}, records=[];
    for(const [t,value] of edits){
      amounts[t.key]={name:t.name,value};
      records.push({假期类型:t.name,原余额:r[t.name],新余额:value,修改原因:reason,操作人:people[0],操作时间:date()});
    }
    return {_balances:amounts,_log:[...records,...(r._log || [])]};
  }
  function adjust(r,c,types){
    edit('修改假期余额',
      ['姓名:view','部门:view',...types.map((_,i)=>'!余额'+i+':number'),'!修改原因:area'],
      {姓名:r.姓名,部门:r.部门},
      v=>{
        const edits=types.map(t=>[t,Number(v[t.name])]).filter(([t,value])=>value!==Number(r[t.name]));
        return c.save(r,changes(r,edits,v.修改原因));
      },{width:860,init(f){
        types.forEach((t,i)=>{
          const el=f.elements['余额'+i];
          el.name=t.name;
          el.value=r[t.name];
          el.setAttribute('aria-label',t.name);
          $('.label',el.closest('.field')).textContent=t.name+'：';
        });
      }});
  }
  function batch(c,types){
    choices.限额假期=types.map(t=>t.name);
    importRows('批量修改假期余额',c,{
      cols:['OA编号','姓名','发放数量'],
      before:'<div class="form">'+fields([
        '!假期类型:限额假期','人员范围:~全部|自定义范围','选择人员:@+人员','导入方式:~增量导入|覆盖导入',
      ])+'</div><p class="note">增量导入后，修改后的余额 = 当前余额 + 发放数量。</p>',
      init(f){
        const show=()=>f.elements.选择人员.closest('.field').hidden=values(f).人员范围!=='自定义范围';
        show();
        f.onchange=show;
      },
      commit(rows,v){
        const type=types.find(t=>t.name===v.假期类型);
        const amounts=new Map(rows.map(x=>[x.OA编号,Number(x.发放数量)]));
        const valid=c.data.filter(r=>amounts.has(r.OA编号) &&
          (v.人员范围==='全部' || v.选择人员.split('、').includes(r.姓名)));
        if(!type || !valid.length || amounts.size!==rows.length || rows.some(x=>!x.发放数量 || !Number.isFinite(Number(x.发放数量)))){
          toast('请检查所选人员和发放数量',true);
          return false;
        }
        return c.update(valid,r=>{
          const value=amounts.get(r.OA编号)+(v.导入方式==='增量导入'?Number(r[type.name]):0);
          return changes(r,[[type,value]],v.导入方式);
        },'已批量修改 '+valid.length+' 条假期余额');
      },
    });
  }
  function detail(r,c,types){
    const balances=types.map(t=>({假期类型:t.name,余额:r[t.name],当前适用:r._eligible.includes(t.key)?'是':'否'}));
    for(const [key,item] of Object.entries(r._balances)){
      if(!types.some(t=>t.key===key) && Number(item.value)!==0)
        balances.push({假期类型:item.name,余额:item.value,当前适用:'否'});
    }
    dialog('假期余额详情',
      OA.info(r,'OA编号 姓名 部门 钉钉主体 岗位 入职日期 适用假期')+
      table('假期类型 余额 当前适用',balances)+
      '<h3>变更记录</h3>'+table('假期类型 原余额 新余额 修改原因 操作人 操作时间',r._log || []),
      null,{width:860,footer:types.length?OA.button('修改','primary','data-adjust'):'',
        init(f,d){
          if(types.length) $('[data-adjust]',f).onclick=()=>{d.close();adjust(r,c,types);};
        }});
  }
  register('假期余额',()=>{
    const day=date(),cutoff=date(-90),db=O.snapshot();
    const base=defaults(),store=dataset('假期类型',base);
    const rules=store.all().map(r=>P.effective(r,day)).filter(Boolean);
    const types=columns(rules),legacy=columns(base);
    return salaryFilters({
      filters:'关键词:text:姓名、OA编号或手机号 部门:@+部门 钉钉主体:@+主体 岗位:@+岗位 离职人员:check:包含90天内离职员工',
      alias:{关键词:r=>[r.姓名,r.OA编号,r.手机号].join(' '),离职人员:()=>'是'},
      filter:(r,c)=>r.状态!=='离职' || (c.q.离职人员==='是' && r.离职日期>=cutoff && r.离职日期<=day),
      tools:types.length?'批量修改 导出':'导出',
      cols:['序号','OA编号','姓名','部门','钉钉主体','岗位','入职日期',...types.map(t=>t.name)],
      cell:(r,k)=>k==='钉钉主体'?companyCell(r):undefined,
      rows:balanceRows(db,rules,legacy),
      all(){return this.store.all().map(r=>balanceView(r,types,legacy));},
      ops:types.length?'详情 修改':'详情',
      actions:{
        详情:(r,c)=>detail(r,c,types),
        批量修改:(_,c)=>batch(c,types),
        修改:(r,c)=>adjust(r,c,types),
      },
    });
  });
})();
