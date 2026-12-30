'use strict';
(() => {
  const { $,esc,button,fields,dialog,info,table,date,toast,org:O,transfers:T } = OA;
  const {stamp} = T;
  const act = (name,cls='link') => button(name,cls,'data-transfer="' + esc(name) + '"');
  const note = (text) => '<p class="note">' + esc(text) + '</p>';
  const changeText = (a,b) => a === b ? '不变' : a + ' → ' + b;
  const checks=OA.transferChecks;
  const progress=r=>checks.state(r).状态;
  function departmentChange(r) {
    if(r.from.name!==r.to.name) return changeText(r.from.name,r.to.name);
    if (!r.from.path || !r.to.path || r.from.path===r.to.path) return r.to.name;
    const left=r.from.path.split(' / '),right=r.to.path.split(' / ');
    while(left.length>1 && right.length>1 && left[0]===right[0]) {left.shift();right.shift();}
    return changeText(left.join(' / '),right.join(' / '));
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
      '<input type="search" aria-label="搜索调动员工" placeholder="姓名、OA编号或部门"></div>'+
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
          const rows=team.filter(p=>[p.姓名,p.OA编号,p.部门,p.岗位,O.shortName(db,p._workCo)].join(' ').toLowerCase().includes(word));
          grid.innerHTML=table('选择 姓名 OA编号 部门 岗位 钉钉主体',rows,(p,k)=>{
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
  function startMany(people,done,source,showProgress) {
    const initial=O.now(), db=O.snapshot(initial);
    let immediate=true, affected=[];
    const gradeChoices=new Map();
    dialog(source?'迁移员工':'批量员工调动','<div class="tools employee-query"><h3>'+esc(source?.name || '调动员工')+' · '+people.length+' 人</h3>'+
      (showProgress?button('查看迁移进度','link','data-progress'):'')+'</div><div class="move-grid">'+
      table('姓名 OA编号 当前部门 当前岗位 钉钉主体 目标级别 目标岗位标准 推送校验',people,(p,k)=>
        k==='目标级别'?'<select data-target-grade aria-label="'+esc(p.姓名+'目标级别')+'"></select>':
        k==='推送校验'?'<span data-preview></span>':k==='目标岗位标准'?'<span data-rate></span>':esc(
        k==='钉钉主体'?O.shortName(db,p._workCo):p[k.replace('当前','')]))+'</div>'+
      '<div class="form double transfer-form">'+OA.orgTree.parentField(db,null,'目标部门')+
      O.select('目标岗位',[],'','保留各自原岗位',false)+fields('!生效时间:datetime-local',{生效时间:initial})+
      '<div class="tools transfer-time">'+act('现在')+act('次日零点')+'</div>'+fields('!调动原因:area')+
      '</div><div data-draft></div>',async(v,f)=>{
        const at=immediate?O.now():v.生效时间, plans=[];
        for (const p of affected) {
          const job=v.目标岗位 || p.岗位;
          const {order,error}=T.inspect({person:p._id,node:v.目标部门,job,grade:gradeChoices.get(p._id),at,reason:v.调动原因,bindingDemo:!!source});
          if (error) return O.problem(p.姓名+' · '+error);
          plans.push(order);
        }
        if (!await OA.transferChecks.confirmPlan(plans,f)) return false;
        const submitted=T.submitMany(plans);
        if (!submitted) return false;
        done(submitted);
        const sent=plans.filter(x=>T.cross(x) && !x.member.uid).length;
        toast(sent?'已推送 '+sent+' 人至新主体待入职':'已提交 '+plans.length+' 人的调动计划');
      },{width:1120,ok:'提交调动计划',init(f){
        const el=f.elements, jobs=el.目标岗位, preview=$('[data-draft]',f);
        if (source) el.调动原因.value='解除部门绑定前迁移员工';
        if (showProgress) $('[data-progress]',f).onclick=showProgress;
        const reload=OA.orgTree.parentPicker(f,db,source?.id || '',render);
        function summarize(){
          const view=O.snapshot(el.生效时间.value || O.now()), node=el.目标部门.value;
          const co=O.corp(view,view.nodes[node]);
          const day=(el.生效时间.value || O.now()).slice(0,10);
          const plans=new Map();
          f.querySelectorAll('[data-target-grade]').forEach((select,i)=>{
            const p=people[i], job=jobs.value || p.岗位;
            if (!plans.has(job)) plans.set(job,OA.positions.standard(job,node,day,view));
            const plan=plans.get(job), cell=$('[data-rate]',select.closest('tr'));
            const preferred=select.dataset.job===job && select.value?select.value:job===p.岗位?p.岗位级别:'';
            select.dataset.job=job;
            const rate=OA.positions.selectGrade(select,plan,preferred,node?'未配置标准':'请先选择部门');
            gradeChoices.set(p._id,select.value);
            cell.textContent=!node?'—':rate?rate.scope+' · ¥'+rate.amount.toLocaleString('zh-CN'):'未配置岗位薪资标准';
            select.onchange=summarize;
          });
          affected=node?people.filter(p=>p._node!==node || (co && p._workCo!==co) || (jobs.value && p.岗位!==jobs.value)
            || gradeChoices.get(p._id)!==(p.岗位级别 || '')):[];
          const submit=$('[type=submit]',f);
          submit.disabled=!affected.length;
          const cross=affected.filter(p=>co && p._workCo!==co);
          const group=node && T.groupFor({node,co,name:view.nodes[node].name},view);
          let hires=0;
          people.forEach((p,i)=>{
            const push=cross.includes(p) && !T.account(p,{co:p._workCo},{co},el.生效时间.value,true).uid;
            if (push) hires++;
            f.querySelectorAll('[data-preview]')[i].textContent=!node?'—':!affected.includes(p)?'无变更':
              group.error?'考勤组异常':push?'待推送':cross.includes(p)?'复用成员':'同主体';
          });
          submit.textContent=hires?'推送入职': '确认调动';
          preview.innerHTML=node?info({目标钉钉主体:co?O.shortName(view,co):'未绑定，暂沿用原主体',
            目标考勤组:group.error || group.name,跨主体人数:cross.length+' 人',待推送:hires+' 人'})+
            (affected.length===people.length?'':note('部门、岗位、级别及主体未变，本次跳过 '+people.filter(p=>!affected.includes(p)).map(p=>p.姓名).join('、'))):'';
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
  function correct(person,done=()=>{}) {
    const p=T.byId(person), db=O.snapshot();
    if (!p?._active) return O.problem('请选择在职员工');
    const source=db.nodes[p._node];
    dialog('更正部门',O.form(locked('员工',p.姓名+' · '+p.OA编号)+
      locked('当前部门',OA.orgTree.parentTitle(db,source),'当前部门',p.组织路径)+
      OA.orgTree.parentField(db,source,'目标部门')+'<div data-correction></div>'),(v,f,drawer)=>{
      if (v.目标部门===p._node) return false;
      const co=O.corp(db,db.nodes[v.目标部门]);
      if (co && co!==p._workCo) {
        start(person,()=>{drawer.close();done();},null,v.目标部门);
        return false;
      }
      if (!T.correctDepartment(person,v.目标部门,!!v.同步)) return false;
      done();
      toast('部门已更正');
    },{ok:'保存',init(f){
      const result=$('[data-correction]',f), submit=$('button[type=submit]',f);
      function render(){
        const node=f.elements.目标部门.value, co=O.corp(db,db.nodes[node]);
        const cross=co && co!==p._workCo, current=O.shortName(db,p._workCo);
        submit.disabled=node===p._node;
        submit.textContent=cross?'发起调动':'保存';
        result.innerHTML=locked('钉钉主体',cross?current+' → '+O.shortName(db,co):current);
        if (submit.disabled) return;
        if (cross) {
          result.insertAdjacentHTML('beforeend',note('目标部门属于其他主体，将带入员工和目标部门办理调动。'));
        } else if (co) {
          const g=T.groupFor(T.position(db,node,p.岗位),db);
          result.insertAdjacentHTML('beforeend',locked('目标考勤组',g.error || g.name)+
            '<div class="field"><span class="label"></span><label class="check"><input type="checkbox" name="同步">同步更正钉钉部门</label></div>'+
            note('钉钉部门已正确时无需勾选。更正会记入员工操作日志。'));
        } else result.insertAdjacentHTML('beforeend',note('目标部门未绑定钉钉，仅更正 OA 部门，保留原任职主体。'));
      }
      OA.orgTree.parentPicker(f,db,'',render);
      render();
    }});
  }
  function start(person,done = () => {},origin,targetNode) {
    const p = T.byId(person);
    if (!p?._active) return O.problem('仅可为已关联的在职员工办理调动');
    const initial = origin?.at >= O.now() ? date(1) + 'T00:00' : O.now();
    const db=O.snapshot(), target=O.snapshot(initial), from=T.position(db,p._node,p.岗位,p._workCo);
    const currentGrade=p.岗位级别 || '';
    const current=locked('当前部门',OA.orgTree.parentTitle(db,db.nodes[p._node]),'当前部门',from.path) +
      locked('钉钉主体',O.shortName(db,from.co),'当前钉钉主体',from.corp) + locked('当前岗位',from.job)+locked('当前级别',currentGrade || '不分级');
    const after=OA.orgTree.parentField(target,target.nodes[targetNode || origin?.from.node || p._node],'目标部门') +
      locked('钉钉主体','','目标钉钉主体') + O.select('目标岗位',[])+O.select('目标级别',[],'','未设置',false);
    let draft, error;
    dialog(origin ? '发起更正' : '员工调动',
      '<h3 class="move-person">' + esc(p.姓名) + '　' + esc(p.OA编号) + '</h3>' +
      (origin ? note('关联原单 ' + origin.id + '，按新的生效时间调整，原记录保留。') : '') +
      sides(current,after,'当前') +
      '<div class="form double transfer-form">' + fields('!生效时间:datetime-local',{生效时间:initial}) +
      '<div class="tools transfer-time">' + act('现在') + act('次日零点') + '</div>' +
      fields('!调动原因:area') + '</div><div data-draft aria-live="polite"></div>',
      async (v,f) => {
        if (!draft) return O.problem(error || '请调整目标部门或岗位');
        if (draft.to.node!==v.目标部门 || draft.to.job!==v.目标岗位 || draft.to.grade!==(v.目标级别 || '') || draft.at!==v.生效时间)
          return O.problem('调动内容已有变化，请重新核对');
        const plan={...draft,reason:v.调动原因};
        if (T.cross(plan) && !await OA.transferChecks.confirmPlan(plan,f)) return false;
        const saved=await T.submit(plan);
        if (!saved) return false;
        done();toast(saved.sync==='已完成' ? p.姓名+'调动已完成' : '调动已提交 · ' + progress(saved));
        if (saved.sync!=='已完成') detail(saved.id,done);
      },{width:860,ok:'确认调动',init(f) {
        const el=f.elements, sel=el.目标部门, result=$('[data-draft]',f);
        const updateTree=OA.orgTree.parentPicker(f,target,'',()=>render());
        let immediate=initial===O.now(),lastJob;
        function render(refresh=false) {
          if (immediate) el.生效时间.value=O.now();
          const at=el.生效时间.value, db=O.snapshot(at || O.now());
          if (refresh) updateTree(db);
          const previous=el.目标岗位.value || origin?.from.job || p.岗位;
          const jobs=T.jobList(db,sel.value,p.岗位);
          el.目标岗位.replaceChildren(new Option('请选择目标岗位',''),...jobs.map((j) => new Option(j,j)));
          el.目标岗位.value=previous && !jobs.includes(previous)?p.岗位:previous;
          const job=el.目标岗位.value;
          const preferred=lastJob===job?el.目标级别.value:job===p.岗位?currentGrade:origin?.from.grade;
          const targetPlan=OA.positions.standard(job,sel.value,(at || O.now()).slice(0,10),db);
          const standard=OA.positions.selectGrade(el.目标级别,targetPlan,preferred,sel.value?'未配置标准':'请先选择部门');
          lastJob=job;
          const grade=el.目标级别.value;
          const co=O.corp(db,db.nodes[sel.value]) || from.co;
          el.目标钉钉主体.value=sel.value ? O.shortName(db,co) : '—';
          el.目标钉钉主体.title=co?O.cname(db,co):'';
          draft=null;
          error=!sel.value?'请选择目标部门':!jobs.length?'目标部门没有可用岗位':'';
          const unchanged=co===from.co && sel.value===from.node && job===from.job && grade===currentGrade;
          if (!error && el.目标岗位.value && !unchanged) {
            const prepared=T.inspect({person,at,node:sel.value,job,grade,origin:origin?.id || ''});
            draft=prepared.order;
            if (draft && draft.at!==at) el.生效时间.value=draft.at;
            error=prepared.error;
          }
          const submit=$('button[type=submit]',f), cross=from.co && co && from.co!==co;
          submit.disabled=!draft;
          submit.textContent=cross && !draft?.member.uid?'推送入职':'确认调动';
          result.replaceChildren();
          if (cross) {
            const preview=draft || T.preview(p,at || O.now(),from,T.position(db,sel.value,el.目标岗位.value));
            if (preview) checks.preview(result,preview);
            else error ||= '原任职已变化，请核对员工档案';
          }
          if (!cross && draft && draft.to.node!==from.node) {
            const group=T.groupFor(draft.to);
            if (group.store) result.innerHTML=info({目标考勤组:group.name,办理方式:'生效后切换门店考勤组，保留当前主体身份'});
          }
          if (draft) {
            result.insertAdjacentHTML('afterbegin',note('岗位标准　'+OA.positions.describe(standard)+'　　调动后保留个人定薪'));
          }
          if (sel.value && !O.corp(db,db.nodes[sel.value])) {
            el.目标钉钉主体.value='未绑定';
            result.insertAdjacentHTML('afterbegin',note('目标部门未绑定钉钉主体，演示时暂沿用原主体。'));
          }
          if (error) result.insertAdjacentHTML('afterbegin','<p class="note danger">'+esc(error)+'</p>');
        }
        el.生效时间.onchange=()=>{immediate=false;render(true);};
        el.目标岗位.onchange=el.目标级别.onchange=()=>render();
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
    if (!selected.length) return O.problem('请先勾选可移出的员工');
    if (selected.some(r=>!r.demo)) O.reloadBatches();
    const orders=selected.map(item=>T.find(item.id));
    if (orders.some(r=>!T.canExit(r))) {
      done();
      return O.problem('移出条件已变化，请同步后重新选择');
    }
    const versions=Object.fromEntries(orders.filter(r=>r.batch).map(r=>[r.batch,OA.handovers.find(r.batch).version]));
    const companies=[...new Set(orders.map(r=>T.label(r.from)))].join('、');
    const target=orders.slice(0,4).map(r=>r.name).join('、')+(orders.length>4?'等':'')+'（'+orders.length+'人）';
    OA.confirm('确认移出','确认将'+target+'移出原钉钉主体「'+companies+'」？保留 OA 档案、新主体任职和历史记录。',async()=>{
      const n=await T.processOrders(orders,'移出',versions);
      done();
      if (n) toast('已移出 '+n+' 人'+(n<orders.length?'，其余人员请同步后复核':''),n<orders.length);
    },'确认移出');
  }
  const sourceOf=r=>r.batch?'组织迁移':r.bulk?'批量调动':'个人调动';
  function completion(r) {
    if (!r.departure && (T.cross(r) || !T.applied(r))) return {};
    return {完成时间:stamp(r.departure?.at || r.at),操作人:r.exitRequest?.actor || r.log.at(-1)?.操作人 || '—'};
  }
  function summary(name,number,state,fields,batch,related=[]) {
    const values=Object.entries(fields).map(([key,value])=>{
      const text=key==='来源' && batch?button(value,'link','data-batch-id="'+esc(batch.id)+'"'):esc(value || '—');
      return '<dt>'+key+'</dt><dd>'+text+'</dd>';
    });
    if (related.length) values.push('<dt>关联调动</dt><dd>'+related.map(x=>
      button((x.origin?'更正记录':'原调动')+' · '+stamp(x.created || x.at),'link','data-order="'+esc(x.id)+'"')).join(' ')+'</dd>');
    return '<div class="tools"><h3>'+esc(name+' · '+number)+'</h3>'+checks.badge(state)+'</div>'+
      '<h3>调动信息</h3><dl>'+values.join('')+'</dl>';
  }
  function history(rows) {
    return '<details><summary>操作记录（'+rows.length+'）</summary>'+table('操作时间 操作人 操作内容',rows)+'</details>';
  }
  // 只在详情中提取关键动作，原始日志保留完整回执。
  function milestones(r) {
    const rows=[],cross=T.cross(r);
    const add=(操作时间,操作内容,操作人='系统')=>rows.push({操作时间,操作人,操作内容});
    for (const x of [...r.log].reverse()) {
      const ok=String(x.结果).startsWith('已完成');
      if (x.操作==='提交调动') add(x.时间,'发起调动',x.操作人);
      else if (x.操作==='提交更正') add(x.时间,'发起更正',x.操作人);
      else if (x.操作==='撤销计划') add(x.时间,'撤销调动',x.操作人);
      else if (cross && x.操作==='推送待入职') add(x.时间,'推送入职成功');
      else if (cross && x.操作==='目标企业成员' && ok) add(x.时间,r.member?.uid?'复用新主体账号':'新主体入职成功');
      else if (cross && x.操作==='核对考勤组') add(x.时间,'加入考勤组成功');
      else if (!cross && x.操作==='OA 任职' && ok) add(x.时间,'调动生效');
    }
    if (r.departure) add(stamp(r.departure.at),'移出原主体',r.exitRequest?.actor || '—');
    return rows;
  }
  function legacyRow(r,ledger) {
    const logs=ledger.filter(x=>x.时间===r.生效时间);
    const item=row({...r,_logs:logs,状态:'已完成',来源:r.来源||'个人调动'});
    // 历史任职只有通讯录回执，不能由任职生效推断考勤或审批已完成。
    if (item.是否跨主体==='是') {
      for (const x of logs) {
        if (x.同步结果!=='模拟成功') continue;
        if (x.任职编号===r.任职编号 && ['跨主体调入 · 加入通讯录','员工加入 · 回填钉钉 ID'].includes(x.操作)) item.新主体入职='已入职';
        if (x.钉钉主体===r.原主体 && x.操作==='调出 · 移出通讯录') item.原主体移出='已移出';
      }
    }
    return item;
  }
  function legacyDetail(r) {
    const logs=r._logs.map(x=>({
      操作时间:x.时间,操作人:x.操作人 || '—',操作内容:x.操作+(x.同步结果==='模拟成功'?'':'（'+x.同步结果+'）')
    }));
    const content=summary(r.姓名,r.OA编号,r.状态,{调动部门:r.部门变化,钉钉主体:r.主体变化,岗位:r.岗位变化,
      生效时间:r.生效时间,来源:r.来源});
    dialog('调动详情','<div data-ticket>'+content+checks.progress(r)+(logs.length?history(logs):'')+'</div>',null,{width:860});
  }
  function handle(id,action,done) {
    const r=T.find(id);
    if (!r) return O.problem('未找到调动单');
    if (action==='发起更正') return start(r.person,done,r);
    if (action==='移出') return confirmExit([r],done);
    if (action==='同步' || action==='重试') return checks.sync([r],done,action==='重试');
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
        const expanded=!!$('details[open]',body);
        const r=T.find(id); if (!r) return;
        const p=r.demo?null:T.byId(r.person);
        const related=p?T.orders(p).filter(x=>x.id===r.origin || x.origin===id):[];
        const batch=r.batch && OA.handovers.find(r.batch);
        const state=checks.state(r);
        const job=x=>[x.job,x.grade].filter(Boolean).join(' ');
        const time=T.applied(r)?{生效时间:stamp(r.at)}:
          T.pending(r) && r.at>O.now()?{计划生效:stamp(r.at)}:{生效时间:'—'};
        body.innerHTML=summary(r.name,r.number,state.状态,{
          调动部门:departmentChange(r),钉钉主体:T.cross(r)?changeText(T.label(r.from),T.label(r.to)):T.label(r.to),
          岗位:changeText(job(r.from),job(r.to)),...time,调动原因:batch?.why || r.reason,来源:sourceOf(r),...completion(r)
        },batch,related)+checks.progress(state,r)+history(milestones(r));
        $('details',body).open=expanded;
        const op=checks.action(r,state,'同步');
        $('[data-ticket-actions]',f).innerHTML=(T.pending(r) && !r.batch ? act('撤销计划','danger') : '') +
          (op?act(op,op==='移出'?'primary':'link'):p && T.canCorrect(p,r.id)?act('发起更正','primary'):'');
      }
      f.onclick=async(e)=>{
        const b=e.target.closest('button'); if (!b) return;
        const {transfer,order,batchId,step}=b.dataset;
        if (step) return checks.inspect(T.find(id),step);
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
    const pair=(a,b)=>a===b?a:changeText(a,b);
    return {...r,员工:r.姓名,部门变化:pair(r.原部门,r.转入部门),主体变化:pair(r.原主体,r.转入主体),
      岗位变化:changeText(r.原岗位,r.转入岗位),是否跨主体:cross?'是':'否'};
  }
  function asRow(r) {
    const namesake=r.from.node!==r.to.node && r.from.name===r.to.name;
    return row({_id:r.id,_order:r,_sample:r.demo,调动单号:r.id,组织迁移单号:r.batch,OA编号:r.number,姓名:r.name,
      生效时间:T.applied(r)?stamp(r.at):'',发起时间:stamp(r.created),完成时间:r.departure?stamp(r.departure.at):
        !T.cross(r) && T.applied(r)?stamp(r.at):'',操作人:r.exitRequest?.actor || r.log.at(-1)?.操作人,
      原主体:T.label(r.from),转入主体:T.label(r.to),原部门:namesake?r.from.path:r.from.name,转入部门:namesake?r.to.path:r.to.name,
      原岗位:[r.from.job,r.from.grade].filter(Boolean).join(' '),转入岗位:[r.to.job,r.to.grade].filter(Boolean).join(' '),
      来源:sourceOf(r),...checks.state(r)});
  }
  function listConfig(legacyRows) {
    const eligible=r=>!!r._order && T.canExit(r._order);
    const inspect=(r,c,el)=>checks.inspect(r._order,el.dataset.act);
    return {
      all(){
        const staff=O.staff(),orders=staff.flatMap(T.orders);
        const known=new Set(orders.filter(T.applied).map(r=>r.person+'-'+stamp(r.at)));
        const ledgers=new Map();
        const past=legacyRows().filter(r=>!known.has(r._id)).map(r=>{
          if (!ledgers.has(r._staff)) {
            const person=staff.find(p=>p._id===r._staff);
            ledgers.set(r._staff,person?OA.records.ledger(person):[]);
          }
          return legacyRow(r,ledgers.get(r._staff));
        });
        const [first,...samples]=OA.handovers.samples();
        return [...first.members.map(m=>asRow(m.order)),...orders.sort(T.newestFirst).map(asRow),
          ...samples.flatMap(b=>b.members.map(m=>asRow(m.order))),...past];
      },
      columnKey:'员工调动办理',multi:true,selectable:eligible,
      filters:'关键词:text:姓名、OA编号或单号 原主体:@+主体 原部门:@+部门 新主体:@+主体 新部门:@+部门 '+checks.phaseFilter+' 发起时间:range 来源:个人调动|批量调动|组织迁移:全部 是否跨主体:是|否:全部 生效时间:range',
      alias:{关键词:r=>[r.调动单号,r.组织迁移单号,r.OA编号,r.姓名,r.原部门,r.转入部门].join(' ')},
      cols:['员工','部门变化','主体变化',...checks.columns,'状态','岗位变化','来源','发起时间','生效时间','完成时间','操作人'],
      tools:'发起调动 同步 批量移出 导出',
      cell:(r,k)=>{
        if (k==='员工') return esc(r.姓名)+'<small class="move-meta">'+esc(r.OA编号)+(r._sample?' · 示例':'')+'</small>';
        if (checks.columns.includes(k)) return checks.cell(r,k,r._order?'data-act="'+k+'"':'');
        if (k==='状态') return checks.badge(r[k]);
        if (k==='生效时间' && !r[k] && r._order && T.pending(r._order) && r._order.at>O.now()) return '预约 '+esc(stamp(r._order.at));
      },
      ops:r=>[checks.action(r._order,r),'详情'].filter(Boolean).join(' '),
      ready:c=>{
        T.watch($('.listing',OA.page),c.render);
        $('[data-act="批量移出"]',OA.page).disabled=!c.checked.size;
      },
      actions:{
        发起调动:(_,c)=>chooseEmployees(()=>c.run('重置')),
        新主体入职:inspect,考勤组:inspect,原主体审批:inspect,
        同步:(_,c)=>checks.sync(c.data.map(x=>x._order)),
        重试:r=>checks.sync([r._order],null,true),
        移出:(r,c)=>confirmExit([r._order],c.render),
        批量移出:(_,c)=>confirmExit(c.selected.map(r=>r._order),()=>c.reset()),
        详情:(r,c)=>r.调动单号?detail(r.调动单号,c.render):legacyDetail(r),
        处理:(r,c)=>detail(r.调动单号,c.render),
      },
    };
  }
  OA.transferUI={confirmExit,locked,sides,start,startMany,correct,detail,returnTo,listConfig,progress};
})();
