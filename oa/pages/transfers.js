'use strict';
(() => {
  const { $,esc,button,fields,dialog,info,table,status,date,toast,org:O,transfers:T } = OA;
  const {stamp} = T;
  const act = (name,cls='link') => button(name,cls,'data-transfer="' + esc(name) + '"');
  const note = (text) => '<p class="note">' + esc(text) + '</p>';
  const changeText = (a,b) => a === b ? '不变' : a + ' → ' + b;
  const progress = (r) => r.stage === '待准备' || T.applied(r) ? (r.sync === '待工作交接' ? '待重新检查' : r.sync === '待确认' ? '待员工确认' :
    r.sync === '待交接' && T.applied(r) ? '待移出原企业' : r.sync) : r.stage;
  function compare(r) {
    const changes = [['所属部门','path'],['岗位','job'],['钉钉主体','corp']];
    return '<div class="transfer-compare">' + table('项目 调整前 调整后',changes.map(([field,k]) =>
      ({项目:field,调整前:r.from[k],调整后:r.to[k]})),(x,k) => k==='调整后' && x.调整后!==x.调整前
        ? '<strong>' + esc(x[k]) + '</strong>' : esc(x[k])) + '</div>';
  }
  const review=OA.transferReview;
  const mark=(s)=>'<span class="check-warn">'+esc(s)+'</span>';
  function archive(r) {
    const a=r.archive;
    if (!a) return '';
    const n=a.versions.length, v=a.versions[n-1];
    const rows=a.versions.flatMap((entry,i)=>[
      ...entry.cards.map((s)=>({版本:i+1,读取时间:stamp(entry.at),原始记录:s.work,
        内容:s.points.map((p)=>p.source+' '+p.type+' '+p.at.slice(11)+' '+p.key+(p.reason?'（'+p.reason+'）':'')).join('、')||'仅排班'})),
      ...entry.slips.map((s)=>({版本:i+1,读取时间:stamp(entry.at),原始记录:s.type+' '+s.id,内容:s.role+' · '+s.state})),
    ]);
    return '<details><summary>原企业留档　'+v.cards.length+' 个班段 · '+v.slips.length+' 张审批单 · '+n+' 版</summary>'+
      info({集团人员号:a.number,原任职:a.period,原企业ID:a.corpId,原成员ID:a.uid,核验时间:r.verified?stamp(r.verified.at):'待核验',移出回执:r.departure?.eventId || '未移出'})+
      (rows.length?table('版本 读取时间 原始记录 内容',rows):'')+note('仅保存本地已读取的班段、卡点及审批摘要。原件和附件需在原企业另行备份。')+'</details>';
  }
  function sample(r) {
    const c=r.checks, feed=OA.worktime.receipts();
    if (!T.unfinished(r) || r.stage==='待复核') return;
    const other=c.waiting.find((s)=>['DD300133','BX-1041'].includes(s.id));
    if (other && T.unfinished(r) && !c.grants.length && review.otherApprovals().some((a)=>a.审批单号===other.id && a.状态==='审批中')) return other.id;
    if (['1','7','13','19'].includes(r.person) && c.faults?.length && !c.grants.length && !feed['off'+r.person] &&
        O.now()>=O.demoDays()(r.person,-(Number(r.person)-1)%7)+'T18:07') return 'off'+r.person;
    const keys={33:feed.approved33?'make33':'approved33',37:'leave37',38:'leave37',29:'late29',35:'late35',36:'late36',40:'off40'};
    const k=keys[r.person];
    if (!k || feed[k] || r.from.co!=='A' || !T.unfinished(r) || c.grants?.length) return;
    if (k==='off40' && O.now()<O.sampleDay+'T18:00') return;
    if (k==='approved33' && (feed.make33 || !c.waiting.some((s)=>s.id==='BK-1033'))) return;
    if (k==='leave37' && ![...c.tasks,...c.waiting.map((s)=>s.id)].includes('QJ-1037')) return;
    if (k!=='leave37' && !c.faults?.length) return;
    return k;
  }
  function receiptButton(r,key) {
    const k=sample(r);
    if (!k) return '';
    const type=['approved33','leave37','DD300133','BX-1041'].includes(k)?'slip':'card';
    if (type!==key) return '';
    const name=k==='make33'?'模拟同步补卡回执':type==='slip'?'模拟同步审批结果':'模拟同步打卡回执';
    return button(name,'link','data-receipt');
  }
  function syncSample(id,done) {
    const r=T.find(id), k=sample(r);
    if (!k) return O.problem('回执已变化，请重新检查');
    OA.confirm('同步原企业回执','本地模拟 · '+(OA.worktime.changes[k] || k+' 已由原企业审批通过')+'。同步后重新核对原企业记录。',async()=>{
      if (!(OA.worktime.changes[k]?OA.worktime.receive(k):review.receive(k))) return false;
      const next=await (r.batch?OA.handovers.refreshBatch(r.batch,'重新检查'):T.act(id,'重新检查'));
      done();toast(next?'回执已同步 · '+progress(T.find(id)):'回执已同步，请重新检查');
    });
  }
  // 调动和组织调整共用两列布局。只读值一律由原档案或主体映射计算，不参与提交。
  function locked(label,value,name=label,title=value) {
    return '<div class="field"><span class="label">'+esc(label)+'：</span><div class="control">' +
      '<input type="text" disabled name="'+esc(name)+'" aria-label="'+esc(name)+'" title="'+esc(title || '')+
      '" value="'+esc(value || '—')+'"></div></div>';
  }
  function sides(left,right,heading='调整前') {
    const part=(title,content)=>'<section><h3>'+title+'</h3><div class="form">'+content+'</div></section>';
    return '<div class="change-sides">'+part(heading,left)+part('调整后',right)+'</div>';
  }
  function start(person,done = () => {},origin) {
    const p = T.byId(person);
    if (!p?._active) return O.problem('仅可为已关联的在职员工办理调动');
    const initial = origin?.at >= O.now() ? date(1) + 'T00:00' : O.now();
    const db=O.snapshot(), target=O.snapshot(initial), from=T.position(db,p._node,p.岗位);
    const current=locked('当前部门',OA.orgTree.parentTitle(db,db.nodes[p._node]),'当前部门',from.path) +
      locked('当前岗位',from.job) + locked('钉钉主体',O.shortName(db,from.co),'当前钉钉主体',from.corp);
    const after=OA.orgTree.parentField(target,target.nodes[origin?.from.node || p._node],'目标部门') +
      O.select('目标岗位',[]) + locked('钉钉主体','','目标钉钉主体');
    let draft, error;
    dialog(origin ? '发起更正' : '员工调动',
      '<h3 class="move-person">' + esc(p.姓名) + '　' + esc(p.集团人员号) + '</h3>' +
      (origin ? note('关联原单 ' + origin.id + '，按新的生效时间调整，原记录保留。') : '') +
      sides(current,after,'当前') +
      '<div class="form double transfer-form">' + fields('!生效时间:datetime-local',{生效时间:initial}) +
      '<div class="tools transfer-time">' + act('现在') + act('次日零点') + '</div>' +
      fields('!调动原因:area') + '</div><div data-draft aria-live="polite"></div>',
      async (v) => {
        if (!draft) return O.problem(error || '请调整目标部门或岗位');
        if (draft.to.node!==v.目标部门 || draft.to.job!==v.目标岗位 || draft.at!==v.生效时间)
          return O.problem('调动内容已有变化，请重新核对');
        const saved=await T.submit({...draft,reason:v.调动原因});
        if (!saved) return false;
        done();toast(saved.sync==='已完成' ? p.姓名+'调动已完成' : '调动已提交 · ' + progress(saved));
        if (saved.sync!=='已完成') detail(saved.id,done);
      },{width:860,ok:'确认调动',init(f) {
        const el=f.elements, sel=el.目标部门, result=$('[data-draft]',f);
        const updateTree=OA.orgTree.parentPicker(f,target,'',()=>render());
        let immediate=initial===O.now(), custom=false, lastTarget;
        function render(refresh=false) {
          if (!custom) {
            const corp=O.corp(O.snapshot(),O.snapshot().nodes[sel.value]);
            immediate=!origin && (!corp || corp===from.co);
            if (!immediate) el.生效时间.value=date(1)+'T00:00';
          }
          if (immediate) el.生效时间.value=O.now();
          const at=el.生效时间.value, db=O.snapshot(at || O.now());
          if (refresh) updateTree(db);
          const previous=el.目标岗位.value || (lastTarget===sel.value?'':origin?.from.job || p.岗位);
          lastTarget=sel.value;
          const jobs=T.jobList(db,sel.value,p.岗位);
          const retain=jobs.includes(p.岗位);
          const placeholder=retain?'请选择目标岗位':'原岗位不适用，请选择目标岗位';
          el.目标岗位.replaceChildren(new Option(placeholder,''),...jobs.map((j) => new Option(j,j)));
          el.目标岗位.value=jobs.includes(previous)?previous:previous && retain?p.岗位:'';
          const co=O.corp(db,db.nodes[sel.value]);
          el.目标钉钉主体.value=sel.value ? O.shortName(db,co) : '—';
          el.目标钉钉主体.title=co?O.cname(db,co):'';
          draft=null;
          error=!sel.value?'请选择目标部门':!jobs.length?'目标部门没有可用岗位':'';
          const unchanged=sel.value===from.node && el.目标岗位.value===from.job;
          if (!error && el.目标岗位.value && (!unchanged || T.orders(p).some(T.applied))) {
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
            if (preview) OA.transferChecks.mount(result,preview,()=>render(true));
            else error ||= '原任职已变化，请核对员工档案';
          }
          if (error) result.insertAdjacentHTML('afterbegin','<p class="note danger">'+esc(error)+'</p>');
        }
        el.生效时间.onchange=()=>{custom=true;immediate=false;render(true);};
        el.目标岗位.onchange=()=>render();
        f.onclick=(e)=>{
          const action=e.target.closest('button')?.dataset.transfer;
          if (!['现在','次日零点'].includes(action)) return;
          custom=true;
          immediate=action==='现在';
          el.生效时间.value=immediate?O.now():date(1)+'T00:00';render(true);
        };
        render(true);
      }});
  }
  function handle(id,action,done) {
    const r=T.find(id);
    if (!r) return O.problem('未找到调动单');
    if (action==='发起更正') return start(r.person,done,r);
    const prompts=T.prompts;
    if (!prompts[action]) return;
    OA.confirm(action,prompts[action],async()=>{
      const next=await T.act(id,action);
      if (!next) return false;
      done();toast('当前进度 · ' + progress(next));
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
        const r=T.find(id); if (!r) return;
        const p=T.byId(r.person), related=T.orders(p).filter((x)=>x.id===r.origin || x.origin===id);
        const all=r.checks.approvalAccess===false?[]:[...OA.records.approvals(),...review.otherApprovals()];
        const proofs=(r.evidence || []).map((x)=>{
          const live=all.find((s)=>s._staff===(x.applicant || r.person) && s.来源企业===x.co && s.审批单号===x.id);
          return {来源企业:O.shortName(O.snapshot(),x.co),业务日期:x.day,审批单号:x.id,类型:x.type,
            原任职:x.period,状态:live?.状态 || '无法核验',live};
        });
        const alert=T.auditSource(r);
        const show=T.cross(r) && r.stage!=='已撤销' && r.checks.faults;
        body.innerHTML='<div class="tools"><h3 class="push">' + esc(r.name + ' · ' + r.number) + '</h3>' +
          status(r.stage) + (progress(r)!==r.stage ? status(progress(r)) : '') + '</div>' +
          info({调动单号:r.id,调动类型:T.kind(r) + (T.cross(r)?' · 跨主体':''),[T.applied(r)?'生效时间':'计划生效']:stamp(r.at),...(r.plannedAt?{原定时间:stamp(r.plannedAt)}:{}),调动原因:r.batch?'组织调整 · ' + OA.handovers.find(r.batch).why:r.reason}) +
          (r.batch ? '<div class="tools">关联组织调整' + button(r.batch,'link','data-batch-id="' + esc(r.batch) + '"') + '</div>' : '') +
          (r.error ? note(r.error) : '') + (related.length ? '<div class="tools">关联调动' + related.map((x)=>button(x.id,'link','data-order="'+esc(x.id)+'"')).join('') + '</div>' : '') +
          (alert?'<p class="note danger">'+esc(alert)+'</p>':'')+
          (show?'<div data-current></div>'+archive(r):'')+
          (proofs.length ? '<details><summary>原企业审批凭证（'+proofs.length+'）</summary>' +
            table('来源企业 业务日期 审批单号 类型 原任职 状态',proofs,
              (x,k,i)=>k==='审批单号' && x.live? button(x[k],'link','data-slip="'+i+'"'):esc(x[k])) + '</details>' : '') +
          '<h3>任职变更</h3>' + compare(r) +
          '<details><summary>操作记录（' + r.log.length + '）</summary>' + table('时间 操作人 操作 结果',r.log) + '</details>';
        if (show) {
          const current=$('[data-current]',body);
          OA.transferChecks.mount(current,r,()=>{done();render();});
        }
        const controls=$('[data-ticket-actions]',f);
        controls.innerHTML=(T.pending(r) && !r.batch ? act('撤销计划','danger') : '') +
          (show && T.unfinished(r)?act('复制办理指引',''):'')+
          (!show && T.actions(r).length?act('重新检查','primary'):T.canCorrect(p,r.id) ? act('发起更正','primary') : '');
        body.querySelectorAll('[data-slip]').forEach((b)=>b.onclick=()=>OA.records.approvalDetail(proofs[b.dataset.slip].live));
      }
      f.onclick=async(e)=>{
        const b=e.target.closest('button'); if (!b) return;
        const {transfer,order,batchId}=b.dataset;
        if (batchId) return OA.openModule('handovers',()=>OA.handoverUI.detail(batchId));
        if (order) return detail(order,()=>{done();render();});
        if (transfer==='复制办理指引') {
          const r=T.find(id);
          const message=[r.name+' · '+T.label(r.from)+' → '+T.label(r.to)+' · '+stamp(r.at),
            $('.transfer-review p',body).textContent,
            ...OA.transferChecks.lines(r).filter((x)=>x.state!=='已核验').map((x)=>x.text+'　'+x.owner+'　'+x.help)].join('\n');
          try {await navigator.clipboard.writeText(message);toast('办理指引已复制');}
          catch {dialog('办理指引',message.split('\n').map(note).join(''));}
          return;
        }
        if (transfer) handle(id,transfer,()=>{done();render();});
      };
      T.watch(body,render);render();
    },footer:'<div class="row-actions" data-ticket-actions></div>'});
  }
  function row(r) {
    const cross=r.原主体!==r.转入主体;
    const dept=r.原部门===r.转入部门 ? r.原部门 : changeText(r.原部门,r.转入部门);
    return {...r,员工:r.姓名,部门变化:dept + (cross ? '（' + changeText(r.原主体,r.转入主体) + '）' : ''),
      岗位变化:changeText(r.原岗位,r.转入岗位),是否跨主体:cross?'是':'否',_dept:dept};
  }
  function asRow(r) {
    const namesake=r.from.node!==r.to.node && r.from.name===r.to.name;
    return row({_id:r.id,调动单号:r.id,组织调整单号:r.batch,集团人员号:r.number,姓名:r.name,生效时间:stamp(r.at),
      原主体:T.label(r.from),转入主体:T.label(r.to),原部门:namesake?r.from.path:r.from.name,转入部门:namesake?r.to.path:r.to.name,原岗位:r.from.job,转入岗位:r.to.job,
      来源:r.batch?'组织调整':'个人调动',办理进度:progress(r),待处理:T.unfinished(r) && r.sync!=='待执行' || r.stage==='待复核'?'是':'否'});
  }
  function listConfig(legacyRows,legacyDetail) {
    return {
      all(){
        const orders=O.staff().flatMap(T.orders);
        const known=new Set(orders.filter(T.applied).map((r)=>r.person+'-'+stamp(r.at)));
        const past=legacyRows().filter((r)=>!known.has(r._id)).map((r)=>row({...r,办理进度:'历史记录',来源:r.来源||'个人调动',待处理:'否'}));
        return [...orders.sort((a,b)=>(b.created||b.at).localeCompare(a.created||a.at)).map(asRow),...past];
      },
      columnKey:'员工调动新版',
      filters:'关键词:text:姓名、人员号或单号 生效时间:range 来源:个人调动|组织调整 是否跨主体:是|否 待处理:是|否',
      alias:{关键词:(r)=>[r.调动单号,r.组织调整单号,r.集团人员号,r.姓名,r.原部门,r.转入部门].join(' ')},
      cols:'员工 部门变化 岗位变化 生效时间 办理进度',
      tools:'钉钉调动审批 导出',
      cell:(r,k)=>k==='办理进度'?status(r[k]):k==='员工'?esc(r.姓名)+'<small class="move-meta">'+esc(r.集团人员号)+'</small>':
        k==='部门变化'?esc(r._dept)+(r.是否跨主体==='是'?'<small class="move-meta">'+esc(changeText(r.原主体,r.转入主体))+'</small>':''):undefined,
      ops:(r)=>r.待处理==='是'?'处理':'详情',
      ready:(ctx)=>T.watch($('.listing',OA.page),ctx.render),
      actions:{详情:(r,c)=>r.调动单号?detail(r.调动单号,c.render):legacyDetail(r),处理:(r,c)=>detail(r.调动单号,c.render),
        钉钉调动审批:(_,c)=>OA.transferApprovals(c)},
    };
  }
  OA.transferUI={locked,sides,start,detail,returnTo,listConfig,handle,progress,mark,receiptButton,syncSample};
})();
