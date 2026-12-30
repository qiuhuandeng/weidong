'use strict';
(() => {
  const {org:O,people,choices,date,split,dataset,cycle,read}=OA;
  const stages='待邀约 待面试 待反馈 待定 待录用 待入职 已入职 已结束';
  const teams=()=>dataset('招聘小组',split(choices.招聘组).map((小组名称,i)=>({
    小组名称,组长:people[i],成员:[people[i],people[i+3]].join('、'),状态:'启用'
  }))).all();
  function department(db,id,fallback=''){
    const n=db.nodes[id];
    return !n?fallback:O.initialId(n.name,db)===id?n.name:n.name+'（'+n.code+'）';
  }
  function configs(db){
    const initial=['GZ1','SOUTH','G001'].map((node,i)=>({_id:'area-'+node,_node:node,
      负责人:people[i],招聘小组:split(choices.招聘组)[i],包含下级:'是',状态:'启用',创建时间:date(-28)}));
    const rows=dataset('部门设置',initial).all().map(x=>({...x,_nodes:x._nodes || [x._node].filter(Boolean)}));
    const assigned=new Set(rows.filter(x=>x._id.startsWith('n')).flatMap(x=>x._nodes));
    return rows.map(x=>{
      const ids=x._id.startsWith('area-')?x._nodes.filter(id=>!assigned.has(id)):x._nodes;
      return {...x,_nodes:ids,包含下级:x.包含下级||'是',负责部门:ids.map(id=>department(db,id,x.大区名称 || id)).join('、')};
    }).filter(x=>x._nodes.length);
  }
  function defaults(db,id){
    const list=configs(db),team=teams().filter(x=>x.状态==='启用');
    if(db.nodes[id])for(const n of O.path(db,db.nodes[id]).reverse()){
      const rule=list.find(x=>x._nodes.includes(n.id)&&n.enabled&&x.状态==='启用'&&(id===n.id||x.包含下级==='是'));
      if(rule)return {负责人:rule.负责人,招聘组:(rule.招聘小组||'').split('、').find(k=>team.some(t=>t.小组名称===k))||''};
    }
    return {};
  }
  function capacities(db,staff){
    const catalog=OA.positions.all({includeDeleted:true});
    const byId=new Map(catalog.flatMap(job=>job.ids.map(id=>[id,job])));
    const initial=OA.positions.capacitySeeds().flatMap(([jobId,scope])=>{
      const job=byId.get(jobId);
      if(!job)return [];
      const added=jobId.startsWith('n'),i=added?0:Number(jobId)-1;
      return scope.split('、').map((dept,k)=>{
        const key=added?'job-'+jobId:jobId;
        return {_id:k?key+'-'+k:key,jobId,岗位名称:job.岗位名称,招聘部门:dept,编制人数:added||i%3===2?0:10,
          node:dept===OA.depts[i]?'d'+i:O.initialId(dept,db),编制状态:'启用',
          创建时间:O.sampleOffset(-i-1),操作时间:O.sampleOffset(-i)};
      });
    });
    const saved=Object.values(read('rows.编制管理',{})).filter(Boolean);
    for(const [node,jobId,num] of [['S018','14',15],['S018','3',10],['S018','8',1],['S011','14',5],['S011','3',4],['S011','8',1]]){
      if(!byId.has(jobId)||[...initial,...saved].some(r=>r.node===node&&r.jobId===jobId))continue;
      initial.unshift({_id:'cap-'+node+jobId,node,jobId,编制人数:num,创建时间:date(-30),操作时间:date(-30)});
    }
    return dataset('编制管理',initial).all().map(r=>{
      const job=byId.get(r.jobId),node=r.node||O.initialId(r.招聘部门,db);
      const names=[job?.岗位名称||r.岗位名称,...(job?.aliases||[])];
      const active=staff.filter(p=>p._active&&names.includes(p.岗位)&&p._node===node).length;
      const count=Number(r.编制人数);
      return {...r,node,岗位名称:names[0],招聘部门:department(db,node,r.招聘部门),在职人数:active,
        缺编人数:Math.max(0,count-active),状态:r.编制状态==='禁用'?'禁用':active>count?'超编':active<count?'缺编':'满编'};
    });
  }
  const demoPeople=['陈小丽','李小红','王小美','周若溪','顾佳宁','何悦','张雨晴','胡静','罗宁','林小满','夏青','沈梦','方怡','吴心怡','苏晓'].map((姓名,i)=>({
    _id:'tal'+i,姓名,手机号:'138****'+(8300+i),性别:'女',年龄:23+i%7,学历:i%2?'本科':'大专',工作年限:1+i%5,简历:姓名+'-简历.pdf',
    ...(i===9?{_staff:'27'}:{})
  }));
  const demoNeeds=[
    ['S018','14',2,'招聘中'],['S011','3',2,'招聘中'],['S011','8',1,'待确认'],['S011','14',2,'待分配'],
    ['S018','3',2,'已驳回'],['S018','8',1,'已关闭'],['S018','14',1,'已完成']
  ].map(([node,jobId,num,状态],i)=>({_id:'req'+i,_node:node,jobId,招聘人数:num,状态,
    招聘部门:node==='S018'?'天河店':'番禺店',招聘岗位:({'14':'美容师','3':'美容顾问','8':'店长'})[jobId],
    负责人:people[i%2],招聘组:split(choices.招聘组)[i%2],招聘原因:'缺编补招',完成时间:date(i===1?-2:10+i),操作时间:date(-12-i),操作人:people[0]}));
  const demoApps=['待录用','待反馈','待面试','待邀约','待定','待入职','已结束','待面试','待邀约','已入职','已结束','待面试','待录用','已结束'].map((stage,i)=>{
    const need=demoNeeds[i===9?6:[4,6,7,8,11,12,13].includes(i)?1:0];
    const scheduled=['待面试','待反馈'].includes(stage),invite=date(i===13?-25:-3);
    const result=stage==='待定'?'待定':stage==='已结束'?'不合适':'合适';
    const time=scheduled?date(i===7?1:0)+(i===1?'T09:30':i===2?'T16:30':'T18:00'):date(i===13?-21:-2)+'T10:00';
    const meet={id:'round'+i,面试时间:time,邀约时间:invite,面试方式:'到店面试',面试官:people[0],
      面试地点:need.招聘部门,面试结果:scheduled?'':result,面试评价:scheduled?'':result==='合适'?'服务经验符合要求':'继续沟通岗位意向'};
    return {_id:'apply'+i,_candidate:'tal'+(i===13?0:i),_need:need._id,_node:need._node,jobId:need.jobId,
      招聘部门:need.招聘部门,面试岗位:need.招聘岗位,招聘者:need.负责人,_recruiter:need.负责人===people[0]?'1':'2',招聘组:need.招聘组,招聘渠道:cycle(choices.招聘渠道,i),
      投递时间:date(i===13?-26:-4),_stage:stage,_interviews:stage==='待邀约'?[]:i===1?[meet,{...meet,id:'first',面试时间:date(-1)+'T09:00',面试结果:'待定'}]:[meet],
      _notes:[{时间:date(-1),跟进人:need.负责人,跟进情况:scheduled?'已确认面试时间':'已沟通岗位情况'}],
      ...(i===9?{_staff:'27',录用日期:date(-2),入职时间:date(-1),_demoHire:true}:{}),
      ...(i===5?{录用日期:date(-1),预计入职日期:date(1)}:{})};
  });
  function hireTarget(db,nodeId){
    const node=db.nodes[nodeId],co=node?.enabled?O.corp(db,node):'';
    return {_hireNode:nodeId,_hireCo:co,钉钉主体:db.corp[co]?.name||''};
  }
  function plannedTarget(dept,day){
    const db=O.hireSnapshot(day);
    return hireTarget(db,O.initialId(dept,db));
  }
  function offer(app,id){
    return {_id:id,_candidate:app._candidate,_application:app._id,姓名:app.姓名,手机号:app.手机号,部门:app.录用部门||app.招聘部门,
      _hireNode:app._hireNode,_hireCo:app._hireCo,钉钉主体:app.钉钉主体,
      岗位:app.录用岗位||app.面试岗位,录用日期:app.录用日期,预计入职日期:app.预计入职日期,招聘者:app.招聘者,招聘需求:app._need,
      四要素验证:'未验证',入职登记表:'未填写',实人认证:'未认证',状态:'待入职',备注:app.录用备注||''};
  }
  const pending=()=>[offer({...demoPeople[5],...demoApps[5]},'offer5')];
  const oldStages={已投递:'待邀约',合适:'待录用',已面试:'待反馈',未面试:'待邀约',超期未入职:'待入职',入职试用:'已入职',转正:'已入职',试用离职:'已入职',转正离职:'已入职',不合适:'已结束',未入职:'已结束'};
  function legacy(x){
    const interviews=x._interviews||(!x.面试时间?[]:[{面试时间:x.面试时间,邀约时间:x.邀约时间,面试官:x.面试官,面试结果:x.面试结果}]);
    return {...x,_id:'legacy-'+x._id,_candidate:x._id,_stage:oldStages[x.状态]||x.状态||'待邀约',
      _interviews:interviews.map((a,i)=>({...a,id:'old'+i,面试结果:a.面试结果==='待面试'?'':a.面试结果}))};
  }
  function snapshot(){
    const db=O.snapshot(),staff=O.staff(db),byStaff=new Map(staff.map(p=>[p._id,p]));
    const jobs=OA.positions.all({includeDeleted:true}),jobMap=new Map(jobs.flatMap(j=>j.ids.map(id=>[id,j])));
    // 旧版候选人上保存的应聘字段只还原一次，后续应聘独立保存。
    const old=read('rows.人才库',{});
    const legacyPeople=Object.keys(old).filter(id=>/^\d+$/.test(id)&&old[id]).map(id=>{
      const i=Number(id)-1;
      return {_id:id,...OA.person(i),招聘部门:cycle(OA.depts,i),面试岗位:cycle(OA.jobs,i),入职时间:'',离职时间:'',转正时间:''};
    });
    const talents=dataset('人才库',[...demoPeople,...legacyPeople]).all().filter(x=>x.状态!=='删除');
    const byPerson=new Map(talents.map(x=>[x._id,x]));
    const oldApps=talents.filter(x=>!x._profile&&!x._id.startsWith('tal')&&(x.招聘部门||x.面试岗位)).map(legacy);
    const applications=dataset('应聘记录',[...demoApps,...oldApps]).all();
    const historical=applications.find(x=>x._demoHire);
    if(historical){
      const hire=byStaff.get('27')?._past?.find(x=>x.入职时间==='2024-03-01')||byStaff.get('27');
      const day=hire?.入职时间||'2024-03-01';
      const before=n=>new Date(Date.parse(day)-n*86400000).toISOString().slice(0,10);
      Object.assign(historical,{入职时间:day,投递时间:before(8),录用日期:before(2),
        _interviews:[{...historical._interviews[0],邀约时间:before(6),面试时间:before(4)+'T10:00'}]});
    }
    const orders=dataset('入职管理',pending()).all();
    const receipts=new Map(orders.filter(x=>x._candidate).map(x=>[x._application||'legacy-'+x._candidate,x]));
    const rawNeeds=read('rows.招聘需求',{});
    const pastNeeds=Object.keys(rawNeeds).filter(id=>/^\d+$/.test(id)&&rawNeeds[id]).map(id=>({
      _id:id,招聘部门:cycle(OA.depts,id-1),招聘岗位:cycle(OA.jobs,id-1),缺编人数:2,状态:'待确认'}));
    const needs=dataset('招聘需求',[...demoNeeds,...pastNeeds]).all().map(x=>{
      const id=x._node||O.initialId(x.招聘部门,db);
      const job=jobMap.get(x.jobId)||jobs.find(j=>j.岗位名称===x.招聘岗位);
      return {...x,_node:id,jobId:job?._id,招聘部门:department(db,id,x.招聘部门),招聘岗位:job?.岗位名称||x.招聘岗位,
        招聘人数:Number(x.招聘人数||x.缺编人数||1),状态:({'已超时':'招聘中','删除':'已关闭'})[x.状态]||x.状态};
    });
    const byNeed=new Map(needs.map(x=>[x._id,x]));
    const apps=applications.filter(x=>byPerson.has(x._candidate)).map(x=>{
      const person=byPerson.get(x._candidate),need=byNeed.get(x._need),receipt=receipts.get(x._id);
      const node=need?._node||x._node||O.initialId(x.招聘部门,db);
      const rows=(x._interviews||[]).map((a,i,list)=>({...a,面试轮次:['初试','复试','终试'][list.length-i-1]||'第'+(list.length-i)+'轮',
        面试状态:a.面试结果?'已完成':a.面试时间<=O.now()?'待反馈':'待面试'}));
      const current=rows[0],stage=receipt?({'待入职':'待入职','已入职':'已入职','已取消入职':'已结束'})[receipt.状态]:x._stage;
      const hired=stage==='已入职',key=receipt?._staff||x._staff;
      const employee=hired?byStaff.get(key):null,hire=receipt?.入职时间||x.入职时间;
      const spell=employee&&(employee.入职时间===hire?employee:employee._past?.find(y=>y.入职时间===hire));
      const a={...x,组织路径:x.组织路径||need?.组织路径||(db.nodes[node]?O.label(db,db.nodes[node]):x.招聘部门),_staff:key,_node:node,_receipt:receipt,姓名:person.姓名,手机号:person.手机号,简历:person.简历,
        招聘部门:need?.招聘部门||department(db,node,x.招聘部门),面试岗位:need?.招聘岗位||jobMap.get(x.jobId)?.岗位名称||x.面试岗位,
        招聘阶段:stage==='待面试'||stage==='待反馈'?current?.面试状态||stage:stage,
        _interviews:rows,面试时间:current?.面试时间,面试官:current?.面试官,面试结果:current?.面试结果,
        最近跟进:x._notes?.[0]?.跟进情况||x.跟进情况,结束原因:receipt?.取消原因||x.结束原因||x.未入职原因,
        入职时间:hired?hire:'',转正时间:hired?(spell?.转正时间||x.转正时间||''):'',离职时间:hired?(spell?.离职时间||x.离职时间||''):'',
        录用部门:receipt?.部门||x.录用部门,录用岗位:receipt?.岗位||x.录用岗位,钉钉主体:receipt?.钉钉主体||x.钉钉主体,
        录用日期:receipt?.录用日期||x.录用日期,预计入职日期:receipt?.预计入职日期||x.预计入职日期};
      a.员工状态=hired?(a.离职时间?'已离职':a.转正时间?'转正':spell?.状态||'试用'):'';
      return a;
    });
    for(const t of talents){
      const list=apps.filter(x=>x._candidate===t._id).sort((a,b)=>(b.投递时间||'').localeCompare(a.投递时间||'')),latest=list[0],hires=list.filter(x=>x.招聘阶段==='已入职');
      Object.assign(t,{应聘次数:list.length,最近应聘时间:latest?.投递时间,最近应聘岗位:latest?.面试岗位,
        入职次数:Math.max(hires.length,Number(t.入职次数||0)),人才状态:hires.some(x=>!x.离职时间)?'已入职':
          list.some(x=>!['已入职','已结束'].includes(x.招聘阶段))?'招聘中':hires.length||t.入职次数?'曾入职':'储备人才'});
    }
    const caps=capacities(db,staff);
    for(const n of needs){
      const list=apps.filter(x=>x._need===n._id),cap=caps.find(x=>x.node===n._node&&x.岗位名称===n.招聘岗位);
      const hired=list.filter(x=>x.招聘阶段==='已入职').length;
      n.已入职=hired;n.待入职=list.filter(x=>x.招聘阶段==='待入职').length;
      n.应聘人数=list.length;
      n.剩余招聘=Math.max(0,n.招聘人数-hired);
      if(n.状态==='招聘中'&&!n.剩余招聘)n.状态='已完成';
      n.招聘进度=Math.min(100,Math.round(hired/n.招聘人数*100))+'%';
      for(const k of ['编制人数','在职人数','缺编人数'])n[k]=cap?.[k]??'—';
    }
    for(const cap of caps){
      const active=needs.filter(x=>x._node===cap.node&&x.招聘岗位===cap.岗位名称&&['招聘中','待确认','待分配'].includes(x.状态));
      cap.招聘中人数=active.reduce((s,x)=>s+x.剩余招聘,0);
      cap.待入职人数=apps.filter(a=>a.招聘阶段==='待入职'&&O.initialId(a.录用部门||a.招聘部门,db)===cap.node&&
        (a.录用岗位||a.面试岗位)===cap.岗位名称).length;
    }
    return {db,staff,talents,byPerson,needs,byNeed,apps,caps};
  }
  // 业绩给招聘者，岗位、部门和渠道保留这次应聘的口径。每次任职独立判断留存及试用离职。
  function performance(){
    const {apps,staff}=snapshot(),out=[];
    for(const a of apps){
      if(!a.入职时间||!Number.isFinite(Date.parse(a.入职时间)))continue;
      const recruiter=staff.find(p=>p._id===a._recruiter);
      if(!recruiter)continue;
      function event(field,day){
        if(day&&day<=date())out.push({OA编号:recruiter.OA编号,_staff:recruiter._id,日期:day,月份:day.slice(0,7),
          招聘部门:a.招聘部门,招聘岗位:a.面试岗位,招聘渠道:a.招聘渠道,候选人编号:a._candidate,[field]:1});
      }
      event('入职人数',a.入职时间);
      const seven=new Date(Date.parse(a.入职时间)+7*86400000).toISOString().slice(0,10);
      if(seven<=date()&&(!a.离职时间||a.离职时间>=seven))event('有效入职人数',a.入职时间);
      event('转正人数',a.转正时间);
      if(!a.转正时间||a.离职时间<a.转正时间)event('试用期离职人数',a.离职时间);
    }
    return out;
  }
  OA.recruitment={performance,stages,department,defaults,teams,configs,snapshot,hireTarget,plannedTarget,offer,pending};
})();
