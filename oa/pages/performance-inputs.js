'use strict';
(() => {
  const {$,$$,esc,split,button,opts,dataset,dialog,org:O}=OA;
  const methods=['求和','计数','去重计数','平均值'];
  const dimensions={
    老师类型:['开单','顾问','服务'],项目:['祛斑','脱毛','护理'],推广渠道:['抖音','美团','自然到店'],
    加微类型:['首次加微','重复加微'],服务门店:[],招聘渠道:split(OA.choices.招聘渠道),招聘部门:[],招聘岗位:[],考勤类型:['常规班']
  };
  const sources=[];
  function define(category,fields,filters,origin='微动业务系统',method='求和'){
    for(const key of split(fields))sources.push({_id:key,数据分类:category,数据指标:key,数据来源:origin,
      支持筛选条件:split(filters).join('、'),统计方式:method,状态:'启用'});
  }
  define('销售数据','开单业绩 女斑业绩 男斑业绩 女脱业绩 男脱业绩','老师类型 项目 推广渠道 加微类型');
  define('消费数据','实耗业绩','老师类型 项目 服务门店');
  define('客户数据','到店人数','项目 推广渠道 加微类型','微动业务系统','去重计数');
  define('客户数据','女斑到店数 男斑到店数','项目 推广渠道 加微类型');
  define('经营数据','净贡献','服务门店','BI');
  define('经营数据','提成系数','','BI','平均值');
  define('考勤数据','实际出勤天数','考勤类型','OA 每日考勤');
  const hiring=split('入职人数 有效入职人数 转正人数 试用期离职人数');
  define('招聘数据',hiring,'招聘部门 招聘岗位 招聘渠道','OA 招聘管理','去重计数');
  define('人工数据','阳光处罚 补发提成 补贴 其他扣款','服务门店','人工导入');
  const store='绩效数据源配置';
  const catalog=()=>dataset(store,sources).all();
  const conditions=r=>r.支持筛选条件.split('、').filter(Boolean);
  const methodsOf=k=>hiring.includes(k)?['去重计数']:k==='到店人数'?['去重计数','计数']:methods;
  const list=()=>({
    store,rows:sources,columnKey:store,filters:'数据分类:销售数据|消费数据|客户数据|经营数据|考勤数据|招聘数据|人工数据 数据指标:text 状态',
    cols:'数据分类 数据指标 数据来源 支持筛选条件 统计方式 状态',ops:'配置',switches:'状态',
    actions:{配置:(r,c)=>{
      const filters=conditions(sources.find(x=>x._id===r._id));
      dialog('配置数据源','<div class="pf-source"><b>'+esc(r.数据指标)+'</b> · '+esc(r.数据来源)+'</div>'+
        '<label class="pf-field">默认统计方式<select name="统计方式">'+opts(methodsOf(r._id),r.统计方式,'')+'</select></label>'+
        (filters.length?'<div class="pf-field">支持筛选条件<div class="pf-options">'+filters.map(k=>
          '<label><input type="checkbox" value="'+k+'" '+(conditions(r).includes(k)?'checked':'')+'>'+k+'</label>').join('')+'</div></div>':'')+
        '<p class="note">配置仅用于新建指标，已保存的方案保留原取数条件。</p>',
        (v,f)=>c.save(r,{统计方式:v.统计方式,支持筛选条件:$$('input:checked',f).map(x=>x.value).join('、')}),{ok:'保存'});
    }}
  });
  function previous(month){
    const [y,m]=month.split('-').map(Number);
    return new Date(Date.UTC(y,m-2,1)).toISOString().slice(0,7);
  }
  // 先按月筛选和统计，再相加。去重计数在每个月内独立去重。
  function aggregate(def,rows){
    if(hiring.includes(def.field))rows=rows.filter(x=>x[def.field]);
    const key=hiring.includes(def.field)?'候选人编号':def.field==='到店人数'?'客户编号':def.field==='实际出勤天数'&&def.method==='去重计数'?'日期':def.field;
    const values=rows.filter(x=>Object.entries(def.filters).every(([k,vs])=>vs.includes(x[k])))
      .map(x=>x[key]).filter(x=>x!=null&&x!=='');
    if(!values.length)return 0;
    if(def.method==='计数')return values.length;
    if(def.method==='去重计数')return new Set(values.map(String)).size;
    const sum=values.reduce((a,x)=>a+Number(x),0);
    return def.method==='平均值'?sum/values.length:sum;
  }
  function value(def,ctx){
    const rows=hiring.includes(def.field)?ctx.recruitment():def.field==='实际出勤天数'?ctx.attendance():ctx.rows;
    const amount=m=>aggregate(def,rows.filter(x=>x.月份===m));
    const last=previous(ctx.month);
    return def.both?amount(ctx.month)+amount(last):amount(def.period==='上月'?last:ctx.month);
  }
  function attendance(){
    return OA.records.daily().filter(x=>x['工作时长(分钟)']>0).map(x=>({...x,实际出勤天数:1,考勤类型:x.考勤场景}));
  }
  const summary=d=>[d.both?'本月＋上月':d.period,...Object.entries(d.filters).map(([k,v])=>k+' '+v.join('、'))].join(' · ');
  const metricUnit=d=>hiring.includes(d.field)?'人':d.field==='到店人数'?(d.method==='计数'?'人次':'人'):
    d.field==='实际出勤天数'?'天':d.method.includes('计数')?'条':d.field.endsWith('到店数')?'人次':d.field==='提成系数'?'%':'元';
  const describe=d=>d.field+' · '+d.method;
  const examples=()=>[
    {name:'本月开单业绩',filters:{老师类型:['开单']}},
    {name:'上月开单业绩',period:'上月',filters:{老师类型:['开单']}},
    {name:'祛斑项目业绩',filters:{项目:['祛斑']}},
    {name:'顾问业绩',filters:{老师类型:['顾问']}}
  ].map(d=>({field:'开单业绩',method:'求和',period:'本月',both:false,...d}));
  const identifier=/[一-鿿a-zA-Z_][一-鿿a-zA-Z_0-9]*/g;
  function editor(old,defs,ctx,save,remove){
    const available=catalog().filter(x=>x.状态==='启用'||x._id===old?.field);
    if(!available.length)return O.problem('请先在数据源配置中启用指标');
    let field=available.find(x=>x._id===old?.field)||available[0];
    const categories=[...new Set(available.map(x=>x.数据分类))];
    const pick=(k,items=[],val)=>'<label class="pf-field">'+k+'<select name="'+k+'" aria-label="'+k+'">'+opts(items,val,'')+'</select></label>';
    const body='<div class="pf-config"><label class="pf-field">指标名称<input name="指标名称" required maxlength="24" value="'+esc(old?.name||'')+'" placeholder="例如 本月开单业绩"></label>'+
      '<div class="pf-pair">'+pick('数据分类',categories,field.数据分类)+pick('数据指标')+'</div>'+
      '<div class="pf-pair">'+pick('统计方式')+pick('统计月份',['本月','上月'],old?.period)+'</div>'+
      '<div class="pf-options"><span>是否累加</span><label><input type="checkbox" name="累加" '+(old?.both?'checked':'')+'>本月与上月相加</label></div>'+
      '<div data-filters></div><div class="pf-readout" aria-live="polite"></div></div>';
    dialog(old?'编辑指标':'新建指标',body,(_,f)=>{
      const d=f.readMetric();
      if(!/^[一-鿿a-zA-Z_][一-鿿a-zA-Z_0-9]*$/.test(d.name)||d.name in Object.prototype)
        return O.problem('指标名称可用中文、字母、数字及下划线，不能以数字开头');
      if(sources.some(x=>x._id===d.name)||defs.some(x=>x!==old&&x.name===d.name))return O.problem('指标名称已使用，请换一个名称');
      save(d);
    },{ok:'保存',footer:old?button('删除指标','link danger','data-drop-metric'):'',init(f,drawer){
      if(old)$('[data-drop-metric]',f).onclick=()=>{if(remove())drawer.close();};
      const el=f.elements,box=$('[data-filters]',f),output=$('.pf-readout',f);
      let period=el.统计月份.value;
      f.readMetric=()=>({
        name:el.指标名称.value.trim().normalize('NFKC'),field:field._id,method:el.统计方式.value,
        both:el.累加.checked,period,
        filters:Object.fromEntries($$('[data-option]',box).map(group=>[group.dataset.option,$$('input:checked',group).map(x=>x.value)]).filter(([,vs])=>vs.length))
      });
      function preview(){
        if(!el.统计月份.disabled)period=el.统计月份.value;
        if(el.累加.checked!==el.统计月份.disabled){
          el.统计月份.disabled=el.累加.checked;
          el.统计月份.innerHTML=opts(el.累加.checked?['本月＋上月']:['本月','上月'],period,'');
        }
        const d=f.readMetric(),unit=metricUnit(d),n=value(d,ctx);
        const note=hiring.includes(d.field)?(d.field==='有效入职人数'?'入职满 7 天，按入职月去重':'按候选人去重'):d.method==='去重计数'?'按'+(d.field==='到店人数'?'客户编号':d.field==='实际出勤天数'?'出勤日期':'指标值')+'去重':'';
        const format=x=>(unit==='%'?100*x:x).toLocaleString('zh-CN',{maximumFractionDigits:6})+unit;
        const breakdown=d.both?['本月','上月'].map(p=>p+' '+format(value({...d,both:false,period:p},ctx))).join(' ＋ '):'';
        output.innerHTML='<div><span>示例取数 · '+esc(ctx.label)+'</span><strong>'+format(n)+'</strong></div>'+
          (breakdown?'<small>'+breakdown+'</small>':'')+
          '<small>'+esc([field.数据来源,describe(d),note,summary(d)].filter(Boolean).join(' · '))+'</small>';
        for(const group of $$('[data-option]',box))$('button',group).classList.toggle('is-all',!$('input:checked',group));
      }
      function showField(){
        field=available.find(x=>x._id===el.数据指标.value);
        const saved=old?.field===field._id?old:null;
        el.统计方式.innerHTML=opts(methodsOf(field._id),saved?.method||field.统计方式,'');
        const keys=[...new Set([...conditions(field),...Object.keys(saved?.filters||{})])];
        box.innerHTML=keys.map(k=>{
          const selected=saved?.filters[k]||[];
          const values=new Set([...dimensions[k],...ctx.options(k),...selected]);
          return '<div class="pf-filter"><span>'+k+'</span><div class="pf-options" data-option="'+k+'">'+button('全部','link','data-all-options')+
            [...values].map(v=>'<label><input type="checkbox" value="'+esc(v)+'" '+(selected.includes(v)?'checked':'')+'>'+esc(v)+'</label>').join('')+'</div></div>';
        }).join('');
        preview();
      }
      function showCategory(){
        el.数据指标.innerHTML=opts(available.filter(x=>x.数据分类===el.数据分类.value).map(x=>x._id),field._id,'');
        showField();
      }
      box.onclick=e=>{
        const b=e.target.closest('[data-all-options]');
        if(!b)return;
        $$('input',b.parentNode).forEach(x=>x.checked=false);preview();
      };
      f.onchange=e=>e.target===el.数据分类?showCategory():e.target===el.数据指标?showField():preview();
      showCategory();
    }});
  }
  OA.perfInputs={hiring,list,catalog,previous,attendance,value,examples,identifier,editor,metricUnit,describe,summary};
})();
