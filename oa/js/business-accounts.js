'use strict';
(() => {
  const {org:O,register,dataset,fields,choices,dialog,confirm,info,esc,people,date}=OA;
  const parts=s=>String(s||'').split('、').filter(Boolean);
  const typeStore='门店用户', normal='普通用户';
  const roles=OA.split('服务老师 门店店长 销售咨询 推广人员 财务 人事专员 区域经理 员工 售后 管理员 业务主管 财务专员');
  const positions=OA.split('现场咨询助理 美牙师 项目主管 项目总监 美容师 门店顾问 市场主管 店长');
  // 微动基础数据为本地快照。角色与老师岗位独立于 OA 的权限角色、人事岗位。
  const roleRows=roles.map((角色名称,i)=>({ID:310+i,角色名称,状态:'启用'}));
  const jobRows=positions.map((微动岗位,i)=>({ID:100+i,微动岗位}));
  const roleList=()=>dataset('业务角色',roleRows).all().filter(x=>x.状态==='启用').map(x=>x.角色名称);
  const jobList=()=>dataset('业务岗位',jobRows).all().map(x=>x.微动岗位);
  Object.defineProperty(choices,'业务角色',{get:roleList});
  const sync={tools:'同步',actions:{同步:(_,c)=>{
    c.render();
    OA.toast('已重新读取微动 CRM 本地模拟数据');
  }}};
  register('业务角色',{...sync,rows:roleRows,filters:'角色名称:text 状态',cols:'序号 ID 角色名称 状态'});
  register('业务岗位',{...sync,rows:jobRows,filters:'微动岗位:text',cols:'序号 ID 微动岗位'});

  const deptRows=[
    ...O.stores.map(s=>({_id:'store-'+s.id,微动部门:s.name,类型:'门店',node:O.linkedStore(s.id)?s.id:''})),
    ...OA.depts.map((微动部门,i)=>({_id:String(i+1),微动部门,类型:'部门',node:'d'+i})),
    ...[['OPS','华南运营部'],['HQ','集团总部'],['SOUTH','华南大区'],['EA','华东大区'],['GZ1','广州一区'],['GZ2','广州二区']]
      .map(([node,微动部门])=>({_id:'dept-'+node,node,微动部门,类型:'部门'}))
  ];
  const deptStore=dataset('业务系统部门',deptRows);
  function label(db,id){
    const n=db.nodes[id];
    if(!n) return id?'部门已失效':'';
    return O.nodes(db).some(x=>x.id!==id&&x.name===n.name)?n.name+'（'+n.code+'）':n.name;
  }
  function departments(db=O.snapshot()){
    return deptStore.all().map(x=>{
      // 旧版关联仅保存部门名，重名时等待人工选择。
      const node=x.关联OA部门&&!x._mapped?O.initialId(x.关联OA部门,db):x.node;
      return {...x,node,OA部门:label(db,node),关联状态:db.nodes[node]?.enabled?'已关联':'未关联'};
    });
  }
  register('部门关联',{...sync,store:'业务系统部门',all:()=>departments(),
    filters:'微动部门:text OA部门:@部门 关联状态:已关联|未关联:全部',
    cols:'序号 微动部门 类型 OA部门 关联状态',ops:r=>r.node?'编辑 解除':'关联',
    actions:{...sync.actions,关联:link,编辑:link,解除:(r,c)=>confirm('解除关联','解除「'+r.微动部门+'」与「'+r.OA部门+'」的关联？对应的微动权限将重新匹配。',()=>c.save(r,{node:'',_mapped:true}),'解除')}
  });
  function link(r,c){
    dialog('关联微动部门',O.form(fields('微动部门:view',r)+O.select('OA部门',O.orgOptions(O.snapshot()),r.node)),v=>{
      const previous=c.all().find(x=>x.node===v.OA部门&&x._id!==r._id);
      if(previous) return O.problem('该部门已关联「'+previous.微动部门+'」，请先解除原关联');
      return c.save(r,{node:v.OA部门,_mapped:true});
    });
  }

  // 沿用旧存储键。模板只决定配置，创建账号必须由员工档案主动发起。
  const defaults={状态:'启用',数据权限:'所属部门',账号类型:normal};
  const templateRows=[
    ['产品经理','员工'],['招聘专员','人事专员'],['美容顾问','销售咨询','门店顾问'],
    ['推广专员','推广人员'],['设计师','员工'],['财务专员','财务'],['销售顾问','销售咨询'],
    ['美容师','服务老师','美容师'],['店长','门店店长','店长'],['区总','区域经理'],
    ['市场专员、产品助理、前端工程师、招聘主管','员工'],['美容助理','服务老师','现场咨询助理']
  ].map(([OA岗位,业务角色,微动岗位],i)=>({_id:String(i+1),OA岗位,业务角色,微动岗位,
    ...(微动岗位?{账号类型:typeStore,数据权限:'所属门店'}:OA岗位==='区总'?{数据权限:'所属部门及下级'}:{})}));
  const templateKey='业务账号助手';
  const templateStore=dataset(templateKey,templateRows);
  function templates(){
    const patches=OA.read('rows.'+templateKey,{});
    return templateStore.all().flatMap(raw=>{
      const r={...defaults,_id:raw._id,OA岗位:raw.OA岗位,账号类型:raw.账号类型||normal,
        业务角色:raw.业务角色,微动岗位:raw.微动岗位,数据权限:raw.数据权限||defaults.数据权限,
        target:raw.target,状态:raw.状态||defaults.状态};
      if(!raw._version||raw._version<3){
        if(!raw._version&&raw.设置岗位) r.OA岗位=raw.设置岗位;
        r.业务角色=raw.微动角色||raw.业务系统角色||raw.业务角色;
        r.数据权限=raw.数据范围||r.数据权限;
        r.状态=raw.规则状态||raw.开关||defaults.状态;
        if(!raw._version&&raw.运用业务系统&&raw.运用业务系统!=='微动') r.状态='禁用';
      }
      // 旧部门专用模板保留为禁用，避免将局部权限直接授予全国同岗员工。
      if((raw._version||0)<4&&raw.node&&raw.node!=='G001') r.状态='禁用';
      // 旧多岗位模板按岗独立读写，保留原记录，编辑或删除某一岗不影响其他岗。
      const jobs=[...new Set(parts(r.OA岗位))];
      if(jobs.length<=1) return [{...r,OA岗位:jobs[0]||''}];
      return jobs.flatMap(job=>{
        const _id='job:'+r._id+':'+job;
        return patches[_id]===null?[]:[{...r,_id,OA岗位:job,...patches[_id]}];
      });
    }).sort((a,b)=>Number(b.账号类型===typeStore)-Number(a.账号类型===typeStore));
  }
  function saveTemplate(c,r,v){
    if(parts(v.OA岗位).length!==1) return O.problem('请选择一个 OA 岗位');
    if(v.状态==='启用'){
      const overlap=templates().find(x=>x._id!==r?._id&&x.状态==='启用'&&x.OA岗位===v.OA岗位);
      if(overlap) return O.problem('该岗位已有启用的配置，请编辑原配置或先禁用');
    }
    return c.save(r,{...v,_version:4,更新时间:date(),操作人:people[0]});
  }

  function storeFor(db,node,links){
    for(const n of O.path(db,db.nodes[node]).reverse()){
      const store=links.find(x=>x.node===n.id&&x.类型==='门店');
      if(store) return store;
    }
  }
  function editTemplate(r,c){
    const a=r||defaults;
    const targets=departments().filter(x=>x.关联状态==='已关联').map(x=>[x.node,x.微动部门]);
    const section=(title,body)=>'<section><h3>'+title+'</h3>'+O.form(body)+'</section>';
    dialog(r?'编辑账号助手':'新增账号助手',
      section('适用岗位',fields('!OA岗位:@岗位',a))+
      section('开通微动账号',fields('!账号类型:~普通用户|门店用户 关联门店:view',{...a,关联门店:'按员工所在部门自动匹配'})+
        O.select('微动岗位',jobList().map(x=>[x,x]),a.微动岗位)+
        fields('!业务角色:@+业务角色 !数据权限:本人|所属门店|所属部门|所属部门及下级|指定部门',a)+
        O.select('指定部门',targets,a.target))+
      '<section class="acc-preview"><h3>配置预览</h3><p aria-live="polite"></p></section>',
      v=>{
        const roleNames=parts(v.业务角色);
        if(!OA.positions.names().includes(v.OA岗位)) return O.problem('请重新选择有效的 OA 岗位');
        if(!roleNames.length||roleNames.some(s=>!roleList().includes(s))) return O.problem('请重新选择有效的业务角色');
        const {指定部门,...data}=v;
        return saveTemplate(c,r,{...data,状态:a.状态,target:指定部门||'',微动岗位:v.微动岗位||''});
      },{ok:'保存',init(f,d){
        d.classList.add('acc-template');
        const e=f.elements,storeName=f.querySelector('output'),preview=f.querySelector('.acc-preview p');
        const storeScope=Array.from(e.数据权限.options).find(option=>option.value==='所属门店');
        function show(field,on){
          field.disabled=!on;
          field.closest('.field').hidden=!on;
        }
        function refresh(){
          const store=e.账号类型.value===typeStore,scope=e.数据权限.value;
          show(storeName,store);show(e.微动岗位,store);
          storeScope.disabled=!store;
          show(e.指定部门,scope==='指定部门');
          const job=e.OA岗位.value,role=e.业务角色.value;
          const range=scope==='指定部门'&&e.指定部门.value?e.指定部门.selectedOptions[0].textContent:scope;
          const missing=[!job&&'OA岗位',store&&!e.微动岗位.value&&'微动岗位',!role&&'业务角色',
            scope==='指定部门'&&!e.指定部门.value&&'指定部门'].filter(Boolean);
          if(!job&&!role){
            preview.textContent='请选择'+missing.join('、')+'。保存配置后，HR 可在「员工档案 → 数字资产」中为匹配的员工开通微动账号。';
            return;
          }
          const setup=store?'自动关联员工所在门店'+(e.微动岗位.value?'，微动岗位为「'+e.微动岗位.value+'」':'')+'。':'';
          const result=(a.状态==='禁用'?'此配置已禁用，以下为启用后的效果。':'')+'在员工档案中点击「开通」后，'+(job||'所选岗位员工')+'将获得微动'+e.账号类型.value+'账号。'+setup+
            (role?'授予「'+role+'」角色，':'')+'可查看'+range+'的数据。';
          preview.textContent=result+(missing.length?' 请选择'+missing.join('、')+'。':'');
        }
        f.addEventListener('change',event=>{
          if(event.target.name==='账号类型') e.数据权限.value=e.账号类型.value===typeStore?'所属门店':'所属部门';
          refresh();
        });
        refresh();
      }});
  }
  register('账号助手',{store:templateKey,all:()=>templates(),
    filters:'OA岗位:岗位 账号类型:普通用户|门店用户:全部 状态:启用|禁用:全部',
    cols:'序号 OA岗位 账号类型 微动岗位 业务角色 数据权限 状态',
    hint:'<p class="note">在「员工档案 → 数字资产」点击「开通」时，按 OA 岗位匹配账号配置。</p>',
    tools:'新增',switches:'状态',ops:'编辑 删除',
    cell:(r,k)=>k==='数据权限'&&r.target?esc(departments().find(x=>x.node===r.target)?.微动部门||'未关联'):undefined,
    actions:{新增:editTemplate,编辑:editTemplate,
      切换:(r,c)=>{
        const next=r.状态==='启用'?'禁用':'启用';
        confirm(next+'账号助手',next+'「'+r.OA岗位+'」的配置？变更对全集团同岗员工生效，保留现有账号并重新匹配权限。',
          ()=>saveTemplate(c,r,{...r,状态:next}),next);
      },
      删除:(r,c)=>confirm('删除账号助手','删除「'+r.OA岗位+'」的配置？现有账号保留，权限将重新匹配。',()=>c.save(r,null),'删除')
    }
  });

  // 账号只跟 OA 编号绑定。门店和权限从生效任职实时解析，旧主体的成员移出不处理账号。
  function grant(p,db=O.snapshot()){
    const matches=templates().filter(r=>r.状态==='启用'&&r.OA岗位===p.岗位);
    if(matches.length!==1) return {error:matches.length?'该岗位有多条启用的配置，请在「账号助手」中检查。':'当前岗位暂无适用配置，请在「账号助手」中设置。'};
    const template=matches[0],store=template.账号类型===typeStore;
    const links=departments(db).filter(x=>x.关联状态==='已关联');
    const find=id=>links.find(x=>x.node===id);
    const dest=store?storeFor(db,p._node,links):find(p._node);
    if(!dest) return {error:'请先在「部门关联」中关联'+p.部门+'对应的微动'+(store?'门店':'部门')+'。'};
    const available=roleList();
    const roleNames=parts(template.业务角色).filter(name=>available.includes(name));
    if(!roleNames.length || store&&!jobList().includes(template.微动岗位)) return {error:'业务角色或岗位已失效，请在「账号助手」中更新配置。'};
    const scope=template.数据权限;
    const target=scope==='指定部门'?find(template.target):scope==='所属门店'?dest:find(p._node);
    if(scope!=='本人'&&!target) return {error:'数据权限对应的部门未关联，请先检查「部门关联」。'};
    return {template,details:{
      账号类型:template.账号类型,微动部门:dest.微动部门,
      ...(store?{微动岗位:template.微动岗位}:{}),
      业务角色:roleNames.join('、'),数据权限:scope==='本人'?'本人':target.微动部门+(scope==='所属部门及下级'?'及下级':''),
      匹配岗位:template.OA岗位
    }};
  }
  const crm=a=>['微动','微动 CRM','微动CRM','微动老师岗位'].includes(a.业务系统名称);
  function accounts(p){
    let list=p._accounts;
    if(!list&&p.业务账号) list=[{业务系统名称:p.业务系统,业务系统账号:p.业务账号,状态:p.账号状态}];
    // 保留一组已开通样例，其他员工可以从数字资产演示首次开通。
    if(!list&&['P1028','P1029'].includes(p.OA编号)) list=[createAccount(p,'启用',p.入职时间)];
    return (list||[]).map(a=>p.状态==='离职'&&crm(a)?{...a,状态:'禁用'}:a);
  }
  function createAccount(p,state,day=date()){
    return {OA编号:p.OA编号,业务系统名称:'微动 CRM',业务系统账号:'WD-'+p.OA编号,状态:state,创建时间:day,操作人:people[0]};
  }
  const linked=p=>O.accountRows().filter(a=>a._staff===p.OA编号);
  const bindingConflict=(p,bound)=>bound.length>1||bound.some(a=>a.OA编号&&a.OA编号!==p.OA编号);
  // 列表只读账号状态，进入数字资产或确认开通时再匹配当前任职权限。
  function crmStatus(p){
    const bound=accounts(p).filter(crm);
    if(!bound.length) return '未开通';
    if(bindingConflict(p,bound)) return '关联异常';
    return bound[0].状态==='启用'?'已启用':'已禁用';
  }
  function context(p){
    const oa=linked(p),list=accounts(p), bound=list.filter(crm);
    const status=!p._active?(p.状态==='待入职'?'待入职':'禁用'):!oa.length?'未关联':oa.length!==1?'关联异常':oa[0].状态;
    const conflict=bindingConflict(p,bound);
    const access=conflict?{error:'微动账号关联冲突，请核对原账号，系统不会解绑或覆盖。'}:grant(p);
    const error=status==='未关联'?'请先在「系统 → 账号管理」中添加账号并关联该员工。':
      status!=='启用'?'OA 账号'+status+'，无法访问微动 CRM。':access.error;
    return {list,bound,status,conflict,error,...access};
  }
  function assets(p,numbered,command){
    const {list,bound,status,conflict,error,details}=context(p);
    const ready=status==='启用'&&!conflict;
    const rows=list.map(a=>{
      const live=ready&&a.状态==='启用';
      return {...a,业务系统名称:crm(a)?'微动 CRM':a.业务系统名称,
        ...(crm(a)&&live?details:{}),访问状态:live?'可访问':'不可访问'};
    });
    const toolbar='<div class="toolbar"><h3>数字资产</h3><span class="note">OA 账号 · '+esc(status)+'</span>'+
      (!bound.length?OA.button('开通','primary','data-do="开通" title="开通微动账号"'+(ready?'':' disabled')):'')+'</div>';
    return toolbar+(error?'<p class="note">'+esc(error)+'</p>':'')+
      numbered('业务系统名称 业务系统账号 微动部门 业务角色 数据权限 状态 访问状态 创建时间 操作',rows,(a,k,i)=>{
        if(k==='状态'||k==='访问状态') return OA.status(a[k]);
        if(k!=='操作') return;
        const enabled=a.状态==='启用';
        const ops=[crm(a)?command('查看','查看账号:'+i):''];
        if(enabled||ready) ops.push(command(enabled?'禁用':'启用','账号:'+i));
        return '<div class="row-actions">'+ops.join('')+'</div>';
      });
  }
  function operate(p,key,index,save){
    const current=()=>O.staff().find(x=>x._id===p._id);
    const fresh=current();
    if(!fresh||fresh.OA编号!==p.OA编号) return O.problem('员工信息已更新，请重新打开档案');
    const ctx=context(fresh),a=ctx.list[index];
    const opening=key==='开通',view=key==='查看账号',disable=a?.状态==='启用';
    if(opening&&ctx.bound.length) return O.problem('该员工已有微动账号，请刷新档案查看');
    if(!opening&&!a) return O.problem('账号已更新，请刷新档案');
    function commit(){
      const now=current();
      if(!now||now.OA编号!==fresh.OA编号||JSON.stringify(context(now))!==JSON.stringify(ctx))
        return O.problem('账号或任职信息已变化，请重新打开确认');
      const list=opening?[createAccount(now,'启用'),...ctx.list]:
        ctx.list.map((x,i)=>i!==index?x:{...x,状态:disable?'禁用':'启用',操作人:people[0]});
      return save('数字资产',{_accounts:list},(opening?'开通':disable?'禁用':'启用')+(opening||crm(a)?'微动账号 · ':a.业务系统名称+' · '));
    }
    if(!view&&disable) return confirm('禁用业务账号','禁用「'+a.业务系统账号+'」后，该账号将无法访问，OA 账号不受影响。',commit,'禁用');
    if(!view&&ctx.status!=='启用') return O.problem(ctx.error);
    if(a&&!crm(a)) return confirm('启用业务账号','启用「'+a.业务系统账号+'」？',commit,'启用');
    const employee={姓名:fresh.姓名,OA编号:fresh.OA编号,任职部门:fresh.部门,OA岗位:fresh.岗位};
    const account={微动账号:a?.业务系统账号||'WD-'+fresh.OA编号,账号状态:view?a.状态:'启用'};
    const body=info(employee)+info(account)+(ctx.error?'<p class="note">'+esc(ctx.error)+'</p>':
      '<h3>'+(view&&a.状态!=='启用'?'启用后权限':'当前任职权限')+'</h3>'+info(ctx.details));
    const action=opening?'开通':'启用';
    dialog(view?'微动账号详情':action+'微动账号',body,view||ctx.error?null:commit,{modal:true,width:620,ok:action});
  }

  // 与档案、入职单一起提交。返聘只恢复离职时停用的 OA 账号，独立禁用的账号保持禁用。
  function hire(person,patch,updates,key){
    const p=O.present({...person,...patch,_id:key},O.snapshot()),links=linked(p);
    if(links.length>1) return;
    const old=links[0];
    if(!old){
      const ID=Math.max(1000,...O.accountRows().map(x=>Number(x.ID)||0))+1;
      updates.push(['账号管理',null,{ID,_staff:p.OA编号,状态:'启用',所属角色:'员工'}]);
    }else if(old._left){
      updates.push(['账号管理',old._id,{状态:'启用',_left:false}]);
    }
    if(person&&accounts(person).some(crm)) patch._accounts=accounts(person);
  }
  function departure(p,updates){
    for(const a of linked(p)) if(a.状态==='启用') updates.push(['账号管理',a._id,{状态:'禁用',_left:true}]);
    return {_accounts:accounts(p).map(x=>crm(x)?{...x,状态:'禁用'}:x)};
  }
  OA.businessAccounts={assets,operate,hire,departure,context,crmStatus};
})();
