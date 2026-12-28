'use strict';
(() => {
  const {org:O,policy:P,settlement:S,dialog,edit,info,table,toast,esc}=OA;
  // 每个发放行只引用一张月结单的一个成本段和一个付款账户。旧整单回执继续有效。
  function lines(view,kind) {
    const {b,saved,frozen}=view, map=new Map();
    function add(x) {
      if (!x.amount) return;
      const company=x.payer || b.payer || '待配置',account=x.account || '';
      const id=JSON.stringify([b.id,kind,x.period,x.path,company,account]);
      if(!map.has(id)) map.set(id,{_id:id,_bill:b.id,_person:b.person,_amount:0,薪期:b.month,集团人员号:b.number,
        姓名:b.name,任职编号:x.period,成本组织:x.path,发放公司:company,付款账户:account,结算状态:view.stage});
      map.get(id)._amount+=x.amount;
    }
    if(kind==='底薪'){
      b.parts.forEach(add);
      b.work.flatMap(x=>x.parts).forEach(add);
    } else b.orders.forEach(add);
    b.adjustments.filter(a=>(a.kind==='退款冲回')===(kind==='绩效')).forEach(add);
    return [...map.values()].map(r=>{
      const receipt=saved?.transfers?.find(x=>x.line===r._id) || saved?.receipt;
      return {...r,应发金额:S.money(r._amount),发放批次:receipt?.id,发放时间:receipt?.at?.replace('T',' '),
        发放状态:receipt?'已发放':!frozen?'待封账':!r.付款账户 || r.发放公司==='待配置' || r._amount<=0?'待核对':'待发放'};
    });
  }
  function batches(rows){
    const groups=new Map();
    for(const r of rows){
      const id=JSON.stringify([r.薪期,r.发放公司,r.付款账户]);
      if(!groups.has(id)) groups.set(id,{发放公司:r.发放公司,付款账户:r.付款账户,rows:[]});
      groups.get(id).rows.push(r);
    }
    return [...groups.values()].map(x=>({...x,人数:new Set(x.rows.map(r=>r._person)).size,应发合计:S.money(S.sum(x.rows,'_amount'))}));
  }
  function pay(kind,r,c){
    const selected=r?[r]:c.selected;
    if(!selected.length) return O.problem('请选择待发放记录');
    if(selected.some(x=>x.发放状态!=='待发放')) return O.problem('请仅选择已封账的待发放记录');
    const groups=batches(selected);
    dialog('确认'+kind+'发放',table('发放公司 付款账户 人数 应发合计',groups)+
      '<p class="note">按发放公司和账户分别生成批次。仅记录本地模拟回执，不发生真实付款。</p>',()=>{
      const db=S.load(), at=O.now();
      for(const group of groups){
        const id='FF-'+O.id().slice(0,8).toUpperCase();
        for(const item of group.rows){
          const entry=db.bills[item._bill];
          if (!entry?.closed || entry.receipt || entry.transfers?.some(x=>x.line===item._id))
            return O.problem('发放记录已更新，请刷新查看');
          (entry.transfers ||= []).push({line:item._id,id,at,kind,company:item.发放公司,account:item.付款账户,amount:item._amount});
          entry.log.unshift({时间:at.replace('T',' '),操作人:OA.people[0],操作:kind+'发放',说明:id+' · '+item.发放公司+' · ¥'+item.应发金额});
          const view={b:entry.snapshot,saved:entry,frozen:true};
          if(['底薪','绩效'].flatMap(k=>lines(view,k)).every(x=>x.发放状态==='已发放'))
            entry.receipt={id:[...new Set(entry.transfers.map(x=>x.id))].join('、'),at,amount:entry.snapshot.total};
        }
      }
      if(!S.save(db)) return false;
      c.reset();toast('已生成 '+groups.length+' 个发放批次');
    },{ok:'确认发放'});
  }
  function config(kind){
    OA.choices.付款单位=O.unitNames('发薪');
    function change(r,c){
      edit(r?'编辑发放配置':'新增发放配置','!发放公司:付款单位 !付款账户',r || {},(v,f)=>{
        const data=P.patch(f,r,{...v,类型:kind,状态:r?.状态 || '启用'});
        return data && c.save(r,data);
      },{width:860,init:f=>P.mount(f,r)});
    }
    return {store:'发放配置',rows:P.payoutDefaults(),filter:r=>r.类型===kind,tools:'新增配置',
      cols:'发放公司 付款账户 适用范围 有效期 状态',switches:'状态',cell:P.cell,
      ops:'编辑 版本记录',actions:{新增配置:change,编辑:change,版本记录:P.history}};
  }
  OA.disbursement=(name,kind,legacy)=>OA.views(name,{
    发放明细:()=>({
      filters:'薪期:month 发放公司:text 成本组织:@部门 发放状态:待封账|待发放|已发放|待核对 关键词:text:姓名、人员号或批次',
      defaults:{薪期:S.demoMonth},alias:{关键词:r=>[r.姓名,r.集团人员号,r.发放批次].join(' ')},
      all(){this.q.薪期 ||= S.demoMonth;return S.calculate(this.q.薪期).flatMap(v=>lines(v,kind));},
      multi:true,tools:'批量发放 导出',cols:'姓名 集团人员号 薪期 成本组织 发放公司 付款账户 应发金额 结算状态 发放状态 发放批次',
      cell:(r,k)=>k==='成本组织'?'<span title="'+esc(r.成本组织)+'">'+esc(r.成本组织?.split(' / ').at(-1))+'</span>':undefined,
      hint:c=>'<span class="note">本地模拟 · 以封账时的公司和账户为准</span>',
      ops:r=>r.发放状态==='待发放'?'详情 发放':'详情',
      actions:{批量发放:(r,c)=>pay(kind,null,c),发放:(r,c)=>pay(kind,r,c),
        详情:r=>dialog(kind+'发放详情',info(r,'姓名 集团人员号 薪期 任职编号 成本组织 发放公司 付款账户 应发金额 发放状态 发放批次 发放时间')+
          '<p class="note">结算单号　'+esc(r._bill)+'</p>',null)},
    }),
    发放配置:()=>config(kind),原发放记录:legacy,
  },OA.params.get('tab'));
})();
