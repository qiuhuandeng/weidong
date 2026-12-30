'use strict';
(() => {
  const {
    $,
    $$,
    toast,
    split,
    choices,
    month,
    button,
    fields,
    field,
    table,
    dialog,
    edit,
    confirm,
    register,
    seed,
    cycle,
    person,
    dataset,
  } = OA;
  const dataFields =
    '开单业绩 实耗业绩 净贡献 提成系数 女斑到店数 男斑到店数 女斑业绩 男斑业绩 女脱业绩 男脱业绩 阳光处罚 补发提成 补贴 其他扣款';
  const P=OA.policy, O=OA.org;
  const M=OA.perfInputs;
  const {salaryFilters,companyCell,join,scopeRoster}=OA.salaryUI;
  const orgFilters='业绩归属:@+部门 服务门店:@+部门 任职部门:@+部门 钉钉主体:@+主体 岗位:@+岗位';
  const keyword='关键词:text:姓名、OA编号或来源单号';
  const searchKey=r=>[r.姓名,r.OA编号,r.来源单号].join(' ');
  const corpCell=(r,k)=>k==='钉钉主体'?companyCell(r):undefined;
  // 组织按业务日期取路径。任职主体跟随当时的员工任职，不能从业绩归属或服务门店推断。
  function businessRows(rows){
    const people=new Map(O.staff().map(p=>[p.OA编号,p])),periods=new Map(),snapshots=new Map();
    return rows.map(x=>{
      const day=x.业务日期 || x.月份+'-01',at=day+'T12:00',p=people.get(x.OA编号);
      if(!snapshots.has(day)) snapshots.set(day,O.snapshot(at));
      const db=snapshots.get(day);
      if(p && !periods.has(p)) periods.set(p,OA.records.periods(p));
      const list=periods.get(p)||[];
      const period=x.任职编号?list.find(t=>t.id===x.任职编号):OA.records.at(list,at);
      const job=period?.jobs.findLast(j=>j.生效时间.replace(' ','T')<=at);
      const path=(name,node)=>{
        const n=db.nodes[node || O.initialId(name,db)];
        return n?O.label(db,n):name;
      };
      return {...x,任职部门:x.部门,岗位:x.岗位 || x.职位,钉钉主体:x.钉钉主体 || period?.钉钉主体,
        _workCo:x._workCo || period?.co,_orgPaths:x._orgPaths || {
          任职部门:job?.组织路径 || path(x.部门),业绩归属:path(x.业绩归属,x._node),
          服务门店:join((x.服务门店||'').split('、').filter(Boolean).map(name=>path(name)))
        }};
    });
  }
  const dimensions='老师类型 项目 推广渠道 加微类型 客户编号';
  function source(){
    const roster=O.staff().filter(p=>p._active);
    const rows=seed(roster.length,i=>{
      const p=roster[i], at=O.now(), job=OA.records.at(OA.records.periods(p),at);
      return {...person(i),ID:p.ID,月份:at.slice(0,7),_staff:p._id,OA编号:p.OA编号,姓名:p.姓名,手机号:p.手机号,岗位:p.岗位,部门:p.部门,
      身份证:p.身份证,来源单号:'BI-'+p.OA编号+'-'+month(),业务日期:at.slice(0,10),任职编号:job?.id,
      业绩归属:p.部门,服务门店:p.所属门店 || p.部门,_node:p._node,
      老师类型:cycle(['开单','顾问','服务'],i),项目:cycle(['祛斑','护理','脱毛'],i),客户编号:'C-'+p.OA编号,
      推广渠道:cycle(['美团','抖音','自然到店'],i),加微类型:i%2?'首次加微':'重复加微',开单业绩:9000+i*500,实耗业绩:4000+i*200,
      净贡献: 16000 + i * 1000,
      提成系数: 0.05,
      女斑到店数: Math.max(0,22 - i),
      男斑到店数: i + 3,
      女斑业绩: 4500 + i * 100,
      男斑业绩: 5000,
      女脱业绩: 7000,
      男脱业绩: 5000,
      阳光处罚: 0,
      补发提成: 0,
      补贴: 200,
      其他扣款: 0,
      };
    }).map(x=>({...x,_id:x._staff.startsWith('n')?'staff-'+x._staff:x._staff}));
    const demo=rows.find(x=>x.OA编号==='P1027')||rows[0];
    if(!demo)return rows;
    Object.assign(demo,{开单业绩:12000,老师类型:'开单',项目:'祛斑',推广渠道:'抖音',加微类型:'首次加微'});
    const blank=Object.fromEntries(split(dataFields).map(k=>[k,'']));
    const extra=(id,values)=>({...demo,...blank,_id:demo._id+'-'+id,来源单号:'WD-'+demo.OA编号+'-'+id,...values});
    const last=M.previous(demo.月份), day=last+'-20';
    const prior=OA.records.at(OA.records.periods(roster.find(p=>p._id===demo._staff)),day+'T12:00');
    const job=prior?.jobs.findLast(x=>x.生效时间.slice(0,10)<=day);
    const samples=[
      extra('02',{服务门店:'越秀店',开单业绩:8000,实耗业绩:4600,项目:'护理',推广渠道:'美团',加微类型:'重复加微'}),
      extra('03',{开单业绩:5000,实耗业绩:2000,老师类型:'顾问',客户编号:'C-02',推广渠道:'自然到店'})
    ];
    if(job)samples.push(extra('01-'+last,{开单业绩:15000,实耗业绩:8500,业务日期:day,月份:last,任职编号:prior.id,
      部门:job.部门,业绩归属:job.部门,岗位:job.岗位,_node:job.node,服务门店:job.所属门店||job.部门}));
    return [demo,...samples,...rows.filter(x=>x!==demo)];
  }
  function importData(_,c){
    const required=split('OA编号 业务日期 来源单号'),optional=split('服务门店 业绩归属 '+dimensions+' '+dataFields);
    OA.importRows('导入原始数据',c,{cols:required,optionalCols:optional,
      before:'<p class="note">按 OA编号和来源单号更新同一笔业务。业绩归属、服务门店留空时取业务发生时的任职信息。</p>',
      commit:records=>{
        const people=new Map(O.staff().map(p=>[p.OA编号,p])),key=x=>x.OA编号+'|'+x.来源单号;
        const ids=new Map(c.store.all().map(x=>[key(x),x._id])),changes=new Map(),periods=new Map(),snapshots=new Map();
        for(const [i,x] of records.entries()){
          const p=people.get(x.OA编号),at=x.业务日期+'T12:00',bad=msg=>O.problem('第 '+(i+1)+' 条 · '+msg);
          if(!p||!x.来源单号||!/^\d{4}-\d\d-\d\d$/.test(x.业务日期)||!Number.isFinite(Date.parse(at)))return bad('请核对 OA编号、业务日期和来源单号');
          if(split(dataFields).some(k=>x[k]&&!Number.isFinite(Number(x[k]))))return bad('业绩字段请填写数字');
          if(!periods.has(p))periods.set(p,OA.records.periods(p));
          const period=OA.records.at(periods.get(p),at),job=period?.jobs.findLast(j=>j.生效时间.replace(' ','T')<=at);
          if(!job)return bad('业务日期未匹配到任职记录');
          if(!snapshots.has(at))snapshots.set(at,O.snapshot(at));
          const owner=x.业绩归属?O.initialId(x.业绩归属,snapshots.get(at)):job.node;
          if(!owner)return bad('请核对业绩归属部门');
          changes.set(key(x),{...x,_id:ids.get(key(x)),ID:p.ID,_staff:p._id,姓名:p.姓名,月份:x.业务日期.slice(0,7),
            部门:job.部门,岗位:job.岗位,任职编号:period.id,_node:owner,业绩归属:x.业绩归属||job.部门,服务门店:x.服务门店||job.所属门店||job.部门});
        }
        return c.update([...changes.values()],x=>x,'已导入 '+changes.size+' 条记录');
      }});
  }
  const rawPage=()=>salaryFilters({
    store:'数据源',columnKey:'绩效原始数据',rows:source(),
    filters:'月份:month '+orgFilters+' '+keyword+' 项目:text 推广渠道:text',
    all(){return businessRows(this.store.all());},cell:corpCell,alias:{关键词:searchKey},
    tools: '导入 导出',
    cols:'姓名 OA编号 业务日期 来源单号 任职部门 钉钉主体 岗位 业绩归属 服务门店 '+dimensions+' '+dataFields+' 任职编号 月份',
    ops: '编辑 删除',
    form: [
      '姓名:view',
      'OA编号:view',
      '岗位:view',
      '任职部门:view',
      '!业务日期:date','!服务门店:@部门','!业绩归属:@部门','来源单号:view',
      ...split(dimensions).map(k=>k+':text'),
      ...split(dataFields).map((n) => n + ':number'),
    ],
    actions:{导入:importData,编辑:(r,c)=>edit('编辑业绩数据',c.cfg.form,r,(v)=>{
      const db=O.snapshot(v.业务日期+'T12:00'),p=O.staff(db).find(x=>x._id===r._staff);
      const owner=O.initialId(v.业绩归属,db);
      if(!owner || !p) return O.problem('请核对人员和业绩归属部门');
      const period=OA.records.at(OA.records.periods(p),v.业务日期+'T12:00');
      delete v.任职部门;
      return c.save(r,{...v,_node:owner,月份:v.业务日期.slice(0,7),部门:p.部门,岗位:p.岗位,任职编号:period?.id});
    },{width:860})},
    width: 860,
  });
  OA.handlers.数据源=()=>OA.views('数据源',{数据源配置:M.list,原始数据:rawPage});
  function trialContext(){
    const all=dataset('数据源',source()).all(),m=month();
    const demo=all.find(x=>x.OA编号==='P1027'&&x.月份===m)||all.find(x=>x.月份===m)||all[0];
    let attendance,recruits;
    const hires=()=>recruits??=OA.recruitment.performance();
    const days=()=>attendance??=M.attendance();
    return {month:m,label:demo?demo.姓名+' · '+m:m,rows:all.filter(x=>x.OA编号===demo?.OA编号),
      attendance:()=>days().filter(x=>x._staff===demo?._staff),
      recruitment:()=>hires().filter(x=>x._staff===demo?._staff),
      options:k=>(k.startsWith('招聘')?hires():k==='考勤类型'?days():all).map(x=>x[k]).filter(Boolean)};
  }
  const packs = () =>
    seed(6, (i) => ({
      ID: 300 + i,
      薪酬包名称: cycle(choices.绩效方案, i) + (i > 2 ? '（复制）' : ''),
      数据维度: i % 2 ? '个人' : '部门',
      状态: '启用',
      输出结果: '绩效提成',
      备注: '',
      _rules: [{ 类型: '规则', 名称: '基础提成', 数据源: '净贡献', 运算符: '×', 计算项: '提成系数' }],
    }));
  const {esc}=OA;
  const metrics=split(dataFields);
  const comparisons={大于等于:'≥ 达到',大于:'> 超过',小于:'< 低于',等于:'= 等于'};
  const symbols={大于等于:'≥',大于:'>',小于:'<',等于:'='};
  const fmt=(x,money=false)=>Number(x).toLocaleString('zh-CN',{minimumFractionDigits:money?2:0,maximumFractionDigits:money?2:6});
  const reportAmount=new Intl.NumberFormat('zh-CN',{minimumFractionDigits:2,maximumFractionDigits:2,useGrouping:false});
  const defaults={开单业绩:25000,实耗业绩:13000,净贡献:30000,提成系数:0.05,女斑业绩:10000,男斑业绩:8000,女斑到店数:32,男斑到店数:18};
  const standard=()=>({类型:'规则',名称:'基础提成',数据源:'净贡献',运算符:'×',计算项:'提成系数'});
  const target=(数据源,目标值,达标提成)=>({类型:'目标',名称:数据源+'奖励',数据源,条件:'大于等于',目标值,达标提成});
  const example=()=>[
    standard(),
    {...standard(),名称:'销售奖励',数据源:'女斑业绩',计算项:'固定比例',固定值:2},
    {...standard(),名称:'服务奖励',数据源:'男斑业绩',计算项:'固定比例',固定值:3},
    target('净贡献',30000,500),target('女斑到店数',30,300),target('男斑到店数',20,200)
  ];

  // 历史版本仍可按原来的「指标、运算符、计算项」读取，编辑时才转换为公式。
  function formulaOf(rule){
    if(rule.公式!=null)return rule.公式;
    const fixed=rule.计算项==='固定值'||rule.计算项==='固定比例';
    let rhs=fixed?String(rule.固定值||0)+(rule.计算项==='固定比例'?'%':''):rule.计算项;
    if(fixed&&rhs.startsWith('-'))rhs='('+rhs+')';
    return [rule.数据源,rule.运算符,rhs].join(' ');
  }
  const operators={__proto__:null,'+':1,'-':1,'×':2,'÷':2};
  const normalize=s=>s.normalize('NFKC').replace(/[−–]/g,'-').replace(/\*/g,'×').replace(/\//g,'÷').replace(/(\d)\s+%/g,'$1%');
  // 只解析指标、十进制数字、百分比和四则运算。转换为后缀式后，试算与批量计算使用同一个执行器。
  const references=x=>x.类型==='目标'?[x.数据源]:(normalize(formulaOf(x)).match(M.identifier)||[]);
  function compile(text,keys=metrics){
    const source=normalize(text).trim(),tokens=[],code=[],stack=[];
    if(!source)return {error:'请填写计算公式'};
    const scan=/\s+|(?:\d+(?:\.\d*)?|\.\d+)%?|[一-鿿A-Za-z_][一-鿿A-Za-z_0-9]*|[()+×÷-]/y;
    let expectValue=true;
    for(let i=0;i<source.length;){
      scan.lastIndex=i;
      const match=scan.exec(source);
      if(!match)return {error:'无法识别「'+source[i]+'」，请选择指标或输入数字和运算符'};
      const t=match[0];i=scan.lastIndex;
      if(!t.trim())continue;
      const prev=tokens.at(-1);
      tokens.push(t);
      if(t==='('){
        if(!expectValue)return {error:'左括号前缺少运算符'};
        stack.push(t);
      }else if(t===')'){
        if(expectValue)return {error:prev==='('?'括号内需要填写内容':'右括号前缺少计算项'};
        while(stack.length && stack.at(-1)!=='(')code.push(stack.pop());
        if(stack.pop()!=='(')return {error:'缺少左括号'};
      }else if(operators[t]){
        if(expectValue){
          if(t!=='-' || (prev&&prev!=='('))return {error:'运算符前缺少指标或数字'};
          code.push(0);
        }
        while(operators[stack.at(-1)]>=operators[t])code.push(stack.pop());
        stack.push(t);expectValue=true;
      }else{
        if(!expectValue)return {error:'两个计算项之间缺少运算符'};
        const value=t.endsWith('%')?Number(t.slice(0,-1))/100:Number(t);
        if(!keys.includes(t)&&!Number.isFinite(value))return {error:'无法识别指标或数字「'+t+'」'};
        code.push(keys.includes(t)?t:value);expectValue=false;
      }
    }
    if(expectValue)return {error:'请在公式末尾补充指标或数字'};
    if(stack.includes('('))return {error:'缺少右括号'};
    code.push(...stack.reverse());
    const formula=tokens.join(' ').replace(/\( /g,'(').replace(/ \)/g,')');
    return {code,formula};
  }
  function calculate(parsed,row){
    if(parsed.error)return parsed;
    const values=[];
    for(const t of parsed.code){
      if(!operators[t]){
        const value=typeof t==='number'?t:row?Number(row[t]||0):null;
        if(value!==null&&!Number.isFinite(value))return {error:t+' 的值不是有效数字'};
        values.push(value);
        continue;
      }
      const b=values.pop(),a=values.pop();
      if(t==='÷'&&b===0)return {error:'除数不能为 0'};
      // 校验时保留未知的指标，实际数据为 0 时仅提示对应的试算或计算记录。
      if(a===null||b===null){values.push(null);continue;}
      const result=t==='+'?a+b:t==='-'?a-b:t==='×'?a*b:a/b;
      if(!Number.isFinite(result))return {error:'计算结果超出范围'};
      values.push(result);
    }
    return {amount:values[0]};
  }
  function evaluate(rule,row,parsed){
    if(rule.类型==='目标'){
      const a=Number(row[rule.数据源]||0),b=Number(rule.目标值);
      const met=({大于:a>b,小于:a<b,等于:a===b,大于等于:a>=b})[rule.条件];
      return {a,b,met,amount:met?Number(rule.达标提成||0):0};
    }
    return calculate(parsed||compile(formulaOf(rule)),row);
  }
  function selector(label,key,items,value,actions=''){
    return '<select aria-label="'+label+'" data-key="'+key+'">'+items.map(k=>
      '<option value="'+esc(k)+'"'+(k===value?' selected':'')+'>'+esc(key==='条件'?comparisons[k]:k)+'</option>').join('')+actions+'</select>';
  }
  function numeric(key,label,value,suffix='',min=''){
    return '<label class="pf-number"><input type="number" required step="any" '+(min!==''?'min="'+min+'" ':'')+
      'data-key="'+key+'" aria-label="'+esc(label)+'" value="'+esc(value)+'" placeholder="请输入">'+
      (suffix?'<span>'+esc(suffix)+'</span>':'')+'</label>';
  }
  function ruleGroup(type,title,cols,add){
    return '<section class="pf-group"><div class="pf-head"><h3>'+title+'</h3>'+
      button(add,'link','data-add="'+type+'"','plus')+'</div><div class="pf-grid" data-kind="'+type+'">'+
      '<div class="pf-row pf-labels">'+split(cols).map(k=>'<span>'+k+'</span>').join('')+'<span>'+(type==='规则'?'操作':'')+'</span></div>'+
      '<div data-lines></div></div></section>';
  }
  function design(r,c,useExample=false,copyFrom=null){
    const draft=r||copyFrom||{状态:'启用',数据维度:'个人',输出结果:'绩效提成'};
    const enabled=new Set(M.catalog().filter(x=>x.状态==='启用').map(x=>x._id));
    const rules=(draft._rules || (useExample?example():[standard()])).map(x=>
      x.类型==='目标'?{...x}:{类型:'规则',名称:x.名称||'',公式:formulaOf(x)});
    let editing=null;
    const sortRules=()=>rules.sort((a,b)=>Number(a.类型==='目标')-Number(b.类型==='目标'));
    sortRules();
    const ctx=trialContext();
    const defs=structuredClone(draft._indicators || (useExample?M.examples().filter(d=>enabled.has(d.field)):[]));
    if(useExample&&defs.some(d=>d.name==='本月开单业绩'))rules[1].公式='(本月开单业绩 + 上月开单业绩) × 2%';
    if(!r && !copyFrom)for(let i=rules.length-1;i>=0;i--){
      if(references(rules[i]).some(k=>metrics.includes(k)&&!enabled.has(k)))rules.splice(i,1);
    }
    const base=metrics.filter(k=>enabled.has(k)||rules.some(x=>references(x).includes(k)));
    const names=()=>[...defs.map(d=>d.name),...base];
    const unit=k=>M.metricUnit(defs.find(d=>d.name===k)||{field:k,method:'求和'});
    const shown=(key,x)=>unit(key)==='%'?Number((x*100).toFixed(8)):x;
    const actual=(key,x)=>unit(key)==='%'?Number(x)/100:Number(x);
    const display=(key,x)=>fmt(shown(key,x))+(unit(key)==='%'?'%':'');
    const demoRows=ctx.rows.filter(x=>x.月份===ctx.month);
    const sampleValues=()=>({...(demoRows.length?totals(demoRows):defaults),...Object.fromEntries(defs.map(d=>[d.name,M.value(d,ctx)]))});
    const trial=sampleValues();
    function threshold(rule){
      return numeric('目标值','目标值',rule.目标值===''?'':shown(rule.数据源,rule.目标值),unit(rule.数据源));
    }
    function metricChip(d,i){
      const title=esc(M.describe(d)+' · '+M.summary(d));
      return '<span class="pf-chip" title="'+title+'">'+button(d.name,'link','data-insert="'+esc(d.name)+'"')+
        '<button type="button" class="link" data-metric="'+i+'" aria-label="编辑指标 '+esc(d.name)+'" title="编辑指标">'+
        '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" aria-hidden="true">'+
        '<path d="m4 16 13-13 4 4-13 13-5 1zM14 6l4 4"/></svg></button></span>';
    }
    function formulaEditor(rule){
      const insert=t=>button(t,'link pf-key','data-insert="'+esc(t)+'"');
      return '<div class="pf-builder">'+
        '<textarea rows="2" aria-label="计算公式" data-expression placeholder="例如 (女斑业绩 + 男斑业绩) × 2%">'+esc(rule.公式)+'</textarea>'+
        '<div class="pf-math">'+['+','-','×','÷','(',')','%'].map(insert).join('')+
          '<div>'+button('填入示例','link','data-example')+button('清空','link','data-clear-expression')+'</div></div>'+
        '<div class="pf-custom">'+defs.map(metricChip).join('')+button('新建指标','link','data-new-metric','plus')+'</div>'+
        '<div class="pf-message" aria-live="polite"></div></div>';
    }
    function ruleRow(rule,i,active){
      const remove=button('移除','link pf-remove','data-remove="'+i+'" aria-label="移除'+esc(rule.名称||rule.数据源)+'"');
      if(rule.类型==='目标')return '<div class="pf-row" data-rule="'+i+'">'+
        selector('考核指标','数据源',names(),rule.数据源,
          '<option value="@new">＋ 新建指标</option>'+(defs.some(d=>d.name===rule.数据源)?'<option value="@edit">编辑当前指标</option>':''))+
        selector('达标条件','条件',Object.keys(comparisons),rule.条件)+
        threshold(rule)+numeric('达标提成','奖励金额',rule.达标提成,'元',0)+remove+'</div>';
      const text=compile(rule.公式,names()).formula||rule.公式||'点击填写公式';
      return '<div class="pf-line'+(active?' is-editing':'')+'" data-rule="'+i+'"><div class="pf-row">'+
        (active?'<input data-key="名称" aria-label="规则名称" placeholder="规则名称" value="'+esc(rule.名称)+'" required>':
          '<span class="pf-name">'+esc(rule.名称||'未命名规则')+'</span>')+
        (active?'<span class="pf-hint">点选指标和运算符，数字或百分比可直接输入</span>':
          button(text,'link pf-formula','data-edit="'+i+'" title="编辑计算公式"'))+
        '<div class="pf-actions">'+button(active?'完成':'编辑','link','data-edit="'+i+'" aria-expanded="'+active+'"')+remove+'</div>'+
        '</div>'+(active?formulaEditor(rule):'')+'</div>';
    }
    const header=fields('!方案名称:text !数据维度:个人|部门 状态:~启用|禁用',
      {...draft,方案名称:copyFrom?copyFrom.薪酬包名称+'（复制）':r?.薪酬包名称||(useExample?'美容师绩效方案':'')});
    const settings='<details class="pf-settings"><summary><b>适用范围</b><span data-range></span><i></i></summary>'+
      '<div class="form double" data-config></div><div class="form double pf-extra">'+fields('!输出结果:绩效提成|提成系数|净贡献 备注:text',draft)+'</div></details>';
    const preview='<section class="pf-sample"><div class="pf-head"><h3>方案试算</h3>'+
      button('调整数据','link','data-adjust aria-expanded="false"')+'</div>'+
      '<div data-sample hidden></div><div data-result></div></section>';
    dialog(copyFrom?'复制绩效方案':r?'编辑绩效方案':'新建绩效方案',
      '<div class="pf-layout"><div class="pf-main"><div class="form pf-basic">'+header+'</div>'+settings+
      ruleGroup('规则','普通计算','规则名称 计算公式','添加规则')+
      ruleGroup('目标','达标奖励','考核指标 达标条件 目标值 奖励金额','添加奖励')+
      '</div>'+preview+'</div>',(v,f)=>{
        if(!rules.length)return O.problem('请至少添加一条计算规则或达标奖励');
        if(!f.validateRules())return false;
        const list=rules.map(rule=>({...rule,名称:rule.名称?.trim()||rule.数据源+'奖励'}));
        const patch=P.patch(f,r,{
          ID:r?.ID || Math.max(300,...c.data.map(x=>+x.ID))+1,薪酬包名称:v.方案名称,
          输出结果:v.输出结果,数据维度:v.数据维度,状态:v.状态,备注:v.备注,_rules:list,_indicators:defs
        });
        return patch && c.save(r,patch);
      },{width:1120,ok:'保存',init(f,d){
        d.classList.add('pf-editor');
        const settings=$('.pf-settings',f), sample=$('[data-sample]',f);
        P.mountTyped(f,r,a=>{
          $('[data-range]',f).textContent=P.display(a);
          return scopeRoster(r,null,a);
        },$('[data-config]',f));
        if(!r) settings.open=true;
        f.addEventListener('invalid',e=>{if(settings.contains(e.target))settings.open=true;},true);
        function renderPreview(){
          let total=0,invalid=false;
          const lines=rules.map((rule,i)=>{
            const goal=rule.类型==='目标',parsed=goal?null:compile(rule.公式,names());
            const {a,b,met,amount,error}=evaluate(rule,trial,parsed);
            if(error)invalid=true;
            else total+=amount;
            if(!Number.isFinite(total))invalid=true;
            const formula=error||(goal?'实际 '+display(rule.数据源,a)+' / 目标 '+symbols[rule.条件]+' '+display(rule.数据源,b)+' '+unit(rule.数据源).replace('%',''):
              parsed.formula.replace(M.identifier,key=>display(key,trial[key]??0)));
            if(!goal){
              const el=$('[data-rule="'+i+'"]',f);
              el.classList.toggle('has-error',!!error);
              if(rule===editing){
                const notice=$('.pf-message',el);
                notice.textContent=error||'试算　'+formula+' = '+fmt(amount,true)+' 元';
                $('[data-expression]',el).setAttribute('aria-invalid',String(!!error));
              }
            }
            return '<div class="pf-detail"><div><b>'+esc(rule.名称||(goal?rule.数据源+'奖励':'未命名规则'))+'</b>'+
              '<small>'+esc(formula)+'</small></div><strong class="'+(met===false||error?'muted':'')+'">'+
              (error?'—':met===false?'未达标':fmt(amount,true))+'</strong></div>';
          });
          $('[data-result]',f).innerHTML='<div class="pf-sum"><span>预计绩效（元）</span><strong aria-live="polite">'+(invalid?'—':fmt(total,true))+'</strong></div>'+
            lines.join('')+'<p>示例 · '+esc(ctx.label)+'，不写入报表</p>';
        }
        function renderSample(){
          const keys=[...new Set(rules.flatMap(references).filter(key=>names().includes(key)))];
          sample.innerHTML=keys.map(k=>'<div class="pf-input"><span>'+esc(k)+'</span>'+
            numeric(k,k,shown(k,trial[k]??0),unit(k)).replace('required','')+'</div>').join('')+
            button('恢复示例数据','link','data-reset-sample');
          $$('input',sample).forEach(x=>x.disabled=sample.hidden);
        }
        function render(){
          for(const group of $$('[data-kind]',f)){
            const main=group.dataset.kind==='规则';
            const rows=rules.map((rule,i)=>rule.类型===group.dataset.kind?ruleRow(rule,i,editing===rule):'').join('');
            $('[data-lines]',group).innerHTML=rows||'<div class="pf-empty">'+(main?'暂无计算规则':'暂无达标奖励')+'</div>';
            $('.pf-labels',group).hidden=!rows;
          }
          renderSample();renderPreview();
        }
        function setGoal(rule,name){
          const previous=rule.数据源;
          if(rule.名称===previous+'奖励')rule.名称=name+'奖励';
          if(unit(previous)!==unit(name))rule.目标值='';
          rule.数据源=name;
        }
        function editMetric(old,box,goal){
          const start=box?.selectionStart,end=box?.selectionEnd;
          M.editor(old,defs,ctx,d=>{
            if(old){
              defs.splice(defs.indexOf(old),1,d);
              delete trial[old.name];
              for(const rule of rules){
                if(rule.类型==='目标'){
                  if(rule.数据源!==old.name)continue;
                  if(rule.名称===old.name+'奖励')rule.名称=d.name+'奖励';
                  rule.数据源=d.name;
                  if(M.metricUnit(old)!==M.metricUnit(d))rule.目标值='';
                }else rule.公式=rule.公式.replace(M.identifier,k=>k===old.name?d.name:k);
              }
            }else defs.push(d);
            trial[d.name]=M.value(d,ctx);
            if(goal)setGoal(goal,d.name);
            if(box)editing.公式=box.value.slice(0,start)+d.name+box.value.slice(end);
            render();
            if(box)requestAnimationFrame(()=>{
              const next=$('[data-expression]',f);
              next?.focus({preventScroll:true});
              next?.setSelectionRange(start+d.name.length,start+d.name.length);
            });
          },()=>{
            if(rules.some(x=>references(x).includes(old.name)))return O.problem('请先移除规则中对「'+old.name+'」的引用');
            defs.splice(defs.indexOf(old),1);
            delete trial[old.name];
            render();
            return true;
          });
        }
        function openRule(rule){
          editing=rule;
          render();
          const line=$('.pf-line.is-editing',f);
          const box=rule.名称.trim()?$('[data-expression]',line):$('input',line);
          box.focus({preventScroll:true});
          line.scrollIntoView({block:'nearest'});
        }
        function validate(rule){
          const parsed=compile(rule.公式,names());
          const {error}=calculate(parsed);
          if(!rule.名称.trim()||error){
            openRule(rule);
            return O.problem(!rule.名称.trim()?'请填写规则名称':error);
          }
          rule.公式=parsed.formula;
          return true;
        }
        f.validateRules=()=>rules.every(rule=>rule.类型==='目标'||validate(rule));
        function update(e){
          const el=e.target,k=el.dataset.key;
          if(el.hasAttribute('data-expression')){
            editing.公式=el.value;
            renderSample();renderPreview();return;
          }
          if(!k)return;
          if(sample.contains(el)){
            trial[k]=actual(k,el.value);
            renderPreview();return;
          }
          const row=el.closest('[data-rule]'),rule=rules[row.dataset.rule];
          if(k==='数据源' && rule.类型==='目标'){
            const name=el.value;
            if(name==='@new'||name==='@edit'){
              el.value=rule.数据源;
              return name==='@new'?editMetric(null,null,rule):editMetric(defs.find(d=>d.name===rule.数据源));
            }
            setGoal(rule,name);
            row.outerHTML=ruleRow(rule,row.dataset.rule,false);
            $('[data-rule="'+rules.indexOf(rule)+'"] select',f).focus({preventScroll:true});
            renderSample();
          }else rule[k]=k==='目标值' && el.value!==''?actual(rule.数据源,el.value):el.value;
          renderPreview();
        }
        f.addEventListener('input',e=>{if(e.target.matches('input,textarea'))update(e);});
        f.addEventListener('change',e=>{if(e.target.tagName==='SELECT')update(e);});
        f.addEventListener('click',e=>{
          const b=e.target.closest('button');
          if(!b)return;
          const line=b.closest('[data-rule]');
          if(b.hasAttribute('data-metric'))return editMetric(defs[b.dataset.metric]);
          if(b.hasAttribute('data-new-metric'))return editMetric(null,$('[data-expression]',line));
          if(b.hasAttribute('data-edit')){
            const item=rules[b.dataset.edit];
            if(editing===item){
              if(!validate(item))return;
              editing=null;
              render();
              $('[data-edit="'+b.dataset.edit+'"].link',f).focus({preventScroll:true});
            }else{
              openRule(item);
            }
          }else if(b.hasAttribute('data-insert')||b.hasAttribute('data-clear-expression')||b.hasAttribute('data-example')){
            const box=$('[data-expression]',line);
            if(b.hasAttribute('data-clear-expression'))box.value='';
            else if(b.hasAttribute('data-example')){
              const keys=['女斑业绩','男斑业绩'].every(k=>base.includes(k))?['女斑业绩','男斑业绩']:names().slice(0,2);
              box.value=keys.length?'('+keys.join(' + ')+') × 2%':'1000 × 2%';
            }
            else {
              const token=b.dataset.insert;
              const start=box.selectionStart,end=box.selectionEnd;
              const op=!!operators[token];
              const left=op&&start>0&&!/\s$/.test(box.value.slice(0,start))?' ':'';
              const right=op&&!/^\s/.test(box.value.slice(end))?' ':'';
              box.setRangeText(left+token+right,start,end,'end');
            }
            box.focus({preventScroll:true});
            box.dispatchEvent(new Event('input',{bubbles:true}));
          }else if(b.hasAttribute('data-adjust')){
            sample.hidden=!sample.hidden;
            b.textContent=sample.hidden?'调整数据':'收起数据';
            b.setAttribute('aria-expanded',String(!sample.hidden));
            renderSample();
          }else if(b.hasAttribute('data-reset-sample')){
            Object.keys(trial).forEach(k=>delete trial[k]);
            Object.assign(trial,sampleValues());renderSample();renderPreview();
          }else if(b.dataset.add){
            const goal=b.dataset.add==='目标';
            if(goal&&!names().length)return O.problem('请先添加取数指标');
            const next=goal?target(base.includes('净贡献')?'净贡献':names()[0],'',''):{类型:'规则',名称:'',公式:''};
            rules.push(next);sortRules();
            if(!goal)return openRule(next);
            render();
            const row=$('[data-rule="'+rules.indexOf(next)+'"]',f);
            $('input,select',row).focus();
          }else if(line && b.hasAttribute('data-remove')){
            if(editing===rules[b.dataset.remove])editing=null;
            rules.splice(+b.dataset.remove,1);render();
          }
        });
        render();
      }});
  }
  // 一次计算只生成一份同人、同任职、同归属、同版本的结果。多笔原始单据不能重复触发达标奖励。
  function totals(rows){
    const result={};
    for(const key of metrics){
      const values=rows.map(x=>x[key]).filter(x=>x!=null&&x!=='').map(Number);
      const sum=values.reduce((s,n)=>s+n,0);
      result[key]=key==='提成系数'&&values.length?sum/values.length:sum;
    }
    return result;
  }
  function groupsFor(plan,v){
    const all=dataset('数据源',source()).all(),last=M.previous(v.月份);
    const groups=new Map(),byPerson=new Map(),snapshots=new Map();
    const current=all.filter(x=>x.月份===v.月份 && x.OA编号 && (!v.人员 || v.人员.split('、').includes(x.姓名)));
    for(const x of businessRows(current)){
      const day=x.业务日期||v.月份+'-01';
      if(!snapshots.has(day))snapshots.set(day,O.snapshot(day+'T12:00'));
      const db=snapshots.get(day),node=x._node||O.initialId(x.业绩归属||x.部门,db);
      const pack=P.best([plan],{...x,_node:node},day,db);
      if(!pack)continue;
      const key=JSON.stringify([x.OA编号,x.任职编号,node,x.岗位,P.range(pack).start]);
      if(!groups.has(key)){
        const group={key,pack,anchor:x,rows:[],previous:[],days:[],hires:[]};
        groups.set(key,group);
        if(!byPerson.has(x.OA编号))byPerson.set(x.OA编号,[]);
        byPerson.get(x.OA编号).push(group);
      }
      const g=groups.get(key);
      g.rows.push(x);
      if(x.业务日期>g.anchor.业务日期)g.anchor=x;
    }
    // 先分配跨月来源，再按部门筛选。调动时优先匹配原归属，找不到时仅带入最近的有效分段。
    for(const list of byPerson.values())list.sort((a,b)=>b.anchor.业务日期.localeCompare(a.anchor.业务日期));
    function assign(x,kind){
      const list=byPerson.get(x.OA编号);
      if(!list)return;
      const match=list.find(g=>g.anchor.任职编号===x.任职编号&&g.anchor.部门===x.部门&&
        (!x.业绩归属||g.anchor.业绩归属===x.业绩归属)&&(!x.日期||P.range(g.pack).start<=x.日期))
        ||list.find(g=>g.anchor.业绩归属===(x.业绩归属||x.部门))||list[0];
      match[kind].push(x);
    }
    for(const x of all)if(x.月份===last)assign(x,'previous');
    if([...groups.values()].some(g=>g.pack._indicators?.some(d=>d.field==='实际出勤天数'))){
      for(const day of M.attendance())if(day.月份===last||day.月份===v.月份)assign(day,'days');
    }
    if([...groups.values()].some(g=>g.pack._indicators?.some(d=>M.hiring.includes(d.field)))){
      for(const hire of OA.recruitment.performance())if(hire.月份===last||hire.月份===v.月份)assign(hire,'hires');
    }
    return [...groups.values()].filter(g=>!v.业绩归属||(g.anchor.业绩归属||g.anchor.部门)===v.业绩归属);
  }
  function compute(r, c) {
    edit(
      '计算',
      '方案名称:view !月份:month 业绩归属:@部门 人员:@+人员',
      { ...r, 方案名称:r.薪酬包名称, 月份: month() },
      (v) => {
        const reports=dataset('报表数据',[]),existing=reports.all().filter(x=>x.月份===v.月份);
        const results=[],compiled=new Map(),replaced=new Set();
        for(const {key,pack,anchor,rows,previous,days,hires} of groupsFor(r,v)){
          const ctx={month:v.月份,rows:[...rows,...previous],attendance:()=>days,recruitment:()=>hires};
          const defs=pack._indicators||[],inputs=totals(rows);
          const detail=defs.map(d=>({指标名称:d.name,数据来源:M.describe(d),取数条件:M.summary(d),取值:M.value(d,ctx),单位:M.metricUnit(d)}));
          const values={...inputs,...Object.fromEntries(detail.map(d=>[d.指标名称,d.取值]))};
          const rules=[];
          let amount=0;
          for(const rule of pack._rules){
            if(rule.类型!=='目标'&&!compiled.has(rule))compiled.set(rule,compile(formulaOf(rule),Object.keys(values)));
            const result=evaluate(rule,values,compiled.get(rule));
            if(result.error)return O.problem([anchor.姓名,anchor.来源单号,rule.名称,result.error].filter(Boolean).join(' · '));
            amount+=result.amount;
            rules.push({规则名称:rule.名称,计算依据:rule.类型==='目标'?rule.数据源+' '+symbols[rule.条件]+' '+rule.目标值:formulaOf(rule),金额:reportAmount.format(result.amount)});
            if(!Number.isFinite(amount))return O.problem(anchor.姓名+' · 绩效金额超出范围，请检查计算公式');
          }
          const ids=rows.map(x=>x._id);
          const prior=existing.filter(x=>!replaced.has(x)&&(x._group===key||ids.includes(x._source)));
          prior.forEach(x=>replaced.add(x));
          const sourceId=ids.includes(prior[0]?._source)?prior[0]._source:ids.slice().sort()[0];
          results.push({
            ...anchor,...inputs,服务门店:join(rows.map(x=>x.服务门店)),
            _orgPaths:{...anchor._orgPaths,服务门店:join(rows.map(x=>x._orgPaths.服务门店))},来源单号:rows.map(x=>x.来源单号).join('、'),
            _id:prior[0]?._id || 'nBI-'+sourceId+'-'+v.月份+'-'+encodeURIComponent(key),_group:key,_source:sourceId,
            薪酬包:pack.薪酬包名称,规则生效:P.range(pack).start,_inputs:detail,_calculation:rules,
            绩效提成:reportAmount.format(amount),
          });
        }
        if (!results.length) {
          toast('当前范围没有可计算的数据源', true);
          return false;
        }
        if (!reports.change([...replaced,...results], x=>replaced.has(x)?null:x))return false;
        dialog('计算结果', table('姓名 任职部门 业绩归属 绩效方案 月份 绩效提成', results.map(reportView)), null, { width: 860 });
      },
      { ok: '计算' }
    );
  }
  // 沿用已保存的方案、历史版本及报表关联字段。
  const reportView=x=>({...x,绩效方案:x.薪酬包});
  register('绩效方案', () => ({
    store:'薪酬包',rows:packs(),
    all(){return this.store.all().map(x=>({...x,方案名称:x.薪酬包名称}));},
    filters: '方案名称:text 状态',
    tools: '新增 按示例新建',
    cols:'ID 方案名称 数据维度 适用范围 适用人数 计算规则 有效期 状态 备注',
    cell:(x,k)=>{
      if(k==='适用人数')return OA.action(scopeRoster(x).rows.length+' 人','link','适用人员');
      if(k!=='计算规则')return P.cell(x,k);
      const rules=x._rules||[],goals=rules.filter(rule=>rule.类型==='目标').length;
      const count=rules.length-goals;
      return [count&&count+' 条计算',goals&&goals+' 条奖励'].filter(Boolean).join(' · ')||'—';
    },
    ops:'关联 编辑 复制 计算 记录',
    switches: '状态',
    actions: {
      新增:(_,c)=>design(null,c),按示例新建:(_,c)=>design(null,c,true),
      编辑:(r,c)=>design(r,c),
      适用人员:r=>scopeRoster(r).open(),记录:P.history,
      关联:(r,c)=>edit('关联绩效方案','方案名称:view',r,(v,f)=>{
        const patch=P.patch(f,r,v);
        return patch && c.save(r,patch);
      },{width:860,init:f=>P.mountTyped(f,r,a=>scopeRoster(r,null,a))}),
      复制: (r, c) => {
        if(r._range?.companies?.length) return design(null,c,false,r);
        return confirm('复制绩效方案', '确定复制“' + r.薪酬包名称 + '”吗？', () =>
          c.save(null, { ...r, ID: Math.max(...c.data.map((x) => x.ID)) + 1, 薪酬包名称: r.薪酬包名称 + '（复制）' })
        );
      },
      计算: compute,
    },
  }));
  OA.handlers.报表数据 = () => {
    const names=dataset('薪酬包', packs())
      .all()
      .map((r) => r.薪酬包名称);
    // 演示报表也展示归属字段，不生成关联月结的业务来源单。
    const demoStaff=new Map(O.staff().map(p=>[p.OA编号,p]));
    const rows=seed(12,i=>{
      const sample=person(i),id='P'+sample.ID,p=demoStaff.get(id);
      const dept=p?.部门 || sample.部门;
      return {...sample,OA编号:id,姓名:p?.姓名 || sample.姓名,岗位:p?.岗位 || sample.岗位,部门:dept,
        业务日期:OA.date(),业绩归属:dept,服务门店:p?.所属门店 || cycle(['天河店','越秀店','番禺店'],i),
        薪酬包:cycle(choices.绩效方案,i),绩效提成:800+i*50};
    });
    choices.报表方案=[...new Set([...names,...dataset('报表数据',rows).all().map(x=>x.薪酬包).filter(Boolean)])];
    const summary = {
      columnKey: '绩效总览',
      filters:'月份:month '+orgFilters+' 绩效方案:@+报表方案 '+keyword,
      alias:{关键词:searchKey},cell:corpCell,
      cols:'序号 姓名 OA编号 任职部门 钉钉主体 业绩归属 服务门店 岗位 绩效方案 月份 绩效提成 来源单号 任职编号 规则生效',
      rows,all(){return businessRows(this.store.all().map(reportView));},
      ops:r=>r._calculation?'计算明细':'',
      actions:{计算明细:r=>dialog('计算明细',
        '<h3>'+esc(r.姓名+' · '+r.月份+' · '+r.绩效方案)+'</h3>'+
        (r._inputs.length?table('指标名称 数据来源 取数条件 取值',r._inputs.map(x=>({...x,取值:fmt(x.单位==='%'?x.取值*100:x.取值)+x.单位}))):'')+
        '<h3>绩效提成 '+esc(r.绩效提成)+' 元</h3>'+table('规则名称 计算依据 金额',r._calculation),null,{width:860})},
    };
    return OA.views('报表数据', {
      绩效总览: () => salaryFilters(summary),
      报表明细: () => {
        const sourceRows = dataset('数据源', source()).all();
        const reports = dataset('报表数据', rows)
          .all()
          .map((r) => ({ ...sourceRows.find((x) => x._id === r._source && x.月份 === r.月份), ...r }));
        return salaryFilters({
          store: '报表明细',
          columnKey: '报表明细',
          rows: businessRows(reports.map(reportView)),cell:corpCell,
          filters:'展示报表:报表方案:请选择展示报表 月份:month '+orgFilters+' '+keyword,
          alias:{展示报表:'绩效方案',关键词:searchKey},
          tools: '导出 自定义列',
          cols: summary.cols + ' ' + dataFields,
          filter: (r, c) => !!c.q.展示报表,
        });
      },
    });
  };
})();
