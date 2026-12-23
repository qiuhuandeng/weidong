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
