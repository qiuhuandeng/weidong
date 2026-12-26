'use strict';
(() => {
  const {$,org:O,transfers:T,handovers:H,transferUI:U,esc,button,table,info,dialog,status} = OA;
  const count = (b) => b.members.filter((m) => m.order?.sync === '已完成' || !m.order && !!b.event && !m.issue).length;
  const progress = (b) => b.stage==='待清理' ? '待清理原部门' : b.stage === '待生效' ? '已预约' : b.stage === '已撤销' || b.stage === '待复核' ? b.stage :
    b.event ? count(b) === b.members.length ? '已完成' : '已生效 · '+(b.members.length-count(b))+' 人待移出' :
    b.stage === '待准备' ? b.members.filter((m)=>m.order?.stage==='待准备').length + ' 人待新主体接收' : b.stage;
  const clean = (s) => String(s || '').replaceAll('组织调整','组织迁移').replaceAll('门店交割','组织迁移').replaceAll('交割','调整').replaceAll('随店','涉及').replaceAll('竞拍','归属');
  function historical() {
    const e=O.events().find((x)=>x.id==='ORG-001');
    const db=O.snapshot(e.at),members=O.staff(db).filter((p)=>p._active && O.within(db,db.nodes[p._node],e.node))
      .map((p)=>({person:p._id,number:p.集团人员号,name:p.姓名,job:p.岗位,dept:p.部门,from:{co:'B'},to:{co:'A'}}));
    return {id:e.id,name:e.label,store:e.node,at:e.at,event:e,why:e.reason,stage:'已完成',members,visitors:[],
      from:{name:'广州二区',corp:'半角'},to:{name:'广州一区',corp:'贝颜'},log:[]};
  }
  const find=(id)=>id==='ORG-001'?historical():H.find(id);
  const corp=(x)=>x.co?O.shortName(O.snapshot(),x.co):x.corp || '未绑定';
  const pair=(a,b)=>a===b?a:a+' → '+b;
  const shift=(b)=>pair(corp(b.from),corp(b.to));
  const orgName=(b)=>pair(b.name,b.trace?.newName || b.name);
  function header(b) {
    const time=b.event?'生效时间':'计划生效';
    const link=b.change?.link;
    const scope=link?{钉钉部门:link.rows[0].name,同步方向:link.direction}:{上级组织:pair(b.from.name,b.to.name)};
    return '<div class="tools batch-title"><h3>'+esc(orgName(b))+'</h3>'+status(progress(b))+
      '<small class="muted">'+esc(b.id)+'</small></div>'+
      info({...scope,钉钉主体:shift(b),[time]:T.stamp(b.at),迁移原因:clean(b.why)});
  }

  const orderOf=(m)=>m.order || m.input;
  // 按员工实际继承的钉钉主体判断，兼容只有前后主体、没有调动单的历史记录。
  const changesCompany=(m)=>{
    const {from,to}=orderOf(m) || m;
    return from?.co && to?.co && from.co!==to.co;
  };
  function previewRoster(root,b,view,refresh) {
    const people=b.members.filter(m=>m.excluded || changesCompany(m));
    const stays=view.stays ||= {};
    const db=O.snapshot(b.at);
    root.insertAdjacentHTML('beforeend','<div class="tools employee-query"><h3>迁移员工 · 已选 '+
      people.filter(m=>!m.excluded).length+' / '+people.length+' 人</h3>'+
      '<input type="search" aria-label="搜索员工" placeholder="姓名、人员号或部门" value="'+esc(view.keyword || '')+'"></div>'+
      '<div class="move-grid" data-move-preview></div>');
    const grid=$('[data-move-preview]',root), search=$('input[type=search]',root);
    const redraw=()=>{view.scroll=$('.grid',grid)?.scrollTop; refresh();};
    function draw() {
      const list=people.filter(m=>[m.name,m.number,m.dept].join(' ').toLowerCase().includes(search.value.toLowerCase().trim()));
      grid.innerHTML=table('随迁 员工姓名 人员号 所属部门 岗位 新主体状态或留任部门',list,(m,k,i)=>{
        if (k==='随迁') return '<input type="checkbox" aria-label="随迁 '+esc(m.name)+'" data-move="'+i+'" '+(m.excluded?'':'checked')+'>';
        if (k==='新主体状态或留任部门' && m.excluded) {
          const options=O.orgOptions(db,n=>!b.scope.includes(n.id) && O.corp(db,n)===m.from.co);
          return '<select data-stay="'+i+'" aria-label="'+esc(m.name)+'留任部门"><option value="">选择留任部门</option>'+
            options.map(([id,name])=>'<option value="'+esc(id)+'" '+(stays[m.person]===id?'selected':'')+'>'+esc(name)+'</option>').join('')+'</select>';
        }
        if (k==='新主体状态或留任部门') return m.issue?status('待核实'):m.input?.member.uid?'已加入 · 复用成员':'待推送入职';
        return esc(({员工姓名:m.name,人员号:m.number,所属部门:m.dept,岗位:m.job})[k]);
      });
      grid.onchange=e=>{
        const d=e.target.dataset;
        if (d.move!=null) {
          const id=list[d.move].person;
          if (e.target.checked) delete stays[id]; else stays[id]='';
        } else if (d.stay!=null) stays[list[d.stay].person]=e.target.value;
        else return;
        redraw();
      };
      $('.grid',grid).scrollTop=view.scroll || 0;
    }
    search.oninput=()=>{view.keyword=search.value;view.scroll=0;draw();};
    search.onkeydown=e=>{if(e.key==='Enter') e.preventDefault();};
    draw();
  }
  function roster(root,b,view,refresh) {
    const orders=b.members.map(m=>m.order).filter(Boolean);
    if (orders.length) OA.transferChecks.roster(root,orders,view,refresh);
    else {
      const rows=b.members.filter(changesCompany);
      if (rows.length) root.insertAdjacentHTML('beforeend',table('姓名 人员号 部门',rows,(m,k)=>esc(({姓名:m.name,人员号:m.number,部门:m.dept})[k])));
    }
  }
  function preview(f,change,error='',refresh) {
    const area=$('[data-impact]',f), submit=$('button[type=submit]',f);
    submit.textContent='确认迁移';
    submit.disabled=true;
    area.replaceChildren();
    if (!change && !error) return;
    const key=JSON.stringify([change?.node,change?.patches?.[0]?.[2]?.parent]);
    if (area.dataset.key!==key) area.view={};
    area.dataset.key=key;
    const result=error?{error}:H.plan({...change,stays:area.view?.stays || {}});
    if (result.error) {
      area.innerHTML='<p class="note danger">'+esc(result.error)+'</p>';
      return;
    }
    const {b}=result, cross=b.members.some(m=>m.excluded || changesCompany(m));
    if (cross || !b.immediate) submit.textContent='提交迁移计划';
    else if (b.departments.length) submit.textContent='确认跨主体迁移';
    if (b.at!==change.at) f.elements.生效时间.value=b.at;
    if (b.issues.length) area.innerHTML='<p class="note danger">'+esc(b.issues.join('；'))+'</p>';
    if (cross) {
      if (b.groups.length>1) area.insertAdjacentHTML('beforeend',info({目标考勤组:b.groups.map(g=>g.name+(g.create?'（自动创建）':'')).join('、')}));
      previewRoster(area,b,area.view,refresh);
    }
    submit.disabled=!!b.issues.length;
    return b;
  }
  async function submit(b,v,done,f) {
    if (!b || b.issues.length) return O.problem('请先核对迁移内容');
    if (!await OA.transferChecks.confirmPlan(b,f)) return false;
    const saved=await H.submit({...b,change:{...b.change,reason:v.变更原因}});
    if (!saved) return false;
    done(b.store);
    OA.toast(saved.stage==='已完成'?'组织迁移已完成':'迁移计划已提交');
    if (saved.stage==='已完成' || !f.isConnected) return true;
    // 提交后仅展示同步结果及原主体移出名单。
    const view={};
    const drawer=f.closest('dialog');
    drawer.dataset.transferRef=saved.id;
    const title=saved.members.some(m=>m.order)?'原主体移出':'组织迁移详情';
    drawer.setAttribute('aria-label',title);
    $('.dhead h2',f).textContent=title;
    f.onsubmit=(e)=>e.preventDefault();
    $('.dbody',f).innerHTML='<div data-batch></div>';
    $('.dfoot',f).innerHTML='<div data-batch-actions></div><span></span>'+button('关闭','','data-back');
    $('.dbody',f).scrollTop=0;
    showPlan(f,saved.id,view);
    return false;
  }
  function showPlan(f,id,view={}) {
    const root=$('[data-batch]',f), footer=$('[data-batch-actions]',f);
    f.closest('dialog').dataset.transferRef=id;
    function render() {
      const b=find(id);
      if (!b) return;
      const error=b.departmentError || (b.stage==='待复核'?b.issues?.join('；'):'');
      const message=b.sample && b.stage==='待准备'?b.sample.join('、')+'。点击「重新同步」查看接收结果。':b.stage==='待生效'?'接收已就绪，等待计划时间统一切换。':b.stage==='待准备'?
        '新主体接收完成后统一切换任职。':b.event && b.stage!=='已完成'?'已切换任职，未移出人员仍保留原主体成员身份。':'';
      root.innerHTML=header(b)+(error?'<p class="note danger">'+esc(error)+'</p>':'')+
        (message?'<p class="note">'+esc(message)+'</p>':'')+
        (!b.sample && b.event && b.members.some(m=>m.order)?'<div class="tools move-follow">'+button('核对考勤','link','data-follow="每日考勤汇总"')+
          button('核对工资','link','data-follow="薪酬核算"')+'</div>':'');
      for (const x of root.querySelectorAll('[data-follow]')) x.onclick=()=>{
        for (const d of document.querySelectorAll('dialog[open]')) d.close();
        OA.navigate(x.dataset.follow,{migration:b.id,month:b.at.slice(0,7)});
      };
      roster(root,b,view,render);
      footer.innerHTML=H.open(b)?button('撤销迁移','danger','data-cancel-batch'):
        b.stage==='待清理'?button('重新核对原部门','primary','data-cleanup'):'';
    }
    footer.onclick=(e)=>{
      if (e.target.closest('[data-cleanup]')) return OA.confirm('重新核对原部门','仅核对并清理本单已清空的原部门，保留人员办理结果。',async()=>{
        const b=await H.retryCleanup(id);
        if (!b) return false;
        OA.toast(progress(b));
      });
      if (e.target.closest('[data-cancel-batch]')) OA.confirm('撤销迁移',find(id).members.some(m=>m.order?.departure)?
        '撤销整批迁移计划？已移出的原主体成员不会自动恢复。':'撤销整批计划并复核已准备的成员与授权？原组织和员工任职保持不变。',()=>H.cancel(id),'确认撤销');
    };
    T.watch(root,render);
    render();
  }
  function detail(id) {
    if (U.returnTo(id)) return;
    const b=find(id);
    if (!b) return O.problem('组织迁移单不存在，请重新查看');
    const title=b.members.some(H.pending)?'原主体移出':'组织迁移详情';
    dialog(title,'<div data-batch></div>',null,{width:860,footer:'<div data-batch-actions></div>',init:(f)=>showPlan(f,id)});
  }
  function chooseOrganization(done) {
    const db=O.snapshot();
    dialog('选择迁移组织','<section class="org-parent link-select move-source">'+
      '<input type="hidden" name="迁移组织"><label class="link-search">'+OA.icon('search')+
      '<input type="search" aria-label="搜索迁移组织" placeholder="搜索组织名称或编码"></label>'+
      '<div class="org-options" aria-label="选择迁移组织"></div></section>',null,{
      cancel:'取消',init(f,d){
        OA.orgTree.parentPicker(f,db,'',()=>{
          const node=db.nodes[f.elements.迁移组织.value];
          d.close();
          start(node,done);
        },H.adjustmentBlock);
      },
    });
  }
  function start(n,done) {
    const {snapshot,now,corp,cname,label,within,problem}=O;
    const {parentField,parentPicker,parentTitle}=OA.orgTree;
    const {locked,sides}=U, {fields,deptSync:D}=OA;
    const db=snapshot(), opened=now();
    n=db.nodes[n.id];
    if (!n) return problem('该组织已不存在');
    const blocked=OA.handovers.adjustmentBlock(n);
    if (blocked) return problem(blocked);
    let custom=false, immediate=true;
    const node=n.id, parent=db.nodes[n.parent];
    const mapped=corp(db,n), dept=D.lookup(node);
    const branch=O.binding(db,n);
    const retained=!mapped && !branch.below.length?[...new Set(D.branchStaff(db,node).map(p=>p._workCo).filter(Boolean))]:[];
    const source=mapped || (retained.length===1?retained[0]:'');
    const existing=dept && dept.co===source ? dept.name+'（ID '+dept.deptId+'）' : mapped?'待同步':'未绑定';
    const store=O.storeOf(db,n);
    const before=locked('上级组织',parentTitle(db,parent),'原上级组织',label(db,parent)) +
      locked('组织名称',n.name,'原组织名称') +
      locked('钉钉主体',retained.length>1?'多个任职主体':O.shortName(db,source)+(retained.length?'（原任职）':''),'原钉钉主体',cname(db,source)) +
      (source?locked('钉钉部门',existing,'原钉钉部门'):'')+
      (store && source?locked('考勤组',OA.transfers.groupFor({node,co:source},db).name,'原考勤组'):'');
    const after=parentField(db,parent)+
      fields('!组织名称',{组织名称:n.name})+
      '<div data-assignment></div>';
    let draft;
    const selectedParent=(f)=>f.elements.上级组织.value;
    const destination=(view,up)=>corp(view,up) || view.nodes[node]?.通讯录 || '';
    dialog('迁移组织',sides(before,after,'迁移前','迁移后')+
      '<p class="note" data-sync-hint hidden></p>'+
      '<div class="form double transfer-form">'+fields('!生效时间:datetime-local !变更原因',
        {生效时间:opened,变更原因:'组织迁移'})+'</div>'+
      '<div class="tools adjust-time">'+OA.button('现在','link','data-when="now"')+OA.button('次日零点','link','data-when="tomorrow"')+'</div>'+
      '<div data-impact aria-live="polite"></div>',(v,f)=>{
        if (!draft || !draft.immediate && draft.at!==v.生效时间 || draft.change.label!==v.组织名称 || draft.target!==selectedParent(f))
          return problem('请先核对迁移内容');
        return submit(draft,v,done,f);
      },{width:860,ok:'确认迁移',init(f){
        const el=f.elements, assignment=$('[data-assignment]',f), hint=$('[data-sync-hint]',f);
        const at=()=>immediate ? now() : el.生效时间.value;
        const current=()=>snapshot(at() || now());
        const show=(change,error)=>{draft=preview(f,change,error,()=>{
          refreshPicker?.(current());
          update();
        });};
        function update() {
          if (!custom) el.生效时间.value=now();
          const time=at();
          if (!time || time<now()) return show(null,'请选择现在或未来的生效时间');
          const view=current(), old=view.nodes[node], parentId=selectedParent(f), up=view.nodes[parentId];
          if (!old) return show(null,'该组织已不存在');
          const blocked=OA.handovers.adjustmentBlock(old);
          if (blocked) return show(null,blocked);
          const name=el.组织名称.value.trim();
          const inherited=corp(view,up), company=destination(view,up);
          const below=!company && O.binding(view,old).below.length;
          assignment.innerHTML=locked('钉钉主体',below?'下级分别绑定':O.shortName(view,company),
            '目标钉钉主体',company?cname(view,company):'')+
            (source || company?locked('钉钉部门','','目标钉钉部门'):'');
          if (store && company) {
            const g=OA.transfers.demoGroup({node,co:company},view);
            assignment.insertAdjacentHTML('beforeend',locked('考勤组',g.name+(g.create?'（自动创建）':'（已匹配）'),'目标考勤组'));
          }
          if (el.目标钉钉部门) {
            const path=D.lookup(parentId)?.name || up?.name || '';
            const value=!company?'未绑定':company!==mapped?'新建 · '+path+' / '+name:
              old.dingDept && !inherited?existing:name+(dept?.deptId?'（ID '+dept.deptId+'）':'');
            el.目标钉钉部门.value=value;
            el.目标钉钉部门.title=value;
          }
          hint.textContent=inherited && old.通讯录?'迁移生效后，本级解除直接绑定，改为继承上级的「'+O.shortName(view,inherited)+'」。':
            retained.length?'当前已停止部门同步，员工仍保留原企业任职。':'';
          hint.hidden=!hint.textContent;
          if (!name) return show(null,'请填写组织名称');
          if (parent && !up?.enabled) return show(null,'请选择可用的上级组织');
          if (up && within(view,up,node)) return show(null,'上级不能是当前组织或其下级');
          const patch={name,parent:parentId};
          if (inherited && old.通讯录) Object.assign(patch,{通讯录:'',dingDept:''});
          for (const k in patch) if (patch[k]===(old[k] || '')) delete patch[k];
          if (!Object.keys(patch).length) return show(null);
          const patches=[['nodes',node,patch]];
          // 随迁范围统一继承新上级主体，避免形成上下级重复绑定。
          if (inherited) for (const child of O.binding(view,old).below)
            patches.push(['nodes',child.id,{通讯录:'',dingDept:''}]);
          show({type:'组织调整',node,label:name,at:time,origin:'OA 组织架构',
            reason:el.变更原因.value.trim(),patches});
        }
        const refreshPicker=parentPicker(f,db,node,update);
        el.组织名称.oninput=update;
        const when=()=>{custom=true;refreshPicker?.(current());update();};
        el.生效时间.onchange=()=>{immediate=false;when();};
        f.querySelectorAll('[data-when]').forEach((x)=>x.onclick=()=>{
          immediate=x.dataset.when==='now';
          el.生效时间.value=immediate?now():OA.date(1)+'T00:00';
          when();
        });
        update();
      }});
  }

  function listConfig() {
    return {
      columnKey:'组织迁移',
      // 同主体和未涉及人员的迁移也可从发起页追溯，目录同步仍留在操作日志。
      all:()=>[...O.batches().filter((b)=>b.local || b.members.some((m)=>m.order)),...H.samples(),historical()]
        .sort((a,b)=>Number(!!b.batchDemo)-Number(!!a.batchDemo) || T.newestFirst(a,b))
        .map((b)=>({_id:b.id,_exit:b.members.some(m=>T.exitOpen(m.order)),
        组织名称:orgName(b)+(b.batchDemo?'（多人移出示例）':b.sample?'（示例）':''),上级变化:pair(b.from.name,b.to.name),
        钉钉主体:shift(b),影响人数:b.members.filter(changesCompany).length,
        新主体接收:b.members.filter(m=>m.order?OA.transferChecks.ready(m.order):b.event && changesCompany(m)).length+' / '+b.members.filter(changesCompany).length,
        原主体移出:b.members.filter(m=>m.order?m.order.departure:b.event && changesCompany(m)).length+' / '+b.members.filter(changesCompany).length,生效时间:T.stamp(b.at),办理进度:progress(b),待处理:['已完成','已撤销','待生效'].includes(b.stage)?'否':'是'})),
      filters:'关键词:text:组织名称或迁移单号 生效时间:range 待处理:是|否',
      alias:{关键词:(r)=>r.组织名称+' '+r._id+' '+r.上级变化},
      tools:'发起迁移 导出',cols:'组织名称 上级变化 钉钉主体 影响人数 新主体接收 原主体移出 生效时间 办理进度',
      cell:(r,k)=>{
        if (!r.影响人数 && ['影响人数','新主体接收','原主体移出'].includes(k)) return '—';
        if (k==='影响人数') return OA.action(r[k]+' 人','link','人员');
        if (k==='办理进度') return status(r[k]);
      },
      ops:r=>r._exit?'移出':'详情',
      actions:{发起迁移:(_,c)=>chooseOrganization(()=>c.run('重置')),移出:r=>detail(r._id),人员:(r)=>detail(r._id),详情:(r)=>detail(r._id),处理:(r)=>detail(r._id)},
      ready:(c)=>T.watch($('.listing',OA.page),c.render),
    };
  }
  OA.handoverUI={start,preview,submit,detail,listConfig};
})();
