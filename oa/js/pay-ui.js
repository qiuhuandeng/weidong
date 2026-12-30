'use strict';
(() => {
  const {$,page,choices,dialog,table,org:O,policy:P}=OA;
  const partsOf=text=>String(text || '').split('、').filter(Boolean);
  const unique=items=>[...new Set(items.filter(Boolean))];
  const join=items=>unique(items).join('、');
  // 多选只筛选整行。用历史完整路径区分同名部门，选上级时匹配该路径下的任一任职段。
  function salaryFilters(cfg,kind='底薪'){
    const db=O.snapshot();
    const orgKeys=['部门','成本组织','任职部门','业绩归属','服务门店'];
    const paths=(r,key)=>partsOf(r._orgPaths?.[key] || (key==='部门' && r._paths) || r[key]).map(name=>{
      if(name.includes(' / ')) return name;
      const node=db.nodes[O.initialId(name,db)];
      return node?O.label(db,node):name;
    });
    const ancestors=path=>path.split(' / ').map((_,i,a)=>a.slice(0,i+1).join(' / '));
    const orgAlias=Object.fromEntries(orgKeys.map(key=>[key,r=>join(paths(r,key).flatMap(ancestors))]));
    return {...cfg,alias:{...orgAlias,...cfg.alias},ready(c){
      const form=$('.filters',page);
      const mount=(key,items,placeholder='全部',onChange)=>OA.choicePicker(form.elements[key].closest('.control'),key,items,c.q[key],{placeholder,onChange});
      for(const key of orgKeys) if(form.elements[key]){
        const nodes=new Map(O.nodes(db).filter(n=>n.enabled).map(n=>[O.label(db,n),n]));
        const ids=unique([...nodes.keys(),...c.data.flatMap(r=>paths(r,key)).flatMap(ancestors)]);
        mount(key,ids.map(id=>{
          const labels=id.split(' / '), node=nodes.get(id);
          return {id,parent:labels.slice(0,-1).join(' / '),title:id,code:node?.code,
            name:node?OA.orgTree.parentTitle(db,node):labels.at(-1)};
        }),'全部（含下级）');
      }
      if(form.elements.钉钉主体){
        const names=unique([...Object.values(db.corp).map(x=>x.name),...c.data.flatMap(r=>partsOf(r.钉钉主体))]);
        mount('钉钉主体',names.map(id=>({id,name:O.findCorp(db,id)?.label || id,title:id})));
      }
      const payers=form.elements.发放公司?P.payoutRules().filter(x=>x.类型===kind):[];
      function updateAccounts(companies){
        const input=form.elements.付款账户;
        if(!input) return;
        const accounts=unique([...c.data,...payers].filter(x=>!companies.length || companies.includes(x.发放公司)).map(x=>x.付款账户));
        const selected=partsOf(input.value).filter(v=>accounts.includes(v));
        OA.choicePicker(input.closest('.control'),'付款账户',accounts.map(id=>({id,name:id})),join(selected));
      }
      for(const key of ['薪酬方案','绩效方案','发放公司','缴纳公司','参保地区','报税主体','岗位']){
        if(!form.elements[key]?.closest('.picker')) continue;
        const base=key==='绩效方案'?choices.报表方案:key==='薪酬方案'?P.plans().map(x=>x.方案名称):key==='岗位'?choices.岗位:
          key==='报税主体'?choices.报税主体列表:key==='发放公司'?payers.map(x=>x.发放公司):[];
        const names=unique([...base,...c.data.flatMap(r=>partsOf(r[key])),...partsOf(c.q[key])]);
        mount(key,names.map(id=>({id,name:id})),'全部',key==='发放公司'?updateAccounts:undefined);
        if(key==='发放公司') updateAccounts(partsOf(c.q[key]));
      }
      cfg.ready?.(c);
    }};
  }
  function companyCell(r){
    const db=O.snapshot();
    return OA.esc(partsOf(r.钉钉主体).map(n=>O.findCorp(db,n)?.label || n).join('、') || '—');
  }
  const showPeople=(rows,day)=>dialog('适用人员','<p class="note">'+OA.esc(day)+'　共 '+rows.length+' 人</p>'+
    table('OA编号 姓名 部门 钉钉主体 岗位',rows),null,{width:860});
  // 绩效方案可分别计算。发放配置则仅展示同一工资类型下优先匹配到本配置的人员。
  function scopeRoster(r,kind,draft){
    const day=draft?.start>OA.date()?draft.start:OA.date();
    const db=O.snapshot(day===OA.date()?O.now():day+'T23:59');
    const rule=draft?{...r,_id:r?._id || 'draft',_range:draft,状态:'启用'}:r;
    let rules=[rule];
    if(kind){
      rules=P.payoutRules().filter(x=>x.类型===kind).map(x=>x._id===rule._id?rule:x);
      if(!r) rules.unshift(rule);
    }
    const rows=[];
    let overridden=0;
    for(const p of O.staff(db)){
      if(!p._active) continue;
      const match=P.best(rules,p,day,db);
      if(match?._id===rule._id) rows.push({...p,钉钉主体:O.shortName(db,p._workCo)});
      else if(kind && draft && match && P.score(draft,p,db)>=0) overridden++;
    }
    return {rows,open:()=>showPeople(rows,day),note:overridden?'另有 '+overridden+' 人优先适用其他发放配置':''};
  }
  OA.salaryUI={salaryFilters,companyCell,join,showPeople,scopeRoster};
})();
