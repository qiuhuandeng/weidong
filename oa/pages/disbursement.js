'use strict';
(() => {
  const {org:O,policy:P,settlement:S,dialog,edit,info,table,toast,esc}=OA;
  // 同一任职在不同付款账户下分别对账，历史整单回执按原记录展示。
  function lines(view,kind){
    const {b,saved,frozen}=view, map=new Map();
    const check=OA.payFlow.receipt(view,kind);
    function add(x,sign=1){
      const company=x.payer||b.payer||'待配置',account=x.account||'';
      const id=JSON.stringify([b.id,kind,x.period,x.path,company,account]);
      if(!map.has(id))map.set(id,{_id:id,_bill:b.id,_person:b.person,_amount:0,薪期:b.month,姓名:b.name,OA编号:b.number,
        任职编号:x.period,成本组织:x.path,发放公司:company,付款账户:account,结算状态:view.stage,工资类型:kind,收款账号:b.bank,开户银行:b.bankName});
      map.get(id)._amount+=sign*x.amount;
    }
    if(kind==='底薪'){
      for(const x of [...b.parts,...b.work.flatMap(x=>x.parts),...(b.extras||[])])add(x);
      for(const x of b.deductions||[])add(x,-1);
    }else for(const x of b.orders)add(x);
    for(const x of b.adjustments)if((x.kind==='退款冲回')===(kind==='绩效'))add(x);
    return [...map.values()].filter(x=>x._amount).map(r=>{
      const transfers=(saved?.transfers||[]).filter(t=>t.line===r._id);
      const pending=saved?.pending?.find(t=>t.line===r._id);
      const last=transfers.at(-1)||saved?.receipt;
      const paid=saved?.receipt?r._amount:S.sum(transfers,'amount');
      const left=r._amount-paid;
      const state=left===0?'已发放':pending?'发放中':saved?.holds?.[kind]?'已停发':!OA.payFlow.isDone(check)?'待员工核对':
        !frozen?'待封账':!r.付款账户||r.发放公司==='待配置'||left<0||!b.bank?'待核对':paid?'部分发放':'待发放';
      return {...r,版本:check?'V'+check.version:'—',应付金额:S.money(r._amount),已付金额:S.money(paid),未付金额:S.money(left),_left:left,
        核对状态:check?.state||'待确认',发放状态:state,发放批次:pending?.id||last?.id,付款明细号:pending?.ref||last?.ref,
        发放时间:last?.at,回执说明:last?.note,_transfers:transfers};
    });
  }
  const fileCols=OA.split('付款明细号 发放批次 薪期 OA编号 姓名 工资类型 版本 任职编号 成本组织 发放公司 付款账户 收款账号 开户银行 本次应付 付款结果 实付金额 付款流水号 备注');
  const fileRow=(x,t)=>({...x,付款明细号:t.ref,发放批次:t.id,本次应付:S.money(t.amount)});
  const canPay=x=>['待发放','部分发放'].includes(x.发放状态);
  function generate(kind,row,c){
    const selected=row?[row]:c.selected;
    if(!selected.length||!selected.every(canPay))return O.problem('请选择已核对、已封账且仍待付款的明细');
    const groups=new Map();
    for(const x of selected){
      const key=JSON.stringify([x.薪期,x.发放公司,x.付款账户]);
      if(!groups.has(key))groups.set(key,[]);
      groups.get(key).push(x);
    }
    dialog('生成'+kind+'付款清单',table('薪期 发放公司 付款账户 明细数 待付金额',[...groups.values()].map(g=>({
      ...g[0],明细数:g.length,待付金额:S.money(S.sum(g,'_left'))
    })))+'<p class="note">生成后进入发放中。请在支付渠道付款后回填结果，本操作不转账。</p>',()=>{
      const db=S.load(),files=[];
      for(const group of groups.values()){
        const id='FF-'+O.id().slice(0,10).toUpperCase();
        for(const row of group){
          const entry=db.bills[row._bill];
          if(!entry?.closed)return O.problem('请先封账');
          const fresh=lines({b:entry.snapshot,saved:entry,frozen:true},kind).find(x=>x._id===row._id);
          if(!fresh||!canPay(fresh)||fresh._left!==row._left||fresh.版本!==row.版本)return O.problem('发放状态已变更，请刷新');
          const t={id,ref:id+'-'+(files.length+1),kind,line:row._id,amount:row._left,company:row.发放公司,account:row.付款账户,version:row.版本};
          (entry.pending||=[]).push(t);
          entry.log.unshift({时间:O.now(),操作人:OA.people[0],操作:'生成付款清单',说明:t.ref+' · '+kind+' ¥'+row.未付金额});
          files.push(fileRow(row,t));
        }
      }
      if(!S.save(db))return false;
      OA.download(kind+'付款清单',fileCols,files);c.reset();toast('已生成 '+groups.size+' 个批次');
    },{ok:'生成并下载'});
  }
  function record(kind,c,rows){
    const db=S.load(),at=O.now(),used=new Set();
    for(const entry of Object.values(db.bills))for(const t of entry.transfers||[])if(t.serial)used.add(t.serial);
    for(const r of rows){
      const item=c.data.find(x=>x.付款明细号===r.付款明细号);
      const bill=db.bills[item?._bill], t=bill?.pending?.find(x=>x.ref===r.付款明细号&&x.kind===kind);
      if(!t || !bill.closed || bill.holds?.[kind] || t.line!==item._id)return O.problem('明细已处理或不属于本期待回填清单，请核对付款明细号');
      if(['薪期','OA编号','工资类型','发放公司','付款账户','任职编号','版本'].some(k=>r[k] && r[k]!==item[k]))return O.problem('付款信息与原清单不一致');
      const success=r.付款结果==='成功',serial=r.付款流水号?.trim();
      const amount=Math.round(+r.实付金额*100);
      if(!['成功','失败'].includes(r.付款结果)||!/^\d+(\.\d{1,2})?$/.test(r.实付金额)||amount>t.amount||
        (success?(!serial||!amount||used.has(serial)):amount!==0))return O.problem('成功时填写唯一流水号和不超过应付的金额，失败时金额填 0');
      if(success)used.add(serial);
      bill.pending=bill.pending.filter(x=>x!==t);
      (bill.transfers||=[]).push({...t,amount,at,serial:success?serial:'',result:r.付款结果,note:r.备注});
      bill.log.unshift({时间:at,操作人:OA.people[0],操作:'回填'+kind,说明:t.ref+' · '+r.付款结果+' ¥'+S.money(amount)});
      const snap={b:bill.snapshot,saved:bill,frozen:true};
      if(['底薪','绩效'].flatMap(k=>lines(snap,k)).every(x=>x.发放状态==='已发放'))bill.receipt={at,id:[...new Set(bill.transfers.map(x=>x.id))].join('、'),amount:bill.snapshot.net??bill.snapshot.total};
    }
    if(!S.save(db))return false;
    c.reset();toast('已对账 '+rows.length+' 条付款结果');return true;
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
      filters:'薪期:month 发放公司:text 成本组织:@部门 发放状态:待封账|待员工核对|已停发|待发放|发放中|部分发放|已发放|待核对 关键词:text:姓名、OA编号或批次',
      defaults:{薪期:OA.params.get('month')||S.demoMonth,关键词:OA.params.get('keyword')||''},alias:{关键词:r=>[r.姓名,r.OA编号,r.发放批次].join(' ')},
      all(){this.q.薪期 ||= S.demoMonth;return S.calculate(this.q.薪期).flatMap(v=>lines(v,kind));},
      multi:true,tools:'生成付款清单 上传发放记录 导出对账 本月 调整示例月',cols:'姓名 OA编号 薪期 成本组织 发放公司 付款账户 应付金额 已付金额 未付金额 核对状态 发放状态 发放批次',
      cell:(r,k)=>k==='成本组织'?'<span title="'+esc(r.成本组织)+'">'+esc(r.成本组织?.split(' / ').at(-1))+'</span>':undefined,
      hint:c=>'<span class="note push">本地对账 · 不转账　未付 ¥'+S.money(S.sum(c.filtered,'_left'))+'</span>',
      ops:r=>'详情'+(canPay(r)?' 生成清单':r.发放状态==='发放中'?' 回填结果 下载清单':''),
      actions:{
        本月:(_,c)=>{c.q={薪期:OA.month()};c.reset();},调整示例月:(_,c)=>{c.q={薪期:S.demoMonth};c.reset();},
        生成付款清单:(_,c)=>generate(kind,null,c),生成清单:(r,c)=>generate(kind,r,c),
        下载清单:r=>OA.download(kind+'付款清单',fileCols,[fileRow(r,{ref:r.付款明细号,id:r.发放批次,amount:r._left})]),
        上传发放记录:(_,c)=>OA.importRows('上传发放记录',c,{cols:OA.split('付款明细号 付款结果 实付金额 付款流水号'),optionalCols:fileCols.filter(k=>!['付款明细号','付款结果','实付金额','付款流水号'].includes(k)),
          before:'<p class="note">可直接上传填好的当期清单。付款结果填成功或失败，失败金额填 0。成功需填写唯一流水号。</p>',
          commit:rows=>record(kind,c,rows)}),
        回填结果:(r,c)=>edit('回填付款结果','付款明细号:view !付款结果:成功|失败 !实付金额:number 付款流水号:text 备注:area',
          {...r,付款结果:'成功',实付金额:r.未付金额},v=>record(kind,c,[{...r,...v,付款明细号:r.付款明细号}]),{ok:'保存回执',init(f){
            f.elements.实付金额.step='0.01';f.elements.付款结果.onchange=()=>f.elements.实付金额.value=f.elements.付款结果.value==='成功'?r.未付金额:0;
          }}),
        详情:r=>dialog(kind+'发放详情',info(r,'姓名 OA编号 薪期 任职编号 成本组织 版本 发放公司 付款账户 应付金额 已付金额 未付金额 发放状态 发放批次 付款明细号 发放时间')+
          '<h3>付款回执</h3>'+table('明细号 结果 实付金额 流水号 时间 备注',r._transfers.map(t=>({明细号:t.ref||t.id,结果:t.result||'已发放',实付金额:S.money(t.amount),流水号:t.serial,时间:t.at,备注:t.note})))+
          '<p class="note">结算单号　'+esc(r._bill)+'</p>',null,{width:860})},
    }),
    发放配置:()=>config(kind),原发放记录:legacy,
  },OA.params.get('tab'));
})();
