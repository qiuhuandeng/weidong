/* Optional bank file reader, loaded only when finance opens import. */
window.PCModules['pos-import']={create(ctx,{ledger,write,grid,action,reviewer,current,reset}){

  const {stack,e,open,form,field,section}=ctx,{cents,now,money,fail}=ledger;
  const sourceNames=['银联','银盛','其他渠道'];
  const templates=[
    ['商户号','银行流水号','交易时间','交易金额','终端号','交易状态','备注'],
    ['商户编号','交易流水号','交易日期时间','交易金额(元)','终端编号','交易结果','备注'],
    ['商户编码','流水号','支付时间','实收金额','终端号','状态','备注']
  ];
  const aliases=[
    ['商户号','商户编号','商户编码','商户id','商家编号','mid'],
    ['银行流水号','交易流水号','流水号','银行参考号','系统参考号','检索参考号','交易参考号','参考号','交易单号','交易订单号','订单号'],
    ['交易时间','交易日期时间','支付时间','完成时间','交易日期','收款时间','交易成功时间'],
    ['交易金额','实收金额','收款金额','金额','支付金额','订单金额','交易本金'],
    ['终端号','终端编号','终端编码','机具号'],['交易状态','交易结果','状态','支付状态'],['备注','交易备注']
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
  function mapFields(model){
    const headers=Object.keys(model.raw[0]).filter(k=>k!=='line');
    model.headers=headers;
    model.cols=aliases.map(names=>names.map(n=>headers.find(h=>h.toLowerCase().replace(/[\s_*＊]/g,'').replace(/[（(]元[)）]$/,'')===n)).find(Boolean)||'');
    if(model.cols[2]==='交易时间'&&headers.includes('交易日期'))model.date='交易日期';
    else model.date='';
  }
  const resolveStore=(s,merchant)=>s.mappings.find(m=>m.active&&m.merchant===merchant)?.store||'';
  function preview(model,s){
    const seen=new Set(s.flows.map(x=>x.bank.toUpperCase()));
    const cols=model.cols,defined=cols.filter(Boolean);
    if(cols.slice(0,4).some(x=>!x)||new Set(defined).size!==defined.length)
      return {rows:[],message:'请分别指定商户号、银行流水号、交易时间和交易金额的对应列'};
    const rows=model.raw.map((line,i)=>{
      const [merchant,bank,rawTime,rawAmount,terminal,status,note]=cols.map(h=>h?String(line[h]??'').trim():'');
      const validId=x=>/^[\w./-]{1,80}$/.test(x)&&!/^[-+]?\d+(\.\d+)?e[+-]?\d+$/i.test(x);
      const date=model.date?String(line[model.date]||''):'';
      const time=parseTime(date&&/^\d{1,2}:?\d{2}(:?\d{2})?$/.test(rawTime)?date+' '+rawTime:rawTime);
      const amount=cents(rawAmount.replace(/^[¥￥]/,'').replace(/^(\d{1,3}(,\d{3})+)(\.\d+)?$/,v=>v.replaceAll(',','')));
      const type=String(line['交易类型']||'');
      const problem=!validId(merchant)?'商户号格式异常':!validId(bank)?'流水号格式异常':!time?'交易时间无效':
        !amount?'交易金额需为正数且最多两位小数':/退款|退货|撤销|冲正/.test(type)?'非收款交易':
        status&&!/^(成功|交易成功|已完成|已支付|支付成功|已成功|正常|00|success)$/i.test(status)?'交易未成功':
        seen.has(bank.toUpperCase())?'重复流水号':'';
      if(!problem)seen.add(bank.toUpperCase());
      return {merchant,bank,time,amount,terminal,note,store:resolveStore(s,merchant),problem,line:i+2};
    });
    const errors=rows.filter(x=>x.problem);
    if(!errors.length&&!Number.isSafeInteger(ledger.sum(rows)))return {rows,message:'合计金额超出范围，请拆分导入'};
    return {rows,message:errors.length?`${errors.length} 行不符合要求，请修正后重新导入。第 ${errors[0].line} 行：${errors[0].problem}`:''};
  }
  function importBody(item){
    const m=item.model;
    item.saveLabel='确认导入';
    const header=form(field('POS 渠道',`<select name="source" onchange="UB.pos('source',this.value)">${ctx.options(sourceNames,m.source)}</select>`)+
      (m.source===sourceNames[2]?field('渠道名称',`<input value="${e(m.custom)}" placeholder="输入实际渠道名称" oninput="UB.pos('custom',this.value)">`):'')+
      field('流水模板',action('下载'+m.source+'模板','template'))+
      field('选择文件',`<input type="file" accept=".xlsx,.csv" data-pc-upload="选择文件" onchange="UB.pos('file',this)">`)+
      field('文件名称',e(m.filename||'尚未选择'),true));
    const hint='<p class="ub-note">支持 .xlsx 和 UTF-8 CSV，金额单位为元。商户号和流水号请保留文本格式。只导入成功收款，重复流水和错误行须先修正。未匹配商户号的流水保留在「待分发」。</p>';
    if(!m.raw)return header+hint;
    const {rows,message}=preview(m,current());
    const config=templates[0].map((label,i)=>field(label,`<select onchange="UB.pos('column',${i},this.value)">${ctx.options(m.headers,m.cols[i],i<4?'请选择对应列':'不导入')}</select>`)).join('');
    const shown=[...rows.filter(x=>x.problem),...rows.filter(x=>!x.problem)];
    return header+hint+section('核对表头',form(config))+
      section(`流水预览 · ${rows.length} 笔，待分发 ${rows.filter(x=>!x.problem&&!x.store).length} 笔`,
        (message?`<p class="ub-error" role="alert">${e(message)}</p>`:'')+
        grid(['行号','银行流水号','商户号','交易时间','金额','门店','校验结果'],
          shown.map(x=>[x.line,e(x.bank),e(x.merchant),e(x.time),x.amount?money(x.amount):'—',e(x.store||'待分发'),e(x.problem||'通过')]),
          [56,185,175,178,96,118,212]));
  }
  function importFlows(){
    open('导入 POS 流水',importBody,m=>{
      if(m.reading)return ctx.error('正在读取文件');
      if(!m.raw)return ctx.error('请先选择流水文件');
      const source=m.source===sourceNames[2]?m.custom.trim():m.source;
      if(!source)return ctx.error('请填写渠道名称');
      const before=preview(m,current());
      if(before.message)return ctx.error(before.message);
      write(s=>{
        const {rows,message}=preview(m,s);
        if(message)fail(message);
        if(rows.some((r,i)=>r.store!==before.rows[i].store))fail('门店映射已变化，请重新核对预览');
        const at=now(),batch='POS'+at.replace(/\D/g,'')+'-'+(s.batches.length+1);
        s.batches.push({batch,source,at,by:reviewer,filename:m.filename,count:rows.length,amount:ledger.sum(rows),unmatched:rows.filter(r=>!r.store).length});
        for(const {merchant,bank,terminal,time,amount,note,store} of rows)
          s.flows.push({id:s.flows.length+1,batch,source,merchant,bank,terminal,time,amount,note,store});
        reset();
      },'流水已导入，可在导入记录查看批次');
    },1120,{source:sourceNames[0],custom:'',filename:''});
  }
  const model=()=>stack.at(-1).model;
  async function template(){
    const index=sourceNames.indexOf(model().source);
    try{
      const codec=PCModules['sheet-exchange'];
      codec.download(sourceNames[index]+'POS流水模板',templates[index],[],'POS流水');
    }catch(err){ctx.error(err.message)}
  }
  async function file(input){
    const file=input.files[0],m=model();
    if(!file)return;
    m.filename=file.name;m.raw=null;m.reading=true;m.file=file;
    const current=()=>stack.at(-1)?.model===m&&m.file===file;
    try{
      const codec=PCModules['sheet-exchange'],rows=await codec.read(file);
      if(!current())return;
      m.raw=rows;mapFields(m);ctx.redraw();
    }catch(err){if(current()){m.raw=null;ctx.redraw();ctx.error(err.message)}}
    finally{if(current())m.reading=false}
  }
  return {importFlows,template,file,custom:v=>model().custom=v,
    source(v){model().source=v;ctx.redraw()},
    column(i,v){model().cols[i]=v;ctx.redraw()}};
}};
