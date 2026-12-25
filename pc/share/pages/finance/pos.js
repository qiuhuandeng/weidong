/* PC POS statement import, merchant routing and claim review. */
function createFinancePos(ctx,payrollDialog){
  'use strict';
  const {e,b,link,refresh,open,close,topPanel,details,section,form,field,stack,unique,companyPager}=ctx;
  const ledger=createPosLedger(),{cents,money,now,fail,flowStatus}=ledger;
  const channels={beiyan:'银联贝颜',baixing:'银联百星',yinsheng:'银盛Pos',qr:'银联线下二维码'};
  const reviewer='张三',stores=()=>unique(['上海徐汇店','上海静安店','上海浦东店',
    ...(ctx.data.shops||[]).map(x=>x.name),...ctx.data.otherReceipts.map(x=>x.store),...book.orders.map(o=>o.store)]);
  const ids=new Set(),filters={},pages={};
  let book,view,loading=false,failure='',screen='',active=false,queued=false,saving=false;
  const claim=id=>book.claims.find(c=>c.id===id);
  const order=id=>view.orders.get(id),flow=id=>view.flows.get(id);
  const call=(name,...args)=>`UB.pos('${name}'${args.map(x=>','+JSON.stringify(x)).join('')})`;
  const button=(label,name,cls='',...args)=>b(label,call(name,...args),cls);
  const action=(label,name,...args)=>link(e(label),call(name,...args));
  const onScreen=()=>active&&['receipts','review','pos'].includes(ctx.views.finance);
  const checked=c=>c?.status==='已核对';
  const paid=r=>r.history.filter(checked);
  // One claim can settle several transactions. Use the last bank time, as for received payments.
  const bankTime=(c,v=view)=>c.lines.map(a=>v.flows.get(a.flow)?.time).filter(Boolean).sort().at(-1)||'';
  const performanceTime=(c,v=view)=>c.performance||bankTime(c,v);
  function install(next){
    if(book&&next.revision<book.revision)return;
    book=next;view=ledger.view(next);failure='';
    if(ids.size){
      const eligible=new Set(filtered(screen).filter(r=>screen==='review'?checked(r):selectableFlow(r,undoMode())).map(r=>r.id));
      for(const id of ids)if(!eligible.has(id))ids.delete(id);
    }
  }
  async function reload(){
    if(!onScreen()&&!book)return;
    if(loading){queued=true;return}
    const previous=book?.revision,hadError=failure;
    loading=true;
    try{install(await ledger.transact())}
    catch(err){failure=err.message}
    finally{
      loading=false;
      if(onScreen()&&(failure||hadError||book?.revision!==previous))refresh();
      if(queued){queued=false;reload()}
    }
  }
  function storage(ev){
    if(ev.key===ledger.pcKey&&onScreen()&&!stack.length&&!document.querySelector('.pc-dialog')){
      const previous=ctx.data.posPayroll;
      try{ctx.reload()}catch(err){return ctx.report(err)}
      if(ctx.views.finance!=='pos'&&JSON.stringify(previous)!==JSON.stringify(ctx.data.posPayroll))refresh();
    }
    if(ev.key===ledger.mobileKey||ev.key===ledger.pcKey)reload();
  }
  function enter(){
    active=true;ledger.subscribe(reload);
    window.addEventListener('focus',reload);window.addEventListener('storage',storage);
    if(book)reload();
  }
  function leave(){
    active=false;request++;ids.clear();
    window.removeEventListener('focus',reload);window.removeEventListener('storage',storage);
  }
  function wait(){
    if(!book&&!loading&&!failure)queueMicrotask(reload);
    if(failure)return contentModule('POS 数据读取失败',body(e(failure)),button('重试','reload'));
    return book?'':contentModule('正在读取收款记录','');
  }
  async function write(edit,success,owner=stack.at(-1),dialog=null){
    if(saving)return;
    saving=true;
    const tab=ctx.views.finance;
    const ok=()=>active&&owner===stack.at(-1)&&ctx.views.finance===tab&&(!dialog||dialog.isConnected&&!dialog.closest('.is-closing'));
    const submit=dialog?dialog.querySelector('.dialog-foot .primary'):topPanel()?.querySelector('footer .primary');
    if(submit)submit.disabled=true;
    try{
      const next=await ledger.transact(s=>{
        if(!ok())fail('已取消操作');
        edit(s);
      });
      install(next);ids.clear();ctx.selected.clear();
      if(ok()&&dialog)closeModal();
      else if(ok()&&owner?.onSaved)owner.onSaved();
      else if(ok()&&owner){close();if(stack.length)ctx.redraw()}
      if(onScreen())refresh();
      toast(success);
    }catch(err){
      if(ok()){
        if(dialog)dialog.querySelector('.ub-error').textContent=err.message;
        else ctx.error(err.message);
        reload();
      }
    }finally{saving=false;if(submit)submit.disabled=false}
  }
  function bankLinks(list){
    return unique(list).map(id=>action(flow(id)?.bank||'流水缺失','flowDetail',id)).join('<br>')||'—';
  }
  const receiptId=o=>o.legacyId??o.id;
  const payrollOf=(id,original)=>ctx.data.posPayroll?.[id]||original?.payroll||'';
  function claimPayroll(c){
    if(!checked(c))return '—';
    const values=new Set(unique(c.lines.map(a=>a.order)).map(id=>{
      const o=order(id);
      if(!o)return '—';
      const original=o.legacyId==null?null:ctx.data.otherReceipts.find(r=>r.id===o.legacyId);
      return payrollOf(receiptId(o),original)||'—';
    }));
    return [...values].join('、')||'—';
  }
  function payroll(){
    if(screen!=='review')return;
    if(!ids.size)return toast('请先勾选已核对的认款记录');
    const selected=book.claims.filter(c=>ids.has(c.id));
    if(selected.length!==ids.size||!selected.every(checked))return toast('认款状态已变化，请重新勾选');
    // Both tabs set the same POS receipt. Multiple bank lines must not duplicate a payment.
    payrollDialog('认款',selected.length,async()=>{
      const latest=await ledger.transact(),claims=new Map(latest.claims.map(c=>[c.id,c]));
      const orders=ledger.view(latest).orders;
      const selectedOrders=new Set();
      for(const c of selected){
        const fresh=claims.get(c.id);
        if(!checked(fresh)||c.at!==fresh.at||JSON.stringify(c.lines)!==JSON.stringify(fresh.lines))
          fail('认款 RL'+c.id+' 已变化，本批未保存，请重新勾选');
        for(const a of fresh.lines)selectedOrders.add(a.order);
      }
      return [...selectedOrders].map(id=>{
        const o=orders.get(id);
        if(!o||!order(id)||order(id).order!==o.order)fail('关联订单已变化，本批未保存，请重新勾选');
        return {pos:o,id:receiptId(o)};
      });
    });
  }
  function receipts(state=book,v=view){
    const base=ctx.data.otherReceipts;
    if(!book)return base;
    const old=new Map(base.map(r=>[r.id,r]));
    const others=new Map(base.filter(r=>r.method!=='pos机').map(r=>[r.id,{...r}]));
    for(const x of state.manual){
      const row=!x.pos&&others.get(x.id);
      if(row&&row.order===x.order){
        row.checked+=x.amount;
        Object.assign(row,{performance:x.performance,received:x.received,operator:x.by,checkedAt:x.at});
      }
    }
    const result=[...others.values()];
    for(const o of v.orders.values()){
      const original=old.get(o.legacyId),approved=paid(o);
      const latest=approved.map(c=>({claim:c,event:c.events.findLast(x=>x.status==='已核对')||c.events[0]}))
        .sort((a,b)=>a.event.at.localeCompare(b.event.at)).at(-1);
      const event=latest?.event;
      const links=unique(o.history.filter(c=>c.status!=='已驳回').flatMap(c=>c.lines.filter(a=>a.order===o.id).map(a=>a.flow)));
      const banks=links.map(id=>v.flows.get(id)).filter(Boolean);
      const last=o.manual?.at(-1),manual=last&&(!event||last.at>=event.at)?last:null;
      const method=[o.base||last?'财务核对':'',event?'门店认款':''].filter(Boolean).join('、');
      const id=receiptId(o);
      result.push({district:'',area:'',external:'',phone:o.phone||'',teacher:o.info.sales||o.employee,...original,id,order:o.order,
        store:o.store,name:o.name,member:o.member,method:'pos机',amount:o.amount,checked:o.checked,completed:o.completed,
        checkMethod:method,operator:manual?.by||event?.by||original?.operator||'',checkedAt:manual?.at||event?.at||original?.checkedAt||'',
        received:manual?.received||banks.filter(r=>approved.some(c=>c.lines.some(a=>a.order===o.id&&a.flow===r.id))).map(r=>r.time).sort().at(-1)||original?.received||'',
        performance:manual?.performance||(latest?performanceTime(latest.claim,v):original?.performance)||'',payroll:payrollOf(id,original),
        claimed:ledger.sum(approved.flatMap(c=>c.lines.filter(a=>a.order===o.id))),
        bank:banks.map(r=>r.bank).join('、'),claimant:unique(approved.map(c=>c.by)).join('、'),pos:o,links});
    }
    return result.sort((a,b)=>b.completed.localeCompare(a.completed));
  }
  function manualCheck(entries,validate){
    write(s=>{
      ctx.assertCurrent();
      const rows=new Map(receipts(s,ledger.view(s)).map(r=>[r.id,r])),at=now();
      for(const x of entries){
        const r=rows.get(x.id),message=validate(x,r);
        if(message)fail((r?.name||'收款记录')+'，'+message);
        s.manual.push({id:r.pos?.id??r.id,pos:!!r.pos,order:r.order,by:reviewer,at,amount:cents(x.amount),received:x.received,performance:x.performance});
        rows.delete(x.id);
      }
    },'已核对 '+entries.length+' 笔收款');
  }
  function grid(headers,rows,widths){
    return table(headers,rows).replace('<table>',`<table><colgroup>${widths.map(w=>`<col style="width:${w}px">`).join('')}</colgroup>`);
  }
  function orderLink(id,nested=false){
    const o=order(id);
    return o&&!nested?action(o.order,'orderDetail',id):e(o?.order||'—');
  }
  function rememberReview(){
    const draft=stack.at(-1)?.model;
    if(draft?.reviewId&&draft.reject){
      draft.comment=topPanel().querySelector('[name=comment]').value;
    }
  }
  const claimBadge=c=>badge(ledger.claimStatus(c),c.status==='已驳回'?'red':c.status==='已核对'?'green':'orange');
  // Older clients recorded automatic rejections. Only V3's claim history shows rejection reasons.
  const visibleEvents=c=>c.events.filter(x=>!(x.by==='系统'&&x.status==='已驳回'));
  const eventText=x=>x?.status==='已驳回'?'':x?.note||'';
  function flowDetail(id){
    const r=flow(id);
    if(!r)return toast('流水不存在');
    rememberReview();
    const history=r.history.filter(c=>c.status!=='已驳回').flatMap(c=>c.lines.filter(a=>a.flow===id).map(a=>[
      orderLink(a.order,stack.length),money(a.amount),e(c.by),claimBadge(c)]));
    open('银行流水详情',details([['银行流水号',e(r.bank)],['渠道',e(r.source)],['商户号',e(r.merchant||'—')],['交易参考号',e(r.reference||'—')],['原表分店或终端别称',e(r.branch||'—')],['终端号',e(r.terminal||'—')],
      ['门店',e(r.store||'待分发')],['交易时间',e(r.time)],['交易金额',money(r.amount)],['已核对',money(r.checked)],
      ['可认领',r.store?money(r.free):'—'],['状态',e(flowStatus(r))],['导入批次',e(r.batch)],['备注',e(r.note||'—')],
      ...(r.waiver?[['无需认款金额',money(r.waiver.amount)],['标记原因',e(r.waiver.reason)]]:[])])+
      (r.transfers?.length?section('归属变更记录',grid(['时间','操作人','原门店','新门店','修改原因'],
        r.transfers.slice().reverse().map(x=>[e(x.at),e(x.by),e(x.from),e(x.to),e(x.note)]),[164,90,130,130,230])):'')+
      (r.waivers?.length?section('财务处理记录',grid(['处理时间','操作人','操作','金额','标记原因','备注'],
        r.waivers.slice().reverse().map(x=>[e(x.at),e(x.by),e(x.action),money(x.amount),e(x.reason),e(x.note||'—')]),[152,78,94,86,122,180])):'')+
      section('关联订单',grid(['订单号','认款金额','认款人','状态'],history,[175,98,86,90])),null,860);
  }
  function orderDetail(id){
    if(!order(id))return toast('订单不存在');
    rememberReview();
    const nested=!!stack.length;
    open('订单详情',()=>orderBody(id,nested),null,860);
  }
  function orderBody(id,nested){
    const o=order(id),d=o.info,cash=n=>n==null?'—':money(n);
    const items=(d.items||[]).map(([name,qty,price])=>[e(name),e(qty??'—'),cash(price)]);
    const rows=o.history.slice().reverse().map(c=>{
      const items=c.lines.filter(a=>a.order===id);
      return [e(c.at),e(c.by),nested?items.map(a=>e(flow(a.flow)?.bank||'—')).join('<br>'):bankLinks(items.map(a=>a.flow)),money(ledger.sum(items)),claimBadge(c),
        ...(nested?[]:[action('查看','review',c.id)])];
    });
    return details([['订单号',e(o.order)],['订单状态',e(d.status||'—')],['客户',e(o.name)],['意向',e(d.intent||'—')],
      ['门店',e(o.store)],['下单时间',e(d.created||'—')],['到店时间',e(d.arrival||'—')],['接待销售',e(d.sales||'—')],['服务团队',e(d.team||'—')],
      ['订单总额',cash(d.total)],['预定金',cash(d.deposit)],['已付',cash(d.paid)],['欠款',cash(d.debt)]])+
      (items.length?section('项目信息',grid(['项目','数量','单价'],items,[420,110,120])):'')+
      section('POS 认款',details([['收款员工',e(o.employee)],['记账时间',e(o.completed)],['认款状态',e(o.problem||ledger.status(o))],
        ['POS 记账金额',money(o.amount)],['已核对金额',money(o.checked)],['剩余未认领',money(o.free)]]))+
      (o.corrections?.length?section('改单记录',grid(['时间','操作人','原金额','新金额','项目变更','修改原因'],
        o.corrections.slice().reverse().map(x=>[e(x.at),e(x.by),money(x.before),money(x.after),e(x.items),e(x.note)]),[152,78,86,86,184,180])):'')+
      (o.manual?.length?section('财务手工核对',grid(['核对时间','操作人','核对金额','收款日期','业绩时间'],
        o.manual.map(x=>[e(x.at),e(x.by),money(x.amount),e(x.received),e(x.performance)]),[164,86,100,158,158])):'')+section('认款记录',grid(['提交时间','认款人','银行流水号','本单金额','状态',...(nested?[]:['操作'])],rows,[150,82,180,90,84,...(nested?[]:[70])]));
  }
  const salesOf=c=>c.sales||unique(c.lines.map(a=>order(a.order)?.info.sales||order(a.order)?.employee||'—')).join('、');
  function detailGrid(headers,rows,widths){
    return grid(headers,rows,widths).replace('<table>','<table data-pc-min-height="0" data-pc-scroll="parent">');
  }
  function claimDetails(c,nested){
    // Count each original order and bank transaction exactly once, even for old split claims.
    const grouped=key=>{
      const groups=new Map();
      for(const line of c.lines)groups.set(line[key],(groups.get(line[key])||0)+line.amount);
      return [...groups].map(([id,amount])=>({id,amount,source:key==='order'?order(id):flow(id)}));
    };
    const orders=grouped('order'),banks=grouped('flow');
    const total=rows=>rows.length&&rows.every(x=>x.source)?ledger.sum(rows.map(x=>x.source)):null;
    const orderTotal=total(orders),bankTotal=total(banks);
    const diff=orderTotal==null||bankTotal==null?null:bankTotal-orderTotal;
    const cash=n=>n==null?'—':'¥'+money(n);
    const delta=diff==null?badge('关联数据缺失','red'):badge((diff>0?'+':diff<0?'−':'')+cash(Math.abs(diff)),diff?'orange':'green');
    const marked=(x,n)=>x===n?cash(n):badge(cash(n),'orange');
    const header=`<div class="refund-summary">${claimBadge(c)}<span>认款编号 <strong>RL${c.id}</strong></span>
      <span>门店 <strong>${e(c.store)}</strong></span><span>认款人 <strong>${e(c.by)}</strong></span>
      <span>认款时间 <strong>${e(c.at)}</strong></span>
      ${checked(c)?`<span>业绩时间 <strong>${e(performanceTime(c)||'—')}</strong></span><span>是否算薪 <strong>${e(claimPayroll(c))}</strong></span>`:''}</div>`;
    const comparison=detailGrid(['订单 POS 合计','流水交易合计','本次认款金额','差额（流水 − 订单）'],
      [[cash(orderTotal),cash(bankTotal),marked(orderTotal,c.amount),delta]],[220,220,220,235]);
    const hasIssue=orders.some(x=>x.source?.problem);
    const storeCell=store=>store&&store!==c.store?badge(store+' · 与认款门店不同','orange'):e(store||'—');
    const orderRows=orders.map(({id,source:o,amount})=>[
      orderLink(id,nested),e(o?.name||'—')+(o?.member?'<div class="muted">'+e(o.member)+'</div>':''),
      storeCell(o?.store),e(o?.completed||'—'),e(o?.info.sales||o?.employee||'—'),
      cash(o?.amount),marked(o?.amount,amount),...(hasIssue?[e(o?.problem||'—')]:[])]);
    const orderDays=new Map(orders.map(({id,source})=>[id,source?.completed?.slice(0,10)]));
    function transactionTime(id,r){
      if(!r?.time)return '—';
      const days=unique(c.lines.filter(a=>a.flow===id).map(a=>orderDays.get(a.order)).filter(Boolean));
      const date=r.time.slice(0,10);
      const message=days.length&&!days.every(day=>day===date)?
        days.length>1?'涉及不同记账日':date<days[0]?'早于记账日':'晚于记账日':'';
      return e(r.time)+(message?'<div>'+badge(message,'orange')+'</div>':'');
    }
    const bankRows=banks.map(({id,source:r,amount})=>[
      r&&!nested?bankLinks([id]):e(r?.bank||'—'),transactionTime(id,r),e(r?.source||'—'),
      [r?.merchant&&'商户 '+r.merchant,r?.terminal&&'终端 '+r.terminal].filter(Boolean).map(v=>e(v)).join('<br>')||'—',
      storeCell(r?.store),cash(r?.amount),marked(r?.amount,amount)]);
    const events=visibleEvents(c).map(x=>[e(x.at),e(x.by),badge(x.status==='待审核'?'已提交':x.status,
      x.status==='已驳回'?'red':x.status==='已核对'?'green':''),e(eventText(x)||'—')]);
    return section('核对概览',header+comparison+(c.note?body(details([['认款备注',e(c.note)]])):''))
      +section('订单信息（'+orders.length+' 笔）',detailGrid(
        ['订单号','客户 / 会员号','订单门店','记账时间','接待销售','POS 记账金额','本次认款',...(hasIssue?['订单异常']:[])],
        orderRows,[164,130,114,158,92,110,100,...(hasIssue?[136]:[])]))
      +section('银行流水（'+banks.length+' 笔）',detailGrid(['银行流水号','交易时间','渠道','商户号 / 终端号','归属门店','交易金额','本次认款'],
        bankRows,[188,162,94,184,118,110,108]))
      +section('操作记录',detailGrid(['操作时间','操作人','状态','说明'],events,[158,100,104,490]));
  }
  function editPerformance(id){
    const c=claim(id);
    if(!checked(c))return toast('认款状态已变更，请刷新');
    const current=performanceTime(c),banks=unique(c.lines.map(a=>a.flow)).map(flow);
    const info=details([['认款编号','RL'+id],['当前归属时间',e(current||'—')],
      ...(banks.length===1?[['银行流水号',e(banks[0]?.bank||'—')],['流水发生时间',e(banks[0]?.time||'—')]]:[])]);
    const records=banks.length>1?detailGrid(['银行流水号','流水发生时间'],banks.map(r=>[e(r?.bank||'—'),e(r?.time||'—')]),[260,240]):'';
    const initial=current.length===10?current+'T00:00':current.replace(' ','T');
    const input=`<input type="datetime-local" name="performance" required step="1" placeholder="请选择业绩时间" value="${e(initial)}">`;
    ctx.dialog({title:'修改业绩时间',content:'<div class="pc-form pc-form-single">'+info+records+
      form(field('业绩时间',input,true))+'</div><div class="ub-error" role="alert"></div>',
      buttons:[{text:'取消',action:closeModal},{text:'保存',primary:true,action:confirm}]});
    const dialog=document.querySelector('#modal .pc-dialog'),control=dialog.querySelector('[name=performance]');
    const originalValue=control.value;
    function confirm(){
      const value=control.value.replace('T',' ');
      if(!value||dialog.querySelector('.pc-date-display[aria-invalid=true]')||!control.validity.valid){
        dialog.querySelector('.ub-error').textContent='请填写有效的业绩时间';
        return PCUI.focusControl(control);
      }
      if(control.value===originalValue)return closeModal();
      return write(s=>{
        const fresh=s.claims.find(x=>x.id===id);
        if(!checked(fresh)||fresh.events.length!==c.events.length||performanceTime(fresh,ledger.view(s))!==current)
          fail('认款记录已变化，请重新打开业绩时间');
        fresh.performance=value;
        fresh.events.push({at:now(),by:reviewer,status:'修改业绩时间',note:(current||'—')+' → '+value});
      },'业绩时间已更新',undefined,dialog);
    }
  }
  function review(id,reject=false){
    const c=claim(id);
    if(!c)return toast('认款记录不存在');
    const nested=!!stack.length,canReject=!nested&&['已核对','待审核'].includes(c.status);
    if(reject&&!canReject)return toast('认款状态已变更，请刷新');
    const html=claimDetails(c,nested);
    const late=ledger.elapsedDays(c.at)>=15||c.at.slice(0,7)!==now().slice(0,7);
    open(reject?'驳回认款':'认款详情',item=>{
      item.saveLabel=item.model.reject?'确认驳回':'驳回';
      if(!item.model.reject)return html;
      return html+section('驳回认款',form(field('驳回原因',`<textarea required name="comment" placeholder="请说明需要门店更正的内容">${e(item.model.comment)}</textarea>`,true))+
        '<p class="ub-note">驳回后，订单和关联流水将释放，门店可再次提交认款。'+
        (late?'这笔认款已跨月或已满 15 天，请先确认相关业绩是否已结算。':'')+'</p>');
    },canReject?(model,item)=>{
      if(!model.reject){
        model.reject=true;item.title='驳回认款';ctx.redraw();
        topPanel().querySelector('[name=comment]').focus();return;
      }
      const note=topPanel().querySelector('[name=comment]').value.trim();
      if(!note)return ctx.error('请填写驳回原因');
      return write(s=>{
        const fresh=s.claims.find(x=>x.id===id);
        if(fresh?.status!==c.status)fail('认款状态已变更，请刷新');
        fresh.status='已驳回';
        fresh.events.push({at:now(),by:reviewer,status:fresh.status,note});
      },'已驳回，订单与流水已释放');
    }:null,1120,{reviewId:id,reject,comment:''});
  }
  function transfer(){
    if(screen!=='pos')return;
    const rows=[...ids].map(flow);
    if(!rows.length)return toast('请先勾选需要修改归属门店的流水');
    if(!rows.every(ledger.whole))return toast('所选流水存在认款或财务标记，请先驳回关联认款或撤销标记');
    const original=new Set(rows.map(r=>r.store)),choices=stores().filter(x=>!original.has(x));
    const summary=`<div class="refund-summary"><span>已选 <strong>${rows.length} 笔</strong></span><span>交易合计 <strong>¥${money(ledger.sum(rows))}</strong></span></div>`;
    open('批量修改归属门店',item=>{
      item.saveLabel='确认修改';
      return form(field('新门店',ctx.sel('store',choices,'','选择归属门店'),true)+
        field('修改原因','<textarea name="reason" required placeholder="请填写修改原因"></textarea>',true))+
        '<p class="ub-note">所选流水将统一转入新门店，原门店不再可见。门店映射和后续流水的分发规则保持不变。</p>'+
        section('所选流水',summary+detailGrid(['银行流水号','原门店','渠道','交易时间','交易金额'],
          rows.map(r=>[e(r.bank),e(r.store),e(r.source),e(r.time),money(r.amount)]),[190,134,96,158,104]));
    },()=>{
      const panel=topPanel(),to=panel.querySelector('[name=store]').value,note=panel.querySelector('[name=reason]').value.trim();
      if(!choices.includes(to))return ctx.error('请选择与原门店不同的新门店');
      if(!note)return ctx.error('请填写修改原因');
      return write(s=>{
        const current=ledger.view(s).flows,sources=new Map(s.flows.map(r=>[r.id,r])),at=now();
        for(const row of rows){
          const r=current.get(row.id);
          if(!ledger.whole(r)||r.bank!==row.bank||r.amount!==row.amount||r.store!==row.store||r.transfers?.length!==row.transfers?.length)
            fail('流水 '+row.bank+' 状态或归属已变更，本批未修改，请重新勾选');
          const target=sources.get(row.id);
          (target.transfers??=[]).push({from:r.store,to,note,by:reviewer,at});
          target.store=to;
        }
      },rows.length+' 笔流水已转入'+to);
    },860);
  }

  let importer,request=0;
  async function importAction(name,...args){
    if(importer)return importer[name](...args);
    const turn=++request,tab=ctx.views.finance;
    try{
      const module=await PCApp.loadModule('pos-import');
      if(!active||turn!==request||stack.length||tab!==ctx.views.finance)return;
      importer??=module.create(ctx,{channels,ledger,write,grid,action,button,stores,reviewer,current:()=>book,reset(){filters.pos={};pages.pos={page:1,size:20}}});
      importer[name](...args);
    }catch(err){if(active)toast(err.message)}
  }
  const waiverReasons=['测试收款','重复收款已退回','误收款已退回','非订单收款','其他'];
  const canWaive=r=>r?.store&&!r.problem&&!r.waiver&&!r.held&&r.free>0;
  const undoMode=()=>filters.pos?.status==='无需认款';
  const selectableFlow=(r,undo)=>undo?!!r?.waiver:canWaive(r);
  const waiverAmount=r=>r.waiver?.amount??r.free;
  const numbers=text=>unique(String(text||'').split(/[\s,，;；、]+/).filter(Boolean));
  function bankIndex(sources){
    const index=new Map();
    for(const r of sources.values()){
      if(!index.has(r.bank))index.set(r.bank,[]);
      index.get(r.bank).push(r);
    }
    return index;
  }
  const waiverBlock=r=>!r.store?'请先设置门店映射':r.waiver?'已标记无需认款':r.problem||'已认领，请先驳回认款';
  function matchNumbers(list,index,selected){
    const rows=[],errors=[],duplicates=[];
    for(const bank of list){
      const matches=index.get(bank)||[];
      if(!matches.length){errors.push([bank,'未找到']);continue}
      // Short terminal numbers can recur on another machine or another day.
      if(matches.length>1){
        duplicates.push(...matches);
        const chosen=matches.filter(r=>selected.has(r.id)&&canWaive(r));
        if(!chosen.length)errors.push([bank,matches.some(canWaive)?'请在下方勾选对应的同号流水':'同号流水均无法标记']);
        rows.push(...chosen);
      }else if(canWaive(matches[0]))rows.push(matches[0]);
      else errors.push([bank,waiverBlock(matches[0])]);
    }
    return {rows,errors,duplicates};
  }
  function duplicateGrid(duplicates,selected){
    return '<p class="ub-note">以下流水号码相同，请对照门店、终端、交易时间和金额，勾选需要标记的流水。</p>'+
      detailGrid(['选择','流水号 / 终端号','门店','交易时间','可标记金额'],duplicates.map(r=>[
        canWaive(r)?`<input type="checkbox" data-waiver-id="${r.id}" aria-label="选择 ${e(r.bank)} ${e(r.store)} ${e(r.time)} ${money(r.free)} 元" ${selected.has(r.id)?'checked':''}>`:'—',
        e(r.bank)+'<div class="muted">'+e(r.terminal||'—')+'</div>',e(r.store),e(r.time),
        canWaive(r)?money(r.free):e(waiverBlock(r))
      ]),[54,118,96,156,100]);
  }
  function waiverDialog(){
    if(screen!=='pos')return;
    const undo=undoMode(),selected=new Set(ids),picked=[...selected].map(flow),index=bankIndex(view.flows);
    if(undo&&!picked.length)return toast('请先勾选要撤销标记的流水');
    if(!picked.every(r=>selectableFlow(r,undo)))return toast('流水状态已变化，请重新勾选');
    const inputs=undo?'':form(
      field('银行流水号',`<textarea name="numbers" rows="4" required placeholder="粘贴完整流水号，多个号码用换行、空格、逗号或分号分隔">${e(unique(picked.map(r=>r.bank)).join('\n'))}</textarea>`,true)+
      field('标记原因',`<select name="reason" required>${ctx.options(waiverReasons,'','请选择原因')}</select>`,true));
    const feedback=`<div class="ub-error" role="alert"></div><div data-pos-matches aria-live="polite" class="${undo?'':'pc-form pc-form-single'}" hidden></div>`;
    ctx.dialog({title:undo?'批量撤销标记':'批量标记无需认款',
      content:undo?'<p class="ub-note">撤销后，门店可再次认领。</p>'+feedback:
        `<div class="pc-form pc-form-single">${inputs}${feedback}</div>`,
      buttons:[{text:'取消',action:closeModal},{text:undo?'确认撤销':'确认标记',primary:true,action:confirm}]});
    const dialog=document.querySelector('#modal .pc-dialog'),error=dialog.querySelector('.ub-error');
    const input=dialog.querySelector('[name=numbers]'),reason=dialog.querySelector('[name=reason]');
    const results=dialog.querySelector('[data-pos-matches]');
    const match=()=>undo?{rows:picked,errors:[],duplicates:[]}:matchNumbers(numbers(input.value),index,selected);
    function preview(){
      error.textContent='';
      const {rows,errors,duplicates}=match();
      const single=rows.filter(r=>undo||index.get(r.bank).length===1);
      const summary=undo?`<div class="refund-summary"><span>已选 <strong>${rows.length} 笔</strong></span>
        <span>合计 <strong>¥${money(rows.reduce((n,r)=>n+waiverAmount(r),0))}</strong></span></div>`:'';
      results.innerHTML=summary+(errors.length?detailGrid(['银行流水号','无法标记的原因'],errors.map(([bank,message])=>[e(bank),e(message)]),[180,254]):'')+
        (duplicates.length?duplicateGrid(duplicates,selected):'')+
        (single.length?detailGrid(['银行流水号','门店',undo?'标记原因':'交易时间',undo?'恢复金额':'标记金额'],
          single.map(r=>[e(r.bank),e(r.store),undo?e(r.waiver.reason):e(r.time),money(waiverAmount(r))]),[166,108,154,96]):'');
      results.hidden=!results.childElementCount;
    }
    if(!undo){
      for(const control of [input,reason])control.closest('.field').querySelector('label').classList.add('required');
      input.oninput=preview;
      results.onchange=ev=>{
        const box=ev.target.closest('[data-waiver-id]');
        if(!box)return;
        const id=Number(box.dataset.waiverId);
        if(box.checked)selected.add(id);else selected.delete(id);
        preview();
        results.querySelector('[data-waiver-id="'+id+'"]')?.focus({preventScroll:true});
      };
      reason.onchange=()=>{error.textContent=''};
      queueMicrotask(()=>{if(!input.value)input.focus()});
    }
    preview();
    function confirm(){
      const chosen=reason?.value||'',{rows,errors}=match();
      if(errors.length||!rows.length){
        error.textContent=errors.length?'请先处理下方提示的流水号，本批尚未保存':'请输入银行流水号';
        const unresolved=errors.find(([bank])=>(index.get(bank)||[]).length>1);
        const row=unresolved&&index.get(unresolved[0]).find(canWaive);
        if(row)results.querySelector('[data-waiver-id="'+row.id+'"]')?.focus();else input?.focus();
        return;
      }
      if(!Number.isSafeInteger(rows.reduce((n,r)=>n+waiverAmount(r),0))){error.textContent='合计金额超出范围，请分批处理';return}
      if(!undo&&!waiverReasons.includes(chosen)){
        error.textContent='请选择标记原因';PCUI.focusControl(reason);return;
      }
      const list=numbers(input?.value),confirmed=new Set(selected);
      return write(s=>{
        const current=ledger.view(s).flows,sources=new Map(s.flows.map(r=>[r.id,r])),at=now();
        if(!undo){
          const fresh=matchNumbers(list,bankIndex(current),confirmed);
          if(fresh.errors.length||fresh.rows.length!==rows.length||fresh.rows.some((r,i)=>r.id!==rows[i].id))
            fail('匹配的流水已变化，本批未保存，请重新打开核实');
        }
        for(const row of rows){
          const fresh=current.get(row.id);
          if(!selectableFlow(fresh,undo)||fresh.bank!==row.bank||fresh.store!==row.store||fresh.time!==row.time||fresh.terminal!==row.terminal||
            waiverAmount(fresh)!==waiverAmount(row)||fresh.waivers?.length!==row.waivers?.length)
            fail('流水 '+row.bank+' 状态或金额已变化，本批未保存，请重新勾选');
          const event={action:undo?'撤销标记':'无需认款',amount:waiverAmount(row),reason:undo?row.waiver.reason:chosen,by:reviewer,at};
          (sources.get(row.id).waivers??=[]).push(event);
        }
      },'已'+(undo?'撤销':'标记')+rows.length+' 笔流水',undefined,dialog);
    }
  }
  function relatedOrders(r){
    return unique(r.history.filter(c=>c.status==='已核对')
      .flatMap(c=>c.lines.filter(a=>a.flow===r.id).map(a=>a.order)));
  }
  function query(mode){
    const f=filters[mode]||{},bank=mode==='pos';
    const text=(name,label,type='text')=>`<input type="${type}" name="${name}" aria-label="${label}" placeholder="${label}" value="${e(f[name])}" ${type==='number'?'min="0" step="0.01"':''}>`;
    const select=(name,label,options)=>`<select name="${name}" data-filterable aria-label="${label}">${ctx.options(options,f[name],'全部'+label)}</select>`;
    const controls=select('store','门店',stores())+`<div class="mr-date" data-pc-label="${bank?'交易日期':'提交日期'}">${text('from','开始日期','date')}<span>至</span>${text('to','结束日期','date')}</div>`+
      (bank?select('source','渠道',unique([...Object.values(channels),...book.flows.map(r=>r.source)])):text('by','认款人'))+
      text('q',bank?'流水号 / 商户号 / 终端号':'认款编号 / 订单号 / 流水号','search')+text('min','最低金额','number')+text('max','最高金额','number')+
      (bank?select('status','流水状态',['待分发','待认领','已认领','无需认款',...legacyStates()]):
        select('status','认款状态',['已核对','已驳回',...(book.claims.some(c=>c.status==='待审核')||f.status==='未核对'?['未核对']:[])]));
    return queryModule(controls,call('search'),call('reset'))
      .replace('<div class="filterbar">',`<form id="pos-query" class="filterbar" onsubmit="event.preventDefault();UB.pos('search')">`)
      .replace('</div></div></section>','</div></form></section>').replaceAll('<button class=','<button type="button" class=');
  }
  function search(){
    const root=document.getElementById('pos-query'),f=Object.fromEntries(new FormData(root));
    if(root.querySelector('[aria-invalid=true]')||!root.checkValidity())return toast('请检查日期或金额格式');
    if(f.from&&f.to&&f.from>f.to)return toast('开始日期不能晚于结束日期');
    if(f.min&&f.max&&Number(f.min)>Number(f.max))return toast('最低金额不能大于最高金额');
    apply(f);
    return true;
  }
  function apply(f){
    filters[screen]=f;pages[screen]={page:1,size:pages[screen]?.size||20};ids.clear();refresh();
  }
  function filtered(mode){
    const f=filters[mode]||{},bank=mode==='pos';
    const list=bank?[...view.flows.values()]:[...book.claims];
    return list.reverse().filter(x=>{
      const date=(bank?x.time:x.at).slice(0,10);
      if(f.store&&x.store!==f.store||f.from&&date<f.from||f.to&&date>f.to||
        f.min&&x.amount<Math.round(f.min*100)||f.max&&x.amount>Math.round(f.max*100))return false;
      if(f.status&&f.status!==(bank?flowStatus(x):ledger.claimStatus(x)))return false;
      if(bank&&(f.source&&f.source!==x.source||f.batch&&f.batch!==x.batch))return false;
      if(!bank&&f.by&&!x.by.includes(f.by.trim()))return false;
      const haystack=bank?[x.merchant,x.terminal,x.bank,x.reference,x.branch]:['RL'+x.id,...x.lines.flatMap(a=>[order(a.order)?.order,flow(a.flow)?.bank])];
      return !f.q||haystack.join(' ').toLowerCase().includes(f.q.trim().toLowerCase());
    });
  }
  PCUI.registerPager('pos-list',({currentPage,pageSize})=>{pages[screen]={page:currentPage,size:pageSize};refresh()});
  function slice(mode){
    if(mode!==screen){screen=mode;ids.clear()}
    const p=pages[mode]??={page:1,size:20},rows=filtered(mode);
    p.page=Math.min(p.page,Math.max(1,Math.ceil(rows.length/p.size)));
    const offset=(p.page-1)*p.size;
    return {rows,visible:rows.slice(offset,offset+p.size),pager:companyPager(rows.length,p.page,p.size,'pos-list'),offset};
  }
  function selectPage(rows,label){
    const checked=rows.length&&rows.every(r=>ids.has(r.id));
    return `<input id="pos-all" type="checkbox" aria-label="${label}" ${rows.length?'':'disabled'} ${checked?'checked':rows.some(r=>ids.has(r.id))?'data-pc-indeterminate="true"':''} onchange="UB.pos('toggle',this)">`;
  }
  function legacyStates(){
    const states=new Set([...view.flows.values()].map(flowStatus));
    return ['部分认领','未核对'].filter(x=>states.has(x)||filters.pos?.status===x);
  }
  function bankPage(){
    const {rows,visible,pager,offset}=slice('pos'),f=filters.pos||{},undo=undoMode();
    const legacy=legacyStates().length>0;
    const buttons=button('导入 POS 流水','importFlows','primary')+(undo?'':button('批量修改归属门店','transfer'))+button(undo?'批量撤销标记':'批量标记无需认款','waiverDialog')+
      button('门店映射','mappings')+button('导出','exportList');
    const waived=rows.reduce((sum,r)=>sum+(r.waiver?.amount||0),0);
    const available=rows.reduce((sum,r)=>sum+(ledger.whole(r)?r.amount:0),0);
    const summary=`<div class="refund-summary">${f.batch?'批次 '+e(f.batch)+action('清除批次','reset'):''}
      <span>交易金额 <strong>¥${money(ledger.sum(rows))}</strong></span><span>可认领 <strong>¥${money(available)}</strong></span>
      <span>无需认款 <strong>¥${money(waived)}</strong></span>${waived&&!undo?action('查看已标记','waived'):''}
      ${action('待分发 '+book.flows.filter(r=>!r.store).length+' 笔','unmatched')}<span id="pos-selected">${ids.size?'已选 '+ids.size+' 笔':''}</span></div>`;
    const check=selectPage(visible.filter(r=>selectableFlow(r,undo)),undo?'选择本页已标记流水':'选择本页可操作流水');
    const headers=[check,'序号','银行流水号','关联订单','门店','交易时间','交易金额','状态',...(legacy?['可认领金额','已核对金额']:[]),'渠道','商户号 / 终端号','导入批次','操作'];
    const data=visible.map((r,i)=>{
      const reason=!r.store?'待分发流水请先设置门店映射':r.waiver?'已标记无需认款，筛选无需认款后可撤销':'已认领的流水请先在认款管理中驳回';
      const box=selectableFlow(r,undo)?`<input type="checkbox" data-pos-flow value="${r.id}" aria-label="选择流水 ${e(r.bank)}" ${ids.has(r.id)?'checked':''} onchange="UB.pos('toggle',this)">`:
        `<span title="${reason}"><input type="checkbox" disabled aria-label="${reason}"></span>`;
      const status=r.waiver?badge('无需认款')+'<div class="muted">'+e(r.waiver.reason)+'</div>':
        badge(flowStatus(r),!r.store?'red':!r.free&&!r.held?'green':'orange');
      return [box,offset+i+1,bankLinks([r.id]),relatedOrders(r).map(id=>orderLink(id)).join('<br>')||'—',
        e(r.store||'—'),e(r.time),money(r.amount),status,...(legacy?[r.store?money(r.free):'—',money(r.checked)]:[]),e(r.source),[r.merchant&&'商户 '+e(r.merchant),r.terminal&&'终端 '+e(r.terminal)].filter(Boolean).join('<br>'),e(r.batch),
        r.store?action('查看','flowDetail',r.id):action('去映射','editMap',0,r.id)];
    });
    return query('pos')+contentModule('POS 流水',summary+grid(headers,data,
      [44,54,162,146,102,152,90,115,...(legacy?[90,90]:[]),86,160,132,84])+pager,buttons,'ub-panel');
  }
  function toggle(input){
    const boxes=[...document.querySelectorAll('#main [data-pos-flow],#main [data-pos-claim]:enabled')];
    for(const box of boxes){
      if(input.id==='pos-all'){box.checked=input.checked;PCUI.syncControl(box)}
      if(box.checked)ids.add(Number(box.value));else ids.delete(Number(box.value));
    }
    const all=document.getElementById('pos-all');
    all.checked=boxes.length>0&&boxes.every(x=>x.checked);
    all.indeterminate=!all.checked&&boxes.some(x=>x.checked);
    PCUI.syncControl(all);
    document.getElementById('pos-selected').textContent=ids.size?'已选 '+ids.size+' 笔':'';
  }
  PCUI.register('[data-claim-more]',owner=>{
    const id=Number(owner.dataset.claimMore);
    const items=[PCUI.dom.button('驳回',()=>actions.reject(id))];
    if(checked(claim(id)))items.push(PCUI.dom.button('业绩时间',()=>editPerformance(id)));
    owner.dataset.pcReady='menu';
    PCUI.dom.menu(owner,items,'更多操作');
  });
  function claimActions(c){
    const more=`<button type="button" class="btn text pc-icon-only" data-claim-more="${c.id}" title="更多操作" aria-label="更多操作">
      <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path stroke-width="4" d="M4 12h.1M12 12h.1M20 12h.1"/></svg></button>`;
    return ctx.actions(action('详情','review',c.id),checked(c)||c.status==='待审核'?more:'');
  }
  function reviewPage(){
    const {rows,visible,pager,offset}=slice('review');
    const heads=[selectPage(visible.filter(checked),'选择本页已核对认款'),'序号','认款编号','门店','认款人','接待销售','认款时间','关联订单','银行流水号','认款金额','业绩时间','是否算薪','状态','操作'];
    const html=grid(heads,visible.map((c,i)=>{
      const box=`<input type="checkbox" data-pos-claim value="${c.id}" aria-label="选择认款 RL${c.id}" ${checked(c)?'':'disabled title="仅已核对认款可设置算薪"'} ${ids.has(c.id)?'checked':''} onchange="UB.pos('toggle',this)">`;
      return [box,offset+i+1,'RL'+c.id,e(c.store),e(c.by),e(salesOf(c)),e(c.at),
        unique(c.lines.map(a=>a.order)).map(id=>orderLink(id)).join('<br>'),
        bankLinks(c.lines.map(a=>a.flow)),money(c.amount),checked(c)?e(performanceTime(c)||'—'):'—',e(claimPayroll(c)),claimBadge(c),claimActions(c)];
    }),[44,54,86,110,76,88,162,154,172,88,162,88,80,100]);
    const approved=rows.filter(checked);
    const summary=`<div class="refund-summary"><span>已核对 ${approved.length} 笔 <strong>¥${money(ledger.sum(approved))}</strong></span>
      <span>已驳回 ${rows.filter(c=>c.status==='已驳回').length} 笔</span>
      <span id="pos-selected" aria-live="polite">${ids.size?'已选 '+ids.size+' 笔':''}</span></div>`;
    return query('review')+contentModule('认款管理',summary+html+pager,button('批量设置算薪','payroll')+button('导出','exportList'),'ub-panel');
  }
  function exportList(){
    const rows=filtered(screen);
    if(screen==='pos'){
      const legacy=legacyStates().length>0;
      ctx.exportCSV('POS流水',['银行流水号','渠道','商户号','终端号','交易参考号','门店','交易时间','交易金额',...(legacy?['已核对','可认领']:[]),'状态','关联订单','批次','无需认款金额','标记原因','标记备注','标记人','标记时间'],
      rows.map(r=>[r.bank,r.source,r.merchant,r.terminal,r.reference||'',r.store,r.time,money(r.amount),...(legacy?[money(r.checked),r.store?money(r.free):'']:[]),flowStatus(r),
        relatedOrders(r).map(id=>order(id)?.order||'—').join('、'),r.batch,money(r.waiver?.amount||0),r.waiver?.reason,r.waiver?.note,r.waiver?.by,r.waiver?.at]));
    }else ctx.exportCSV('POS认款记录',['认款编号','门店','认款人','接待销售','认款时间','订单号','银行流水号','认款金额','业绩时间','是否算薪','状态','最近操作人','操作时间','操作说明','认款备注'],
      rows.flatMap(c=>c.lines.map(a=>{
        const event=visibleEvents(c).at(-1);
        return ['RL'+c.id,c.store,c.by,salesOf(c),c.at,order(a.order)?.order,flow(a.flow)?.bank,money(a.amount),checked(c)?performanceTime(c):'',claimPayroll(c),ledger.claimStatus(c),event?.by,event?.at,eventText(event),c.note];
      })));
  }
  const actions={reload,review,orderDetail,flowDetail,waiverDialog,transfer,toggle,search,exportList,payroll,
    reject(id){review(id,true);topPanel()?.querySelector('textarea')?.focus()},
    waived:()=>apply({...filters.pos,status:'无需认款'}),reset:()=>apply({}),unmatched:()=>apply({status:'待分发'}),batchFlows(batch){close();apply({batch})},
  };
  return {enter,leave,wait,receipts,bankLinks,manualCheck,bankPage,reviewPage,clear(){screen='';ids.clear()},
    dispatch:(name,...args)=>Object.hasOwn(actions,name)?actions[name](...args):importAction(name,...args)};
}
