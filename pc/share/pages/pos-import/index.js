/* POS templates and routing, loaded on demand by statement actions. */
window.PCModules['pos-import']={create(ctx,{channels,ledger,write,grid,action,button,stores,reviewer,current,reset}){

  const {stack,e,open,details,topPanel,form,field,section}=ctx,{cents,now,money,fail}=ledger;
  const {beiyan,baixing,yinsheng,qr}=channels,other='其他渠道';
  const sourceNames=[...Object.values(channels),other];
  const labels='商户号|银行流水号|交易时间|交易金额|终端号|交易状态|备注|交易参考号'.split('|');
  // The two UnionPay exports have identical columns but keep separate channel identities.
  const unionPay='清算时间|交易时间|终端号|交易类型|卡号|交易金额|清算金额|手续费|T0手续费|D1手续费|流水号|检索号|卡类型|发卡行|商户号|商户名称|分店简称|商户订单号|银商订单号|交易方式|分店|优惠金额|分期手续费|付款附言|备注|买家ID|业务商户号|业务商户订单号'.split('|');
  const templates={
    [beiyan]:'清算日期|交易日期|交易时间|终端号|分店名称|交易金额|清算金额|手续费|流水号|交易类型|卡号|卡类型|结算账号|系统参考号|发卡行'.split('|'),
    [baixing]:unionPay,
    [yinsheng]:'结算商户号|结算商户全称|主商户号|主商户简称|终端号|终端别称|顾客唯一标识|交易状态|交易类型|业务类型|支付方式|发卡行|卡号|交易参考号|流水号|订单号|交易金额|交易手续费|垫资手续费|总手续费|分账金额|入账金额|备注|卡类型|卡组织|卡区域|外卡计费模式|支付方订单号|支付方商家订单号|终端58域|银盛营销优惠本金|银盛营销优惠手续费|订单流水号|原交易流水号|退款备注'.split('|'),
    [qr]:unionPay,
    [other]:labels
  };
  const aliases=[
    ['商户号','结算商户号','商户编号','商户编码','商户id','商家编号','mid'],
    ['银行流水号','交易流水号','流水号','交易单号','交易订单号','订单号'],
    ['交易时间','交易日期时间','支付时间','完成时间','交易日期','收款时间','交易成功时间'],
    ['交易金额','实收金额','收款金额','金额','支付金额','订单金额','交易本金'],
    ['终端号','终端编号','终端编码','机具号'],['交易状态','交易结果','状态','支付状态'],['备注','交易备注'],['交易参考号','系统参考号','检索号','银行参考号','参考号','检索参考号']
  ];
  function parseTime(text){
    if(/^\d{5}(\.\d+)?$/.test(text))return new Date(Math.round((Number(text)-25569)*86400)*1000).toISOString().slice(0,19).replace('T',' ');
    const parts=text.match(/^(\d{4})[-/.]?(\d{1,2})[-/.]?(\d{1,2})(?:[ T]?(\d{1,2}):?(\d{2})(?::?(\d{2}))?)?$/);
    if(!parts)return '';
    const [,y,m,d,h='00',min='00',sec='00']=parts;
    const str=y+'-'+m.padStart(2,'0')+'-'+d.padStart(2,'0')+' '+h.padStart(2,'0')+':'+min+':'+sec;
    const t=new Date(str.replace(' ','T')+'Z');
    return Number.isFinite(+t)&&t.toISOString().slice(0,19).replace('T',' ')===str?str:'';
  }


  const terminalMode=m=>m.source===beiyan;
  const needDate=m=>m.source===yinsheng&&!m.cols[2];
  function mapFields(m){
    const h=m.headers;
    m.cols=aliases.map(names=>names.map(n=>h.find(k=>k.toLowerCase().replace(/[\s_*＊]/g,'').replace(/[（(]元[)）]$/,'')===n)).find(Boolean)||'');
    if(m.source===yinsheng&&h.includes('结算商户号'))m.cols[0]='结算商户号';
    if(!m.cols[1]&&m.cols[7]){m.cols[1]=m.cols[7];m.cols[7]=''}
    if(terminalMode(m))m.cols[0]='';
  }
  function detectSource(m,headers,sheet){
    const known=sourceNames.find(name=>name.toLowerCase()===sheet.trim().toLowerCase());
    if(known)return known;
    if(headers.includes('结算商户号'))return yinsheng;
    if(headers.includes('检索号')&&headers.includes('商户号')){
      // A default Sheet1 gives no hint. Never infer the POS channel from 微信 / 支付宝.
      if(m.selectedSource===qr||m.selectedSource===baixing)return m.selectedSource;
      const name=(sheet+' '+m.filename).replace(/[\s_-]/g,'');
      return name.includes('线下二维码')?qr:baixing;
    }
    if(headers.includes('分店名称')&&headers.includes('系统参考号'))return beiyan;
    return terminalMode(m)&&headers.some(h=>aliases[0].includes(h))?other:m.source;
  }
  function selectSheet(m,index){
    m.raw=null;m.index=index;m.date='';
    const reader=m.reader;
    try{
      const rows=reader.read(index),headers=Object.keys(rows[0]).filter(h=>h!=='line');
      m.source=detectSource(m,headers,reader.names[index]);
      m.raw=rows;m.headers=headers;mapFields(m);renderFile(m);
    }catch(err){renderFile(m,err.message)}
  }
  const routeKey=r=>r.merchant?'M:'+r.merchant:'T:'+r.terminal;
  const validId=x=>/^[\w./-]{1,80}$/.test(x)&&!/^[-+]?\d+(\.\d+)?e[+-]?\d+$/i.test(x);
  // UnionPay terminal sequence numbers may repeat on different days and machines.
  const uniqueKey=r=>/^\d{1,6}$/.test(r.bank)&&r.terminal
    ?[r.terminal,r.time.slice(0,10),r.bank].join('|'):r.bank.toUpperCase();
  function transactionTime(raw,date){
    if(date){
      const day=parseTime(date)?.slice(0,10);
      if(day&&/^0?\.\d+$/.test(raw))return day+' '+new Date(Math.round(Number(raw)*86400)*1000).toISOString().slice(11,19);
      if(day&&/^\d{1,2}:?\d{2}(:?\d{2})?$/.test(raw))return parseTime(day+' '+raw);
    }
    return parseTime(raw);
  }
  function preview(m,s){
    const seen=new Set(s.flows.map(uniqueKey));
    const stores=new Map(s.mappings.filter(x=>x.active).map(x=>[routeKey(x),x.store]));
    const {cols}=m,defined=cols.filter(Boolean),terminalOnly=terminalMode(m),batchDay=needDate(m);
    if(!cols[terminalOnly?4:0]||!cols[1]||!cols[3]||!batchDay&&!cols[2]||new Set(defined).size!==defined.length)
      return {rows:[],message:'请为必填字段选择对应列，同一列不能重复使用'};
    if(batchDay&&!parseTime(m.date))return {rows:[],message:'该工作表未提供交易时间，请补选本批次交易日期'};
    const rows=m.raw.map((line,i)=>{
      const [merchant,bank,rawTime,rawAmount,terminal,status,note,reference]=cols.map(h=>h?String(line[h]??'').trim():'');
      const time=batchDay?m.date:transactionTime(rawTime,line['交易日期']);
      const amount=cents(rawAmount.replace(/^[¥￥]/,'').replace(/^(\d{1,3}(,\d{3})+)(\.\d+)?$/,v=>v.replaceAll(',','')));
      const skip=/退款|退货|撤销|冲正|补贴返还|手续费返还/.test(line['交易类型']||'')?'非收款交易':
        status&&!/^(成功|交易成功|已完成|已支付|支付成功|已成功|正常|00|success)$/i.test(status)?'交易未成功':'';
      const branch=line['分店名称']||line['分店简称']||line['终端别称']||line['分店']||'';
      const row={merchant,bank,time,amount,terminal,branch,note,reference,skip,line:i+2};
      const problem=skip?'':terminalOnly&&!validId(terminal)?'终端号格式异常':!terminalOnly&&!validId(merchant)?'商户号格式异常':
        !validId(bank)?'流水号格式异常':!time?'交易时间无效':!amount?'交易金额需为正数且最多两位小数':
        seen.has(uniqueKey(row))?'重复流水号':'';
      if(!problem&&!skip)seen.add(uniqueKey(row));
      return {...row,store:stores.get(routeKey(row))||'',problem};
    });
    const errors=rows.filter(x=>x.problem),valid=rows.filter(x=>!x.problem&&!x.skip);
    const message=errors.length?`${errors.length} 行不符合要求，第 ${errors[0].line} 行：${errors[0].problem}`:
      !valid.length?'没有可导入的成功收款':!Number.isSafeInteger(ledger.sum(valid))?'合计金额超出范围，请拆分导入':'';
    return {rows,valid,message};
  }


  const newImport=()=>({tab:'import',source:beiyan,custom:'',filename:'',date:''});
  function importFlows(){
    open('导入 POS 流水',item=>{
      const m=item.model,history=m.tab==='logs';
      item.onSave=history?null:saveImport;
      item.saveLabel='确认导入';
      return ctx.tabs([['import','导入流水'],['logs','导入记录']],m.tab,key=>`UB.pos('importTab','${key}')`)+
        (history?importHistory():importBody(m));
    },saveImport,1120,newImport());
  }
  function importTab(tab){
    const m=model();
    if(m.tab===tab||m.saving)return;
    m.tab=tab;
    ctx.redraw();
    const panel=topPanel();
    panel.querySelector('.merge-drawer-body').scrollTop=0;
    panel.querySelector('[role=tab][aria-selected=true]')?.focus({preventScroll:true});
  }
  function renderFile(m,message=''){
    m.fileError=message;
    if(m.tab==='import')ctx.redraw();
  }
  function importBody(m){
    const sheetNames=m.reader?.names||[],custom=m.source===other;
    const header=form(field('POS 渠道',`<select name="source" onchange="UB.pos('source',this.value)">${ctx.options(sourceNames,m.source)}</select>`)+
      (custom?field('渠道名称',`<input value="${e(m.custom)}" placeholder="输入实际渠道名称" oninput="UB.pos('custom',this.value)">`):'')+
      field('流水模板',action('下载'+m.source+'模板','template'))+
      field('选择文件','<input type="file" accept=".xlsx,.csv" data-pc-upload="选择文件" onchange="UB.pos(\'file\',this)">')+
      field('文件名称',e(m.filename||'尚未选择'))+
      (sheetNames.length>1?field('工作表',`<select name="sheet" onchange="UB.pos('sheet',this.value)">${ctx.options(sheetNames.map((n,i)=>[i,n]),m.index)}</select>`):'')+
      (m.raw&&needDate(m)?field('交易日期',`<input name="batchDate" type="date" value="${e(m.date)}" onchange="UB.pos('date',this.value)">`):''));
    const route=terminalMode(m)?'银联贝颜按终端号分发。':m.source===yinsheng?'银盛按结算商户号分发。无交易时间时，每批请选择同一交易日的流水。':
      m.source===qr||m.source===baixing?'按商户号分发。银联百星与银联线下二维码表头相同，请核对所选渠道。':'按商户号分发。';
    const hint=`<p class="ub-note">支持 .xlsx 和 UTF-8 CSV，每次导入一张工作表，金额单位为元。${route}未匹配的流水保留在「待分发」。退款、冲正、补贴返还及失败交易会跳过。</p>`;
    if(!m.raw)return header+hint+(m.fileError?`<p class="ub-note" role="alert">${e(m.fileError)}</p>`:'');
    const {rows,valid=[],message}=preview(m,current());
    const config=labels.map((label,i)=>{
      if(i===0&&terminalMode(m))return '';
      const required=[1,3,terminalMode(m)?4:0].includes(i)||i===2&&!needDate(m);
      return field(label,`<select name="col${i}" onchange="UB.pos('column',${i},this.value)">${ctx.options(m.headers,m.cols[i],required?'请选择对应列':i===2?'使用批次日期':'不导入')}</select>`);
    }).join('');
    const shown=[...rows.filter(x=>x.problem),...rows.filter(x=>x.skip),...valid];
    return header+hint+section('核对表头',form(config))+
      section(`流水预览 · 可导入 ${valid.length} 笔，待分发 ${valid.filter(x=>!x.store).length} 笔，跳过 ${rows.filter(x=>x.skip).length} 笔`,
        (message?`<p class="ub-note" role="alert">${e(message)}</p>`:'')+
        grid(['行号','银行流水号',terminalMode(m)?'终端号':'商户号','交易时间','交易金额','门店','校验结果'],
          shown.map(x=>[x.line,e(x.bank),e(x.merchant||x.terminal)+(x.branch?'<br>'+e(x.branch):''),e(x.time),x.amount?money(x.amount):'—',e(x.skip?'—':x.store||'待分发'),e(x.problem||(x.skip?'跳过 · '+x.skip:'通过'))]),
          [56,185,175,178,96,118,212]));
  }
  async function saveImport(m,item){
    if(m.reading)return ctx.error('正在读取文件');
    if(!m.raw)return ctx.error('请先选择流水文件');
    const source=m.source===other?m.custom.trim():m.source;
    if(!source)return ctx.error('请填写渠道名称');
    const before=preview(m,current());
    if(before.message)return ctx.error(before.message);
    const snapshot={...m,cols:[...m.cols]};
    item.onSaved=()=>{
      item.model=newImport();
      importTab('logs');
    };
    m.saving=true;
    try{
      await write(s=>{
        const {valid:rows,message}=preview(snapshot,s);
        if(message)fail(message);
        if(rows.some((r,i)=>r.store!==before.valid[i].store))fail('门店映射已变化，请重新核对预览');
        const at=now(),batch='POS'+at.replace(/\D/g,'')+'-'+(s.batches.length+1);
        s.batches.push({batch,source,at,by:reviewer,filename:snapshot.filename,sheet:snapshot.reader.names[snapshot.index],count:rows.length,
          amount:ledger.sum(rows),unmatched:rows.filter(r=>!r.store).length,skipped:snapshot.raw.length-rows.length});
        for(const {merchant,bank,terminal,time,amount,note,store,reference,branch} of rows)
          s.flows.push({id:s.flows.length+1,batch,source,merchant,bank,terminal,time,amount,note,store,reference,branch});
        reset();
      },'流水已导入');
    }finally{m.saving=false}
  }
  const model=()=>stack.at(-1).model;
  const codec=PCModules['sheet-exchange'];
  function template(){
    const source=model().source;
    try{codec.download(source+'流水模板',templates[source],[],source)}
    catch(err){ctx.error(err.message)}
  }
  async function file(input){
    const file=input.files[0],m=model();
    if(!file)return;
    m.filename=file.name;m.raw=null;m.reader=null;m.reading=true;m.file=file;m.fileError='';
    const active=()=>stack.at(-1)?.model===m&&m.file===file;
    try{
      const reader=await codec.openWorkbook(file);
      if(!active())return;
      m.reader=reader;
      const index=reader.names.findIndex(n=>n.toLowerCase()===m.source.toLowerCase());
      selectSheet(m,Math.max(0,index));
    }catch(err){if(active())renderFile(m,err.message)}
    finally{if(active())m.reading=false}
  }


  const routeLabel=r=>r.merchant?'商户号':'银联贝颜终端号';
  function mappings(){
    open('门店映射',()=>section('门店映射',
      grid(['分发依据','号码','归属门店','状态','操作人','更新时间','操作'],current().mappings.map(m=>[
        routeLabel(m),e(m.merchant||m.terminal),e(m.store),badge(m.active?'启用':'停用',m.active?'green':''),e(m.operator),e(m.at),
        ctx.actions(action('修改','editMap',m.id),action(m.active?'停用':'启用','toggleMap',m.id))]),[132,160,118,74,78,164,120]),
      button('批量导入门店映射','importMaps')+button('新增映射','editMap','primary'))+'<p class="ub-note">启用或补全映射会自动分发待分发流水。修改和停用不改变已归店的流水。</p>',null,1120);
  }
  const mapHeaders=['分发依据','号码','归属门店'];
  function mapTemplate(){
    codec.download('门店映射模板',mapHeaders,[],'门店映射');
  }
  function mapRows(raw,s){
    const existing=new Set(s.mappings.map(routeKey)),seen=new Set(),choices=new Set(stores());
    return raw.map((line,i)=>{
      const [kind,code,store]=mapHeaders.map(k=>String(line[k]||'').trim());
      const entry={merchant:kind==='商户号'?code:'',terminal:kind==='商户号'?'':code,store,active:true};
      const key=routeKey(entry);
      const error=!['商户号','银联贝颜终端号','终端号'].includes(kind)?'分发依据有误':!validId(code)?'号码格式有误':
        !choices.has(store)?'门店不存在':existing.has(key)?'映射已存在，请单独修改':seen.has(key)?'文件内号码重复':'';
      seen.add(key);
      return {index:i+2,entry,kind,code,error};
    });
  }
  function importMaps(){
    const draft={raw:[],file:null,reading:false};
    open('批量导入门店映射',item=>{
      item.saveLabel='确认导入';
      const rows=mapRows(draft.raw,current()),invalid=rows.filter(x=>x.error);
      return form(field('模板',action('下载门店映射模板','mapTemplate'))+
        field('选择文件',`<input type="file" accept=".xlsx,.csv" data-pc-upload="选择文件" onchange="UB.pos('mapFile',this)">`)+
        field('文件名称',e(draft.file?.name||'尚未选择'),true))+
        '<p class="ub-note">读取首个工作表。分发依据填写“商户号”或“银联贝颜终端号”，号码列使用文本格式，归属门店填写完整名称。导入后默认启用，只分发尚未归店的流水。</p>'+
        (draft.reading?'正在读取文件…':!rows.length?'':section('共 '+rows.length+' 条，异常 '+invalid.length+' 条',
          grid(['行号','分发依据','号码','归属门店','校验结果'],[...invalid,...rows.filter(x=>!x.error)].map(x=>
            [x.index,e(x.kind),e(x.code),e(x.entry.store),x.error?badge(x.error,'red'):badge('可导入','green')]),[64,125,180,146,206])));
    },()=>{
      if(draft.reading||!draft.raw.length)return ctx.error('请先选择有效的门店映射文件');
      return write(s=>{
        const rows=mapRows(draft.raw,s),bad=rows.find(x=>x.error);
        if(bad)fail('第 '+bad.index+' 行'+bad.error+'，本批未导入');
        const routes=new Map(),at=now();
        for(const {entry} of rows){
          routes.set(routeKey(entry),entry.store);
          s.mappings.push({...entry,id:s.mappings.length+1,operator:reviewer,at,rev:1});
        }
        for(const r of s.flows)if(!r.store&&routes.has(routeKey(r)))r.store=routes.get(routeKey(r));
      },'已导入 '+draft.raw.length+' 条门店映射');
    },860,draft);
  }
  async function mapFile(input){
    const file=input.files[0],m=model();
    if(!file)return;
    Object.assign(m,{file,reading:true,raw:[]});
    const active=()=>stack.at(-1)?.model===m&&m.file===file;
    try{
      const reader=await codec.openWorkbook(file);
      if(!active())return;
      const rows=reader.read(0);
      if(!rows.length||mapHeaders.some(k=>!Object.hasOwn(rows[0],k)))fail('请使用门店映射模板，并填写至少一行');
      m.raw=rows;m.reading=false;ctx.redraw();
    }catch(err){
      if(active()){m.reading=false;ctx.redraw();ctx.error(err.message)}
    }
  }
  function editMap(id=0,flowId=0){
    const s=current(),flow=s.flows.find(x=>x.id===flowId);
    const existing=s.mappings.find(m=>m.id===id||flow&&routeKey(m)===routeKey(flow));
    const r=existing||flow;
    open(existing?'修改映射':'新增映射',form(
      field('分发依据',ctx.sel('kind',['商户号','银联贝颜终端号'],r?routeLabel(r):'商户号'))+
      field('号码',`<input name="merchant" placeholder="输入商户号或终端号" value="${e(r?.merchant||r?.terminal||'')}">`)+
      (flow?.branch?field('原表分店或终端别称',e(flow.branch),true):'')+
      field('门店',ctx.sel('store',stores(),existing?.store||'','选择门店'))+
      field('状态',ctx.sel('active',['启用','停用'],existing&&!existing.active?'停用':'启用'))),()=>{
        const get=n=>topPanel().querySelector('[name='+n+']').value.trim();
        const code=get('merchant'),merchant=get('kind')==='商户号';
        const value={merchant:merchant?code:'',terminal:merchant?'':code,store:get('store'),active:get('active')==='启用'};
        if(flow&&routeKey(value)!==routeKey(flow))return ctx.error('请保持待分发流水的号码和分发依据不变');
        if(!validId(code)||!value.store)return ctx.error('请填写有效号码并选择门店');
        saveMap(existing,value);
      },560);
  }
  function saveMap(previous,value){
    write(s=>{
      const target=s.mappings.find(x=>x.id===previous?.id);
      if(previous&&target?.rev!==previous.rev)fail('映射已更新，请重新打开');
      if(s.mappings.some(m=>m!==target&&routeKey(m)===routeKey(value)))fail('映射已存在，请修改现有映射');
      const next={...value,operator:reviewer,at:now(),rev:(target?.rev||0)+1};
      if(target)Object.assign(target,next);else s.mappings.push({...next,id:s.mappings.length+1});
      if(next.active)for(const r of s.flows)if(!r.store&&routeKey(r)===routeKey(next))r.store=next.store;
    },'门店映射已更新');
  }
  function toggleMap(id){
    const m=current().mappings.find(x=>x.id===id);
    open((m.active?'停用':'启用')+'映射',details([[routeLabel(m),e(m.merchant||m.terminal)],['门店',e(m.store)]])+
      '<p class="ub-note">已分发的流水不受影响。</p>',()=>saveMap(m,{...m,active:!m.active}),560);
  }
  function importHistory(){
    return grid(['导入时间','POS 渠道','导入笔数','合计金额','操作人','操作'],
      [...current().batches].reverse().map(x=>[
        e(x.at),e(x.source),x.count,money(x.amount),e(x.by),action('查看流水','batchFlows',x.batch)
      ]),[200,156,114,140,112,108]);
  }
  return {importFlows,importTab,mappings,importMaps,mapTemplate,mapFile,editMap,toggleMap,template,file,custom:v=>model().custom=v,
    sheet:v=>selectSheet(model(),Number(v)),
    source(v){
      const m=model();m.source=v;m.selectedSource=v;
      const index=m.reader?.names.findIndex(n=>n.toLowerCase()===v.toLowerCase());
      if(index>=0)return selectSheet(m,index);
      if(m.raw)mapFields(m);
      ctx.redraw();
    },
    date(v){model().date=v;ctx.redraw()},
    column(i,v){model().cols[i]=v;ctx.redraw()}};
}};
