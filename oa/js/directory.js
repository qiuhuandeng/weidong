'use strict';
(() => {
  const {org:O, read, write} = OA;
  const key = 'org.directory';
  const BOTH = '双向同步', OUT = 'OA → 钉钉', IN = '钉钉 → OA';
  const enabled = (c,p) => !!c?.enabled && c.cap.includes(p);
  const root = (db,n) => O.source(db,n,'通讯录')?.id;
  const inScope = (db,n,id) => O.path(db,n,true).some(x=>x.id===id);
  const directoryNode = n => n.syncParent ? {...n,parent:n.syncParent} : n;
  const match = (a,b) => a.corpId === b.corpId && a.deptId === b.deptId;
  const lookup = (node,s = load()) => s.rows.find((x) => x.node === node && x.active);
  const peer = (s,co,id) => s.rows.find((x) => x.co === co && x.deptId === id && x.active);
  const nextId = (s,co) => String(Math.max(1000,...[...s.rows,...s.inbox]
    .filter((x) => x.co === co).map((x) => Number(x.deptId) || 0)) + 1);
  const bound = (db,co) => O.nodes(db).filter((n) => n.通讯录 === co);
  const ordered = (db) => O.nodes(db).filter((n) => n.enabled && O.corp(db,n))
    .map(directoryNode).sort((a,b) => O.path(db,a,true).length - O.path(db,b,true).length);
  // 各主体独立的模拟存量部门。根部门和已有部门仅作为范围起点，不用 OA 名称覆盖。
  const stock = [
    ['201','1','运营管理部'],['211','201','区域运营组'],['212','201','督导组'],
    ['202','1','业务发展部'],['221','202','广州一区'],['222','202','深圳区域'],
    ['223','221','第一区经'],['224','223','客户拓展组'],['225','222','深圳一组'],
    ['203','1','培训中心'],['231','203','培训组'],
  ];
  const catalog=Object.fromEntries([['1','企业根部门'],...stock.map(([id,,name])=>[id,name])]);
  const parents=new Map(stock.map(([id,parent])=>[id,parent]));
  const target = (n) => n?.通讯录 && n.dingDept || 'auto';
  const departmentName = (id) => catalog[id] || '自动创建同名部门';
  function overlaps(a,b) {
    if (a==='1' || b==='1') return true;
    if (a==='auto' || b==='auto') return false;
    for (let up=a;up;up=parents.get(up)) if (up===b) return true;
    for (let up=b;up;up=parents.get(up)) if (up===a) return true;
    return false;
  }
  function targets(db,co,node,all=false) {
    const others = bound(db,co).filter((n) => n.id !== node);
    return [['auto',departmentName('auto')],...Object.entries(catalog).filter(([id]) =>
      (all || id==='1' || parents.get(id)==='1' || id===target(db.nodes[node])) &&
      !others.some((n) => overlaps(id,target(n))))];
  }
  // 每个企业单独读取模拟目录。已关联的分支按本机映射和未处理的事件对比。
  function bindingOptions(db,co,node) {
    const available=targets(db,co,node,true);
    const company=db.corp[co], demo=company.corpId==='demo-'+co.toLowerCase();
    const entries=[['1','',company.name],...stock.filter(([,parent])=>demo || parent==='1')];
    const allowed=new Set(available.map(([id])=>id));
    const opts=entries.filter(([id])=>id==='1' || available.some(([k])=>k!=='auto' && overlaps(k,id)));
    const tree={nodes:{}};
    for (const [id,parent,name] of opts) {
      if (parent && !tree.nodes[parent]) continue;
      tree.nodes[id]={id,parent,name,code:id,enabled:true,sort:1+Object.values(tree.nodes).filter(n=>n.parent===parent).length};
    }
    tree.nodes.auto={id:'auto',parent:'',code:'auto',name:'新建同名部门',enabled:true,sort:0};
    return {tree,allowed};
  }
  // 企业目录以企业为根。绑定前后均读取当前部门和未回写的钉钉事件，不按 OA 名称裁剪。
  function companyTree(db,co) {
    const company=db.corp[co], s=load(), rows=new Map();
    rows.set('1',{id:'1',parent:'',name:company.name,sort:0});
    for (const [id,parent,name] of stock)
      if (company.corpId==='demo-'+co.toLowerCase() || parent==='1') rows.set(id,{id,parent,name,sort:rows.size});
    const retained=new Map();
    for (const x of s.paused || []) if (x.co===co && !x.superseded) retained.set(x.node,x);
    const paused=s.rows.filter(r=>!r.active && !r.removed && !r.staged && r.co===co &&
      retained.get(r.scope)?.ids.includes(r.deptId));
    const pending=[...retained.values()].filter(x=>paused.some(r=>r.scope===x.node)).flatMap(x=>x.pending);
    const records=[...paused,...pending,...s.rows.filter(r=>r.active),...s.inbox]
      .filter(r=>r.co===co && r.corpId===company.corpId);
    const references=new Map(records.filter(r=>r.ref).map(r=>[r.deptId,r.ref]));
    for (const r of records) {
      const id=r.deptId;
      if (id==='1' || r.ref) continue;
      if (r.remove) rows.delete(id);
      else rows.set(id,{id,parent:references.get(r.parentId) || r.parentId || parents.get(id) || '1',
        name:r.name,sort:r.sort || 0,node:r.node,scope:r.scope});
    }
    // 未回写的删除事件可能先于子级到达，保留仍可见的部门。
    for (const r of rows.values()) if (r.parent && !rows.has(r.parent)) r.parent='1';
    return [...rows.values()].sort((a,b)=>a.sort-b.sort || a.id.localeCompare(b.id));
  }
  function bindingTrees(db,co,node,remote=companyTree(db,co)) {
    const local=O.nodes(db).filter(x=>inScope(db,x,node)).map(x=>({...x,parent:x.id===node?'':O.syncParent(x)}));
    return {db,co,node,local,remote};
  }
  function compareBinding(db,co,node,choice,includeDisabled=false) {
    const s=load(), company=db.corp[co], n=db.nodes[node], scope=root(db,n);
    const current=O.corp(db,n)===co && (!choice || choice===target(n));
    const {tree,allowed}=bindingOptions(db,co,node);
    // 同一企业重新接回原分支时，优先沿用部门 ID，并把解绑前未处理的差异交还给操作人。
    const previous=s.paused?.findLast(x=>x.co===co && x.node===node && x.ids?.length &&
      allowed.has(x.choice) && (!choice || choice===x.choice));
    const paused=previous?s.rows.filter(r=>r.co===co && r.scope===node && !r.active && !r.removed &&
      !r.staged && previous.ids.includes(r.deptId)):[];
    const resume=!current && paused.length>0 && paused.length===previous.ids.length &&
      paused.some(r=>r.node===node);
    if (resume) choice=previous.choice;
    const local=O.nodes(db).filter(x=>(includeDisabled || x.enabled) && inScope(db,x,node)).map(x=>({
      id:x.id,name:x.name,parent:x.id===node?'':O.syncParent(x),sort:x.sort || 0,code:x.code,...(!x.enabled?{enabled:false}:{}),
    })).sort((a,b)=>O.path(db,db.nodes[a.id]).length-O.path(db,db.nodes[b.id]).length);
    const foreign=new Map(), byNode=new Map();
    if (current || resume) {
      const rows=current?[...s.rows.filter(x=>x.active),...s.inbox]:[...paused,...previous.pending];
      for (const r of rows) {
        if (r.co!==co || r.scope!==(current?scope:node) || r.corpId!==company.corpId) continue;
        if (r.remove) { foreign.delete(r.deptId);continue; }
        foreign.set(r.deptId,{id:r.deptId,parent:r.node===node?'':r.parentId,name:r.name,sort:r.sort || 0,node:r.node});
      }
      // 选中继承主体的下级时，只比较它在钉钉中的对应子树。
      if (current && scope!==node) {
        const start=[...foreign.values()].find(r=>r.node===node);
        const tree={nodes:Object.fromEntries(foreign)};
        for (const r of foreign.values()) if (!start || !O.within(tree,r,start.id)) foreign.delete(r.id);
      }
      for (const r of foreign.values()) byNode.set(r.node,r);
      if (current) choice=target(n);
    } else {
      // 旧版未生效的关联单沿用原来保存的部门 ID。
      choice ||= 'auto';
      if (!allowed.has(choice)) return {error:'原部门映射已变更'};
      if (choice!=='auto') for (const x of Object.values(tree.nodes)) {
        if (O.within(tree,x,choice)) foreign.set(x.id,{...x,parent:x.id===choice?'':x.parent});
      }
    }
    const ranks=new Map(local.map((x,i)=>[x.id,i]));
    const rank=x=>ranks.get(x.node) ?? local.length;
    const remote=[...foreign.values()].sort((a,b)=>a.sort-b.sort || rank(a)-rank(b));
    const diff=new Map(), remoteDiff=new Map(), pairs=new Map(), matched=new Set();
    // 日常同步按企业和部门 ID 对照。
    for (const left of local) {
      if (left.enabled===false) continue;
      const parent=pairs.get(left.parent);
      const right=byNode.get(left.id);
      if (!right) { diff.set(left.id,'仅 OA');continue; }
      pairs.set(left.id,right);matched.add(right.id);
      if (left.id===node && (!current || target(n)!=='auto')) continue;
      const reason=left.name!==right.name?'名称不同':right.parent!==(parent?.id || '')?'上级不同':
        left.sort!==right.sort?'排序不同':'';
      if (reason) {diff.set(left.id,reason);remoteDiff.set(right.id,reason);}
    }
    for (const right of remote) if (!matched.has(right.id)) remoteDiff.set(right.id,'仅钉钉');
    const count=diff.size+remote.length-matched.size;
    const stamp=current?version(db,s):JSON.stringify([company.corpId,O.corp(db,n),local,remote]);
    return {db,co,node,choice,current,resume,local,remote,pairs,diff,remoteDiff,count,stamp,
      original:resume?{rows:paused,pending:previous.pending}:null};
  }
  // 仅在确认时生成本次同步。两侧保留根名称，使用稳定 ID 搬运下级结构。
  function prepareBinding(view,direction) {
    const {db,co,node,local,remote}=view, corpId=db.corp[co].corpId, s=load();
    const patches=[['nodes',node,{通讯录:co,dingDept:''}]];
    const link={co,node,choice:'auto',direction,rows:[],held:[],pending:[],protected:0};
    const localIds=new Set(local.map(n=>n.id));
    // 对比仍展示完整企业。写入只使用本分支的映射，不能从同名部门推断归属。
    const own=remote.find(x=>x.node===node && x.scope===node);
    const anchor=own?.id || nextId(s,co);
    const reserved=new Set(remote.filter(r=>r.scope && !localIds.has(r.scope)).map(r=>r.id));
    const available=remote.filter(r=>!reserved.has(r.id) && r.id!=='1' && r.id!==anchor &&
      (!own || r.scope===node));
    const existing=new Map(available.filter(r=>r.node).map(r=>[r.node,r.id]));
    const row=(id,deptId,parentId,name,sort,kind,ref='')=>link.rows.push({
      node:id,co,corpId,scope:node,deptId,parentId,name,sort:sort || 0,kind,
      fixed:false,anchor:id===node,borrowed:direction===IN,ref,
    });
    const n=db.nodes[node];
    row(node,anchor,'1',n.name,n.sort,'绑定组织');
    if (direction===OUT) {
      const ids=new Map([[node,anchor]]);
      let serial=Number(nextId(s,co))+(own?0:1);
      for (const x of local) if (x.id!==node && x.enabled) {
        const id=existing.get(x.id) || String(serial++);
        ids.set(x.id,id);
      }
      for (const x of local) if (x.id!==node && x.enabled)
        row(x.id,ids.get(x.id),ids.get(x.parent),x.name,x.sort,existing.has(x.id)?'更新钉钉部门':'新增钉钉部门');
    } else {
      const ids=new Map([[anchor,node]]), used=new Set([node]);
      for (const r of available) {
        const id=localIds.has(r.node) && !used.has(r.node)?r.node:'D'+O.id().slice(0,8).toUpperCase();
        ids.set(r.id,id);
        used.add(id);
      }
      for (const r of available) {
        const id=ids.get(r.id), parent=ids.get(r.parent) || node, old=db.nodes[id];
        const patch={...(old?.syncParent?{syncParent:parent}:{parent}),name:r.name,sort:r.sort,enabled:true,通讯录:'',dingDept:''};
        if (!old) Object.assign(patch,{code:id,created:db.day});
        patches.push(['nodes',id,patch]);
        row(id,r.id,ids.has(r.parent)?r.parent:anchor,r.name,r.sort,old?'更新 OA 组织':'新增 OA 组织');
      }
      // 有人员、负责人、门店档案或计划引用的旧组织留在 OA，不反推到钉钉。
      const keep=new Set();
      const protect=id=>{
        for (const x of O.path(db,db.nodes[id],true).reverse()) {
          if (used.has(x.id) || !localIds.has(x.id)) break;
          keep.add(x.id);
        }
      };
      for (const p of O.staff(db)) protect(p._node);
      for (const m of Object.values(db.manager)) protect(m.node);
      for (const b of O.batches()) if (!b.event && b.stage!=='已撤销') {
        protect(b.store);protect(b.target);
      }
      for (const x of local) if (O.linkedStore(x.id) || !x.enabled) protect(x.id);
      for (const x of local) if (!used.has(x.id)) {
        if (!keep.has(x.id)) patches.push(['nodes',x.id,null]);
        else if (x.enabled) link.held.push(x);
      }
    }
    return {type:'绑定组织',node,link,reason:'绑定钉钉主体「'+O.shortName(db,co)+'」 · '+direction,patches};
  }
  function bindingSummary(link) {
    const inbound=link.direction===IN, held=link.held.length+link.pending.length;
    const added=link.rows.filter(x=>x.kind.startsWith('新增')).length-link.protected;
    const sorted=link.rows.filter(x=>x.kind==='同步排序').length;
    const renamed=link.rows.filter(x=>x.kind==='同步名称').length;
    const impact=[added?'在'+(inbound?' OA ':'钉钉')+'新增 '+added+' 个'+(inbound?'组织':'部门'):'',
      renamed?'更新 '+renamed+' 个名称':'',
      sorted?'更新 '+sorted+' 项排序':'',link.protected?'为在岗员工在钉钉补建 '+link.protected+' 个必要部门':'',
      held?'保留 '+held+' 个仅在'+(inbound?' OA ':'钉钉')+'的节点，暂不同步':''].filter(Boolean);
    return (impact.join('，') || '关联已有部门，无需新增')+'。';
  }
  function validateBinding(db,s,link,batchId,issues,standalone=false) {
    const {co,node,choice,stamp,rows}=link, c=db.corp[co];
    const error='关联范围或部门数据已变化，请重新选择组织核对';
    if (!enabled(c,'通讯录读取') || !enabled(c,'通讯录维护'))
      return issues.push('请先核对钉钉企业的通讯录读取和维护权限');
    if (compareBinding(db,co,node,choice).stamp!==stamp) return issues.push(error);
    const held=new Set(link.held.map(x=>x.id));
    if (!standalone && held.size && O.staff(db).some(p=>p._active && held.has(p._node)))
      return issues.push('待保留的组织已有在岗员工，请重新核对目标部门');
    if (O.batches().some(b=>b.id!==batchId && !b.event && b.stage!=='已撤销' && b.change?.link?.co===co &&
      b.store!==node && overlaps(choice,b.change.link.choice)))
      return issues.push('该范围已有其他组织的待生效关联，请核对已有绑定');
    for (const r of rows) {
      // 不同分支的同名组织使用独立的模拟部门 ID，不能复用其他分支的映射。
      const occupied=x=>x.co===co && (x.deptId===r.deptId ||
        !r.fixed && (!standalone || x.scope===node) && x.parentId===r.parentId && x.name===r.name);
      if (s.rows.some(x=>!x.removed && (x.active || x.staged && x.staged!==batchId) && occupied(x)) ||
        s.inbox.some(x=>!x.remove && occupied(x)))
        return issues.push('钉钉部门「'+r.name+'」已被占用，请重新核对');
    }
  }
  function activateBinding(s,b) {
    const link=b.change.link, {co,node,direction}=link;
    const details=[];
    for (const {kind,...row} of link.rows) {
      saveRow(s,{...row,active:true,borrowed:row.borrowed ?? (kind!=='新增钉钉部门' && kind!=='恢复原部门'),staged:'',removed:false,issue:''});
      delete s.failures[itemKey(co,row.node)];
      if (s.held) delete s.held[itemKey(co,row.node)];
      details.push({node:row.node,scope:node,name:row.name,deptId:row.deptId,kind,action:direction,result:'成功',
        reason:kind==='关联已有部门'?'保留原部门 ID':kind});
    }
    s.inbox.push(...link.pending);
    for (const r of link.pending) details.push({node:r.node,scope:node,name:r.name,deptId:r.deptId,kind:r.add?'仅钉钉':'钉钉变更',
      action:'保留原数据',result:'暂不处理',reason:'可在主体列表点击同步核对'});
    for (const x of link.held) {
      const id=x.id;
      s.held ||= {};
      s.held[itemKey(co,id)]=JSON.stringify([x.name,x.parent,x.sort,node,co,true]);
      details.push({node:id,scope:node,name:x.name,kind:'仅 OA',action:'保留 OA 组织',result:'暂不处理',reason:'未推送到钉钉，可在主体列表点击同步推送'});
    }
    log(s,co,direction,b.change.type==='修改绑定'?'修改绑定':'组织绑定',details);
    b.linkApplied=true;
  }
  // 配置同步范围只写映射和组织事件，不创建调整批次，也不接替员工调动计划。
  function branchStaff(db,node) {
    return O.staff(db).filter(p=>p._active && O.within(db,db.nodes[p._node],node));
  }
  // 原型允许重复选择。重叠的映射随本次确认一起替换，仍保持每条路径只有一个绑定点。
  function replacedBindings(db,node) {
    const n=db.nodes[node];
    const {parent,below}=O.binding(db,n);
    return parent?[parent]:n.通讯录?[n]:below;
  }
  const bindingVersion=()=>version(O.snapshot(),load());
  function configure(co,node,expected,change,done) {
    const db=O.snapshot(), n=db.nodes[node], previous=load(), s=structuredClone(previous);
    if (!n || version(db,previous)!==expected ||
      (change ? !n.enabled || !db.corp[co]?.enabled || change.node!==node || change.link.co!==co : n.通讯录!==co))
      return O.problem('组织或同步范围已变化，请重新打开核对');
    if (change && ![IN,OUT].includes(change.link.direction)) return O.problem('请选择同步方向');
    const type=change?change.type:'解除绑定', at=O.now();
    const released=change?replacedBindings(db,node):[n];
    const patches=released.map(r=>['nodes',r.id,{通讯录:'',dingDept:''}]);
    for (const old of released) {
      const source=old.通讯录, inScope=x=>x.co===source && x.scope===old.id;
      const paused=s.rows.filter(x=>x.active && inScope(x));
      for (const x of paused) {
        x.active=false;
        delete s.failures[itemKey(source,x.node)];
      }
      // 旧分支未回写的消息随历史保存，不能在新映射上继续执行。
      const pending=s.inbox.filter(inScope);
      (s.paused ||= []).push({co:source,node:old.id,at,pending,choice:target(old),ids:paused.map(x=>x.deptId)});
      s.inbox=s.inbox.filter(x=>!inScope(x));
      if (!change || source!==co || old.id!==node) log(s,source,BOTH,'解除绑定',[{scope:old.id,node:old.id,name:old.name,deptId:lookup(old.id,previous)?.deptId,
        kind:'解除绑定',action:'停止同步',result:'成功',reason:'保留两端部门、成员及历史数据'}]);
    }
    if (change) {
      patches.push(...change.patches);
      // 仅接替本次映射的旧回执，其他分支（含已解绑分支）保持原样。
      const mapped=new Set(change.link.rows.map(r=>r.deptId));
      const replaced=new Set(released.filter(old=>inScope(db,old,node)).map(old=>old.id));
      replaced.add(node);
      for (const prior of s.paused || []) if (prior.co===co && replaced.has(prior.node)) prior.superseded=true;
      // 只移除已被本次同步接收的旧消息。
      for (const prior of s.paused || []) if (prior.co===co && !prior.superseded)
        prior.pending=prior.pending.filter(r=>!mapped.has(r.deptId));
      activateBinding(s,{change});
    }
    // 绑定只变更部门同步范围。即使更换主体也不生成调动、离职或新任职。
    const affected=O.binding(db,n).parent?.id || node;
    for (const p of O.staff(db).filter(p=>p._active && inScope(db,db.nodes[p._node],affected))) {
      const mapped=change && inScope(db,db.nodes[p._node],node)?co:'';
      if (p._workCo && p._workCo!==mapped)
        patches.push(['retained',p._id,{co:p._workCo,node:p._node,hire:p.入职时间,mapped,at}]);
      else if (db.retained[p._id]) patches.push(['retained',p._id,null]);
    }
    const item={type,node,label:n.name,at,origin:'OA 主体管理',reason:change?.reason || type,patches};
    if (!write(key,s)) return false;
    if (O.commit(item,done)) return true;
    if (!write(key,previous)) O.problem('恢复目录失败，请检查本地存储');
    return false;
  }
  function checkBinding(db) {
    for (const c of Object.values(db.corp)) {
      const roots = bound(db,c.id);
      for (const n of roots) {
        const id = target(n);
        if (id === 'auto') continue;
        if (!catalog[id]) return '对应钉钉部门已不可用，请重新选择';
        if (roots.some((x) => n.id !== x.id && overlaps(id,target(x))))
          return O.shortName(db,c.id) + '的绑定范围重叠，请选择未占用的钉钉部门';
      }
    }
  }
  // rows 保存上次成功映射，inbox 表示钉钉相对该版本的变化。检查差异不写任一端。
  function load() {
    const s = read(key,{rows:[],inbox:[],logs:[]});
    s.failures ||= {};
    return s;
  }
  const signature = (db,n) => JSON.stringify([n.name,O.syncParent(n),n.sort || 0,root(db,n),O.corp(db,n),n.enabled]);
  const version = (db,s) => JSON.stringify([s,O.nodes(db).map((n) => [n.id,signature(db,n),target(n)]),db.corp,
    read('org.events',[]),O.batches().map((b)=>[b.id,b.version]),read('rows.员工档案',{})]);
  const itemKey = (co,node) => co + '/' + node;
  function saveRow(s,row) {
    const old = s.rows.find((r) => match(r,row));
    if (old) Object.assign(old,row);
    else s.rows.push(row);
  }
  function differences(db,s) {
    const out = [];
    function add(co,node,kind,flow,n,r,msg,reason = '') {
      const up = msg ? msg.parent : r && peer(s,co,r.parentId)?.node;
      const remote = msg?.remove ? null : msg || r;
      const id = itemKey(co,node), compare = n && remote;
      const showParent = compare && n.parent !== up && !n.通讯录;
      const showSort = compare && (n.sort || 0) !== (remote.sort || 0);
      const describe = (x,parent) => x ? [x.name,showParent && db.nodes[parent]?.name,
        showSort && '排序 ' + (x.sort || 0)].filter(Boolean).join(' · ') : '—';
      out.push({id,co,node,scope:n ? root(db,n) : msg?.scope,kind,flow,reason,msg,deptId:msg?.deptId || r?.deptId,
        name:n?.name || msg?.name || r?.name, parent:db.nodes[n?.parent || up]?.name || '—',
        local:describe(n,n?.parent), remote:describe(remote,up),
        error:s.failures[id]?.reason || ''});
    }
    for (const n of ordered(db)) {
      const co = O.corp(db,n), scope = root(db,n), r = lookup(n.id,s);
      const msg = s.inbox.find((m) => m.co === co && m.node === n.id);
      const fixed = n.id === scope && target(n) !== 'auto';
      if (msg) {
        const moved = !r || !match(r,msg) || msg.scope !== scope;
        if (moved || msg.add || fixed) {
          add(co,n.id,'映射变更','review',n,r,msg,'请核对主体绑定与部门范围');
        } else if (msg.remove) {
          add(co,n.id,'钉钉已删除','restore',n,r,msg,'保留 OA 组织和任职历史');
        } else {
          const conflict = msg.base && msg.base !== signature(db,n);
          const moving = msg.parent !== n.parent && n.id !== scope;
          const affected = moving ? O.staff(db).filter((p) => p._active && O.within(db,db.nodes[p._node],n.id)).length : 0;
          // 涉及在岗人员的上级变动必须显式选择同步方向，不能由事件订阅直接覆盖。
          add(co,n.id,conflict ? '双方修改' : moving ? '上级变更' : '钉钉修改',
            conflict || affected ? 'conflict' : 'in',n,r,msg,affected ? '涉及 ' + affected + ' 名正式员工，请核对上级' : '');
        }
        continue;
      }
      const parent = n.id === scope ? '1' : lookup(n.parent,s)?.deptId;
      if (!r || r.co !== co) add(co,n.id,fixed ? '建立映射' : 'OA 新增','out',n);
      else if (r.scope !== scope || !fixed && (r.parentId !== parent || r.name !== n.name || r.sort !== (n.sort || 0)))
        add(co,n.id,r.parentId !== parent ? '上级变更' : r.name !== n.name ? 'OA 修改' : '排序变更','out',n,r);
    }
    for (const msg of s.inbox) {
      const n = db.nodes[msg.node];
      if (n?.enabled && O.corp(db,n) === msg.co) continue;
      const valid = msg.add && !n && db.nodes[msg.scope]?.通讯录 === msg.co && db.nodes[msg.scope].enabled;
      add(msg.co,msg.node,valid ? '钉钉新增' : '范围已变化',valid ? 'in' : 'review',null,null,msg,
        valid ? '' : '原映射已暂停，保留历史');
    }
    return out;
  }
  function state(db,n) {
    if (!O.corp(db,n)) return '未绑定';
    if (!n.enabled) return '已暂停';
    const s = load(), d = differences(db,s).find((x) => x.co === O.corp(db,n) && x.node === n.id);
    return d ? d.error || d.kind + ' · 待同步' : '已同步';
  }
  function overview() {
    const db = O.snapshot(), s = load(), all = differences(db,s);
    // 每个直接绑定节点独立计时和对账。同一主体的其他分支不参与本行同步。
    const latest = new Map();
    for (const entry of s.logs) {
      for (const item of entry.items) {
        const scope = item.scope || s.rows.find((r) => r.co === entry.co && r.node === item.node)?.scope;
        const id = itemKey(entry.co,scope);
        if (scope && !latest.has(id)) latest.set(id,entry.at);
      }
    }
    const rows = Object.keys(db.corp).flatMap((co) => bound(db,co).filter((n) => n.enabled).map((n) => {
      const scope = n.id, diffs = all.filter((x) => x.co === co && x.scope === scope);
      const state = diffs.some((x) => x.error) ? '同步失败' :
        diffs.some((x) => !['in','out'].includes(x.flow)) ? '待核对' :
        diffs.length ? '存在差异' : '正常';
      return {co,scope,state,last:latest.get(itemKey(co,scope))};
    }));
    return {db,s,rows};
  }
  function push(db,s,d) {
    const n = db.nodes[d.node], co = d.co, c = db.corp[co], scope = root(db,n);
    if (!enabled(c,'通讯录维护')) return '缺少通讯录维护权限，请在主体管理核验';
    if (!n?.enabled || O.corp(db,n) !== co) return '组织归属已变化';
    const fixed = n.id === scope && target(n) !== 'auto';
    const parent = n.id === scope ? null : lookup(O.syncParent(n),s);
    if (n.id !== scope && (!parent || parent.co !== co || parent.scope !== scope)) return '上级部门尚未同步';
    const parentId = fixed ? '' : parent?.deptId || '1';
    const old = s.rows.find((r) => r.co === co && r.node === n.id && !r.fixed && !r.removed && !r.staged);
    const deptId = fixed ? target(n) : d.msg?.remove ? nextId(s,co) : old?.deptId || nextId(s,co);
    const name = fixed ? departmentName(deptId) : n.name;
    if (s.rows.some((x) => x.co === co && (x.active || x.staged) && x.node !== n.id &&
      (x.deptId === deptId || x.scope===scope && x.parentId === parentId && x.name === name)) ||
      s.inbox.some((x) => x.co === co && x.scope===scope && x.node !== n.id && !x.remove && x.parentId === parentId && x.name === name))
      return '钉钉同级已存在同名部门或对应部门被占用，请核对映射';
    if (d.msg?.remove) {
      if (s.rows.some((x) => x.active && x.co === co && x.parentId === d.msg.deptId))
        return '仍有下级映射，请先核对钉钉部门树';
      const previous = lookup(n.id,s);
      if (previous) Object.assign(previous,{active:false,removed:true});
    }
    saveRow(s,{node:n.id,co,corpId:c.corpId,scope,deptId,parentId,name,sort:n.sort || 0,active:true,fixed,issue:''});
    d.deptId = deptId;
    return '';
  }
  function pull(db,s,d) {
    const m = d.msg, c = db.corp[m.co], n = db.nodes[m.node], anchor = m.node === m.scope;
    if (!enabled(c,'通讯录读取')) return '缺少通讯录读取权限，请在主体管理核验';
    if (m.corpId !== c.corpId || db.nodes[m.scope]?.通讯录 !== m.co || !db.nodes[m.scope]?.enabled)
      return '绑定范围已变化';
    if (m.remove) return '钉钉删除需人工核对';
    if (m.add ? n || peer(s,m.co,m.deptId) : !n?.enabled || !match(lookup(n.id,s) || {},m))
      return '部门映射已变化';
    const parent = anchor ? db.nodes[n.parent] : db.nodes[m.parent];
    if (!anchor && (!parent?.enabled || root(db,parent) !== m.scope || lookup(parent.id,s)?.deptId !== m.parentId))
      return '上级部门不在当前绑定范围';
    if (!anchor && inScope(db,parent,m.node)) return '上级不能是自身或下级';
    const parentId = anchor || n?.syncParent ? n.parent : parent.id;
    if (O.nodes(db).some((x) => x.enabled && x.id !== m.node && x.parent === parentId && x.name === m.name))
      return 'OA 同一上级已有同名组织，请核对';
    const patch = {name:m.name,parent:parentId,sort:m.sort};
    if (!anchor && n?.syncParent) patch.syncParent=parent.id;
    if (m.add) Object.assign(patch,{code:m.node,enabled:true,created:db.day,通讯录:''});
    const item = {
      ding:{eventId:m.id,corpId:m.corpId,deptId:m.deptId,company:O.shortName(db,m.co),operator:m.operator}, at:db.at, node:m.node,
      label:m.name, type:m.add ? '钉钉新增部门' : '钉钉修改部门',
      before:n ? O.label(db,n) + ' · 排序 ' + (n.sort || 0) : '—',
      after:(parent ? O.label(db,parent) + ' / ' : '') + m.name + ' · 排序 ' + m.sort,
      reason:O.shortName(db,m.co) + ' · 部门 ID ' + m.deptId, patches:[['nodes',m.node,patch]],
    };
    const check = O.checkPlan(O.events([...read('org.events',[]),{...item,bindingRule:1,eventOrder:O.nextEventOrder(db.at)}]),db.at,true);
    if (check) return check;
    if (n && parentId !== n.parent) {
      if (!OA.handovers) return '请进入组织架构核对本次上级变更';
      const {b,error} = OA.handovers.plan(item);
      if (error || b.issues.length) return error || b.issues[0];
      if (b.members.some((x) => x.from.co !== x.to.co)) return '跨主体调整请在部门管理办理';
      item.summary = b.change.summary;
      item.adjustment = {from:b.from,to:b.to,members:b.members,visitors:b.visitors};
    }
    if (!O.commit(item)) return 'OA 保存失败，请重试';
    saveRow(s,{node:m.node,co:m.co,corpId:m.corpId,scope:m.scope,deptId:m.deptId,
      parentId:m.parentId,name:m.name,sort:m.sort,active:true,issue:''});
    return '';
  }
  function log(s,co,direction,trigger,items) {
    const at = O.now(), success = items.filter((i) => i.result === '成功').length;
    const failed = items.filter((i) => i.result === '失败').length;
    const skipped = items.length - success - failed;
    const stage = failed ? success ? '部分失败' : '失败' : skipped ? '待核对' : '成功';
    s.logs.unshift({id:O.id(),at,co,direction,trigger,success,failed,skipped,stage,items});
  }
  const allowed = (x,dir) => dir === BOTH || x.flow === 'conflict' ||
    (dir === OUT ? ['out','restore'].includes(x.flow) : x.flow === 'in');
  function plan(scopes,direction = BOTH,retry) {
    const db = O.snapshot(), s = load();
    const items = differences(db,s).filter((x) => {
      if (!allowed(x,direction)) return false;
      if (retry) return x.co === retry.co && x.error && retry.items.some((item) =>
        item.result === '失败' && item.id === x.id && (!item.scope || item.scope === x.scope));
      return scopes.some((r) => r.co === x.co && r.scope === x.scope);
    });
    return {direction,items,version:version(db,s),retry:retry?.id};
  }
  const fingerprint = (d) => JSON.stringify([d.local,d.remote,d.parent,d.msg?.id,d.kind]);
  // 只重试临时超时。授权、范围和组织校验错误留给管理员处理。
  function deliver(db,s,d,mode,detail) {
    for (let attempt = 1; attempt <= 3; attempt++) {
      detail.attempts = attempt;
      if (s.timeouts?.[d.id]) {
        s.timeouts[d.id]--;
        continue;
      }
      return mode === 'in' ? pull(db,s,d) : push(db,s,d);
    }
    return '推送超时，重试未成功（演示）';
  }
  // 自动、手动和重试共用写入逻辑。冲突默认留待核对，单向操作不能反向覆盖。
  function run(s,items,direction,trigger,actions = {}) {
    const groups = new Map(), applied = [];
    for (const d of items) {
      const mode = ['out','in'].includes(d.flow) ? d.flow : actions[d.id];
      const permitted = mode === 'out' && direction !== IN && ['out','conflict','restore'].includes(d.flow) ||
        mode === 'in' && direction !== OUT && ['in','conflict'].includes(d.flow);
      const detail = {id:d.id,node:d.node,scope:d.scope,name:d.name,parent:d.parent,kind:d.kind,local:d.local,
        remote:d.remote,deptId:d.deptId,result:'暂不处理',reason:d.reason || '等待人工核对',action:'暂不处理'};
      if (permitted) {
        const db = trigger==='自动'?O.directorySnapshot():O.snapshot();
        const error = deliver(db,s,d,mode,detail);
        detail.action = mode === 'in' ? IN : OUT;
        detail.result = error ? '失败' : '成功';
        detail.deptId = d.deptId;
        detail.reason = error || (mode === 'in' ? '已更新 OA 组织' : '已更新钉钉部门');
        if (error) s.failures[d.id] = {reason:error,stamp:fingerprint(d)};
        else {
          delete s.failures[d.id];
          if (s.held) delete s.held[d.id];
          if (d.msg) s.inbox = s.inbox.filter((x) => x.id !== d.msg.id);
          applied.push(d.node);
        }
      }
      const key = itemKey(d.co,d.scope);
      if (!groups.has(key)) groups.set(key,{co:d.co,rows:[]});
      groups.get(key).rows.push(detail);
    }
    let success = 0, failed = 0, skipped = 0;
    for (const {co,rows} of groups.values()) {
      const dirs = new Set(rows.map((r) => r.action));
      log(s,co,trigger === '自动' && dirs.size === 1 ? rows[0].action : direction,trigger,rows);
      const last = s.logs[0];
      success += last.success;
      failed += last.failed;
      skipped += last.skipped;
    }
    return {success,failed,skipped,applied};
  }
  function persist(s,previous) {
    if (write(key,s)) return true;
    // 收件和 OA 回写必须一起成功。模拟存储容量不足时保留原事件和待办。
    if (previous && !write('org.events',previous)) O.problem('本地恢复失败，请核对操作日志');
    return false;
  }
  function apply(preview,actions) {
    const db = O.snapshot(), s = load();
    if (preview.version !== version(db,s)) return O.problem('组织或同步数据已有变化，请返回重新检查差异');
    const before = read('org.events',[]);
    const result = run(s,preview.items,preview.direction,preview.retry ? '重试' : '手动',actions);
    return persist(s,before) && result;
  }
  function newMessage(s,db,parent,name) {
    const n = db.nodes[parent], r = lookup(parent,s);
    if (!n || !r || O.nodes(db).some((x) => x.parent === parent && x.name === name) ||
        s.inbox.some((x) => x.parent === parent && x.name === name)) return;
    s.inbox.push({id:O.id(),co:r.co,corpId:r.corpId,scope:r.scope,parent,parentId:r.deptId,
      node:'D' + O.id().slice(0,8).toUpperCase(),deptId:nextId(s,r.co),add:true,name,sort:3,missed:true});
  }
  // 只在首次升级时补充离线演示差异。已有的组织、人员、操作记录和待收事件保持原样。
  function examples(s,db) {
    const untouched = (id,co) => {
      const r = lookup(id,s);
      return r?.co === co && !s.inbox.some((m) => m.node === id) &&
        !O.events().some((e) => e.node === id && e.id !== 'ORG-001') && !r.issue && r;
    };
    if (untouched('GZ1','A')) newMessage(s,db,'GZ1','白云店');
    if (untouched('HZ','C')) newMessage(s,db,'HZ','杭州培训组');
    const conflict = untouched('S011','A');
    if (conflict) {
      conflict.name = '番禺分部';
      s.inbox.push({...conflict,id:O.id(),parent:'GZ1',add:false,name:'番禺中心店',missed:true,
        base:signature(db,{...db.nodes.S011,name:conflict.name})});
    }
    const removed = untouched('SALEB','E');
    if (removed) s.inbox.push({...removed,id:O.id(),parent:'SALE11',remove:true,missed:true});
    const previous = untouched('S018','A');
    if (previous) {
      previous.name = '天河分部';
      const d = differences(db,s).find((x) => x.node === 'S018');
      if (!d) return;
      s.timeouts = {[d.id]:3};
      run(s,[d],OUT,'自动');
    }
  }
  function migrate(s) {
    const old = s.logs;
    s.logs = [];
    for (const r of old.slice().reverse()) {
      const failed = r.action === '待核对';
      const entry = {id:itemKey(r.co,r.node),name:r.name,node:r.node,deptId:r.deptId,
        kind:r.action,action:r.direction,result:failed ? '失败' : '成功',reason:r.result};
      log(s,r.co,r.direction,'历史',[entry]);
      Object.assign(s.logs[0],{at:r.at,original:r});
    }
    for (const m of s.inbox) if (m.issue) m.missed = true;
    s.schema = 2;
  }
  // 本地事件入口接收已经查询过详情的部门快照。相同回执、OA 写入回声均不再建档。
  function receive({corpId,deptId,parentId,eventId,name,sort,operator,remove = false}) {
    const db = O.snapshot(), s = load();
    const c = Object.values(db.corp).find((x) => x.enabled && x.corpId === corpId);
    if (!c || !eventId || !deptId || !remove && !name?.trim()) return false;
    const co = c.id, id = String(deptId), previous = peer(s,co,id);
    if (s.seen?.[co]?.includes(eventId) || s.inbox.some((x) => x.co === co && x.id === eventId) ||
        O.events().some((x) => x.ding?.corpId === corpId && x.ding.eventId === eventId)) return true;
    const parent = peer(s,co,String(parentId)), anchor = previous && previous.scope === previous.node;
    if (previous?.fixed || !previous && (remove || !parent) ||
        !previous && s.rows.some((x) => x.co === co && x.deptId === id)) return false;
    if (previous && !remove && (anchor ? previous.parentId !== String(parentId) :
        parent?.scope !== previous.scope || !parent)) return false;
    const pending = s.inbox.find((x) => x.co === co && x.deptId === id);
    const position = Number(sort ?? previous?.sort ?? 0);
    if (!Number.isInteger(position)) return false;
    const scope = previous?.scope || parent.scope;
    const node = previous?.node || pending?.node || 'D' + O.id().slice(0,8).toUpperCase();
    const up = anchor ? db.nodes[node].parent : parent?.node || db.nodes[node]?.parent;
    const msg = {co,corpId,deptId:id,parentId:String(parentId ?? previous?.parentId),parent:up,scope,
      id:eventId,node,add:!previous,remove,operator:typeof operator === 'string' ? operator.trim() : '',
      name:remove ? previous.name : name.trim(),sort:position,
      base:previous ? pending?.base || JSON.stringify([previous.name,
        anchor ? up : peer(s,co,previous.parentId)?.node,previous.sort || 0,scope,co,true]) : ''};
    if (pending) s.inbox.splice(s.inbox.indexOf(pending),1);
    if (remove || !previous || previous.name !== msg.name || previous.parentId !== msg.parentId || previous.sort !== msg.sort)
      s.inbox.push(msg);
    s.seen ||= {};
    s.seen[co] = [...(s.seen[co] || []).slice(-199),eventId];
    if (!write(key,s) || !sync()) return false;
    OA.transfers?.refresh();
    return true;
  }
  // 跨企业没有可复用的部门 ID。按父级优先预留目标部门，旧映射在正式切换前保持有效。
  function departmentPlan(db,next,scope,issues,batchId,link) {
    const s=load(), result=[];
    // 其他演示单的预建部门仅保留编号，不参与本次预览。
    for (const row of s.rows)
      if (row.staged && !row.active && row.staged!==batchId) row.removed=true;
    if (link && validateBinding(db,s,link,batchId,issues)) return result;
    for (const n of ordered(next)) {
      if (!scope.includes(n.id)) continue;
      const original=db.nodes[n.id], co=O.corp(next,n), source=O.corp(db,original);
      if (!source || source===co) continue;
      const old=lookup(n.id,s), company=next.corp[co];
      const problem=(msg)=>issues.push(n.name+' · '+msg);
      if (link && !old && s.held?.[itemKey(source,n.id)]) continue;
      if (!old || old.co!==source || old.corpId!==db.corp[source]?.corpId) {
        problem('请先同步原钉钉部门，核对原部门 ID');continue;
      }
      if (![db.corp[source],company].every((c)=>enabled(c,'通讯录读取') && enabled(c,'通讯录维护'))) {
        problem('请先核对两个企业的通讯录读写权限');continue;
      }
      if (link) {
        const to=link.rows.find(x=>x.node===n.id);
        const from={node:n.id,co:source,corpId:old.corpId,scope:old.scope,deptId:old.deptId,name:old.name,
          keep:!!old.fixed || !!old.borrowed || old.deptId==='1'};
        // 借用已有部门不预建、不撤回。仅 OA 的空分支可留到日后手动推送。
        result.push({from,to:to || {node:n.id,co,scope:link.node,deferred:true}});
        continue;
      }
      if (target(n)!=='auto') {problem('跨主体调整须在新企业创建独立部门');continue;}
      const parent=lookup(n.parent,s);
      const parentId=n.通讯录?'1':parent?.co===co?parent.deptId:null;
      if (!parentId) {if (!scope.includes(n.parent)) problem('请先同步目标上级部门');continue;}
      const reserved=batchId && s.rows.find((x)=>x.staged===batchId && x.node===n.id && x.co===co);
      if ([...s.rows,...s.inbox].some((x)=>x!==reserved && x.co===co && x.parentId===parentId && !x.removed && !x.remove &&
          x.name===n.name && !(x.node===n.id && x.active===false && !x.staged))) {
        problem('新企业同一上级已有同名部门，请核对后再调整');continue;
      }
      const from={node:n.id,co:source,corpId:old.corpId,scope:old.scope,deptId:old.deptId,name:old.name,
        keep:!!old.fixed || !!old.borrowed || old.deptId==='1'};
      const to={node:n.id,co,corpId:company.corpId,scope:root(next,n),parentId,deptId:reserved?.deptId || nextId(s,co),
        name:n.name,sort:n.sort || 0,fixed:false};
      result.push({from,to});
      // 只修改预览副本，让新下级指向刚分配的目标父部门。
      old.active=false;
      saveRow(s,{...to,active:true});
    }
    for (const {from} of result) {
      if (from.keep) continue;
      if (s.rows.some((x)=>x.co===from.co && !x.removed && x.parentId===from.deptId &&
          !result.some((m)=>match(m.from,x) && !m.from.keep)))
        issues.push(from.name+' · 原部门有未纳入调整的下级，不能删除');
    }
    return result;
  }
  // 撤回旧预建部门与建立新部门共用同一份目录副本，任何一步失败都不写入。
  function changeBatch(changes) {
    const s=load(), undo=()=>write(key,original), original=structuredClone(s);
    for (const b of changes) if (!updateDirectory(s,b)) return false;
    return write(key,s) && {undo};
  }
  function updateDirectory(s,b) {
    const list=b.departments;
    const borrowed=(d)=>d.deferred || d.kind && d.kind!=='新增钉钉部门';
    const row=(d)=>s.rows.find((x)=>match(x,d) && x.node===d.node);
    function history(d,kind,reason) {
      log(s,d.co,OUT,'组织调整',[{node:d.node,name:d.name,scope:d.scope,deptId:d.deptId,kind,
        action:kind,result:kind==='暂缓删除原部门'?'待核对':'成功',reason:b.id+' · '+reason}]);
      b.log.unshift({时间:O.now().replace('T',' '),操作人:'系统',操作:kind,
        结果:O.shortName(O.snapshot(),d.co)+' · '+d.name+'（ID '+d.deptId+'） · '+reason});
    }
    if (b.stage==='已撤销') {
      for (const {to} of list.slice().reverse()) {
        if (borrowed(to)) continue;
        const target=row(to);
        if (target?.staged!==b.id) continue;
        Object.assign(target,{removed:true,staged:''});
        history(to,'撤回新部门','仅撤回本单预建的空部门');
      }
    } else if (b.stage!=='待复核') {
      for (const {from,to} of list) {
        const old=row(from);
        let dest=row(to);
        if (!old || old.removed) return O.problem('原部门映射发生变化，请重新核对');
        if (borrowed(to)) {
          if (b.event && old.active) {
            old.active=false;
            delete s.failures[itemKey(from.co,from.node)];
          }
          continue;
        }
        if (!dest) {
          if (!old.active || s.rows.some((x)=>match(x,to))) return O.problem('目标部门 ID 已变化，请重新核对');
          dest={...to,active:false,staged:b.id,issue:''};
          s.rows.push(dest);
          history(to,'新建钉钉部门','已在目标企业创建，上级部门 ID '+to.parentId);
        }
        if (dest.removed || !dest.active && dest.staged!==b.id) return O.problem('新部门创建结果待核对');
        if (b.event && dest.staged===b.id) {
          old.active=false;
          delete s.failures[itemKey(from.co,from.node)];
          Object.assign(dest,{active:true,staged:''});
          history(to,'切换部门映射','原部门保留至全部员工移出');
        }
      }
      if (b.event && b.change?.link && !b.linkApplied) activateBinding(s,b);
      if (b.event && b.stage==='已完成') {
        // 人员移出结果先保留。部门清理若受阻，仅重试清理，不能再次办理离职。
        const db=O.snapshot();
        const unverified=b.members.some((m)=>m.order && (!m.order.departure || !m.order.archive?.sealed));
        function cleanupReason(from) {
          if (from.keep) return '';
          const old=row(from), company=db.corp[from.co];
          if (old.active || old.fixed || old.deptId==='1' || company?.corpId!==old.corpId)
            return '原部门「'+from.name+'」的映射已变化，暂不删除。';
          if (!enabled(company,'通讯录维护') || !enabled(company,'通讯录读取'))
            return '原企业通讯录权限不足，暂不删除「'+from.name+'」。';
          const outside=(x)=>x.co===old.co && x.parentId===old.deptId && !x.removed && !x.remove &&
            !list.some((m)=>match(m.from,x) && !m.from.keep);
          const child=s.rows.find(outside) || s.inbox.find(outside);
          if (child) return '原部门「'+from.name+'」下仍有「'+child.name+'」，请在原企业处理该下级后再清理。';
          return '';
        }
        const blocked=list.map(({from})=>({from,reason:cleanupReason(from)})).find((x)=>x.reason);
        if (blocked || unverified) {
          b.stage='待清理';
          b.departmentError=unverified?'原成员移出或归档尚未核实，请核对回执。':blocked.reason;
          history((blocked || list[0]).from,'暂缓删除原部门',b.departmentError);
        } else for (const {from} of list.slice().reverse()) {
          const old=row(from);
          if (from.keep) {
            history(from,'解除原映射','企业根部门或借用的既有部门，保留原部门');
            continue;
          }
          // 原部门已清空，未回写的旧名称等随旧映射留存，不能回写到新主体。
          const messages=s.inbox.filter((x)=>match(x,old));
          if (messages.length) {
            old.pendingAtRemoval=messages;
            s.inbox=s.inbox.filter((x)=>!match(x,old));
          }
          Object.assign(old,{removed:true,removedBy:b.id,removedAt:O.now()});
          history(from,'删除原钉钉部门','已核实无剩余成员与下级，保留历史映射');
        }
      }
    }
    return true;
  }
  function sync() {
    const db = O.directorySnapshot(), s = load(), serialized = JSON.stringify(s), initial = !s.schema;
    if (initial) migrate(s);
    // 仅在钉钉的演示部门仍在模拟目录和原绑定单中。解绑后停止旧分支的拉取，避免重绑时重复占用。
    s.inbox=s.inbox.filter(m=>{
      const deferred=m.fromBinding || (m.missed && m.add && !('operator' in m) && catalog[m.deptId]===m.name);
      return !deferred || db.nodes[m.scope]?.通讯录===m.co;
    });
    // 普通解绑、停用只暂停映射。跨主体调整由 changeBatch 按单独的交接结果处理。
    for (const r of s.rows) {
      if (!r.active) continue;
      const n = db.nodes[r.node], choice = n?.通讯录 && target(n) !== 'auto' ? target(n) : '';
      if (n?.enabled && O.corp(db,n) === r.co && (r.fixed ? r.deptId : '') === choice) continue;
      r.active = false;
      delete s.failures[itemKey(r.co,r.node)];
      log(s,r.co,OUT,'自动',[{name:r.name,node:r.node,scope:r.scope,deptId:r.deptId,kind:'暂停映射',
        action:'保留钉钉部门',result:'成功',reason:'已保留历史映射'}]);
    }
    const list = differences(db,s).filter((d) => {
      if (s.failures[d.id]?.stamp === fingerprint(d) || d.msg?.missed) return false;
      if (d.flow==='out' && s.held?.[d.id]===signature(db,db.nodes[d.node])) return false;
      return d.flow === 'out' || d.flow === 'in' && enabled(db.corp[d.co],'事件订阅');
    });
    const before = list.some((x) => x.flow === 'in') ? read('org.events',[]) : null;
    if (list.length) run(s,list,BOTH,'自动');
    if (initial) examples(s,db);
    return serialized === JSON.stringify(s) || persist(s,before);
  }
  OA.deptSync = {bindingTrees,companyTree,compareBinding,prepareBinding,bindingSummary,branchStaff,replacedBindings,bindingVersion,configure,departmentPlan,changeBatch,BOTH,OUT,IN,lookup,state,load,sync,receive,overview,plan,apply,targets,target,departmentName,checkBinding};
})();
