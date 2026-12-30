'use strict';
(() => {
  const { $, $$, esc, button, icon, dialog, fields, page, toast, split, org:O, orgTree:T } = OA;
  const {parts,companies,departments,pickField}=OA.permissions;
  const unique = arr => [...new Set(arr.filter(Boolean))];
  const tag = (db,co) => co && db.corp[co]
    ? '<span class="org-tag" data-brand="'+esc(co)+'" title="'+esc(O.cname(db,co))+'">'+esc(O.shortName(db,co))+'</span>' : '';
  function roles() {
    const base=split(OA.choices.角色).map(角色名称=>({角色名称,状态:'启用'}));
    return unique([...OA.dataset('角色管理',base).all().filter(r=>r.状态==='启用').map(r=>r.角色名称),
      ...split('招聘总监 报税专员 人力专员 资金主管 HRBP-查看工资权限 薪酬专员 招聘专员 招聘主管 招聘经理 普通管理员')]);
  }
  // 账号只按OA编号关联档案。独立账号保存自己的主体和部门，不生成入职记录。
  function accounts(db=O.snapshot()) {
    const team=O.staff(db), rows=O.accountRows(team);
    return rows.map(a=>{
      const people=team.filter(x=>x.OA编号===a._staff);
      const p=people.length===1 && rows.filter(x=>x._staff===a._staff).length===1 && people[0];
      const current=p && OA.records.periods(p).find(x=>x.状态==='在职');
      const co=p ? current?.co || p._workCo : a._co;
      const node=db.nodes[p?p._node:a._node];
      return {...a,_person:p?._id,_active:Boolean(p?._active),_co:co || '',_node:node?.id,
        _path:node?O.label(db,node):'',OA编号:p?.OA编号 || '',姓名:p?.姓名 || a.姓名,
        手机号:a.手机号 || a.手机 || p?.手机号 || '',主体:O.shortName(db,co),所属部门:node?.name || a.所属部门 || '',
        岗位:p?.岗位,入职日期:p?.入职时间 || a.入职日期,钉钉ID:current?.企业用户ID || a.钉钉ID || '',
        员工状态:p ? p._active?'在职':'离职' : '待关联'};
    });
  }
  const picker=OA.choicePicker;

  function avatar(f,src) {
    const el=$('[data-avatar]',f), input=$('input[type=file]',el), view=$('[data-preview]',el);
    let busy=false;
    function paint() {
      view.innerHTML=src?'<img alt="账号头像" src="'+esc(src)+'">':icon('plus');
      view.setAttribute('aria-label',src?'预览头像':'上传头像');
      $('[data-picture-actions]',el).hidden=!src;
    }
    view.onclick=()=>{
      if(!src) return input.click();
      dialog('查看头像','<img class="acc-photo" src="'+esc(src)+'" alt="头像">',null,{width:360,modal:true});
    };
    $('[data-replace]',el).onclick=()=>input.click();
    $('[data-erase]',el).onclick=()=>{src='';paint();};
    input.onchange=async()=>{
      const file=input.files[0];
      if(!file)return;
      input.value='';
      if (!['image/png','image/jpeg','image/webp'].includes(file.type)) return toast('请选择 JPG、PNG 或 WebP 图片',true);
      busy=true;
      view.disabled=true;
      try {
        const bitmap=await createImageBitmap(file);
        const size=Math.min(bitmap.width,bitmap.height), canvas=document.createElement('canvas');
        canvas.height=canvas.width=Math.min(size,160);
        canvas.getContext('2d').drawImage(bitmap,(bitmap.width-size)/2,(bitmap.height-size)/2,size,size,0,0,canvas.width,canvas.height);
        bitmap.close();
        src=canvas.toDataURL('image/webp',.84);
        paint();
      } catch {toast('无法读取图片，请重新选择',true);}
      finally {busy=false;view.disabled=false;}
    };
    paint();
    return ()=>busy?null:src;
  }
  function accountForm(r,c) {
    const db=O.snapshot(), staff=O.staff(db);
    const team=staff.filter(p=>p._active && !c.data.some(x=>x._staff===p.OA编号 && x._id!==r?._id));
    const linked=staff.find(p=>p._id===r?._person);
    const canLink=!linked && team.length;
    const form='<div class="form double acc-form">'+
      (canLink?'<div class="full">'+O.select('关联员工',team.map(p=>[p.OA编号,p.姓名+' · '+p.OA编号+' · '+p.部门]),'','暂不关联',false)+'</div>':'')+
      fields('!姓名:text:请输入员工姓名 密码:password:请输入密码 !手机:tel:请输入手机号 工作机:tel:请输入手机号',{...r,手机:r?.手机号})+
      '<div class="acc-job" data-job></div><div class="field acc-avatar" data-avatar><span class="label">头像：</span>'+
      '<div><input type="file" accept="image/jpeg,image/png,image/webp" hidden>'+
      button('','acc-upload','data-preview')+'<div class="hstack" data-picture-actions>'+
      button('更换','link','data-replace')+button('移除','link danger','data-erase')+'</div></div></div></div>';
    let photo;
    dialog(r?'修改账号':'新增账号',form,(v,f)=>{
      const staffId=linked?.OA编号 || v.关联员工 || '';
      const person=staffId && O.staff().find(x=>x.OA编号===staffId);
      if(staffId && (!person || accounts().some(x=>x._staff===staffId && x._id!==r?._id)))
        return O.problem('员工关联已变化，请重新核对');
      if(!person && !v.部门) {
        $('.acc-trigger',f).focus();
        return O.problem('请选择部门');
      }
      const src=photo();
      if (src===null) return O.problem('正在读取头像，请稍候');
      const co=person?person._workCo:v.主体, node=person?person._node:v.部门;
      if (!person) {
        const latest=O.snapshot(), n=latest.nodes[node];
        if (!n?.enabled || !latest.corp[co]?.enabled || O.corp(latest,n)!==co)
          return O.problem('部门与主体不匹配，请重新选择');
      }
      const patch={...(!r?{ID:Math.max(1000,...c.data.map(x=>+x.ID||0))+1,状态:'启用',所属角色:'员工'}:{}),
        姓名:person?.姓名 || v.姓名,手机:v.手机,手机号:v.手机,工作机:v.工作机,_staff:staffId,
        _co:co,_node:node,入职日期:person?.入职时间 || v.入职日期,_avatar:src};
      return c.save(r,patch,v.密码?'账号已保存，演示密码不留存':'账号已保存');
    },{modal:true,width:720,init(f,d){
      d.classList.add('acc-editor');
      const el=f.elements, job=$('[data-job]',f);
      el.密码.autocomplete='new-password';
      photo=avatar(f,r?._avatar || '');
      function render(p) {
        el.姓名.readOnly=!!p;
        if(p) {
          job.innerHTML=fields('主体:view',{主体:O.shortName(O.snapshot(),p._workCo)})+
            '<div class="field"><span class="label">部门：</span><div class="control">'+
            '<output title="'+esc(p.组织路径)+'">'+esc(p.部门)+'</output></div></div>'+
            fields('岗位:view 入职日期:view',{岗位:p.岗位,入职日期:p.入职时间});
          return;
        }
        job.innerHTML=O.select('主体',O.corpOptions(db,true),r?._co || '','请选择主体')+
          pickField('部门',true)+fields('!入职日期:date',r||{});
        const corp=el.主体;
        if(r?._co) {
          corp.disabled=true;
          corp.removeAttribute('required');
          corp.insertAdjacentHTML('afterend','<input type="hidden" name="主体" value="'+esc(r._co)+'">');
        }
        const fill=(id='')=>{
          const opts=departments(db,corp.value?[corp.value]:O.corpOptions(db).map(([key])=>key));
          picker($('[data-choice="部门"]',job),'部门',opts,id,{multi:false,placeholder:'请选择部门',
            onChange:([id])=>{corp.value=O.corp(db,db.nodes[id]);}});
        };
        corp.onchange=()=>fill();
        fill(r?._node);
      }
      render(linked);
      if(canLink) el.关联员工.onchange=()=>{
        const p=team.find(x=>x.OA编号===el.关联员工.value);
        el.姓名.value=p?.姓名 || r?.姓名 || '';
        el.手机.value=p?.手机号 || r?.手机号 || '';
        render(p);
      };
    }});
  }

  function permissions(r,c) {
    const body=OA.permissions.panels(['所属角色','页面功能权限','数据权限','表单权限']),assigned=parts(r.所属角色);
    let collect;
    dialog('编辑'+r.姓名+'的权限',body,(v,f)=>{
      const selected=$$('[data-role]:checked',f).map(el=>el.value);
      return c.save(r,{所属角色:selected.join('、'),_access:collect()},'权限已保存');
    },{width:640,init(f,d){
      d.classList.add('acc-permissions');
      $('[role=tabpanel]',f).innerHTML='<div class="acc-roles">'+unique([...roles(),...assigned]).map(name=>
        '<label class="check"><input type="checkbox" data-role value="'+esc(name)+'" '+(assigned.includes(name)?'checked':'')+'>'+esc(name)+'</label>'
      ).join('')+'</div>';
      collect=OA.permissions.mount(f,r,{includeCompany:true});
    }});
  }
  function filters(c,db) {
    const form=$('.filters',page), tools=$('.tools',form);
    $('.conditions',form).append(tools);
    tools.prepend($('[data-act="重置"]',tools));
    $$('svg',tools).forEach(s=>s.remove());
    const role=form.elements.角色.closest('.control'), corp=form.elements.主体.closest('.control');
    const choices=unique([...roles(),...c.data.flatMap(r=>parts(r.所属角色))]);
    role.innerHTML=OA.select('角色',choices,c.q.角色);
    picker(corp,'主体',companies(db),c.q.主体,{onChange:cos=>{
      const org=db.nodes[c.dept], co=O.corp(db,org);
      if(co && !cos.includes(co)) {
        c.dept='';
        $('.acc-nav [aria-pressed=true]',page)?.setAttribute('aria-pressed','false');
      }
    }});
    form.onsubmit=()=>{$('.listing .grid',page).scrollTop=0;};
    const jump=$('[data-jump]',page);
    jump.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();jump.blur();}};
  }
  function sidebar(c,db) {
    const tree=$('.account-page > .tree',page), all=O.nodes(db);
    tree.classList.remove('tree');
    tree.classList.add('acc-nav');
    const opened=c.branches ||= new Set(all.filter(n=>O.path(db,n).length<=2 || n.id==='SOUTH').map(n=>n.id));
    tree.innerHTML='<input type="search" placeholder="搜索部门" aria-label="部门搜索"><div class="acc-orgs"></div>';
    const input=$('input',tree), list=$('.acc-orgs',tree);
    input.value=c.treeQuery || '';
    function render(){
      const q=input.value.trim().toLowerCase(), top=list.scrollTop;
      const visible=q?T.lineage(db,all.filter(n=>[n.name,n.code,n.通讯录 && O.shortName(db,n.通讯录)].some(x=>x?.toLowerCase().includes(q)))):null;
      const rows=T.flatten(all,q?new Set(all.map(n=>n.id)):opened,visible);
      list.innerHTML=rows.map(row=>{
        const n=row.n;
        return '<div class="org-line" style="--depth:'+row.depth+'">'+T.arrow(row,'branch')+
          '<button type="button" data-unit="'+esc(n.id)+'" aria-pressed="'+(c.dept===n.id)+'" title="'+esc(O.label(db,n))+'">'+
          esc(n.name)+tag(db,n.通讯录)+'</button></div>';
      }).join('')||'<div class="acc-empty">未找到部门</div>';
      list.scrollTop=top;
    }
    input.oninput=()=>{c.treeQuery=input.value;render();};
    list.onclick=e=>{
      const b=e.target.closest('button');
      if(!b)return;
      if (b.dataset.branch) {
        if(input.value) {
          c.treeQuery=input.value='';
          O.path(db,db.nodes[b.dataset.branch]).forEach(n=>opened.add(n.id));
        }
        T.flip(opened,b.dataset.branch);
        render();return;
      }
      const id=b.dataset.unit, co=O.corp(db,db.nodes[id]);
      c.dept=c.dept===id?'':id;
      c.q={...OA.values($('.filters',page)),主体:c.dept?co:''};
      c.treeScroll=list.scrollTop;
      c.reset();
      $('.listing .grid',page).scrollTop=0;
    };
    list.onscroll=()=>{c.treeScroll=list.scrollTop;};
    render();
    list.scrollTop=c.treeScroll || 0;
  }
  function superUser(r,c) {
    const text=r._admin?'取消超管':'设置超管';
    OA.confirm(text,'确定'+(r._admin?'取消':'授予')+'「'+r.姓名+'」的超级管理员权限吗？',()=>
      c.save(r,{_admin:!r._admin},r._admin?'已取消超管':'已设置超管'));
  }
  OA.register('账号管理',()=>{
    let db;
    return {
      all:()=>accounts(db=O.snapshot()),tree:true,size:20,
      filter:(r,c)=>!c.dept || O.within(db,db.nodes[r._node],c.dept),
      filters:'关键字:text:关键字搜索 钉钉ID:text:搜索 角色:@+角色 员工状态:在职|离职|待关联 状态:全部|正常|禁用 主体:@+主体',
      alias:{角色:'所属角色',主体:r=>r._co,状态:r=>r.状态==='启用'?'正常':r.状态,
        关键字:r=>[r.姓名,r.ID,r.手机号,r.工作机,r.OA编号,r._path,r.岗位,r.主体].join(' ')},
      search:'查看',cols:'序号 ID 姓名 手机号 主体 所属部门 所属角色 入职日期 钉钉ID 员工状态 状态',
      minWidths:{序号:42,ID:46,姓名:56,手机号:90,主体:76,所属部门:78,所属角色:68,入职日期:84,钉钉ID:80,员工状态:66,状态:52},
      tools:'添加账号',switches:'状态',
      ops:'编辑 权限 更多',
      more:r=>(r._active?OA.action('调动'):'')+
        OA.action(r._admin?'取消超管':'设置超管')+OA.action('删除','link danger'),
      disabled:(r,a)=>r._admin && a==='权限',
      cell(r,k) {
        if (k==='手机号') return esc((r.手机号 || '—').replace(/^(\d{3})\d{4}(\d{4})$/,'$1****$2'));
        if (k==='主体') return tag(db,r._co) || '—';
        if (k==='所属部门') return '<span title="'+esc([r._path,r.岗位].filter(Boolean).join(' · '))+'">'+esc(r[k] || '—')+'</span>';
        if (k==='所属角色') return '<div class="acc-role-cell">'+esc(r[k] || '—')+'</div>';
        if (k==='员工状态') return '<span class="org-tag" data-brand="'+({在职:'B',离职:'D'}[r[k]] || 'A')+'">'+esc(r[k])+'</span>';
      },
      ready(c) {
        $('.split',page).classList.add('account-page');
        filters(c,db); sidebar(c,db);
        OA.transfers.watch($('.listing',page),c.render);
      },
      actions:{
        添加账号:accountForm,编辑:accountForm,权限:permissions,设置超管:superUser,取消超管:superUser,
        调动:(r,c)=>OA.transferUI.start(r._person,c.render),
        删除:(r,c)=>OA.confirm('删除账号','确定删除「'+r.姓名+'」的账号吗？员工档案和任职记录将保留。',()=>c.save(r,null,'账号已删除'),'删除'),
        切换:(r,c)=>{
          const action=r.状态==='启用'?'禁用':'启用';
          if(r._person&&!r._active&&action==='启用') return O.problem('请先办理入职，再启用 OA 账号');
          const effect=!r._person?'':action==='禁用'?'该员工将同时失去微动访问权限，微动账号保留。':'已启用的微动账号将恢复访问。';
          OA.confirm(action+'账号','确定'+action+'「'+r.姓名+'」的 OA 账号吗？'+effect,()=>c.save(r,{状态:action,_left:false},'账号已'+action),action);
        },
        重置:(_,c)=>{
          c.treeQuery=c.dept='';c.treeScroll=0;c.q={};c.branches=null;
          $('.listing .grid',page).scrollTop=0;c.reset();
        },
      },
    };
  });
})();
