// POS ledger v1. This block is also embedded in V3 for standalone use.
// One IndexedDB transaction covers both sides of each allocation.
function createPosLedger(){
  'use strict';
  const dbName='weid-pos-reconciliation-v1',mobileKey='weidong-v3-standalone-release-1',pcKey='weidong-unified-backend-v1';
  const now=()=>new Date().toLocaleString('sv-SE',{timeZone:'Asia/Shanghai'});
  const elapsedDays=at=>Math.floor((Date.parse(now().slice(0,10))-Date.parse(String(at).slice(0,10)))/86400000);
  const fail=message=>{throw Error(message)};
  function cents(value){
    const s=String(value??'').trim();
    if(!/^\d+(?:\.\d{1,2})?$/.test(s))return null;
    const [a,b='']=s.split('.'),v=Number(a)*100+Number(b.padEnd(2,'0'));
    return Number.isSafeInteger(v)&&v>0?v:null;
  }
  const money=n=>(n/100).toFixed(2);
  const sum=rows=>rows.reduce((n,x)=>n+x.amount,0);
  function initial(){
    const date=now().slice(0,10),at=date+' 09:00',prefix=date.replaceAll('-','');
    const mappings=['上海徐汇店','上海静安店','上海浦东店'].map((store,i)=>({
      id:i+1,merchant:'89831000000000'+(i+1),store,active:true,operator:'示例',at,rev:1
    }));
    const flows=[50000,38000,68000,128000,26800,98000].map((amount,i)=>{
      const map=mappings[i<5?0:1];
      return {id:i+1,bank:'DEMO'+prefix+('00'+(i+1)),amount,time:date+' '+['10:12','10:15','11:06','12:25','13:18','14:00'][i],
        merchant:map.merchant,store:map.store,source:i%2?'银盛':'银联',terminal:'T0'+(1+i%2),batch:'示例',note:''};
    });
    const orders=[88000,68000,39800,26800,98000].map((amount,i)=>({
      id:1000000+i,order:'POS'+prefix+'0'+(i+1),member:'POS00'+(i+1),name:['柳晴','苏宁宁','林静宜','徐玲','周芹'][i],
      amount,base:0,owner:i===3?'ad-lsf':'workbench',employee:i===3?'梁淑芬':'邱焕灯',
      store:mappings[i===4?1:0].store,completed:date+' '+['10:10','11:05','12:24','13:15','13:58'][i],demo:true
    }));
    return {version:1,revision:0,mappings,flows,orders,batches:[],claims:[]};
  }
  // Upgrade existing demo ledgers once, without changing any open balances.
  function upgrade(s){
    let changed=false;
    if(!Object.hasOwn(s,'manual')){s.manual=[];changed=true}
    if(!Array.isArray(s.manual))fail('手工核对记录格式异常');
    if(!s.approvedSample&&s.orders.some(o=>o.demo)){
      const date=now().slice(0,10),prefix=date.replaceAll('-',''),at=date+' 08:42';
      const id=1000000+s.orders.length,flow=s.flows.length+1,store='上海徐汇店',amount=32800;
      const owner='workbench',by='邱焕灯';
      s.orders.push({id,order:'POS'+prefix+'A1',member:'POSA1',name:'方欣',amount,store,owner,employee:by,base:0,completed:date+' 08:35',demo:true});
      s.flows.push({id:flow,bank:'DEMO'+prefix+'A01',amount,time:date+' 08:36',store,source:'银联贝颜',terminal:'T01',merchant:'',batch:'示例',note:''});
      s.claims.push({id:s.claims.length+1,store,owner,by,at,amount,note:'',lines:[{order:id,flow,amount}],automatic:true,status:'已核对',demo:true,
        events:[{at,by,status:'已认款',note:''},{at,by:'系统',status:'已核对',note:'订单与流水金额一致，自动核对'}]});
      s.approvedSample=true;changed=true;
    }
    return changed;
  }
  // Keep all-channel order totals separate from the POS amount.
  function orderInfo(o){
    if(!o.demo||o.info)return o.info||{};
    const index=['POS001','POS002','POS003','POS004','POS005'].indexOf(o.member);
    const intent=['M10','皮肤护理','S10','美牙','Z10'][index]||'皮肤护理';
    const name=['微针种植','深层清洁护理','肌肤修护护理','牙齿护理','水光补水护理'][index]||'舒缓修护护理';
    return {intent,arrival:o.completed,sales:index%2?'林悦':'陈丹丹',team:index%2?'梁淑芬':'',status:'已完成',
      deposit:0,paid:o.amount,debt:0,total:o.amount,items:[[name,1,o.amount]]};
  }
  const value=n=>n==null||n===''||!Number.isFinite(+n)?null:Math.round(n*100);
  function snapshot(o){
    return {intent:o.intent,arrival:o.arrival?.replace('T',' '),created:o.created,sales:o.sales,team:o.team,status:o.status,
      deposit:value(o.deposit),paid:value(o.paid),debt:value(o.debt),total:value(o.total),
      items:(o.items||[]).map(x=>[x.name,x.quantity,value(x.price)])};
  }
  // Read only explicitly recorded POS payments. Card, online and refund entries stay separate.
  function syncOrders(s){
    const mobile=JSON.parse(localStorage.getItem(mobileKey)||'null');
    const pc=JSON.parse(localStorage.getItem(pcKey)||'null');
    const existing=new Map(s.orders.filter(o=>o.sourceKey).map(o=>[o.sourceKey,o]));
    const seen=new Set();
    let changed=false;
    function add(sourceKey,fields,problem=''){
      if(seen.has(sourceKey))problem='订单支付记录重复';
      seen.add(sourceKey);
      let o=existing.get(sourceKey);
      if(!o){
        o={...fields,sourceKey,id:1000000+s.orders.length};
        s.orders.push(o);existing.set(sourceKey,o);changed=true;
      }
      // PC source rows are immutable. A correction overlays their original POS amount.
      if(o.legacyId!=null&&fields.amount===o.corrections?.[0]?.before)fields.amount=o.amount;
      if(fields.split!==undefined&&!!o.split!==fields.split){o.split=fields.split;changed=true}
      if(o.amount!==fields.amount||o.base!==fields.base)problem='订单金额变动';
      if(o.owner!==fields.owner||o.store!==fields.store||o.order!==fields.order)problem='订单归属变动';
      if(fields.info&&o.order===fields.order&&o.owner===fields.owner&&o.store===fields.store&&JSON.stringify(o.info)!==JSON.stringify(fields.info)){
        o.info=fields.info;changed=true;
      }
      if((o.problem||'')!==problem){o.problem=problem;changed=true}
    }
    for(const row of pc?.otherReceipts||[]){
      if(row.method!=='pos机')continue;
      const owner=({'梁淑芬':'ad-lsf','林悦':'ad-ly','黄伟健':'ad-hwj'})[row.teacher]||'legacy-'+row.teacher;
      add('pc:'+row.id,{legacyId:row.id,order:row.order,member:row.member,name:row.name,phone:row.phone,employee:row.teacher,
        owner,store:row.store,completed:row.completed,amount:row.amount,base:row.checked});
    }
    const customers=new Map((mobile?.customers||[]).map(c=>[c.id,c]));
    for(const order of mobile?.orders||[]){
      // Repeated POS payments on a V3 order settle together. Preserve already split historical rows.
      const payments=(order.payments||[]).filter(p=>p.posActor&&p.method==='POS支付（记账）').reverse();
      const prior=payments.filter(p=>existing.has('v3:'+p.refundPaymentId));
      const split=prior.length>1;
      for(const p of split?payments:payments.length?[prior[0]||payments[0]]:[]){
        const parts=split?[p]:payments,amounts=parts.map(x=>cents(x.amount));
        const c=customers.get(order.cid),amount=amounts.every(Boolean)?amounts.reduce((n,x)=>n+x,0):0;
        const previous=existing.get('v3:'+p.refundPaymentId);
        if(previous&&!split&&previous.problem==='订单未完成'&&(previous.amount!==amount||order.status==='已完成')){
          previous.amount=amount;previous.completed=order.settled||p.time;changed=true;
        }
        const problem=!c?'客户不存在':new Set(parts.map(x=>x.refundPaymentId)).size!==parts.length?'支付记录重复':!Number.isSafeInteger(amount)||!amount?'POS 金额异常':['已取消','流退','已流退','到店流退'].includes(order.status)?'订单已取消或流退':
          order.status!=='已完成'?'订单未完成':(order.refunds||[]).some(r=>!['已撤销','已拒绝'].includes(r.status))?'订单存在退款申请':'';
        add('v3:'+p.refundPaymentId,{info:snapshot(order),split,order:order.id,member:String(c?.memberId||order.cid),name:c?.name||'—',phone:c?.phone||'',
          employee:p.posActor.name,owner:p.posActor.id,store:order.store,completed:order.settled||p.time,amount:amount||0,base:0},problem);
      }
    }
    for(const [key,o] of existing)if(!seen.has(key)&&o.problem!=='支付记录缺失'){o.problem='支付记录缺失';changed=true}
    return changed;
  }
  let connection,channel;
  try{channel=new BroadcastChannel(dbName)}catch{}
  async function connect(){
    if(connection)return connection;
    connection=new Promise((resolve,reject)=>{
      const req=indexedDB.open(dbName,1);
      req.onupgradeneeded=()=>req.result.createObjectStore('ledger');
      req.onerror=()=>reject(req.error);
      req.onblocked=()=>reject(Error('POS 数据库被占用，请关闭旧页面后重试'));
      req.onsuccess=()=>{const db=req.result;db.onversionchange=()=>{db.close();connection=null};resolve(db)};
    });
    try{return await connection}catch(err){connection=null;throw err}
  }
  async function transact(edit){
    const db=await connect();
    return new Promise((resolve,reject)=>{
      const tx=db.transaction('ledger','readwrite'),store=tx.objectStore('ledger'),get=store.get(1);
      let state,dirty=false,cause;
      tx.onabort=()=>reject(cause||tx.error||Error('POS 数据未保存'));
      tx.oncomplete=()=>{
        if(dirty)try{channel?.postMessage(state.revision)}catch{}
        resolve(state);
      };
      get.onsuccess=()=>{
        try{
          state=get.result===undefined?initial():get.result;
          if(state?.version!==1||!Number.isSafeInteger(state.revision)||!['mappings','flows','batches','orders','claims'].every(k=>Array.isArray(state[k])))
            fail('POS 账簿格式不兼容，原始记录已保留');
          dirty=upgrade(state);
          dirty=syncOrders(state)||dirty||get.result===undefined;
          dirty=settleMatchedClaims(state)||dirty;
          if(edit){edit(state);dirty=true}
          if(dirty){state.revision++;store.put(state,1)}
        }catch(err){cause=err;tx.abort()}
      };
    });
  }
  // Only settle legacy submissions that meet today's whole-payment rules.
  // Leave other submissions and their reservations intact for finance.
  function settleMatchedClaims(s){
    const pending=s.claims.filter(c=>c.status==='待审核');
    if(!pending.length)return false;
    const v=view(s),at=now();
    const reserved=(r,store,amount)=>!!r&&!!store&&r.store===store&&!r.problem&&!r.split&&!r.waiver&&
      !r.checked&&r.free===0&&r.held===amount&&r.amount===amount&&Number.isSafeInteger(amount)&&amount>0;
    let changed=false;
    for(const c of pending){
      if(!Array.isArray(c.lines)||!Array.isArray(c.events))fail('历史认款格式异常，原始记录已保留');
      const orderId=c.lines[0]?.order;
      if(!c.lines.length||sum(c.lines)!==c.amount||!reserved(v.orders.get(orderId),c.store,c.amount))continue;
      if(new Set(c.lines.map(a=>a.flow)).size!==c.lines.length||
        !c.lines.every(a=>a.order===orderId&&reserved(v.flows.get(a.flow),c.store,a.amount)))continue;
      c.status='已核对';
      c.automatic=true;
      c.events.push({at,by:'系统',status:c.status,note:'历史认款金额一致，自动核对'});
      changed=true;
    }
    return changed;
  }
  const claimStatus=c=>c.status==='待审核'?'未核对':c.status;
  // Derive balances from the allocation lines; a rejection simply releases the reservation.
  function view(s){
    const prepare=(r,checked=0)=>({...r,checked,held:0,free:r.amount-checked,history:[]});
    const orders=new Map(s.orders.map(r=>[r.id,prepare(r,r.base)]));
    for(const o of orders.values())o.info=orderInfo(o);
    const flows=new Map(s.flows.map(r=>[r.id,prepare(r)]));
    for(const x of s.manual){
      if(!x.pos)continue;
      const o=orders.get(x.id);
      if(!o||!Number.isSafeInteger(x.amount)||x.amount<=0)fail('手工核对记录异常');
      o.free-=x.amount;o.checked+=x.amount;
      (o.manual??=[]).push(x);
    }
    for(const c of s.claims)for(const a of c.lines){
      for(const r of [orders.get(a.order),flows.get(a.flow)]){
        if(!r)continue;
        if(r.history.at(-1)!==c)r.history.push(c);
        if(c.status==='已驳回')continue;
        if(c.status==='待审核')r.held+=a.amount;else r.checked+=a.amount;
        r.free-=a.amount;
      }
    }
    // Finance may close only the unclaimed balance. It never counts as a payment on an order.
    for(const r of flows.values()){
      const last=r.waivers?.at(-1);
      if(!last||last.action==='撤销标记')continue;
      if(!['无需认款','无需认领'].includes(last.action)||!Number.isSafeInteger(last.amount)||last.amount<=0)
        fail('流水 '+r.bank+' 的财务标记异常，原始记录已保留');
      r.waiver=last;
      r.free-=last.amount;
    }
    return {orders,flows};
  }
  function flowStatus(r){
    if(!r.store)return '待分发';
    if(r.waiver)return '无需认款';
    if(r.held)return '未核对';
    if(!r.free)return '已认领';
    return r.checked?'部分认领':'待认领';
  }
  function status(r){
    if(r.problem)return '订单异常';
    if(!r.free&&!r.held)return '已核对';
    if(r.held)return '未核对';
    return r.checked?'部分核对':'待认领';
  }
  // One settlement per order. Both screens use the same eligibility and cent checks.
  function whole(r){
    return !!r?.store&&!r.split&&!r.problem&&!r.waiver&&!r.checked&&!r.held&&r.amount>0&&r.amount===r.free;
  }
  function allocate(orders,flows){
    if(orders.length!==1)fail('每次只能认款一笔订单');
    if(!flows.length)fail('请选择本店流水');
    if(new Set(flows.map(x=>x.id)).size!==flows.length)fail('请勿重复选择流水');
    if([...orders,...flows].some(x=>!Number.isSafeInteger(x.amount)||x.amount<=0||x.free!==x.amount))fail('订单和流水必须整笔认款');
    if(!Number.isSafeInteger(sum(flows))||orders[0].amount!==sum(flows))fail('流水合计必须与订单 POS 记账金额完全一致');
    return flows.map(f=>({order:orders[0].id,flow:f.id,amount:f.amount}));
  }
  function submit(s,actor,orders,flows,note){
    if(actor?.id!=='workbench'||!actor.store)fail('仅本店店长可认款');
    const lines=allocate(orders,flows),v=view(s);
    for(const [items,map,kind] of [[orders,v.orders,'订单'],[flows,v.flows,'流水']]){
      for(const x of items){
        const r=map.get(x.id);
        if(!r||r.store!==actor.store)fail(kind+'不属于当前门店');
        if(!whole(r)||r.amount!==x.amount||x.revision!==undefined&&x.revision!==(r.corrections?.length||0))
          fail(kind+'状态或金额已变化，请重新选择');
      }
    }
    const at=now(),o=v.orders.get(orders[0].id);
    s.claims.push({id:s.claims.length+1,store:actor.store,owner:actor.id,by:actor.name,sales:o.info.sales||o.employee,at,note,lines,
      amount:sum(lines),automatic:true,status:'已核对',events:[{at,by:actor.name,status:'已认款',note},
        {at,by:'系统',status:'已核对',note:'订单与流水金额一致，自动核对'}]});
  }
  return {transact,view,whole,submit,allocate,status,claimStatus,flowStatus,cents,money,sum,now,elapsedDays,fail,mobileKey,pcKey,
    subscribe(callback){if(channel)channel.onmessage=()=>callback()}};
}

;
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

;
/* Original payments stay in management storage. Both reconciliation paths use
 * the same ledger for amounts in cents and pending reservations. */
function createFinanceReceipts(ctx) {
  'use strict';
  const {e,b,link,unique,refresh,selected,open,close,redraw,stack,topPanel,error,
    field,form,section,details,companyPager,save,stamp,today}=ctx;
  const methods=['pos机','抖音收款','现金','美团','合作银行收款'];
  const dates=[['completed','完成时间'],['received','收款时间'],['performance','业绩时间']];
  const keywords=[['name','姓名'],['phone','手机'],['member','会员号'],['operator','操作人'],['order','订单号'],['bank','银行流水号'],['claimant','认款人']];
  const columns=[
    ['name','客户信息',112],['member','会员号',92],['order','订单号',164],
    ['store','门店',110],['completed','收支时间',152],['method','支付方式',106],
    ['bank','银行流水号',184],['external','外部单号/券码',160],['amount','金额',96],['checked','已核对金额',106],
    ['claimed','认款金额',104],['available','可核对金额',106],['checkMethod','核对方式',140],['teacher','开单老师',94],['claimant','认款人',94],['status','状态',108],['operator','操作人',90],
    ['payroll','是否算薪',88],['received','收款时间',152],['performance','业绩时间',152]
  ];
  const pad=n=>String(n).padStart(2,'0');
  const day=d=>`${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`;
  const yuan=cents=>(cents/100).toFixed(2);
  const total=(rows,key)=>rows.reduce((sum,row)=>sum+row[key],0);
  const complete=row=>row.amount===row.checked;
  const available=r=>r.pos?r.pos.free:r.amount-r.checked;
  const pos=createFinancePos(ctx,payrollDialog);
  const data=pos.receipts;
  const state={expanded:false,status:'未核对',page:1,size:10,more:{}};
  let draft,applied;

  function range(label){
    const start=new Date(today()+'T12:00'),end=new Date(start);
    if(label==='上月'||label==='本月'){
      start.setDate(1);
      if(label==='上月')start.setMonth(start.getMonth()-1);
      end.setFullYear(start.getFullYear(),start.getMonth()+1,0);
    }else if(label==='昨天'){
      start.setDate(start.getDate()-1);
      end.setTime(start.getTime());
    }else if(label==='本周'){
      start.setDate(start.getDate()-(start.getDay()+6)%7);
      end.setTime(start.getTime());
      end.setDate(start.getDate()+6);
    }
    return {from:day(start),to:day(end)};
  }
  function defaults(){
    return {...range('本月'),dateKind:'completed',keywordKind:'name',keyword:'',
      method:[],district:[],area:[],store:[]};
  }
  function seed(){
    const stores=[
      ['顾伟大区','腾峰区域','上海徐汇店','梁淑芬'],['慧娟大区','华东区域','南京浦口店','林静芳'],
      ['慧娟大区','梅梅区域','常州天宁店','高敏'],['顾伟大区','腾峰区域','上海松江店','陆佳'],
      ['慧娟大区','华东区域','昆山玉山店','赵雅琪'],['琳淋大区','西南区域','成都锦江店','张舒婷'],
      ['顾伟大区','文莉区域','杭州西湖店','苏晨'],['慧娟大区','华东区域','扬州邗江店','孙美玲']
    ];
    const names=['陈晓晴','吴悦','李沐秋','徐蔓','沈南星','赵琳','金美玲','杨依','夏雨桐',
      '钱舒','高璐','刘嘉宁','许安琪','周伊','蒋思遥','张馨','胡薇','孙静','郑萌','林瑶'];
    const amounts=[88000,26800,58000,39800,128000,9800,36800,18800,59800,68000,19900,28800,99800,120000,26800,29800,16800,68000,65800,39900];
    return names.map((name,i)=>{
      const [district,area,store,teacher]=stores[i%stores.length],date=new Date(today()+'T12:00');
      if(i>=17)date.setDate(0);
      date.setDate(Math.max(1,date.getDate()-(i%17)));
      const prefix=day(date),time=pad(16-i%7)+':'+pad((49+i*7)%60),done=i%4===3;
      const number=prefix.slice(2).replaceAll('-','')+time.replace(':','');
      return {id:i+1,name,member:String(120343+i),phone:'1380000'+String(1001+i),
        district,area,store,teacher,order:number+(101261+i),external:number+(240791+i),
        method:methods[i%methods.length],amount:amounts[i],checked:done?amounts[i]:0,
        completed:prefix+' '+time,performance:prefix+' '+pad(17-i%7)+':00',
        received:done?prefix+' '+time:'',operator:done?'张三':'',payroll:done?'算薪':''};
    });
  }
  function init(){
    if(!Object.hasOwn(ctx.data,'otherReceipts'))ctx.data.otherReceipts=seed();
    const fields=['name','member','phone','district','area','store','teacher','order','external',
      'method','completed','received','performance','operator','payroll'];
    const base=ctx.data.otherReceipts;
    if(!Array.isArray(base)||base.some(r=>!Number.isSafeInteger(r?.id)||r.id<1||
      fields.some(field=>typeof r[field]!=='string')||
      !Number.isSafeInteger(r.amount)||!Number.isSafeInteger(r.checked)||r.amount<=0||
      r.checked<0||r.checked>r.amount)||new Set(base.map(r=>r.id)).size!==base.length)
      throw Error('其他收款数据格式不兼容，原记录已保留');
    if(ctx.data.receiptHiddenColumns!==undefined&&!Array.isArray(ctx.data.receiptHiddenColumns))
      throw Error('其他收款列设置无法读取，原记录已保留');
    draft=defaults();
    applied=clone(draft);
  }

  // Only submitted conditions affect totals, selections and exports.
  const inGroup=(r,filters,key)=>!filters[key].length||filters[key].includes(r[key]);
  function results(){
    const f=applied,term=f.keyword.trim().toLowerCase();
    const all=data().filter(r=>{
      const date=r[f.dateKind].slice(0,10);
      return ((!f.from&&!f.to)||date&&(!f.from||date>=f.from)&&(!f.to||date<=f.to))&&
        (!term||(r[f.keywordKind]||'').toLowerCase().includes(term))&&
        ['method','district','area','store'].every(key=>inGroup(r,f,key));
    });
    const rows=all.filter(r=>state.status==='全部'||complete(r)===(state.status==='已核对'));
    state.page=Math.min(state.page,Math.max(1,Math.ceil(rows.length/state.size)));
    const offset=(state.page-1)*state.size;
    return {all,rows,offset,visible:rows.slice(offset,offset+state.size)};
  }
  function groupOptions(){
    const groups=[['method','收款方式',methods]];
    if(state.expanded){
      let candidates=data();
      for(const [key,label] of [['district','门店大区'],['area','门店区域'],['store','门店名称']]){
        const values=unique(candidates.map(r=>r[key]));
        draft[key]=draft[key].filter(value=>values.includes(value));
        groups.push([key,label,values]);
        candidates=candidates.filter(r=>inGroup(r,draft,key));
      }
    }
    return groups.map(([key,label,values])=>({key,label,value:draft[key],
      expanded:values.length<=6||state.more[key],options:values.map(value=>({value,label:value}))}));
  }
  function optionsEvent(event){
    if(!event.target.matches('[data-receipt-options]'))return;
    const {key,value}=event.detail;
    if(event.type==='pc-options-expand')state.more[key]=value;
    else{
      draft[key]=value;
      if(key==='district'||key==='area')refresh();
    }
  }
  function enter(){
    pos.enter();
    document.addEventListener('pc-options-change',optionsEvent);
    document.addEventListener('pc-options-expand',optionsEvent);
  }
  function leave(){
    pos.leave();
    document.removeEventListener('pc-options-change',optionsEvent);
    document.removeEventListener('pc-options-expand',optionsEvent);
    if(ctx.views.finance==='receipts')selected.clear();
  }
  function segments(label,name,items,value,change=''){
    return `<div class="pc-segmented" role="radiogroup" aria-label="${label}" data-pc-label="${label}">${items.map(([id,text])=>
      `<label><input type="radio" name="${name}" aria-label="${text}" value="${id}" ${value===id?'checked':''} ${change}><span>${text}</span></label>`).join('')}</div>`;
  }
  function searchForm(){
    const f=draft;
    const controls=segments('时间类型','dateKind',dates,f.dateKind)+
      `<div class="mr-date" data-pc-label="时间范围"><input type="date" aria-label="开始日期" name="from" value="${f.from}"><span>至</span><input type="date" aria-label="结束日期" name="to" value="${f.to}"></div>
      <div class="refund-quick">${['上月','昨天','今天','本周','本月'].map(x=>link(x,`UB.receiptQuick('${x}')`)).join('')}</div>
      <div class="refund-keyword" data-pc-label="关键词"><select name="keywordKind" aria-label="关键词类型">${ctx.options(keywords,f.keywordKind)}</select><input name="keyword" aria-label="关键词" type="search" placeholder="请输入关键词" value="${e(f.keyword)}"></div>
      <div data-receipt-options data-pc-options="${e(JSON.stringify(groupOptions()))}"></div>`;
    const more=state.expanded?'收起':('展开更多'+(['district','area','store'].some(key=>draft[key].length)?'（已筛选）':''));
    return queryModule(controls,'UB.receiptSearch()','UB.receiptSearch(true)')
      .replace('<div class="filterbar">','<form class="filterbar" id="receipt-search" oninput="UB.receiptDraft(this)" onchange="UB.receiptDraft(this)" onsubmit="event.preventDefault();UB.receiptSearch()">')
      .replace('</div></div></section>',link(more,'UB.receiptMore()')+'</div></form></section>')
      .replaceAll('<button class=','<button type="button" class=');
  }
  function receiptDraft(formEl){Object.assign(draft,Object.fromEntries(new FormData(formEl)))}
  function receiptMore(){state.expanded=!state.expanded;refresh()}
  function receiptQuick(label){Object.assign(draft,range(label));refresh()}
  function receiptSearch(reset=false){
    if(reset){
      draft=defaults();
      state.status='未核对';
      state.expanded=false;
      state.more={};
    }else{
      const root=document.getElementById('receipt-search');
      if(root.querySelector('.pc-date-display[aria-invalid=true]'))return toast('请填写有效日期');
      receiptDraft(root);
      if(draft.from&&draft.to&&draft.from>draft.to)return toast('开始日期不能晚于结束日期');
    }
    applied=clone(draft);
    receiptStatus(state.status);
  }
  function receiptStatus(value){
    const focused=document.activeElement?.name==='receiptStatus';
    selected.clear();
    state.page=1;state.status=value;
    refresh();
    if(focused)document.querySelector('[name=receiptStatus]:checked')?.focus({preventScroll:true});
  }
  PCUI.registerPager('other-receipts',({currentPage,pageSize})=>{
    state.page=currentPage;state.size=pageSize;refresh();
  });

  function value(row,key){
    if(key==='claimed')return yuan(row.claimed||0);
    if(key==='available')return yuan(available(row));
    if(key==='checkMethod')return row.pos?row.checkMethod||'—':row.checked?'财务核对':'—';
    if(key==='status')return complete(row)?'已核对':row.pos?.problem?'订单异常':row.checked?'部分核对':'未核对';
    if(key==='amount'||key==='checked')return yuan(row[key]);
    return row[key]||'—';
  }
  function cell(row,key){
    const text=value(row,key);
    if(key==='bank'&&row.pos)return pos.bankLinks(row.links);
    if(key==='status')return badge(text,complete(row)?'green':['已驳回','订单异常'].includes(text)?'red':'orange');
    if(key==='name'||key==='order')return link(e(text),`UB.receiptDetail(${row.id},'${key}')`);
    return e(text);
  }
  function grid(headers,widths,rows){
    return table(headers,rows).replace('<table>',`<table><colgroup>${widths.map(w=>`<col style="width:${w}px">`).join('')}</colgroup>`);
  }
  function checkbox(label,checked,handler,attrs=''){
    return `<input type="checkbox" aria-label="${e(label)}" ${checked?'checked':''} onchange="${handler}" ${attrs}>`;
  }
  function page(){
    const waiting=pos.wait();
    if(waiting)return waiting;
    if(ctx.views.finance==='pos')return pos.bankPage();
    if(ctx.views.finance==='review')return pos.reviewPage();
    const status=segments('核对状态','receiptStatus',['全部','未核对','已核对'].map(s=>[s,s]),state.status,'onchange="UB.receiptStatus(this.value)"');
    pos.clear();
    const {all,rows,visible,offset}=results();
    const checked=total(all,'checked'),remaining=total(all,'amount')-checked;
    const summary=`<div class="refund-summary"><span>已核对金额 <strong>¥${yuan(checked)}</strong></span><span>未核对金额 <strong>¥${yuan(remaining)}</strong></span>
      <span id="receipt-picked" aria-live="polite">${selected.size?'已选 '+selected.size+' 条':''}</span></div>`;

    const buttons=b('导出','UB.receiptExport()')+b('导入','UB.receiptImport()','primary')+
      b('批量核对','UB.receiptCheck()','primary')+b('批量设置算薪','UB.receiptPayroll()')+b('自定义','UB.receiptColumns()');
    const cols=columns.filter(([key])=>!ctx.data.receiptHiddenColumns?.includes(key));
    const pickedCount=visible.filter(r=>selected.has(r.id)).length;
    const selectAll=checkbox('选择本页收款记录',pickedCount&&pickedCount===visible.length,
      'UB.receiptPick(this.checked)','id="receipt-all" '+(!visible.length?'disabled':
        pickedCount&&pickedCount<visible.length?'data-pc-indeterminate="true"':''));
    const body=visible.map((r,i)=>[
      checkbox('选择收款 '+r.order,selected.has(r.id),`UB.receiptPick(this.checked,${r.id})`,`data-payment="${r.id}"`),
      offset+i+1,...cols.map(([key])=>cell(r,key)),
      complete(r)||!available(r)||r.pos?.problem?link('查看',`UB.receiptDetail(${r.id})`):link('核对',`UB.receiptCheck(${r.id})`)
    ]);
    if(visible.length)body.unshift(['','',...cols.map(([key])=>{
      if(key==='name')return '<strong>单页合计</strong>';
      if(key==='amount'||key==='checked')return `<strong>${yuan(total(visible,key))}</strong>`;
      return '';
    }),'']);
    const list=grid([selectAll,'序号',...cols.map(c=>c[1]),'操作'],[42,56,...cols.map(c=>c[2]),76],body);
    const pager=companyPager(rows.length,state.page,state.size,'other-receipts',[10,20,30,50,100]);
    return searchForm()+contentModule(status,summary+list+pager,buttons,'ub-panel');
  }
  function receiptPick(on,id){
    const boxes=[...document.querySelectorAll('#main [data-payment]')];
    boxes.forEach(box=>{
      const key=Number(box.dataset.payment);
      if(id&&key!==id)return;
      box.checked=on;
      if(on)selected.add(key);else selected.delete(key);
    });
    const all=document.getElementById('receipt-all'),count=boxes.filter(box=>box.checked).length;
    all.checked=count===boxes.length;
    all.indeterminate=count>0&&!all.checked;
    document.getElementById('receipt-picked').textContent=selected.size?'已选 '+selected.size+' 条':'';
  }
  function picked(id){
    return results().rows.filter(row=>id?row.id===id:selected.has(row.id));
  }
  function receiptDetail(id,kind){
    const row=data().find(r=>r.id===id);
    if(row.pos&&kind!=='name')return pos.dispatch('orderDetail',row.pos.id);
    const info=details([['客户姓名',e(row.name)],['手机',e(row.phone)],['会员号',e(row.member)],
      ['门店',e(row.store)],['门店区域',e([row.district,row.area].filter(Boolean).join(' / ')||'—')]]);
    const payment=details(columns.slice(2).filter(c=>c[0]!=='store').map(([key,label])=>[label,e(value(row,key))]));
    open(kind==='name'?'客户信息':kind==='order'?'订单详情':'其他收款详情',
      kind==='name'?info:info+payment+details([['最近核对时间',e(row.checkedAt||'—')]]),null,560);
  }
  function receiptColumns(){
    const hidden=ctx.data.receiptHiddenColumns||[];
    const choices=columns.map(([key,label])=>`<label class="ub-check"><input type="checkbox" name="column" value="${key}" ${hidden.includes(key)?'':'checked'} ${key==='name'?'disabled':''}>${label}</label>`);
    open('自定义显示列',section('显示字段',`<div class="actions">${choices.join('')}</div>`,link('恢复默认','UB.receiptRestoreColumns()')),()=>{
      ctx.data.receiptHiddenColumns=[...topPanel().querySelectorAll('[name=column]:not(:checked)')].map(input=>input.value);
      save('显示列已更新');close();refresh();
    },560);
  }
  function receiptRestoreColumns(){
    topPanel().querySelectorAll('[name=column]').forEach(input=>input.checked=true);
  }
  function receiptPayroll(){
    const rows=picked();
    if(!rows.length)return toast('请先选择收款记录');
    payrollDialog('收款',rows.length,()=>rows);
  }
  function payrollDialog(kind,count,resolveRows){
    const tab=ctx.views.finance,review=tab==='review';
    const initial=review?'不算薪':'算薪';
    const options=['算薪','不算薪'].map(label=>`<label class="ub-check"><input name="salary" type="radio" value="${label}" ${label===initial?'checked':''}>${label}</label>`).join('');
    const group=`<div class="actions" role="radiogroup" aria-label="是否算薪">${options}</div>`;
    const content=review?group:details([['已选'+kind,count+' 条'],['是否算薪',group]]);
    PCUI.dialog({title:review?'设置底薪':'批量设置算薪',compact:review,content:content+'<div class="ub-error" role="alert"></div>',
      buttons:[{text:'取消',action:closeModal},{text:'确定',primary:true,action:confirm}]});
    const dialog=document.querySelector('#modal .pc-dialog'),submit=dialog.querySelector('.dialog-foot .primary');
    const active=()=>dialog.isConnected&&!dialog.closest('.is-closing')&&ctx.views.finance===tab;
    async function confirm(){
      if(submit.disabled)return;
      const payroll=dialog.querySelector('[name=salary]:checked').value;
      submit.disabled=true;
      try{
        const rows=await resolveRows();
        await ctx.run(()=>{
          if(!active())return;
          rows.forEach(row=>{
            if(row.pos)(ctx.data.posPayroll??={})[row.id]=payroll;
            else ctx.data.otherReceipts.find(x=>x.id===row.id).payroll=payroll;
          });
          save('已设置'+count+'条'+kind+'记录为'+payroll);
          selected.clear();pos.clear();closeModal();refresh();
        });
      }catch(err){
        if(active())dialog.querySelector('.ub-error').textContent=err.message;
      }finally{submit.disabled=false}
    }
  }
  function receiptCheck(id){
    const rows=picked(id);
    if(!rows.length)return toast('请先选择未核对的收款记录');
    if(rows.some(r=>r.pos?.problem))return toast('订单异常，请核实原始支付记录');
    if(rows.some(complete))return toast('已核对的收款不能重复核对，请只选择未核对记录');
    showCheck(rows.map(row=>({id:row.id,amount:yuan(available(row)),received:row.received,performance:row.performance||row.completed})));
  }

  const toTime=value=>value.replace(' ','T');
  function asCents(value){
    if(!/^\d+(\.\d{1,2})?$/.test(value))return null;
    const amount=Math.round(Number(value)*100);
    return Number.isSafeInteger(amount)&&amount>0?amount:null;
  }
  function validateEntry(item,row){
    if(!row||complete(row))return '该笔收款已核对或不存在';
    if(row.pos?.problem)return row.pos.problem;
    const amount=asCents(item.amount);
    if(!amount)return '核对金额须大于 0，最多保留两位小数';
    if(amount>available(row))return '核对金额不能超过可用金额 ¥'+yuan(available(row));
    if(!item.received)return '请填写收款日期';
    if(!item.performance)return '请填写业绩时间';
    return '';
  }
  function timeField(label,key,entry){
    return `<input type="datetime-local" aria-label="${label}" placeholder="选择日期时间" name="${key}" value="${e(toTime(entry[key]))}" onchange="UB.receiptEdit(${entry.id},this)">`;
  }
  function checkBody(layer){
    layer.saveLabel='确认核对';
    const {entries,marked}=layer.model;
    const headers=[checkbox('全选待设置日期的收款',marked.size===entries.length,
      'UB.receiptMark(this.checked)','id="receipt-mark-all" '+(marked.size&&marked.size<entries.length?'data-pc-indeterminate="true"':'')),
      '客户信息 / 会员号','订单号 / 外部单号或券码','支付方式','收款金额','核对金额','收款日期','业绩时间','操作'];
    const byId=new Map(data().map(r=>[r.id,r]));
    const rows=entries.map(item=>{
      const r=byId.get(item.id);
      return [checkbox('选择订单 '+r.order,marked.has(r.id),`UB.receiptMark(this.checked,${r.id})`,`data-receipt-mark="${r.id}"`),
        cell(r,'name')+`<div class="muted">${e(r.member)}</div>`,
        cell(r,'order')+`<div class="muted">${e(r.external)}</div>`,e(r.method),
        yuan(r.amount)+(r.checked?`<div class="muted">可核对 ${yuan(available(r))}</div>`:''),
        `<input aria-label="核对金额" name="amount" type="number" min="0.01" step="0.01" max="${yuan(available(r))}" value="${e(item.amount)}" oninput="UB.receiptEdit(${r.id},this)">`,
        timeField('收款日期','received',item),timeField('业绩时间','performance',item),
        link('移除',`UB.receiptRemove(${r.id})`)];
    });
    const sums=entries.reduce((n,item)=>n+byId.get(item.id).amount,0);
    const checkTotal=entries.reduce((n,item)=>n+asCents(item.amount),0);
    rows.push(['','合计','','',yuan(sums),`<strong id="receipt-check-total">${yuan(checkTotal)}</strong>`,'','','']);
    return section('本次选择核对订单 '+entries.length+' 笔',
      grid(headers,[42,122,176,100,102,112,180,180,64],rows),
      b('批量设置收款日期','UB.receiptBatchDate()'));
  }
  function showCheck(entries){
    open('核对',checkBody,commitChecks,1120,{entries,marked:new Set()});
  }
  function receiptEdit(id,input){
    const {entries}=stack.at(-1).model;
    const item=entries.find(x=>x.id===id);
    item[input.name]=input.value.replace('T',' ');
    if(input.name==='amount'){
      const sum=entries.reduce((n,x)=>n+asCents(x.amount),0);
      document.getElementById('receipt-check-total').textContent=yuan(sum);
    }
  }
  function receiptRemove(id){
    const model=stack.at(-1).model;
    model.entries=model.entries.filter(x=>x.id!==id);
    model.marked.delete(id);
    if(!model.entries.length){close();return}
    redraw();
  }
  function receiptMark(on,id){
    const {marked,entries}=stack.at(-1).model;
    topPanel().querySelectorAll('[data-receipt-mark]').forEach(box=>{
      const key=Number(box.dataset.receiptMark);
      if(id&&id!==key)return;
      box.checked=on;
      if(on)marked.add(key);else marked.delete(key);
    });
    const all=document.getElementById('receipt-mark-all');
    all.checked=marked.size===entries.length;
    all.indeterminate=marked.size>0&&!all.checked;
  }
  function receiptBatchDate(){
    const {entries,marked}=stack.at(-1).model;
    if(!marked.size)return error('请先勾选需要设置收款日期的订单');
    open('批量设置收款日期',item=>{
      item.saveLabel='确定';
      return form(field('收款日期','<input type="datetime-local" name="received" placeholder="选择日期时间">'));
    },()=>{
      const input=topPanel().querySelector('[name=received]');
      if(!input.value||topPanel().querySelector('.pc-date-display[aria-invalid=true]'))return error('请选择有效的收款日期');
      entries.forEach(item=>{if(marked.has(item.id))item.received=input.value.replace('T',' ')});
      close();redraw();
    },560);
  }
  function commitChecks({entries}){
    if(topPanel().querySelector('.pc-date-display[aria-invalid=true]'))return error('请填写有效的日期时间');
    pos.manualCheck(entries,validateEntry);
  }

  // Load the file codec only for a download or import. Order numbers stay text.
  const sheet=()=>PCApp.loadModule('sheet-exchange');
  async function download(name,headers,rows){
    try{
      const file=await sheet();
      file.download(name,headers,rows,'其他收款');
    }catch(reason){
      toast('文件未能生成，'+reason.message);
    }
  }
  function receiptExport(){
    const {rows}=results();
    if(!rows.length)return toast('当前没有可导出的收款记录');
    const values=rows.map((row,i)=>[i+1,...columns.map(([key])=>value(row,key))]);
    return download('其他收款',['序号',...columns.map(c=>c[1])],values);
  }
  const importHeaders=['订单号','外部单号/券码','核对金额','收款日期','业绩时间'];
  function receiptTemplate(){return download('其他收款核对模板',importHeaders,[])}
  function parseTime(text){
    if(!text)return '';
    // Excel stores a date and time as a day number plus a fractional day.
    if(/^\d{5}(\.\d+)?$/.test(text)){
      const minutes=Math.round((Number(text)-25569)*1440);
      return new Date(minutes*60000).toISOString().slice(0,16).replace('T',' ');
    }
    const parts=text.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})(?:[ T](\d{1,2}):(\d{2})(?::([0-5]\d))?)?$/);
    if(!parts)return '';
    const [,y,m,d,h='00',min='00']=parts;
    const local=`${y}-${pad(m)}-${pad(d)} ${pad(h)}:${min}`;
    const date=new Date(toTime(local)+'Z');
    return Number.isFinite(+date)&&date.toISOString().slice(0,16)===toTime(local)?local:'';
  }
  function importEntries(rows){
    const seen=new Set(),records=data();
    return rows.map((line,i)=>{
      const order=line['订单号'],external=line['外部单号/券码'];
      const fail=message=>{throw Error('第 '+(i+2)+' 行，'+message)};
      if(!order&&!external)fail('请提供订单号或外部单号/券码');
      const found=records.filter(row=>(!order||order===row.order)&&(!external||external===row.external));
      if(!found.length)fail('找不到匹配的收款记录，请检查单号');
      if(found.length>1)fail('匹配到多笔收款，请补全订单号和外部单号/券码');
      const row=found[0];
      if(seen.has(row.id))fail('同一笔收款不能重复导入');
      seen.add(row.id);
      const item={id:row.id,amount:line['核对金额']||'',received:parseTime(line['收款日期']),
        performance:line['业绩时间']?parseTime(line['业绩时间']):row.performance||row.completed};
      const message=validateEntry(item,row);
      if(message)fail(message);
      return item;
    });
  }
  function receiptImport(){
    const model={entries:[],loading:false};
    open('导入数据',item=>{
      item.saveLabel='预览核对';
      return form(field('文件模板',link('点击下载模板','UB.receiptTemplate()'))+
        field('选择文件','<input type="file" data-pc-upload="选择文件" accept=".xlsx,.csv" onchange="UB.receiptFile(this)">'))+
        '<p class="ub-note">支持 Excel（.xlsx）或 UTF-8 CSV。用订单号或外部单号/券码匹配已有收款，长单号请用文本格式。核对金额和收款日期必填，业绩时间留空时沿用原值或完成时间。已提交认款的金额暂不可核对。</p>'+
        '<p class="ub-note">日期格式为 YYYY-MM-DD HH:mm。预览后点击「确认核对」才会保存。</p><p id="receipt-file" role="status"></p>';
    },()=>{
      if(model.loading)return error('正在读取文件，请稍候');
      if(!model.entries.length)return error('请选择并校验导入文件');
      close();showCheck(model.entries);
    },560,model);
  }
  async function receiptFile(input){
    const file=input.files[0],layer=stack.at(-1),model=layer.model;
    const status=topPanel().querySelector('#receipt-file');
    model.entries=[];
    model.file=file;
    error('');
    if(!file){model.loading=false;status.textContent='';return}
    model.loading=true;
    status.textContent=file.name+' · 正在校验';
    const active=()=>layer===stack.at(-1)&&file===model.file;
    try{
      const reader=await sheet(),rows=await reader.read(file);
      if(!active())return;
      model.entries=importEntries(rows);
      status.textContent=file.name+' · 已匹配 '+model.entries.length+' 笔收款';
    }catch(reason){
      if(active()){status.textContent=file.name;error(reason.message)}
    }finally{
      if(active())model.loading=false;
    }
  }
  return {init,page,enter,leave,actions:{pos:pos.dispatch,
    receiptDraft,receiptMore,receiptQuick,receiptSearch,receiptStatus,receiptPick,receiptDetail,
    receiptCheck,receiptEdit,receiptRemove,receiptMark,receiptBatchDate,receiptPayroll,
    receiptColumns,receiptRestoreColumns,receiptExport,receiptImport,receiptTemplate,receiptFile
  }};
}

;
/* finance: page code loaded by the shared PC module loader. */
(()=>{
'use strict';
const managementContext=UB.context;const {q,views,matches,selected,e,b,unique,actions,link,tabs,searchBar,list,refresh,open,details,stamp,save,tableHTML,confirmAction,exportCSV}=managementContext;

function financeRows(){let f=q.finance||{};return managementContext.data.finance.filter(r=>r.kind===views.finance&&matches(r,f.q)&&(!f.store||r.store===f.store)&&(!f.area||r.area===f.area)&&(!f.type||r.type===f.type)&&(!f.status||(f.status==='done')===r.done)&&(!f.from||r.time.slice(0,10)>=f.from)&&(!f.to||r.time.slice(0,10)<=f.to))}
const receipts=createFinanceReceipts(managementContext);
function financePage(){
  const tabBar=tabs([['employee','员工奖励发放'],['institution','机构成本发放'],['receipts','其他收款'],['review','认款管理'],['pos','POS流水']],views.finance,v=>`UB.tab('finance','${v}')`);
  if(['receipts','review','pos'].includes(views.finance))return tabBar+receipts.page();
  let rows=financeRows(),emp=views.finance==='employee';return searchBar('finance',[['store','门店',unique(managementContext.data.finance.map(x=>x.store))],['area','区域',unique(managementContext.data.finance.map(x=>x.area))],['type','收支类型',unique(managementContext.data.finance.map(x=>x.type))],['status','发放状态',[['pending','未发放'],['done','已发放']]],['from','完成日期起',null,'date'],['to','完成日期止',null,'date']],tabBar)+list(emp?'员工奖励清单':'机构成本清单',[(emp?'':`<input type="checkbox" aria-label="选择当前待打款记录" onchange="UB.selectFinance(this.checked)">`)+'序号',emp?'姓名 / 会员号':'机构 / 编号','门店 / 区域','订单 / 收支类型','确认时间',...(emp?['核对金额','我司奖金','外协代付奖金','实发奖励总额']:['应付成本','应付分佣','代扣奖励','实际应打款']),emp?'发放状态':'打款状态','操作'],rows.map((r,i)=>[(emp||r.done?'':`<input type="checkbox" aria-label="选择${e(r.name)}" ${selected.has(r.id)?'checked':''} onchange="UB.selectFinance(this.checked,'${r.id}')">`)+(i+1),`${e(r.name)}<div class="muted">${e(r.member)}</div>`,`${e(r.store)}<div class="muted">${e(r.area)}</div>`,`${e(r.order)}<div class="muted">${e(r.type)}</div>`,e(r.time),...(emp?[r.check,r.ours,r.partner,r.total]:[r.cost,r.commission,-r.reward,r.total]).map(money),badge(r.done?(emp?'已发放':'已打款'):(emp?'未发放':'待打款'),r.done?'green':'orange'),actions(link('查看',`UB.financeDetail('${r.id}')`),!r.done?link(emp?'确认发放':'确认打款',`UB.financeConfirm(['${r.id}'])`):'')]),(!emp?b('批量确认打款','UB.financeBatch()'):'')+b('导出','UB.financeExport()'))+`<div class="ub-summary">当前筛选合计 <strong>${money(rows.reduce((n,r)=>n+r.total,0))}</strong><span>金额沿用原页面示例记录</span></div>`}
function selectFinance(on,id){if(id){on?selected.add(id):selected.delete(id)}else{financeRows().filter(x=>!x.done).forEach(x=>on?selected.add(x.id):selected.delete(x.id));refresh()}}
function financeDetail(id){let r=managementContext.data.finance.find(x=>x.id===id),emp=r.kind==='employee';open('财务核对详情',details([['对象',e(r.name)],['编号',e(r.member)],['门店',e(r.store)],['订单',e(r.order)],['收支类型',e(r.type)],['确认时间',e(r.time)],...(emp?[['核对金额',money(r.check)],['我司奖金',money(r.ours)],['外协代付',money(r.partner)]]:[['应付成本',money(r.cost)],['应付分佣',money(r.commission)],['代扣奖励',money(-r.reward)]]),['原记录应发金额',money(r.total)],['发放状态',r.done?'已确认':'待确认'],['本次确认时间',r.paidAt||'未记录']]),null,560)}
function financeConfirm(ids){let rows=managementContext.data.finance.filter(x=>ids.includes(x.id)&&!x.done);if(!rows.length)return toast('请选择待发放记录');confirmAction('确认发放记录',tableHTML(['对象','应发金额'],rows.map(r=>[e(r.name),money(r.total)]))+'<p class="ub-note">本页为示例，仅更新核对状态，不发起真实支付。</p>',()=>{rows.forEach(r=>{r.done=true;r.paidAt=stamp()});selected.clear();save('发放状态已确认');refresh()})}
function financeBatch(){financeConfirm([...selected])}
function financeExport(){let emp=views.finance==='employee';exportCSV('财务核对',['对象','编号','门店','区域','订单','类型','确认时间',...(emp?['核对金额','我司奖金','外协代付奖金']:['应付成本','应付分佣','代扣奖励']),'应发金额','状态'],financeRows().map(r=>[r.name,r.member,r.store,r.area,r.order,r.type,r.time,...(emp?[r.check,r.ours,r.partner]:[r.cost,r.commission,-r.reward]),r.total,r.done?'已确认':'未确认']))}
UB.register("finance",{"finance":financePage},{selectFinance,financeDetail,financeConfirm,financeBatch,financeExport,...receipts.actions},()=>{
receipts.init();
if(!Object.hasOwn(managementContext.data,"finance"))managementContext.data.finance=[
  {id:'f1',kind:'employee',name:'张晓明',member:'HY20240001',store:'上海徐汇店',area:'华东区域',order:'ORD202406001',type:'服务奖励',time:'2026-06-05 14:23',check:800,ours:800,partner:880,total:1600,done:false},
  {id:'f2',kind:'employee',name:'李雨桐',member:'HY20240002',store:'南京澳口店',area:'文莉区域',order:'ORD202406002',type:'服务奖励',time:'2026-06-06 09:15',check:0,ours:0,partner:1500,total:1500,done:false},
  {id:'f3',kind:'employee',name:'王建国',member:'HY20240003',store:'昆山玉山店',area:'云南区域',order:'ORD202406003',type:'绩效奖金',time:'2026-06-07 11:40',check:1860,ours:1860,partner:1800,total:3600,done:true},
  {id:'f4',kind:'employee',name:'陈思远',member:'HY20240004',store:'上海松江店',area:'梅梅区域',order:'ORD202406004',type:'服务奖励',time:'2026-06-08 16:05',check:400,ours:400,partner:480,total:880,done:true},
  {id:'f5',kind:'institution',name:'深圳翻菜谱医疗',member:'JG20240001',store:'深圳南山店',area:'华南区域',order:'ORD202406101',type:'机构成本',time:'2026-06-05 10:00',cost:15000,commission:60000,reward:1500,total:73500,done:false},
  {id:'f6',kind:'institution',name:'香辣的协作机构',member:'JG20240002',store:'成都锦江店',area:'西南区域',order:'ORD202406102',type:'机构分佣',time:'2026-06-06 14:30',cost:24000,commission:0,reward:3,total:24000,done:false},
  {id:'f7',kind:'institution',name:'贝非草合作机构',member:'JG20240003',store:'杭州西湖店',area:'华东区域',order:'ORD202406103',type:'机构成本',time:'2026-06-07 09:20',cost:9600,commission:28800,reward:1800,total:36600,done:true},
  {id:'f8',kind:'institution',name:'诺谱协作机构',member:'JG20240004',store:'北京朝阳店',area:'华北区域',order:'ORD202406104',type:'机构分佣',time:'2026-06-08 15:45',cost:10000,commission:40000,reward:1000,total:49000,done:true}
  ];

},receipts.enter,receipts.leave);
})();
