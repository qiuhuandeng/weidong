'use strict';
(() => {
  const { $,esc,button,fields,dialog,info,table,status,date,toast,org:O,transfers:T } = OA;
  const {stamp} = T;
  const act = (name,cls='link') => button(name,cls,'data-transfer="' + esc(name) + '"');
  const note = (text) => '<p class="note">' + esc(text) + '</p>';
  const changeText = (a,b) => a === b ? '不变' : a + ' → ' + b;
  const progress = (r) => r.departure && T.pending(r)?'已移出原主体':
    r.stage==='待生效'?(r.at>O.now()?'已预约':'等待整批切换'):r.stage === '待准备' || T.applied(r) ? (r.sync === '待工作交接' ? '待重新检查' : r.sync === '待确认' ? '待员工确认' :
    r.sync === '待交接' && T.applied(r) ? '待移出原企业' : r.sync) : r.stage;
  // 老调动单可能只保存了“钉钉 A”一类占位名。真实历史名称仍按原单展示。
  function companyName(position) {
    const { co, corp } = position;
    if (co && (!corp || corp === '钉钉 ' + co || (co === 'H' && corp === '钉钉总部')))
      return O.snapshot().corp[co]?.name || corp || '—';
    return O.displayCorpName(corp,co);
  }
  function departmentChange(r) {
    if(r.from.name!==r.to.name) return changeText(r.from.name,r.to.name);
    if (!r.from.path || !r.to.path || r.from.path===r.to.path) return r.to.name;
    const left=r.from.path.split(' / '),right=r.to.path.split(' / ');
    while(left.length>1 && right.length>1 && left[0]===right[0]) {left.shift();right.shift();}
    return changeText(left.join(' / '),right.join(' / '));
  }
  function compare(r) {
    const changes = [['所属部门','path'],['钉钉主体','corp'],['岗位','job']];
    const value = (x,k) => k === 'corp' ? companyName(x) : x[k];
    return '<div class="transfer-compare">' + table('项目 调整前 调整后',changes.map(([field,k]) =>
      ({项目:field,调整前:value(r.from,k),调整后:value(r.to,k)})),(x,k) => k==='调整后' && x.调整后!==x.调整前
        ? '<strong>' + esc(x[k]) + '</strong>' : esc(x[k])) + '</div>';
  }
  const review=OA.transferReview;
  function archive(r) {
    const a=r.archive;
    if (!a) return '';
    const n=a.versions.length, v=a.versions[n-1];
    const rows=a.versions.flatMap((entry,i)=>[
      ...entry.cards.map((s)=>({版本:i+1,读取时间:stamp(entry.at),原始记录:s.work,
        内容:s.points.map((p)=>O.displayCorpName(p.source)+' '+p.type+' '+p.at.slice(11)+' '+p.key+(p.reason?'（'+p.reason+'）':'')).join('、')||'仅排班'})),
      ...entry.slips.map((s)=>({版本:i+1,读取时间:stamp(entry.at),原始记录:s.type+' '+s.id,内容:s.role+' · '+s.state})),
    ]);
    return '<details><summary>原企业留档　'+v.cards.length+' 个班段 · '+v.slips.length+' 张审批单 · '+n+' 版</summary>'+
      info({集团人员号:a.number,原任职:a.period,原企业ID:a.corpId,原成员ID:a.uid,核验时间:r.verified?stamp(r.verified.at):'待核验',移出回执:r.departure?.eventId || '未移出'})+
      (rows.length?table('版本 读取时间 原始记录 内容',rows):'')+note('仅保存本地已读取的班段、卡点及审批摘要。原件和附件需在原企业另行备份。')+'</details>';
  }
  function locked(label,value,name=label,title=value) {
    return '<div class="field"><span class="label">'+esc(label)+'：</span><div class="control">' +
      '<input type="text" disabled name="'+esc(name)+'" aria-label="'+esc(name)+'" title="'+esc(title || '')+
      '" value="'+esc(value || '—')+'"></div></div>';
  }
  function sides(left,right,heading='调整前',afterHeading='调整后') {
    const part=(title,content)=>'<section><h3>'+title+'</h3><div class="form">'+content+'</div></section>';
    return '<div class="change-sides">'+part(heading,left)+part(afterHeading,right)+'</div>';
  }
  function chooseEmployees(done) {
    const db=O.snapshot(), team=O.staff(db).filter(p=>p._active), selected=new Set();
    dialog('选择调动员工','<div class="tools employee-query"><h3 data-count></h3>'+
      '<input type="search" aria-label="搜索调动员工" placeholder="姓名、人员号或部门"></div>'+
      '<div class="move-grid" data-candidates></div>',()=>{
        const people=team.filter(p=>selected.has(p._id));
        if (!people.length) return O.problem('请选择调动员工');
        if (people.length===1) start(people[0]._id,done);
        else startMany(people,done);
      },{width:860,ok:'下一步',init(f){
        const search=$('input[type=search]',f), grid=$('[data-candidates]',f), next=$('[type=submit]',f);
        const checkboxes=()=>[...grid.querySelectorAll('[data-person]')];
        function update(){
          $('[data-count]',f).textContent='已选 '+selected.size+' 人';
          next.disabled=!selected.size;
          const all=$('[data-visible]',grid), rows=checkboxes();
          all.disabled=!rows.length;
          all.checked=!!rows.length && rows.every(el=>el.checked);
          all.indeterminate=!all.checked && rows.some(el=>el.checked);
        }
        function draw(){
          const word=search.value.trim().toLowerCase();
          const rows=team.filter(p=>[p.姓名,p.集团人员号,p.部门,p.岗位,O.shortName(db,p._workCo)].join(' ').toLowerCase().includes(word));
          grid.innerHTML=table('选择 姓名 集团人员号 部门 岗位 钉钉主体',rows,(p,k)=>{
            if (k==='选择') return '<input type="checkbox" data-person="'+esc(p._id)+'" aria-label="选择'+esc(p.姓名)+'" '+(selected.has(p._id)?'checked':'')+'>';
            return esc(k==='钉钉主体'?O.shortName(db,p._workCo):p[k]);
          });
          $('th',grid).innerHTML='<input type="checkbox" data-visible aria-label="全选搜索结果">';
          update();
        }
        search.oninput=draw;
        search.onkeydown=e=>{if(e.key==='Enter') e.preventDefault();};
        grid.onchange=e=>{
          const el=e.target;
          for (const box of el.hasAttribute('data-visible')?checkboxes():[el]) {
            box.checked=el.checked;
            if (box.checked) selected.add(box.dataset.person);
            else selected.delete(box.dataset.person);
          }
          update();
        };
        draw();
      }});
  }
  function startMany(people,done) {
    const initial=O.now(), db=O.snapshot(initial);
    let immediate=true, affected=[];
    dialog('批量员工调动','<h3>调动员工 · '+people.length+' 人</h3><div class="move-grid">'+
      table('姓名 集团人员号 当前部门 当前岗位 钉钉主体',people,(p,k)=>esc(
        k==='钉钉主体'?O.shortName(db,p._workCo):p[k.replace('当前','')]))+'</div>'+
      '<div class="form double transfer-form">'+OA.orgTree.parentField(db,null,'目标部门')+
      O.select('目标岗位',[],'','保留各自原岗位',false)+fields('!生效时间:datetime-local',{生效时间:initial})+
      '<div class="tools transfer-time">'+act('现在')+act('次日零点')+'</div>'+fields('!调动原因:area')+
      '</div><div data-draft></div>',async(v,f)=>{
        const at=immediate?O.now():v.生效时间, plans=[];
        for (const p of affected) {
          const job=v.目标岗位 || p.岗位;
          const {order,error}=T.inspect({person:p._id,node:v.目标部门,job,at,reason:v.调动原因});
          if (error) return O.problem(p.姓名+' · '+error);
          plans.push(order);
        }
        if (!await OA.transferChecks.confirmPlan(plans,f)) return false;
        if (!T.submitMany(plans)) return false;
        done();
        toast('已提交 '+plans.length+' 人的调动计划');
      },{width:860,ok:'提交调动计划',init(f){
        const el=f.elements, jobs=el.目标岗位, preview=$('[data-draft]',f);
        const reload=OA.orgTree.parentPicker(f,db,'',render);
        function summarize(){
          const view=O.snapshot(el.生效时间.value || O.now()), node=el.目标部门.value;
          const co=O.corp(view,view.nodes[node]);
          affected=node?people.filter(p=>p._node!==node || (co && p._workCo!==co) || (jobs.value && p.岗位!==jobs.value)):[];
          const submit=$('[type=submit]',f);
          submit.disabled=!affected.length;
          submit.textContent=affected.length?'提交调动计划（'+affected.length+'人）':'提交调动计划';
          preview.innerHTML=node?info({目标钉钉主体:co?O.shortName(view,co):'沿用原主体',
            跨主体人数:affected.filter(p=>co && p._workCo!==co).length+' 人'})+
            (affected.length===people.length?'':note('部门、岗位及主体未变，本次跳过 '+people.filter(p=>!affected.includes(p)).map(p=>p.姓名).join('、'))):'';
        }
        function render(){
          const view=O.snapshot(el.生效时间.value || O.now()), node=el.目标部门.value;
          const job=jobs.value;
          jobs.replaceChildren(new Option('保留各自原岗位',''));
          if (node) jobs.append(...T.jobList(view,node).map(j=>new Option(j,j)));
          jobs.value=job;
          if (jobs.selectedIndex<0) jobs.selectedIndex=0;
          summarize();
        }
        function changeTime(useNow){
          immediate=useNow;
          reload(O.snapshot(el.生效时间.value || O.now()));
          render();
        }
        jobs.onchange=summarize;
        el.生效时间.onchange=()=>changeTime(false);
        $('[data-transfer="现在"]',f).onclick=()=>{el.生效时间.value=O.now();changeTime(true);};
        $('[data-transfer="次日零点"]',f).onclick=()=>{el.生效时间.value=date(1)+'T00:00';changeTime(false);};
        render();
      }});
  }
  function start(person,done = () => {},origin) {
    const p = T.byId(person);
    if (!p?._active) return O.problem('仅可为已关联的在职员工办理调动');
    const initial = origin?.at >= O.now() ? date(1) + 'T00:00' : O.now();
    const db=O.snapshot(), target=O.snapshot(initial), from=T.position(db,p._node,p.岗位,p._workCo);
    const current=locked('当前部门',OA.orgTree.parentTitle(db,db.nodes[p._node]),'当前部门',from.path) +
      locked('钉钉主体',O.shortName(db,from.co),'当前钉钉主体',from.corp) + locked('当前岗位',from.job);
    const after=OA.orgTree.parentField(target,target.nodes[origin?.from.node || p._node],'目标部门') +
      locked('钉钉主体','','目标钉钉主体') + O.select('目标岗位',[]);
    let draft, error;
    dialog(origin ? '发起更正' : '员工调动',
      '<h3 class="move-person">' + esc(p.姓名) + '　' + esc(p.集团人员号) + '</h3>' +
      (origin ? note('关联原单 ' + origin.id + '，按新的生效时间调整，原记录保留。') : '') +
      sides(current,after,'当前') +
      '<div class="form double transfer-form">' + fields('!生效时间:datetime-local',{生效时间:initial}) +
      '<div class="tools transfer-time">' + act('现在') + act('次日零点') + '</div>' +
      fields('!调动原因:area') + '</div><div data-draft aria-live="polite"></div>',
      async (v,f) => {
        if (!draft) return O.problem(error || '请调整目标部门或岗位');
        if (draft.to.node!==v.目标部门 || draft.to.job!==v.目标岗位 || draft.at!==v.生效时间)
          return O.problem('调动内容已有变化，请重新核对');
        const plan={...draft,reason:v.调动原因};
        if (T.cross(plan) && !await OA.transferChecks.confirmPlan(plan,f)) return false;
        const saved=await T.submit(plan);
        if (!saved) return false;
        done();toast(saved.sync==='已完成' ? p.姓名+'调动已完成' : '调动已提交 · ' + progress(saved));
        if (T.cross(saved)) exitList(saved.id,done);
        else if (saved.sync!=='已完成') detail(saved.id,done);
      },{width:860,ok:'确认调动',init(f) {
        const el=f.elements, sel=el.目标部门, result=$('[data-draft]',f);
        const updateTree=OA.orgTree.parentPicker(f,target,'',()=>render());
        let immediate=initial===O.now(), lastTarget;
        function render(refresh=false) {
          if (immediate) el.生效时间.value=O.now();
          const at=el.生效时间.value, db=O.snapshot(at || O.now());
          if (refresh) updateTree(db);
          const previous=lastTarget===sel.value?el.目标岗位.value:origin?.from.job || p.岗位;
          lastTarget=sel.value;
          const jobs=T.jobList(db,sel.value,p.岗位);
          el.目标岗位.replaceChildren(new Option('请选择目标岗位',''),...jobs.map((j) => new Option(j,j)));
          el.目标岗位.value=previous && !jobs.includes(previous)?p.岗位:previous;
          const co=O.corp(db,db.nodes[sel.value]) || from.co;
          el.目标钉钉主体.value=sel.value ? O.shortName(db,co) : '—';
          el.目标钉钉主体.title=co?O.cname(db,co):'';
          draft=null;
          error=!sel.value?'请选择目标部门':!jobs.length?'目标部门没有可用岗位':'';
          const unchanged=co===from.co && sel.value===from.node && el.目标岗位.value===from.job;
          if (!error && el.目标岗位.value && !unchanged) {
            const prepared=T.inspect({person,at,node:sel.value,job:el.目标岗位.value,origin:origin?.id || ''});
            draft=prepared.order;
            if (draft && draft.at!==at) el.生效时间.value=draft.at;
            error=prepared.error;
          }
          const submit=$('button[type=submit]',f), cross=from.co && co && from.co!==co;
          submit.disabled=!draft;
          submit.textContent=cross?'提交调动计划':'确认调动';
          result.replaceChildren();
          if (cross) {
            const preview=draft || T.preview(p,at || O.now(),from,T.position(db,sel.value,el.目标岗位.value));
            if (preview) OA.transferChecks.mount(result,preview);
            else error ||= '原任职已变化，请核对员工档案';
          }
          if (!cross && draft && draft.to.node!==from.node) {
            const group=T.groupFor(draft.to);
            if (group.store) result.innerHTML=info({目标考勤组:group.name,办理方式:'生效后切换门店考勤组，保留当前主体身份'});
          }
          if (error) result.insertAdjacentHTML('afterbegin','<p class="note danger">'+esc(error)+'</p>');
        }
        el.生效时间.onchange=()=>{immediate=false;render(true);};
        el.目标岗位.onchange=()=>render();
        f.onclick=(e)=>{
          const action=e.target.closest('button')?.dataset.transfer;
          if (!['现在','次日零点'].includes(action)) return;
          immediate=action==='现在';
          el.生效时间.value=immediate?O.now():date(1)+'T00:00';render(true);
        };
        render(true);
      }});
  }
  function confirmExit(selected,done) {
    if (!selected.length) return;
    O.reloadBatches();
    const orders=selected.map(item=>T.find(item.id));
    if (orders.some(order=>!T.exitOpen(order))) {
      done();
      return toast('移出名单已更新，请重新选择',true);
    }
    const r=orders[0], ids=orders.map(x=>x.id);
    const batch=r.batch && OA.handovers.find(r.batch);
    const risks=Object.fromEntries(orders.map(x=>[x.id,T.exitIssues(x)]));
    const flagged=orders.filter(x=>risks[x.id].length).length;
    const warning=flagged?(orders.length===1?'有异常未处理，':flagged+' 人有异常未处理，'):'';
    const target=orders.length===1?r.name:'所选 '+orders.length+' 人';
    OA.confirm('确认移出',warning+'确认将'+target+'移出原主体吗？',async()=>{
      const req={risks,version:batch?.version};
      const saved=batch?await OA.handovers.refreshBatch(batch.id,'移出',ids,req):await T.act(r.id,'移出',req);
      if (!saved) return false;
      done();
      toast('已移出 '+orders.length+' 人');
    },'确认移出');
  }
  function exitList(id,done=()=>{}) {
    const r=T.find(id);
    if (!T.exitOpen(r)) return detail(id,done);
    dialog('原主体移出','<div data-exit-list></div>',null,{width:860,init(f){
      f.closest('dialog').dataset.exitRef=id;
      const body=$('[data-exit-list]',f), view={};
      function render() {
        const order=T.find(id);
        if (!order) return;
        body.innerHTML=info({调动员工:order.name+' · '+order.number,钉钉主体:T.label(order.from)+' → '+T.label(order.to),
          部门变化:departmentChange(order),[T.applied(order)?'生效时间':'计划生效']:stamp(order.at)});
        OA.transferChecks.roster(body,[order],view,()=>{done();render();});
      }
      T.watch(body,render);
      render();
    }});
  }
  function handle(id,action,done) {
    const r=T.find(id);
    if (!r) return O.problem('未找到调动单');
    if (action==='发起更正') return start(r.person,done,r);
    if (action==='移出') return exitList(id,done);
    if (action==='撤销计划') OA.confirm(action,r.departure?'撤销任职切换计划？已移出的原主体成员不会自动恢复。':T.prompts[action],async()=>{
      if (!await T.act(id,action)) return false;
      done();toast('计划已撤销');
    });
  }
  // 从关联单返回已打开的详情，避免在原单与更正单或组织调整单之间反复叠加抽屉。
  function returnTo(id) {
    const opened=Array.from(document.querySelectorAll('dialog[open]'));
    const at=opened.findIndex((d)=>d.dataset.transferRef===id);
    if (at<0) return false;
    for (const d of opened.slice(at+1).reverse()) d.close();
    return true;
  }
  function detail(id,done=()=>{}) {
    if (returnTo(id)) return;
    if (!T.find(id)) return O.problem('未找到调动单，请刷新');
    dialog('调动详情','<div data-ticket></div>',null,{width:860,init(f){
      f.closest('dialog').dataset.transferRef=id;
      const body=$('[data-ticket]',f);
      function render() {
        const expanded=new Set([...body.querySelectorAll('details[open]')].map(el=>el.querySelector('summary').textContent.split(/[　（]/)[0]));
        const r=T.find(id); if (!r) return;
        const p=T.byId(r.person), related=T.orders(p).filter((x)=>x.id===r.origin || x.origin===id);
        const all=r.checks.approvalAccess===false?[]:[...OA.records.approvals(),...review.otherApprovals()];
        const proofs=(r.evidence || []).map((x)=>{
          const live=all.find((s)=>s._staff===(x.applicant || r.person) && s.来源企业===x.co && s.审批单号===x.id);
          const simulated=r.sourceDone && r.checks.slips.some(s=>s.id===x.id && s.state==='已办结');
          return {来源企业:O.shortName(O.snapshot(),x.co),业务日期:x.day,审批单号:x.id,类型:x.type,
            原任职:x.period,状态:simulated?'已办结（模拟）':live?.状态 || (x.sample?x.state:'无法核验'),live};
        });
        const alert=r.batch && OA.handovers.find(r.batch)?.batchDemo?'':T.auditSource(r);
        const show=T.cross(r) && r.stage!=='已撤销' && r.checks.faults;
        body.innerHTML='<div class="tools"><h3 class="push">' + esc(r.name + ' · ' + r.number) + '</h3>' +
          status(progress(r)) + '<small class="muted">'+esc(r.id)+'</small></div>' +
          info({调动部门:departmentChange(r),
            钉钉主体:T.cross(r)?T.label(r.from)+' → '+T.label(r.to):T.label(r.to),
            岗位:r.from.job===r.to.job?r.to.job:changeText(r.from.job,r.to.job),[T.applied(r)?'生效时间':'计划生效']:stamp(r.at),...(r.plannedAt?{原定时间:stamp(r.plannedAt)}:{}),调动原因:r.batch?OA.handovers.find(r.batch)?.why || '组织迁移':r.reason}) +
          (r.batch ? '<div class="tools">关联组织迁移' + button(r.batch,'link','data-batch-id="' + esc(r.batch) + '"') + '</div>' : '') +
          (r.error ? note(r.error) : '') + (related.length ? '<div class="tools">关联调动' + related.map((x)=>button(x.id,'link','data-order="'+esc(x.id)+'"')).join('') + '</div>' : '') +
          (alert?'<p class="note danger">'+esc(alert)+'</p>':'')+
          (show?'<div data-current></div>':'')+
          (!T.cross(r) && r.group?.store?info({目标考勤组:r.group.name,调组状态:T.applied(r)?'已切换':r.group.error || r.stage}):'')+
          (r.exitRequest?'<details><summary>原主体移出记录</summary>'+info({操作人:r.exitRequest.actor,移出时间:stamp(r.exitRequest.at),
            ...(r.exitRequest.issues?.length?{移出时异常:r.exitRequest.issues.join('、')}:{}),
            ...(r.exitRequest.lastDay?{最后工作日:r.exitRequest.lastDay,原因:r.exitRequest.reason,交接人:r.exitRequest.receiverName,备注:r.exitRequest.memo}:{})})+'</details>':'')+archive(r)+
          (proofs.length ? '<details><summary>原企业审批凭证（'+proofs.length+'）</summary>' +
            table('来源企业 业务日期 审批单号 类型 原任职 状态',proofs,
              (x,k,i)=>k==='审批单号' && x.live? button(x[k],'link','data-slip="'+i+'"'):esc(x[k])) + '</details>' : '') +
          '<details><summary>任职变更详情</summary>' + compare(r) + '</details>' +
          '<details><summary>操作记录（' + r.log.length + '）</summary>' + table('时间 操作人 操作 结果',r.log) + '</details>';
        if (show) {
          const current=$('[data-current]',body);
          OA.transferChecks.mount(current,r);
        }
        for (const el of body.querySelectorAll('details')) el.open=expanded.has(el.querySelector('summary').textContent.split(/[　（]/)[0]);
        const controls=$('[data-ticket-actions]',f);
        controls.innerHTML=(T.pending(r) && !r.batch ? act('撤销计划','danger') : '') +
          (show && T.exitOpen(r) && ![...document.querySelectorAll('dialog[open]')].some(d=>d.dataset.exitRef===id || r.batch && d.dataset.transferRef===r.batch) ?
            act('移出','primary') : T.canCorrect(p,r.id) ? act('发起更正','primary') : '');
        body.querySelectorAll('[data-slip]').forEach((b)=>b.onclick=()=>OA.records.approvalDetail(proofs[b.dataset.slip].live));
      }
      f.onclick=async(e)=>{
        const b=e.target.closest('button'); if (!b) return;
        const {transfer,order,batchId}=b.dataset;
        if (batchId) return OA.openModule('handovers',()=>OA.handoverUI.detail(batchId));
        if (order) return detail(order,()=>{done();render();});
        if (transfer) handle(id,transfer,()=>{done();render();});
      };
      T.watch(body,render);render();
    },footer:'<div class="row-actions" data-ticket-actions></div>'});
  }
  function row(r) {
    const cross=r.原主体!==r.转入主体;
    if (r.来源==='组织调整') r.来源='组织迁移';
    const dept=r.原部门===r.转入部门 ? r.原部门 : changeText(r.原部门,r.转入部门);
    return {...r,员工:r.姓名,部门变化:dept + (cross ? '（' + changeText(r.原主体,r.转入主体) + '）' : ''),
      岗位变化:changeText(r.原岗位,r.转入岗位),是否跨主体:cross?'是':'否',_dept:dept};
  }
  function asRow(r) {
    const namesake=r.from.node!==r.to.node && r.from.name===r.to.name;
    return row({_id:r.id,_exit:T.exitOpen(r),调动单号:r.id,组织迁移单号:r.batch,集团人员号:r.number,姓名:r.name,生效时间:stamp(r.at),
      原主体:T.label(r.from),转入主体:T.label(r.to),原部门:namesake?r.from.path:r.from.name,转入部门:namesake?r.to.path:r.to.name,原岗位:r.from.job,转入岗位:r.to.job,
      来源:r.batch?'组织迁移':r.bulk?'批量调动':'个人调动',办理进度:progress(r),待处理:T.unfinished(r) && !r.departure && r.sync!=='待执行' || r.stage==='待复核'?'是':'否'});
  }
  function listConfig(legacyRows,legacyDetail) {
    return {
      all(){
        const orders=O.staff().flatMap(T.orders);
        const known=new Set(orders.filter(T.applied).map((r)=>r.person+'-'+stamp(r.at)));
        const past=legacyRows().filter((r)=>!known.has(r._id)).map((r)=>row({...r,办理进度:'历史记录',来源:r.来源||'个人调动',待处理:'否'}));
        return [...orders.sort(T.newestFirst).map(asRow),...past];
      },
      columnKey:'员工调动新版',
      filters:'关键词:text:姓名、人员号或单号 生效时间:range 来源:个人调动|批量调动|组织迁移 是否跨主体:是|否 待处理:是|否',
      alias:{关键词:(r)=>[r.调动单号,r.组织迁移单号,r.集团人员号,r.姓名,r.原部门,r.转入部门].join(' ')},
      cols:'员工 部门变化 岗位变化 生效时间 办理进度',
      tools:'发起调动 钉钉调动审批 导出',
      cell:(r,k)=>k==='办理进度'?status(r[k]):k==='员工'?esc(r.姓名)+'<small class="move-meta">'+esc(r.集团人员号)+'</small>':
        k==='部门变化'?esc(r._dept)+(r.是否跨主体==='是'?'<small class="move-meta">'+esc(changeText(r.原主体,r.转入主体))+'</small>':''):undefined,
      ops:r=>r._exit?'移出 详情':'详情',
      ready:(ctx)=>T.watch($('.listing',OA.page),ctx.render),
      actions:{发起调动:(_,c)=>chooseEmployees(()=>c.run('重置')),移出:(r,c)=>exitList(r.调动单号,c.render),详情:(r,c)=>r.调动单号?detail(r.调动单号,c.render):legacyDetail(r),处理:(r,c)=>detail(r.调动单号,c.render),
        钉钉调动审批:(_,c)=>OA.transferApprovals(c)},
    };
  }
  OA.transferUI={confirmExit,locked,sides,start,detail,companyName,returnTo,listConfig,progress};
})();
