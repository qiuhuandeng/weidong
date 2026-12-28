'use strict';
(() => {
  const {org:O, date, split}=OA;
  const parts=split('基本工资 岗位薪资 社保补贴 加班费 保密费 其他薪资');
  const total=row=>parts.reduce((s,k)=>s+Math.round(Number(row[k] || 0)*100),0)/100;
  const defaults=[...OA.jobs,'区总','美容师','美容助理'].map((岗位名称,i)=>({
    岗位名称,状态:'启用',更新时间:O.sampleOffset(-i)
  }));
  const store=OA.dataset('岗位管理',defaults);
  const demoNames=['美容师','美容顾问','店长'];
  function seed(job) {
    const plans={
      美容师:[[['G001'],4000],[['SOUTH'],4500],[['GZ1','GZ2'],5000],[['S018'],5500]],
      美容顾问:[[['G001'],5000],[['SOUTH'],5500],[['HZ'],5800,['初级','高级']],[['S018'],6000,['']]],
      店长:[[['G001'],8000],[['GZ1','GZ2'],9000],[['S018'],10000]],
    };
    const defaults=job==='店长'?['M1','M2']:demoNames.includes(job)?['P1','P2','P3']:['P1'];
    return (Object.hasOwn(plans,job)?plans[job]:[[['G001'],6100]]).map(([nodes,base,grades=defaults],i)=>({
      id:'demo-'+i,nodes,from:O.start,
      salaries:grades.map((级别,j)=>({级别,基本工资:base-2600+j*1000,岗位薪资:1800,社保补贴:500,加班费:100,保密费:100,其他薪资:100,绩效:600})),
    }));
  }
  // 旧数据按原岗位编号读取。部门仅作为原薪资和原编制的适用范围，不限制岗位可选范围。
  function legacyScopes(job,db) {
    return (job.所属部门 || '').split('、').filter(Boolean).map(name=>db.nodes[name]?.id || O.initialId(name,db) || name);
  }
  function capacitySeeds() {
    // 历史编制沿用原行号，便于继续读取已保存的人数和操作记录。
    const legacy=OA.read('jobs.legacyCapacity',{});
    for(const [id,x] of Object.entries(OA.read('rows.岗位管理',{}))) {
      if (x?.所属部门) legacy[id]=x.所属部门;
    }
    return Object.entries({...Object.fromEntries(OA.depts.map((name,i)=>[String(i+1),name])),...legacy});
  }
  function all({includeDeleted=false}={}) {
    const grouped=new Map();
    let db;
    const saved=store.all(), merged=new Set(saved.flatMap(row=>row.merged || []));
    const rows=saved.filter(row=>!row._deleted);
    const configured=new Set(rows.filter(r=>!merged.has(r._id) && (r._levels || r.standards || r.级别)).map(r=>r.岗位名称.trim()));
    const placeholders=[];
    for (const row of rows) {
      if (merged.has(row._id)) continue;
      const name=row.岗位名称.trim(), old=row._levels || (row.级别?[row]:null);
      if (configured.has(name) && !old && !row.standards) {
        placeholders.push([name,row._id]);
        continue;
      }
      let standards=row.standards;
      if (!standards) {
        if (old) {
          const nodes=legacyScopes(row,db ||= O.snapshot());
          standards=[{id:'legacy-'+row._id,nodes:nodes.length?nodes:['G001'],from:O.start,
            salaries:old.map(x=>Object.fromEntries(['级别',...parts,'绩效'].map(k=>[k,x[k]??0])))}];
        } else standards=row._id.startsWith('n')?[]:seed(name);
      }
      const job=grouped.get(name) || {_id:row._id,岗位名称:name,状态:row.状态,更新时间:row.更新时间,
        standards:[],ids:[],aliases:row.aliases || [],grades:row.grades,syncs:row.syncs || []};
      job.ids.push(row._id,...(row.merged || []));
      job.standards.push(...standards);
      if (row.状态==='启用') job.状态='启用';
      grouped.set(name,job);
    }
    for (const [name,id] of placeholders) grouped.get(name).ids.push(id);
    const jobs=[...grouped.values()].sort((a,b)=>Number(demoNames.includes(b.岗位名称))-Number(demoNames.includes(a.岗位名称)));
    // 旧岗位沿用薪资表中已有的职级。显式保存空数组表示该岗位不分级。
    for (const job of jobs) job.grades ??= [...new Set(job.standards.flatMap(s=>s.salaries.map(x=>x.级别)).filter(Boolean))];
    // 已有编制仍按原编号读取，删除后新建同名岗位也不合并旧标准。
    if (includeDeleted) for (const row of saved) {
      if (row._deleted) jobs.push({...row,ids:[row._id,...(row.merged || [])]});
    }
    return jobs;
  }
  // 本地按主体模拟下发岗位字典，只记录岗位和职级，不下发薪资金额。
  function syncBatch(job,action,db=O.snapshot()) {
    return {at:O.now(),action,name:job.岗位名称,grades:job.grades,status:job.状态,
      targets:Object.values(db.corp).filter(c=>c.enabled).map(c=>({
        id:c.id,corpId:c.corpId,name:c.name,result:c.corpId&&c.cap.includes('通讯录维护')?'模拟成功':'待授权'
      }))};
  }
  // 首次进入岗位管理时补齐存量岗位，主体或授权没有变化时不重复生成记录。
  function syncDirectory() {
    const db=O.snapshot(), changes=[];
    for (const job of all()) {
      const batch=syncBatch(job,'自动同步',db), previous=job.syncs[0];
      if (!batch.targets.length || JSON.stringify(batch.targets)===JSON.stringify(previous?.targets)) continue;
      changes.push({_id:job._id,syncs:[batch,...job.syncs]});
    }
    if (changes.length) store.change(changes,row=>row);
  }
  function save(job,patch,resend=false) {
    if (!job) return store.change([null],{...patch,standards:[],syncs:[syncBatch(patch,'新增')],更新时间:date()});
    const original=OA.read('rows.岗位管理',{});
    const fresh=all().find(j=>j._id===job._id);
    if (!fresh) return O.problem('请刷新岗位列表');
    const aliases=new Set(fresh.aliases);
    if (patch.岗位名称 && patch.岗位名称!==fresh.岗位名称) aliases.add(fresh.岗位名称);
    const {ids,...data}=fresh;
    if (resend || patch.岗位名称 || patch.状态) {
      const action=resend?'同步':patch.岗位名称?'编辑':patch.状态;
      patch={...patch,syncs:[syncBatch({...fresh,...patch},action),...fresh.syncs]};
    }
    const previous=original[data._id];
    if (previous?.所属部门 && !OA.write('jobs.legacyCapacity',{...OA.read('jobs.legacyCapacity',{}),[data._id]:previous.所属部门})) return false;
    original[data._id]={...data,...patch,更新时间:date(),aliases:[...aliases],merged:ids.slice(1)};
    return OA.write('rows.岗位管理',original);
  }
  const get=name=>{const jobs=all();return jobs.find(j=>j.岗位名称===name) || jobs.find(j=>j.aliases.includes(name));};
  const names=current=>[...new Set([current,...all().filter(x=>x.状态==='启用').map(x=>x.岗位名称)].filter(Boolean))];
  // 先按组织和时间选定整套标准，再在该标准内选级别，避免把不同地区或版本的档级混用。
  function standard(name,node,day=date(),db=O.snapshot(day+'T23:59')) {
    if (!name || !node) return;
    const job=get(name);
    if (!job) return;
    const active=job.standards.filter(x=>x.from<=day && x.salaries.length).sort((a,b)=>b.from.localeCompare(a.from));
    for (const n of O.path(db,db.nodes[node]).reverse()) {
      const plan=active.find(x=>x.nodes.includes(n.id));
      if (plan && (!plan.to || day<=plan.to) && (plan.children!==false || n.id===node)) return {jobId:job._id,planId:plan.id,node:n.id,scope:n.id==='G001'?'集团通用':n.name,
        from:plan.from,salaries:plan.salaries};
    }
  }
  function gradeFor(plan,preferred) {
    if (!plan) return '';
    return plan.salaries.some(x=>x.级别===preferred)?preferred:plan.salaries[0].级别 || '';
  }
  function selectGrade(el,plan,preferred,empty='未配置标准') {
    const list=plan?.salaries.map(x=>x.级别).filter(Boolean) || [];
    el.replaceChildren(...list.map(x=>new Option(x,x)));
    if (!list.length) el.add(new Option(plan?'不分级':empty,''));
    el.disabled=!list.length;
    el.value=gradeFor(plan,preferred);
    return rateFor(plan,el.value);
  }
  function rateFor(plan,grade) {
    if (!plan) return;
    const {salaries,...source}=plan;
    const salary=salaries.find(x=>x.级别===(grade || '')) || (salaries.length===1 && !salaries[0].级别?salaries[0]:null);
    if (salary) return {...source,grade:salary.级别,salary,amount:total(salary)};
  }
  function resolve(name,grade,node,day,db) {
    return rateFor(standard(name,node,day,db),grade);
  }
  const describe=match=>match?[match.scope,match.grade].filter(Boolean).join(' · ')+' · ¥'+match.amount.toLocaleString('zh-CN',{maximumFractionDigits:2}):'未配置岗位薪资标准';
  Object.defineProperty(OA.choices,'岗位',{get:()=>names(),configurable:true});
  OA.positions={all,get,save,syncDirectory,names,standard,rateFor,gradeFor,selectGrade,parts,total,resolve,describe,capacitySeeds};
})();
