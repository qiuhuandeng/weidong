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
    const names=a.nodes.map(id=>id==='G001' && a.children?'全集团':scopeName(db,id));
    if (a.companies?.length) names.push('钉钉主体 '+a.companies.map(id=>O.shortName(db,id)).join('、'));
    const list=directory || (a.people.length || a.exclude?.length ? OA.directory() : []);
    const person=id=>list.find(p=>p.id===id)?.name || id;
    names.push(...a.people.map(person));
    return (names.join('、') || '未关联')+(a.jobs.length?' · '+a.jobs.join('、'):'')+
      (a.exclude?.length?' · 排除 '+a.exclude.map(person).join('、'):'');
  }
  // 招聘分工只选节点，是否覆盖下级由分工表单决定。
  function chooseDepartments(db,nodes,done){
    chooseRange(db,null,{nodes,people:[]},done);
  }
  // 树中部门和人员使用不同的稳定标识。选择部门只存节点，人员变动时按任职重算。
  function chooseRange(db,directory,current,done){
    const departmentsOnly=!directory;
    const group='d:G001', chosen=new Set([...current.nodes.map(id=>'d:'+id),...current.people.map(id=>'p:'+id)]);
    const entries=new Map(),children=new Map();
    function add(item){
      entries.set(item.key,item);
      if(!children.has(item.parent))children.set(item.parent,[]);
      children.get(item.parent).push(item);
    }
    for(const n of O.nodes(db)){
      if(!n.enabled)continue;
      add({key:'d:'+n.id,parent:n.parent?'d:'+n.parent:'',name:n.id==='G001' && !departmentsOnly?'全集团':OA.orgTree.parentTitle(db,n),
        code:n.code,title:O.label(db,n)});
    }
    const staff=new Map(departmentsOnly?[]:O.staff(db).map(p=>[String(p.ID || p._id),p]));
    const people=directory?.filter(x=>staff.get(x.id)?._active) || [];
    for(const x of people){
      const p=staff.get(x.id);
      add({key:'p:'+x.id,parent:'d:'+p._node,name:x.name,code:p.OA编号,title:p.组织路径+' / '+x.name+' · '+p.OA编号});
    }
    const path=key=>{
      const parents=[];
      for(let parent=entries.get(key)?.parent;parent;parent=entries.get(parent)?.parent)parents.unshift(parent);
      return parents;
    };
    const covered=key=>!departmentsOnly && key!==group && (chosen.has(group) || path(key).some(id=>chosen.has(id)));
    // 旧规则可能同时保存上下级节点。仅在树中合并，直接确认不改写原规则。
    if(current.children)for(const key of chosen)if(covered(key))chosen.delete(key);
    const original=new Set(chosen);
    function toggle(key,on){
      if(!on)return chosen.delete(key);
      if(departmentsOnly)return chosen.add(key);
      if(covered(key))return;
      if(key===group)chosen.clear();
      else if(key.startsWith('d:'))for(const id of chosen)if(path(id).includes(key))chosen.delete(id);
      chosen.add(key);
    }
    const keys=prefix=>[...chosen].filter(k=>k.startsWith(prefix)).map(k=>k.slice(2));
    const tip=departmentsOnly?'':'<p class="scope-tip">勾选部门会包含下级部门及人员。只选下级部门或个人时，请勿勾选上级部门。</p>'+
      (current.companies?.length || current.jobs.length || current.exclude?.length || !current.children && current.nodes.length ?
        '<p class="scope-tip">修改范围将替换原有适用条件，取消可保留原设置。</p>':'');
    const toolbar=departmentsOnly?'<input type="search" aria-label="搜索部门" placeholder="搜索部门名称或编码">':
      '<input type="search" aria-label="搜索部门或人员" placeholder="搜索部门、姓名或 OA 编号">'+button('批量选择','link','data-batch');
    dialog(departmentsOnly?'选择负责部门':'选择部门或人员',
      tip+'<div class="scope-browser"><section><div class="scope-bar">'+toolbar+'</div><div class="acc-levels" data-tree></div></section>'+
      '<section><div class="scope-bar"><span data-count></span>'+button('清空','link','data-empty')+
      '</div><div data-picked></div></section></div>',
      ()=>{
        if(!chosen.size)return O.problem(departmentsOnly?'请选择负责部门':'请选择部门或人员');
        if(chosen.size===original.size && [...chosen].every(key=>original.has(key)))return;
        done(keys('d:'),keys('p:'));
      },{width:1120,modal:true,init(f,d){
        d.classList.add('scope-dialog');
        const search=$('input[type=search]',f),tree=$('[data-tree]',f),picked=$('[data-picked]',f);
        const first=[...chosen][0];
        let opened=path(first).slice(1);
        if(first && first!==group && children.has(first))opened.push(first);
        if(!first || first===group){
          for(let i=0;i<3;i++){
            const next=children.get(opened.at(-1) || group)?.find(x=>children.has(x.key));
            if(!next)break;
            opened.push(next.key);
          }
        }
        function sync(){
          $('[data-count]',f).textContent='已选（'+chosen.size+'）';
          $('[data-empty]',f).disabled=!chosen.size;
          picked.innerHTML=[...chosen].map(key=>{
            const item=entries.get(key), name=item?.name || (key.startsWith('d:')?scopeName(db,key.slice(2)):
              directory.find(p=>p.id===key.slice(2))?.name || key.slice(2));
            return '<div title="'+esc(item?.title || name)+'"><span>'+esc(name)+'</span>'+
              button('','icon','data-drop="'+esc(key)+'" aria-label="移除'+esc(name)+'"','close')+'</div>';
          }).join('');
          for(const box of $$('input[data-key]',tree)){
            const key=box.dataset.key;
            box.disabled=covered(key);
            box.checked=box.disabled || chosen.has(key);
          }
        }
        function draw(){
          const q=search.value.trim().toLowerCase();
          const groups=q?[[...entries.values()].filter(x=>(x.name+' '+x.code).toLowerCase().includes(q))]:
            [[entries.get(group),...(children.get(group)||[])],...opened.map(k=>children.get(k)||[])];
          const scroll=$$('.acc-level',tree).map(col=>col.scrollTop);
          tree.innerHTML=groups.map((items,i)=>'<div class="acc-level">'+(items.map(x=>{
            const key=esc(x.key),branch=!q && x.key!==group && children.has(x.key);
            const active=opened[i]===x.key && !q;
            const extra=q && x.parent?' · '+(entries.get(x.parent)?.name || ''):'';
            return '<div class="acc-option'+(active?' current':'')+'" title="'+esc(x.title)+'">'+
              '<input type="checkbox" data-key="'+key+'" aria-label="'+esc(x.name)+'">'+
              '<button type="button" '+(branch?'data-open="'+key+'" data-level="'+i+'" aria-expanded="'+active+'"':'data-select="'+key+'"')+
              '><span>'+esc(x.name+extra)+'</span>'+(branch?OA.icon('down'):'')+'</button></div>';
          }).join('') || '<div class="acc-empty">暂无匹配结果</div>')+'</div>').join('');
          if(!q)$$('.acc-level',tree).forEach((col,i)=>{col.scrollTop=i<opened.length?scroll[i]||0:0;});
          tree.scrollLeft=tree.scrollWidth;
          sync();
        }
        tree.onclick=e=>{
          const b=e.target.closest('button');
          if(!b)return;
          if(b.dataset.open){
            const i=+b.dataset.level,wasOpen=opened[i]===b.dataset.open;
            opened=opened.slice(0,i);
            if(!wasOpen)opened.push(b.dataset.open);
            draw();
          }else b.previousElementSibling.click();
        };
        tree.onchange=e=>{toggle(e.target.dataset.key,e.target.checked);sync();};
        search.oninput=draw;
        search.onkeydown=e=>{if(e.key==='Enter')e.preventDefault();};
        picked.onclick=e=>{
          const b=e.target.closest('[data-drop]');
          if(b){chosen.delete(b.dataset.drop);sync();}
        };
        $('[data-empty]',f).onclick=()=>{chosen.clear();sync();};
        if(!departmentsOnly)$('[data-batch]',f).onclick=()=>OA.batchPeople(people,matches=>{
          for(const p of matches)toggle('p:'+p.id,true);
          sync();
        });
        draw();
      }});
  }
  function mountTyped(form,r,preview,host){
    const db=O.snapshot(),list=OA.directory();
    const initial=r?range(r,db):{...globalScope(),nodes:[],start:date()};
    let current=initial;
    const block=document.createElement('div');
    block.className='policy-fields';
    block.innerHTML='<div class="field full"><span class="label required">适用范围：</span><div class="control policy-range">'+
      '<button type="button" class="org-trigger" aria-label="选择部门或人员" data-scope><span></span>'+OA.icon('down')+'</button>'+
      button('','link','data-preview')+(r?button('恢复','link','data-restore hidden'):'')+'</div></div>';
    (host || $('.form',form)).append(block);
    const trigger=$('[data-scope]',block),count=$('[data-preview]',block),restore=$('[data-restore]',block);
    if(restore)restore.onclick=()=>{current=initial;render();};
    const hasScope=a=>a.nodes.length || a.people.length || a.companies?.length;
    function render(){
      const text=hasScope(current)?display(current,db,list):'请选择部门或人员';
      $('span',trigger).textContent=trigger.title=text;
      trigger.classList.toggle('muted',!hasScope(current));
      if(restore)restore.hidden=current===initial;
      const result=preview(current);
      count.textContent='适用 '+result.rows.length+' 人'+(current.start>date()?'（生效日预计）':'');
      count.onclick=result.open;
      let hint=$('[data-range-note]',block);
      if(result.note && !hint){
        hint=document.createElement('span');
        hint.className='muted';
        hint.dataset.rangeNote='';
        count.after(hint);
      }
      if(hint)hint.textContent=result.note || '';
    }
    trigger.onclick=()=>chooseRange(db,list,current,(nodes,people)=>{
      const same=(a,b)=>a.length===b.length && a.every(id=>b.includes(id));
      current=same(nodes,initial.nodes) && same(people,initial.people) && !initial.companies?.length
        ?initial:{...globalScope(),nodes,people,companies:[],exclude:[],start:date()};
      render();
    });
    render();
    form.readRange=()=>hasScope(current)?current:O.problem('请选择部门或人员');
    return render;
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
    if(f.querySelector('.policy-range') && r?._range && r._range!==a && !a.companies?.length){
      for(const key of ['范围类型','钉钉主体','指定人员','包含下级','适用岗位','排除人员'])
        if(key in r && !(key in v))v[key]='';
    }
    return version(r,v,a);
  }
  function score(a,p,db) {
    const role=p.岗位 || p.job;
    if (a.exclude?.includes(String(p.ID || p.id))) return -1;
    if (a.jobs.length && !a.jobs.includes(role)) return -1;
    if (a.people.includes(String(p.ID || p.id))) return 10000+(a.jobs.length?1:0);
    // 主体规则在集团通用（0、1）与具体组织（2 起）之间，原有规则的分值不变。
    if (a.companies?.length) return a.companies.includes(p._workCo) ? (a.jobs.length?1.5:1.25) : -1;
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
  function versionRows(r,db=O.snapshot()){
    const all=versions(r), ranges=all.map(x=>range(x,db)), starts=ranges.map(a=>a.start);
    return all.map((v,i)=>{
      const a=ranges[i];
      const next=starts.filter(s=>s>a.start).sort()[0];
      const end=next && (!a.end || a.end>=next)
        ? new Date(Date.parse(next+'T00:00:00Z')-86400000).toISOString().slice(0,10):a.end;
      const validity=starts.indexOf(a.start)<i?'同日已替代':span({...a,end});
      return {v,a,版本:'V'+(all.length-i),有效期:validity};
    });
  }
  function history(r){
    const db=O.snapshot(), list=OA.directory();
    dialog('版本记录',table('版本 适用范围 包含下级 有效期 配置',versionRows(r,db).map(({v,a,版本,有效期})=>{
      return {版本,适用范围:display(a,db,list),包含下级:a.children?'是':'否',有效期,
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
  function boundRule(plan,rules){
    if(!plan) return;
    if(plan._ruleId) return rules.find(r=>r._id===plan._ruleId);
    return rules.find(r=>r.名称===plan.考勤计薪规则) ||
      rules.find(r=>r._versions?.some(v=>v.名称===plan.考勤计薪规则));
  }
  // 旧方案保留原规则包对人员的限制。仅修改金额、名称或规则版本不能扩大原来的范围。
  function legacyLimit(plan,pack,day){
    if(!plan || plan._planScope || !pack) return;
    const old=versions(pack).filter(v=>!v._template && (v._range?.start || O.start)<=day)
      .sort((a,b)=>(b._range?.start || O.start).localeCompare(a._range?.start || O.start))[0];
    if(!old || !(old._range || old._scope || old.适用范围 || old.适用对象 || old.关联部门 || old.部门 || old.关联岗位 || old.关联人员)) return;
    const a=range(old);
    if(a.nodes.includes('G001') && a.children && !a.jobs.length && !a.exclude?.length) return;
    return a;
  }
  function salaryMatch(plans,rules,person,day,db){
    const plan=best(plans,person,day,db), pack=boundRule(plan,rules);
    const limit=legacyLimit(plan,pack,day);
    const restricted=limit && score(limit,person,db)<0;
    return {plan,rule:restricted?undefined:effective(pack,day),restricted};
  }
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
  OA.policy={packs,taxSeeds,ruleRows,boundRule,legacyLimit,salaryMatch,approvalDefaults,approver,payoutRules,payoutDefaults,insurance,planRows,plans,boundaries,insuranceDefaults,companies,attendanceDefaults,scopeName,chooseScope,chooseDepartments,range,globalScope,display,mount,mountTyped,version,patch,effective,score,best,versionRows,history,cell};
})();
