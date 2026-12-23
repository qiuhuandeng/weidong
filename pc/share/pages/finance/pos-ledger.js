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
