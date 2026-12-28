'use strict';
(() => {
  const { $, $$, esc, fields, dialog, button, table, date, org:O }=OA;
  const scopeName=(db,id)=>id==='G001'?'集团通用':db.nodes[id]?(OA.orgTree?.parentTitle(db,db.nodes[id]) || db.nodes[id].name):id;
  function chooseScope(db,ids,done,allowEmpty=false) {
    const tree=OA.orgTree;
    const items=O.nodes(db).filter(n=>n.enabled), picked=new Set(ids), opened=new Set(items.map(x=>x.id));
    dialog('选择适用组织','<div class="tools"><input type="search" placeholder="搜索组织名称或编码" aria-label="搜索组织">'+
      '<span class="push"></span>'+button('清空','link','data-clear-scope')+'</div><div class="job-tree"></div><p data-picked class="note"></p>',()=>{
        if (!allowEmpty && !picked.size) return O.problem('请选择适用组织');
        done([...picked]);
      },{ok:'确定',init(f){
        const root=$('.job-tree',f), search=$('input',f);
        const summary=()=>$('[data-picked]',f).textContent='已选 '+picked.size+' 个组织　'+[...picked].map(id=>scopeName(db,id)).join('、');
        function draw(){
          const q=search.value.trim().toLowerCase(), hits=items.filter(x=>(x.name+x.code+scopeName(db,x.id)).toLowerCase().includes(q));
          root.innerHTML=tree.flatten(items,opened,tree.lineage(db,hits)).map(row=>{
            const n=row.n;
            return '<div class="org-line" style="--depth:'+row.depth+'">'+tree.arrow(row,'branch')+
              '<label class="check" title="'+esc(O.label(db,n))+'"><input type="checkbox" value="'+esc(n.id)+'" '+
              (picked.has(n.id)?'checked':'')+'>'+tree.glyph(n)+esc(n.id==='G001'?'集团通用（全部组织）':n.name)+'</label></div>';
          }).join('') || '<p class="note">暂无匹配组织</p>';
          summary();
        }
        search.oninput=()=>{items.forEach(n=>opened.add(n.id));draw();};
        search.onkeydown=e=>{if(e.key==='Enter')e.preventDefault();};
        root.onclick=e=>{const id=e.target.closest('[data-branch]')?.dataset.branch;if(id){tree.flip(opened,id);draw();}};
        root.onchange=e=>{
          const x=e.target;
          if (x.checked && x.value==='G001') picked.clear();
          if (x.checked && x.value!=='G001') picked.delete('G001');
          if(x.checked) picked.add(x.value);else picked.delete(x.value);
          for (const field of $$('input',root)) field.checked=picked.has(field.value);
          summary();
        };
        $('[data-clear-scope]',f).onclick=()=>{picked.clear();draw();};
        draw();
      }});
  }
  const split=s=>String(s || '').split('、').filter(Boolean);
  const globalScope=()=>({nodes:['G001'],children:true,jobs:[],people:[],start:O.start,end:''});
  const span=x=>x.start+' 至 '+(x.end || '长期');
  function range(r,db=O.snapshot()){
    if (r?._range) return r._range;
    const a=globalScope();
    if (!r) return a;
    const old=r.适用对象 || r.适用范围 || r.关联部门 || r.部门;
    if (old && old!=='全部' || r._scope?.length) {
      const keys=r._scope?.length?r._scope:OA.scopeKeys(old);
      a.nodes=keys.map(x=>x.node || O.initialId(x.dept,db)).filter(Boolean);
      a.people=keys.map(x=>x.id).filter(Boolean);
    }
    if (r.关联人员) a.people.push(...OA.scopeKeys(r.关联人员).map(x=>x.id).filter(Boolean));
    a.jobs=split(r.关联岗位);
    return a;
  }
  function display(a,db=O.snapshot(),directory) {
    const names=a.nodes.map(id=>scopeName(db,id));
    if (a.people.length) {
      const list=directory || OA.directory();
      names.push(...a.people.map(id=>list.find(p=>p.id===id)?.name || id));
    }
    return names.join('、')+(a.jobs.length?' · '+a.jobs.join('、'):'') || '未关联';
  }
  function mount(form,r,host=$('.form',form),opts={}) {
    const db=O.snapshot(), a=range(r,db), list=OA.directory();
    let ids=a.nodes.slice();
    const block=document.createElement('div');
    block.className='policy-fields';
    const start=r?._range?.start || date();
    block.innerHTML='<div class="field"><span class="label">适用组织：</span><div class="control"><button type="button" class="org-trigger" data-scope><span></span>'+OA.icon('down')+'</button></div></div>'+
      fields('包含下级:check:包含下级部门 '+(opts.orgOnly?'':'适用岗位:@+岗位 指定人员:@+人员 ')+
        '!生效日期:date 失效日期:date',{包含下级:a.children?'是':'否',适用岗位:a.jobs.join('、'),
          指定人员:a.people.map(id=>list.find(p=>p.id===id)?.name || id).join('、'),生效日期:start,失效日期:a.end})+
      '<p class="full note">'+(opts.orgOnly?'':'指定人员与所选部门合并适用，岗位留空适用全部岗位。')+'同一范围按生效日期匹配，失效日期可留空。</p>';
    host.append(block);
    const trigger=$('[data-scope]',block);
    function render(){
      const labels=ids.map(id=>scopeName(db,id)).join('、') || '仅指定人员';
      $('span',trigger).textContent=trigger.title=labels;
    }
    render();
    trigger.onclick=()=>chooseScope(db,ids,next=>{ids=next;render();},!opts.orgOnly);
    form.elements.指定人员?.addEventListener('change',e=>{
      if(e.target.value && ids.includes('G001')){ids=[];render();}
    });
    form.readRange=()=>{
      const el=form.elements;
      const a={nodes:ids,children:el.包含下级.checked,jobs:split(el.适用岗位?.value),
        people:split(el.指定人员?.value).map(n=>list.find(p=>p.name===n)?.id || n),start:el.生效日期.value,end:el.失效日期.value};
      if (!ids.length && !a.people.length) return O.problem('请选择适用组织或指定人员');
      if (!a.start || a.end && a.start>a.end) return O.problem('请核对生效和失效日期');
      return a;
    };
  }
  // 版本按起始日期选取，后续版本到期也不能让已替代的旧版复活。
  function versions(r){return [r,...(r._versions || [])];}
  function effective(r,day){
    if (!r || r.状态==='禁用' || r.状态==='停用') return;
    const v=versions(r).filter(x=>(x._range?.start || O.start)<=day)
      .sort((x,y)=>(y._range?.start || O.start).localeCompare(x._range?.start || O.start))[0];
    if (v && (!v._range?.end || day<=v._range.end)) return v;
  }
  function version(r,patch,a){
    const {_versions=[],...old}=r || {};
    const past=r?[{...old,_range:range(r)},..._versions]:[];
    return {...patch,_range:a,_versions:past,适用范围:display(a),生效日期:a.start,失效日期:a.end};
  }
  function patch(f,r,v){
    const a=f.readRange();
    if (!a) return false;
    return version(r,v,a);
  }
  function score(a,p,db) {
    const role=p.岗位 || p.job;
    if (a.jobs.length && !a.jobs.includes(role)) return -1;
    if (a.people.includes(String(p.ID || p.id))) return 10000+(a.jobs.length?1:0);
    const node=p._node || p.node;
    if (!node || !db.nodes[node]) return -1;
    const path=O.path(db,db.nodes[node]);
    const depth=path.findLastIndex(n=>a.nodes.includes(n.id) && (a.children || node===n.id));
    return depth<0?-1:depth*2+(a.jobs.length?1:0);
  }
  function best(rows,p,day,db=O.snapshot(day+'T23:59')){
    let selected,high=-1,from='';
    for (const r of rows){
      const v=effective(r,day);
      if (!v) continue;
      const a=range(v,db), rank=score(a,p,db);
      if (rank>=0 && (rank>high || rank===high && a.start>from)) {
        selected=v; high=rank;from=a.start;
      }
    }
    return selected;
  }
  function history(r){
    const db=O.snapshot(), list=OA.directory();
    dialog('版本记录',table('版本 适用范围 包含下级 有效期 配置',versions(r).map((v,i,all)=>{
      const a=range(v,db);
      const starts=all.map(x=>range(x,db).start);
      const next=starts.filter(s=>s>a.start).sort()[0];
      const end=next && (!a.end || a.end>=next)
        ? new Date(Date.parse(next+'T00:00:00Z')-86400000).toISOString().slice(0,10):a.end;
      const validity=starts.indexOf(a.start)<i?'同日已替代':span({...a,end});
      return {版本:'V'+(all.length-i),适用范围:display(a,db,list),包含下级:a.children?'是':'否',有效期:validity,
        配置:[v.方案名称 || v.考勤组名称 || v.薪酬包名称 || v.假期类型 || v.规则名称 || v.名称,v.班次时间 || v.考勤计薪规则 || v.余额规则 || v.发放公司].filter(Boolean).join(' · ')};
    })),null,{width:1120});
  }
  function cell(r,k){
    if(k==='适用范围') return esc(display(range(r)));
    if(k==='有效期') return esc(span(range(r)));
  }
  const attendanceDefaults=()=>[{规则名称:'集团通用',状态:'启用',迟到宽限分钟:0,早退宽限分钟:0,_range:globalScope()}];
  // 业务方案在不同入口（工资单、档案、核算）读取同一份组织配置。
  const planNames=OA.split(OA.choices.薪酬方案);
  const planRows=()=>OA.seed(3,i=>({
    方案名称:planNames[i],考勤计薪规则:planNames[i],_ruleId:String(i+1),状态:'启用',核算进度:'未核算',
    适用范围:OA.depts.filter((_,j)=>j%3===i).join('、'),
  }));
  const ruleRows=()=>OA.seed(3,i=>({名称:planNames[i],状态:'启用',满勤奖:200}));
  function plans(){
    const db=O.snapshot();
    return OA.dataset('薪酬方案配置',planRows()).all().map(r=>{
      if(r._range) return r;
      const a=range(r,db);
      if(!r._scope && r._id==='1') a.nodes=['G001'];
      if(!r._scope && r._id==='2') a.nodes=['SOUTH','EA'];
      if(!r._scope && r._id==='3') a.nodes=Object.values(db.nodes).filter(n=>n.name==='市场部' || n.name==='推广部').map(n=>n.id);
      return {...r,_range:a};
    });
  }
  function boundaries(rows,from,to){
    const points=new Set();
    for(const row of rows) for(const v of versions(row)){
      if(!v._range) continue;
      const {start,end}=v._range;
      const until=end?new Date(Date.parse(end)+86400000).toISOString().slice(0,10):'';
      for(const d of [start,until]) if(d && d+'T00:00'>from && d+'T00:00'<to) points.add(d+'T00:00');
    }
    return [...points];
  }
  const insuranceDefaults=()=>OA.seed(4,i=>({方案名称:['广州社保','深圳社保','杭州社保','总部社保'][i],
    参保地区:['广州','深圳','杭州','广州'][i],缴纳公司:['贝颜','微动','微动','贝颜'][i],基本养老保险费:360+i*10,基本医疗保险费:120,失业保险费:15,其他:0,个人住房公积金:300,企业社保部分:1280}));
  const companies=()=>[...new Set([...O.unitNames('报税'),...OA.dataset('报税主体',[]).all().map(x=>x.公司名称)].filter(Boolean))];
  const payoutDefaults=()=>['底薪','绩效'].map(类型=>({类型,发放公司:'贝颜',付款账户:'基本户',状态:'启用',_range:globalScope()}));
  const payoutRules=()=>OA.dataset('发放配置',payoutDefaults()).all();
  const insurance=()=>OA.dataset('社保',insuranceDefaults()).all();
  const approvalDefaults=()=>[{规则名称:'集团通用',审批人:OA.people[0],状态:'启用',_range:globalScope()}];
  function approver(context,day){
    const list=OA.dataset('异动审批规则',approvalDefaults()).all();
    return best(list,context,day)?.审批人 || '待指定';
  }
  function packs(city=false){
    return OA.seed(3,i=>city?{方案名称:['广州','深圳','杭州'][i],补贴金额:200+i*100,状态:'启用'}:
      {方案名称:planNames[i],基本工资:3200,岗位薪资:2100+100*i,社保补贴:500,加班费:200,其他薪资:100,合计:6100+100*i,更新时间:OA.date(-i),状态:'启用'});
  }
  const taxSeeds=()=>OA.seed(12,i=>({...OA.person(i),OA编号:'P'+(1001+i),报税主体:'贝颜',个税税期:OA.month(),算税类型:'工资薪金',
    本期收入:6500+100*i,本期算税收入:6500+100*i,减除费用:5000,基本养老保险费:360,住房公积金:300,本期应扣个税:25.2+i*3}));
  OA.policy={packs,taxSeeds,ruleRows,approvalDefaults,approver,payoutRules,payoutDefaults,insurance,planRows,plans,boundaries,insuranceDefaults,companies,attendanceDefaults,scopeName,chooseScope,range,globalScope,display,mount,version,patch,effective,score,best,history,cell};
})();
