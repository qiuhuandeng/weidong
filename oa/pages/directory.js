'use strict';
(() => {
  const {org:O,deptSync:D,esc,button,dialog,info,table,status,toast,$} = OA;
  const badge = OA.directoryBadge = (db,key,mode = '') => {
    if (!key) return '<span class="org-company muted">未绑定</span>';
    const title = [O.cname(db,key),mode].filter(Boolean).join(' · ');
    return '<span class="org-company org-tag" data-brand="' + esc(key) + '" title="' +
      esc(title) + '">' + esc(O.shortName(db,key)) + '</span>';
  };
  const cell = (text) => '<span class="dir-text">' + esc(text || '—') + '</span>';
  const stamp = (at) => at ? at.replace('T',' ') : '—';
  const labels = (db,scopes) => {
    if (scopes.length === 1) {
      const {co,scope} = scopes[0];
      return badge(db,co) + ' ' + esc(db.nodes[scope]?.name || '');
    }
    const companies = new Set(scopes.map((r) => r.co));
    return (companies.size===1?badge(db,scopes[0].co):companies.size+' 个主体')+'　'+scopes.length+' 个绑定组织';
  };
  const indicator = (name) => {
    const tone = {成功:'#57b032',失败:'#ef6060',部分失败:'#d9952b',同步失败:'#ef6060',存在差异:'#d9952b'};
    return tone[name] ? '<span class="status" style="--tone:' + tone[name] + '">' + name + '</span>' : status(name);
  };
  function recordDetails(db,entry) {
    dialog('同步详情',info({
      钉钉主体:O.cname(db,entry.co),绑定组织:db.nodes[entry.items[0]?.scope]?.name || '—',同步时间:stamp(entry.at),同步方向:entry.direction,
      触发方式:entry.trigger,状态:entry.stage,处理结果:entry.success + ' 成功，' + entry.failed + ' 失败，' + entry.skipped + ' 待处理',
    }) + table('组织名称 部门ID 差异类型 同步前OA 同步前钉钉 处理方式 结果 说明',entry.items,(x,k) => {
      if (k === '结果') return indicator(x.result);
      return cell(({组织名称:x.name,部门ID:x.deptId,差异类型:x.kind,同步前OA:x.local,
        同步前钉钉:x.remote,处理方式:x.action,说明:x.reason + (x.attempts > 1 ? ' · 共尝试 ' + x.attempts + ' 次' : '')})[k]);
    }),null,{width:1120});
  }
  function decision(x,direction) {
    if (x.flow === 'in') return '同步至 OA';
    if (x.flow === 'out') return '同步至钉钉';
    if (x.flow === 'review') return cell(x.reason);
    const opts = [['skip','暂不处理']];
    if (direction !== D.IN) opts.push(['out',x.flow === 'restore' ? '在钉钉重建' : '以 OA 为准']);
    if (x.flow === 'conflict' && direction !== D.OUT) opts.push(['in','以钉钉为准']);
    return '<select aria-label="' + esc(x.name) + '处理方式" data-choice="' + esc(x.id) + '">' +
      opts.map(([id,text]) => '<option value="' + id + '">' + text + '</option>').join('') + '</select>';
  }
  function preview(scopes,direction,done,retry) {
    const p = D.plan(scopes,direction,retry), db = O.snapshot();
    const title = retry ? '重试失败项' : '差异明细';
    const header = '<div class="hstack dir-summary">' + labels(db,scopes) + '<span>' +
      esc(direction) + '　·　' + p.items.length + ' 项差异</span></div>';
    if (!p.items.length) {
      const msg = retry ? '原失败项已处理，无需重试。' : '当前同步方向没有待处理的差异。';
      return dialog(title,header + '<p class="note">' + msg + '</p>',null,{width:560});
    }
    const rows = table('钉钉主体 组织名称 上级组织 差异类型 OA数据 钉钉数据 处理方式',p.items,(x,k) => {
      if (k === '钉钉主体') return badge(db,x.co);
      if (k === '处理方式') return decision(x,direction);
      if (k === '差异类型') return '<span class="' + (['out','in'].includes(x.flow) ? '' : 'dir-count') + '">' +
        esc(x.kind) + '</span>' + (x.flow==='conflict' && x.reason ? '<div class="dir-text">' + esc(x.reason) + '</div>' : '') + (x.error ? '<div class="dir-text danger">' + esc(x.error) + '</div>' : '');
      return cell(({组织名称:x.name,上级组织:x.parent,OA数据:x.local,钉钉数据:x.remote})[k]);
    });
    const branches=scopes.filter(r=>p.items.some(x=>x.co===r.co && x.scope===r.scope));
    const comparison=branches.length?'<details class="link-compare"><summary>查看组织架构对比</summary>'+
      (branches.length>1?'<div class="form">'+O.select('对比范围',branches.map((r,i)=>[String(i),
        O.shortName(db,r.co)+' · '+OA.orgTree.parentTitle(db,db.nodes[r.scope])]),'0','',false)+'</div>':'')+
      '<div data-compare></div></details>':'';
    dialog(title,header + comparison + '<div class="dir-results">' + rows + '</div>' +
      '<p class="note" data-preview-summary></p>',(v,f) => {
        const actions = Object.fromEntries(Array.from(f.querySelectorAll('[data-choice]'),(x) => [x.dataset.choice,x.value]));
        const result = D.apply(p,actions);
        if (!result) return false;
        done(result.applied[0]);
        toast('成功 ' + result.success + ' 项，失败 ' + result.failed + ' 项，待处理 ' + result.skipped + ' 项',!!result.failed);
      },{width:1120,ok:'确认同步',init(f) {
        const compare=$('.link-compare',f);
        if (compare) {
          const draw=()=>{
            const r=branches[f.elements.对比范围?.value || 0];
            compareTrees($('[data-compare]',f),D.compareBinding(db,r.co,r.scope));
          };
          compare.ontoggle=()=>{if (compare.open) draw();};
          if (f.elements.对比范围) f.elements.对比范围.onchange=draw;
        }
        function counts() {
          const choices = Array.from(f.querySelectorAll('[data-choice]'),(el) => el.value);
          const num = (k) => p.items.filter((x) => x.flow === k).length + choices.filter((x) => x === k).length;
          const out = num('out'), inbound = num('in');
          $('[data-preview-summary]',f).textContent = '将同步至钉钉 ' + out + ' 项，同步至 OA ' + inbound +
            ' 项，暂不处理 ' + (p.items.length - inbound - out) + ' 项。' +
            (choices.length ? '请核对冲突或删除，未选择的项目将保留原数据。' : '');
          $('button[type=submit]',f).disabled = !out && !inbound;
        }
        f.onchange = counts;
        counts();
      }});
  }
  function choose(scopes,done) {
    if (!scopes.length) return O.problem('当前范围没有可同步的主体');
    const modes = [[D.BOTH,'检查两端变更，冲突由你选择处理方式'],
      [D.OUT,'将 OA 变更推送到对应的钉钉部门'],[D.IN,'从钉钉拉取绑定范围内的部门变更']];
    const db=O.snapshot(), branch=scopes.length>1 && scopes.every(x=>x.co===scopes[0].co);
    const scopeField=branch?O.select('绑定组织',scopes.map(x=>[x.scope,OA.orgTree.parentTitle(db,db.nodes[x.scope])]),'','全部绑定组织',false):'';
    dialog('同步已绑定部门','<div class="hstack dir-summary">同步范围　' + labels(db,scopes) + '</div>' +
      (branch?'<div class="form dir-summary">'+scopeField+'</div>':'')+
      '<p class="note">只同步所选范围的部门名称、层级和排序。检查差异后再确认，不更换绑定或调动员工。</p>'+
      '<div class="dir-modes">' + modes.map(([value,note],i) =>
        '<label><input type="radio" name="同步方向" value="' + value + '"' + (i ? '' : ' checked') +
        '><span><b>' + value + '</b><small>' + note + '</small></span></label>').join('') + '</div>',
      (v) => { preview(v.绑定组织?scopes.filter(r=>r.scope===v.绑定组织):scopes,v.同步方向,done); },{width:480,modal:true,ok:'检查差异'});
  }
  const {snapshot,problem,label}=O;
  const {arrow,flatten,flip,lineage,glyph}=OA.orgTree;
  function treePanel(el,items,flags=new Map(),onToggle=()=>{}) {
    const tree={nodes:Object.fromEntries(items.map(n=>[n.id,n]))};
    const visible=lineage(tree,items.filter(n=>flags.has(n.id) || !n.parent));
    let open,only;
    function draw() {
      const rows=flatten(items,open,only?visible:null);
      el.innerHTML=rows.map(r=>{
        const n=r.n, flag=flags.get(n.id);
        return '<div class="org-line link-line'+(only && !flag?' muted':'')+'" style="--depth:'+r.depth+'">'+arrow(r,'expand')+
          glyph(n)+'<span title="'+esc(label(tree,n))+'">'+esc(n.name)+'</span>'+
          (n.enabled===false?'<span class="muted">（禁用）</span>':'')+
          (flag?'<small>'+esc(flag)+(flag==='排序不同'?' · '+n.sort:'')+'</small>':'')+'</div>';
      }).join('') || '<div class="link-empty">暂无对应部门</div>';
    }
    function toggle(expand,filtered=false) {
      only=filtered;
      open=new Set(expand?items.map(n=>n.id):[]);
      draw();
    }
    el.onclick=e=>{
      const key=e.target.closest('[data-expand]')?.dataset.expand;
      if (!key) return;
      flip(open,key);
      draw();
      onToggle();
      Array.from(el.querySelectorAll('[data-expand]')).find(x=>x.dataset.expand===key)?.focus({preventScroll:true});
    };
    toggle(true);
    return {toggle,collapsed:()=>items.some(n=>n.parent && (!only || visible.has(n.id)) && !open.has(n.parent))};
  }
  // 绑定查看两端的完整现状。日常同步才按已映射的部门 ID 标记差异。
  function compareTrees(root,view) {
    const {local,remote,diff,remoteDiff,count}=view;
    const sides=[{title:'OA 组织',items:local,flags:diff},{title:'钉钉部门',items:remote,flags:remoteDiff}];
    const collapsible=sides.some(x=>x.items.length>1);
    root.innerHTML='<div class="tools link-head"><strong>组织架构对比</strong>'+
      (count==null?'':count?'<span class="dir-count">'+count+' 项差异</span>':'<span class="positive">结构一致</span>')+
      '<span class="push"></span>'+(count?'<label class="check"><input type="checkbox" data-only-diff>仅看差异</label>':'')+
      (collapsible?button('收起全部','link','data-fold'):'')+'</div>'+
      '<div class="link-columns">'+sides.map((side,i)=>'<section>'+
        '<div class="link-caption">'+side.title+'<span>'+side.items.length+' 个</span></div>'+
        '<div class="link-tree" data-side="'+i+'" aria-label="'+side.title+'"></div></section>').join('')+'</div>';
    const only=$('[data-only-diff]',root), all=$('[data-fold]',root);
    const panels=sides.map((s,i)=>treePanel($('[data-side="'+i+'"]',root),s.items,s.flags,update));
    function update() {
      if (all) all.textContent=panels.some(x=>x.collapsed())?'展开全部':'收起全部';
    }
    function toggle(expand) {
      panels.forEach(x=>x.toggle(expand,only?.checked));
      update();
    }
    if (all) all.onclick=()=>toggle(all.textContent==='展开全部');
    if (only) only.onchange=()=>toggle(true);
  }
  function branchLink(db,n) {
    const duplicate=O.nodes(db).some(x=>x.id!==n.id && x.通讯录===n.通讯录 && x.name===n.name);
    return button(duplicate?OA.orgTree.parentTitle(db,n):n.name,'link','data-act="查看组织树" data-ref="'+esc(n.id)+'" title="'+esc(label(db,n))+' · 查看绑定详情"');
  }
  const companyLine=(db,co)=>'<div class="hstack link-company"><span class="muted">钉钉主体</span>'+
    badge(db,co)+'<strong>'+esc(db.corp[co].name)+'</strong></div>';
  function pathLine(db,n,editable=false) {
    const path=esc(label(db,n));
    return '<div class="hstack link-path"><span class="muted">绑定组织</span>'+
      '<span title="'+path+'"><bdi dir="ltr">'+path+'</bdi></span>'+(editable?button('重新选择','link','data-reselect'):'')+'</div>';
  }
  function staffTable(rows) {
    return table('姓名 OA编号 部门 岗位',rows,(p,k)=>esc(p[k] || '—'));
  }
  function staffLink(rows) {
    return rows.length?button('查看员工（'+rows.length+'）','link','data-staff'):'';
  }
  function staffAction(container,rows) {
    const link=$('[data-staff]',container);
    if (link) link.onclick=()=>dialog('在职员工',staffTable(rows),null,{width:640});
  }
  function bindingHint(container,db,n,done) {
    const owner=O.source(db,n,'通讯录'), employees=D.branchStaff(db,n.id);
    const text=!owner?'本分支未绑定钉钉主体。':owner.id===n.id?
      '已绑定「'+O.shortName(db,n.通讯录)+'」，如需更换主体，请在绑定详情中换绑。':
      '当前继承「'+owner.name+'」的「'+O.shortName(db,owner.通讯录)+'」，请在绑定来源处管理。';
    container.innerHTML='<p class="note">'+esc(text)+'</p><div class="hstack">'+staffLink(employees)+
      (owner?button('查看绑定','link','data-bound'):'')+'</div>';
    staffAction(container,employees);
    if (owner) $('[data-bound]',container).onclick=()=>branchTree(owner.通讯录,owner.id,done);
  }
  function unbind(root,done) {
    const db=snapshot(), {id,通讯录:co}=root;
    const hasStaff=D.branchStaff(db,id).length || O.staff(db).some(p=>O.orders(p).some(r=>
      OA.transfers.unfinished(r) && [r.from,r.to].some(side=>side?.node && O.inBranch(db,db.nodes[side.node],id))));
    const {parent,below}=O.binding(db,root);
    const msg='解除「'+root.name+'」与「'+O.shortName(db,co)+'」的绑定？'+
      (parent?'解除后恢复继承「'+O.shortName(db,parent.通讯录)+'」。':'解除后本分支停止同步。')+
      (below.length?'下级独立绑定不受影响。':'')+'账号和历史数据保留。';
    const hint=hasStaff?'<p class="note">解绑不会自动迁移员工。如需调整员工归属，可稍后在「调动管理」办理。</p>':'';
    dialog('确认解除绑定','<p>'+esc(msg)+'</p>'+hint,()=>D.configure(co,id,null,done),{
      modal:true,width:460,ok:'确认解绑'
    });
  }
  function rebind(db,root,done) {
    const choices=O.corpOptions(db,true).filter(([co])=>co!==root.通讯录);
    const form=O.form(OA.transferUI.locked('绑定组织',label(db,root))+
      OA.transferUI.locked('原主体',O.shortName(db,root.通讯录))+
      O.select('新主体',choices,'','请选择新主体'));
    let draft;
    dialog('换绑主体',form+'<p class="note">保留 OA 组织层级和下级独立绑定。全部随迁员工移出原主体后，自动切换绑定。</p>'+
      '<div data-impact></div>',(_,f)=>OA.handoverUI.submit(draft,{变更原因:'主体换绑'},done,f),{
      width:720,ok:'确认换绑',init(f){
        const target=f.elements.新主体;
        const update=()=>{
          draft=OA.handoverUI.preview(f,target.value?{
            type:'主体换绑',rebind:true,origin:'OA 主体管理',node:root.id,label:root.name,at:O.now(),reason:'主体换绑',
            patches:[['nodes',root.id,{通讯录:target.value,dingDept:'',syncParent:''}]]
          }:null);
          if (!draft || !draft.members.some(m=>m.input && !m.input.member.uid)) $('[type=submit]',f).textContent='确认换绑';
        };
        target.onchange=update;
        update();
      }
    });
  }
  function inviteStaff(node,co) {
    const db=snapshot(), rows=D.awaitingPush(db,node,co);
    if (!rows.length) return;
    dialog('推送钉钉入职','<p>以下 '+rows.length+' 名在职员工尚未加入「'+esc(O.shortName(db,co))+'」，是否批量推送待入职？</p>'+
      staffTable(rows)+'<p class="note">仅模拟推送，不重复创建员工档案或账号。稍后也可从员工档案办理。</p>',()=>{
      for (const p of rows) {
        const request=O.hireRequest(db,db.nodes[p._node],p);
        O.previewStaff(p._id,{_dingHire:{...request,batchPush:true,previousId:p._dingHire?.id}});
      }
      toast('已模拟推送 '+rows.length+' 人，可在员工档案同步钉钉 ID');
    },{modal:true,width:600,ok:'批量推送',cancel:'稍后'});
  }
  function branchTree(co,id,done) {
    const db=snapshot(), root=db.nodes[id];
    if (!root || root.通讯录!==co) return problem('绑定关系已变更，请刷新后查看');
    const body=companyLine(db,co)+pathLine(db,root)+'<div data-compare></div>';
    const pending=O.batches().find(b=>b.store===id && b.change?.rebind && !b.event && b.stage!=='已撤销');
    const footer=button('解绑','unbind','data-directory="解绑"')+
      button(pending?'继续换绑':'换绑','primary','data-directory="换绑"');
    dialog('绑定详情',body,null,{width:860,footer,init(f,drawer){
      $('.dfoot [data-back]',f).remove();
      compareTrees($('[data-compare]',f),D.compareBinding(db,co,id));
      const saved=()=>{drawer.close();done();};
      $('[data-directory="解绑"]',f).onclick=()=>unbind(root,saved);
      $('[data-directory="换绑"]',f).onclick=()=>{
        if (pending) {saved();OA.handoverUI.detail(pending.id);}
        else rebind(db,root,saved);
      };
    }});
  }
  function bindingForm(co,done) {
    const db=snapshot(), company=db.corp[co];
    if (!company?.enabled) return problem('企业已停用或不存在，请刷新后查看');
    const body=companyLine(db,co)+
      '<section class="org-parent link-select" data-picker data-local>'+
      '<div class="tools link-head"><strong>选择 OA 组织</strong><span class="push"></span><span class="muted">下级组织自动继承</span></div>'+
      '<input type="hidden" name="OA组织"><label class="link-search">'+OA.icon('search')+
      '<input type="search" aria-label="搜索 OA 组织" placeholder="搜索组织名称或编码"></label>'+
      '<div class="org-options" aria-label="选择 OA 组织"></div></section>'+
      '<div data-selection hidden><div data-path></div><div data-binding-hint></div><div data-compare></div></div>';
    const footer='<div class="muted" data-picker-tip>选中组织后，对比 OA 和钉钉架构</div>'+
      '<div class="binding-actions" role="group" aria-label="选择绑定方式" hidden>'+
      button('以 OA 为准绑定','primary','data-bind-oa')+
      button('以钉钉为准绑定','primary','data-bind-ding')+'</div>';
    dialog('添加绑定',body,null,{width:560,cancel:'取消',footer,init(f,drawer){
      drawer.classList.add('binding-drawer');
      const actions=$('.binding-actions',f);
      $('.dfoot',f).append(actions);
      const picker=$('[data-picker]',f), selection=$('[data-selection]',f), compare=$('[data-compare]',f);
      const search=$('input[type=search]',picker), list=$('.org-options',picker);
      let scroll=0,remote;
      function stage(comparing) {
        drawer.style.setProperty('--width',comparing?'860px':'560px');
        picker.hidden=$('[data-picker-tip]',f).hidden=comparing;
        selection.hidden=actions.hidden=!comparing;
        $('.dbody',f).scrollTop=0;
      }
      function selectAgain() {
        stage(false);
        compare.replaceChildren();
        list.scrollTop=scroll;
        search.focus({preventScroll:true});
      }
      // 根据本次实际写入的节点 ID 提示变化，避免把其他分支或同名部门计入。
      function bindingChanges(view,change) {
        const inbound=change.link.direction===D.IN;
        const target=inbound?'OA 组织':'钉钉部门';
        const current=new Map((inbound?view.local:view.remote).map(x=>[x.id,x]));
        const updates=inbound?change.patches.slice(1).map(([,id,data])=>[id,data]):
          change.link.rows.map(r=>[r.deptId,{name:r.name,parent:r.parentId,sort:r.sort}]);
        const names=Object.fromEntries([...current].map(([id,x])=>[id,x.name]));
        for (const [id,node] of updates) if (node) names[id]=node.name;
        const changes=[];
        for (const [id,next] of updates) {
          const old=current.get(id);
          if (!next) changes.push('移除「'+OA.orgTree.parentTitle(db,old)+'」');
          else if (!old) changes.push('新增「'+next.name+'」');
          else if (old.name!==next.name || old.parent!==next.parent) {
            const before=old.name===next.name?'「'+old.name+'」':'「'+old.name+'」改为「'+next.name+'」';
            changes.push(before+(old.parent!==next.parent?' 移至「'+names[next.parent]+'」下':''));
          } else if ((old.sort || 0)!==(next.sort || 0)) changes.push('调整「'+old.name+'」排序');
        }
        const held=change.link.held.length;
        return (changes.length?'<div class="binding-impact"><strong>'+target+'变更 '+changes.length+' 项</strong><ul>'+
          changes.map(t=>'<li>'+esc(t)+'</li>').join('')+'</ul></div>':'<p>沿用已有部门，无需修改组织结构。</p>')+
          (held?'<p>保留 '+held+' 个仍在使用的 OA 组织，暂不同步。</p>':'');
      }
      function confirmBinding(view,direction) {
        const org=OA.orgTree.parentTitle(db,db.nodes[view.node]), corp=O.shortName(db,co);
        const change=D.prepareBinding(view,direction);
        const action=direction===D.OUT?'以 OA 为准，同步至钉钉':'以钉钉为准，同步至 OA';
        const count=O.binding(db,db.nodes[view.node]).below.length;
        const impact=count?'<p>保留 '+count+' 处下级独立绑定及其员工归属。</p>':'';
        OA.dialog('确认绑定并同步？','<div class="binding-confirm"><strong>'+esc(org)+' → '+esc(corp)+'</strong>'+
          '<p>'+action+'。</p>'+bindingChanges(view,change)+impact+
          '<p class="note">仅同步组织。未加入该主体的在职员工可在绑定后选择推送入职。</p></div>',()=>
          D.configure(co,view.node,change,()=>{drawer.close();done();inviteStaff(view.node,co);}),
          {modal:true,width:508,ok:'确认绑定'});
      }
      selectAgain();
      OA.orgTree.parentPicker(f,db,'',()=>{
        const id=f.elements.OA组织.value, n=db.nodes[id];
        bindingHint($('[data-binding-hint]',f),db,n,()=>{drawer.close();done();});
        scroll=list.scrollTop;
        const view=D.bindingTrees(db,co,id,remote ||= D.companyTree(db,co));
        $('[data-path]',f).innerHTML=pathLine(db,n,true);
        $('[data-reselect]',f).onclick=selectAgain;
        $('[data-bind-oa]',actions).onclick=()=>confirmBinding(view,D.OUT);
        $('[data-bind-ding]',actions).onclick=()=>confirmBinding(view,D.IN);
        compareTrees(compare,view);
        stage(true);
        actions.hidden=!!O.corp(db,n);
        $('[data-reselect]',f).focus({preventScroll:true});
      });
    }});
  }
  function history() {
    return {
      columnKey:'钉钉主体同步记录',
      filters:'钉钉主体:text:企业名称或简称 同步方向:双向同步|OA→钉钉|钉钉→OA 状态:成功|部分失败|失败|待核对',
      alias:{钉钉主体:r=>r.company,同步方向:r=>r.direction.replaceAll(' ','')},
      cols:'序号 同步时间 钉钉主体 同步方向 触发方式 成功 失败 待处理 状态',
      all:()=>{
        const db=snapshot(),s=D.load();
        return s.logs.map(r=>({...r,_id:r.id,company:O.cname(db,r.co)+' '+O.shortName(db,r.co),
          同步时间:stamp(r.at),钉钉主体:O.shortName(db,r.co),同步方向:r.direction,触发方式:r.trigger,
          成功:r.success,失败:r.failed,待处理:r.skipped,状态:r.stage,
          retry:r.items.some(x=>x.result==='失败' && s.failures[x.id])}));
      },
      cell:(r,k)=>k==='钉钉主体'?badge(snapshot(),r.co):k==='状态'?indicator(r.stage):undefined,
      ops:r=>r.retry?'详情 重试':'详情',
      actions:{详情:r=>recordDetails(snapshot(),r),重试:(r,c)=>preview([{co:r.co,scope:r.items[0]?.scope}],r.direction,c.render,r)},
    };
  }
  OA.directoryUI={bindingForm,history,choose,indicator,stamp,branchLink,branchTree};
})();
