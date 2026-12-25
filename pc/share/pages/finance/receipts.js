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
