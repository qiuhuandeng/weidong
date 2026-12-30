'use strict';
(() => {
  const {$,$$,esc,toast,split,people,choices,date,button,action,tabBar,fields,table,info,dialog,edit,confirm,register,dataset,org:O,recruitment:R}=OA;
  const model=R.snapshot,appBy=id=>model().apps.find(x=>x._id===id);
  const id=()=> 'n'+O.id();
  const store=name=>dataset(name,[]);
  const display=x=>esc(x==null||x===''?'—':String(x).replace(/^(\d{4}-\d\d-\d\d)T/,'$1 '));
  const link=(name,key,value,cls='link')=>button(name,cls,'data-rc="'+key+'" data-ref="'+esc(value)+'"');
  const form=(specs,values,wide=false)=>'<div class="form'+(wide?' double':'')+'">'+fields(specs,values)+'</div>';
  const select=(name,rows,v,ph)=>'<select name="'+name+'" aria-label="'+name+'">'+
    (ph?'<option value="">'+ph+'</option>':'')+rows.map(([key,label])=>'<option value="'+esc(key)+'" '+(v===key?'selected':'')+'>'+esc(label)+'</option>').join('')+'</select>';
  const teams=()=>R.teams().filter(x=>x.状态==='启用').map(x=>x.小组名称);
  Object.defineProperty(choices,'招聘团队',{configurable:true,get:teams});
  const needName=n=>n.招聘部门+' / '+n.招聘岗位+' · '+n.招聘人数+'人 · '+(n.完成时间||'未定')+' · 编号 '+(n._id.startsWith('req')?String(Number(n._id.slice(3))+1).padStart(3,'0'):n._id.slice(-5).toUpperCase());
  const stage=x=>'<span class="rc-stage" data-tone="'+(['已入职','已完成','合适'].includes(x)?'green':
    ['已结束','已关闭','已驳回','不合适'].includes(x)?'gray':['待反馈','待录用','待确认'].includes(x)?'orange':'blue')+'">'+esc(x)+'</span>';
  const progress=n=>'<span class="rc-progress"><progress max="100" value="'+parseInt(n.招聘进度)+'"></progress>'+esc(n.招聘进度)+'</span>';
  function refresh(c,message='保存成功'){
    c.render();
    for(const d of $$('dialog[open]'))d.redrawRecruit?.();
    if(message)toast(message);
    return true;
  }
  function persist(c,changes,message){
    if(!O.saveLinked(changes,()=>true))return false;
    return refresh(c,message);
  }
  function profile(a,c){
    if(a._staff)OA.openModule('people',()=>OA.openProfile(a._staff,'个人资料',()=>refresh(c,'')));
  }
  function detail(c,title,tabs,body,first){
    let tab=first||tabs.split(' ')[0];
    dialog(title,'<div class="rc-detail"></div>',null,{width:860,init(f,d){
      const box=$('.rc-detail',f);
      d.redrawRecruit=()=>{
        const b=body(model(),tab);
        box.innerHTML=b.head+tabBar(tabs,tab,'rctab')+'<div class="rc-section">'+b.content+'</div>';
        $('.dfoot',f).innerHTML='<span></span>'+button('关闭','','data-back')+(b.buttons||'');
      };
      f.onclick=e=>{
        const b=e.target.closest('button');if(!b)return;
        if(b.dataset.rctab){tab=b.dataset.rctab;d.redrawRecruit();return;}
        const {rc,ref}=b.dataset;
        if(rc==='app')application(ref,c);
        if(rc==='talent')talent(ref,c);
        if(rc==='need')needDetail(ref,c);
        if(rc==='profile')profile(appBy(ref),c);
        if(rc==='apply')apply(c,{talent:ref});
        if(rc==='editPerson')editTalent(c,model().byPerson.get(ref));
        if(rc==='recruit')apply(c,{need:ref});
        if(rc==='step')step(b.textContent,appBy(ref),c);
      };
      d.redrawRecruit();
    }});
  }
  const summary=(name,sub,status)=>'<div class="rc-head"><div><h3>'+esc(name)+'</h3><div>'+esc(sub)+'</div></div>'+stage(status)+'</div>';
  const appTable=rows=>table('姓名 投递时间 招聘部门 面试岗位 招聘者 招聘阶段 操作',rows,(x,k)=>
    k==='操作'?link('查看','app',x._id):k==='招聘阶段'?stage(x[k]):display(x[k]));
  const extraStats=rows=>[
    ['邀约',rows.filter(x=>x._interviews.length).length],['到面',rows.filter(attended).length],
    ['录用',rows.filter(x=>x.录用日期).length],['入职',rows.filter(x=>x.入职时间).length]];
  const stats=items=>'<div class="rc-stats">'+items.map(([k,v])=>'<div>'+esc(k)+'<b>'+esc(v)+'</b></div>').join('')+'</div>';
  function needDetail(key,c){
    detail(c,'招聘需求详情','应聘人员 需求信息',(s,tab)=>{
      const n=s.byNeed.get(key),rows=s.apps.filter(x=>x._need===key);
      return {head:summary(n.招聘部门+' / '+n.招聘岗位,'招聘 '+n.招聘人数+' 人　·　剩余 '+n.剩余招聘+' 人　·　负责人 '+(n.负责人||'待分配'),n.状态)+stats(extraStats(rows)),
        content:tab==='应聘人员'?appTable(rows):info(n,'招聘部门 招聘岗位 编制人数 在职人数 缺编人数 招聘人数 负责人 招聘组 招聘原因 完成时间 操作人 操作时间 需求说明 驳回原因 组织路径'),
        buttons:n.状态==='招聘中'?link('招聘','recruit',key,'primary'):''};
    });
  }

  // 同一部门可一次提出多个岗位需求，每个岗位单独留存任务和组织路径。
  function request(c,capacity,old){
    const s=model(),initial=old||{用人部门:capacity?.招聘部门,完成时间:date(15),招聘原因:'缺编补招'};
    const db=s.db;
    dialog(old?'调整招聘需求':'新增招聘需求',
      form('!用人部门:@部门树 !完成时间:date !招聘原因:缺编补招|业务扩张|人员替补|其他',{...initial,用人部门:old?.招聘部门||initial.用人部门},true)+
      '<div class="rc-group"><div class="rc-bar"><h3>招聘岗位</h3>'+(old?'':button('添加','link','data-more','plus'))+'</div>'+
      '<div data-lines></div><div class="rc-tip" data-note></div></div>'+form('需求说明:area',initial),
      (v,f)=>{
        const node=O.initialId(v.用人部门,db);
        if(!node)return O.problem('请选择用人部门');
        const rows=$$('[data-role]',f).map(row=>({岗位:$('select',row).value,数量:Number($('input',row).value)})).filter(x=>x.数量!==0);
        if(!rows.length||rows.some(x=>!x.岗位||!Number.isSafeInteger(x.数量)||x.数量<1))return O.problem('请填写岗位和招聘人数');
        const changes=rows.map(x=>{
          const patch={招聘部门:v.用人部门,_node:node,组织路径:O.label(db,db.nodes[node]),招聘岗位:x.岗位,jobId:OA.positions.get(x.岗位)?._id,
            招聘人数:x.数量,完成时间:v.完成时间,招聘原因:v.招聘原因,需求说明:v.需求说明,操作时间:date(),操作人:people[0]};
          if(old&&old.应聘人数)patch.组织路径=old.组织路径||patch.组织路径;
          if(!old||old.状态==='已驳回')Object.assign(patch,R.defaults(db,node),{状态:'待确认',驳回原因:''});
          return ['招聘需求',old?._id||id(),patch];
        });
        return persist(c,changes,old?'需求已更新':'已提交 '+rows.length+' 条招聘需求');
      },{width:860,ok:old?'保存':'提交',init(f){
        const dept=f.elements.用人部门,lines=$('[data-lines]',f),note=$('[data-note]',f);
        const locked=!!old&&old.状态!=='已驳回';
        dept.readOnly=locked;
        const jobs=choices.岗位;
        function draw(items){
          lines.innerHTML='<div class="rc-job rc-label"><span>岗位</span><span>编制</span><span>在职</span><span>缺编</span><span>招聘中</span><span>本次招聘人数</span><span></span></div>'+
            items.map(([name,count])=>'<div class="rc-job" data-role>'+select('岗位',jobs.map(j=>[j,j]),name,'请选择岗位')+
            '<span></span><span></span><span></span><span></span><input type="number" aria-label="本次招聘人数" min="0" step="1" value="'+esc(count??'')+'">'+
            (items.length>1?button('移除','link','data-less'):'')+'</div>').join('');
          if(locked)$('select',lines).disabled=true;
          update();
        }
        function update(reset){
          const node=O.initialId(dept.value,db);
          let over=false;
          for(const row of $$('[data-role]',lines)){
            const name=$('select',row).value,cap=s.caps.find(x=>x.node===node&&x.岗位名称===name);
            const values=cap?[cap.编制人数,cap.在职人数,cap.缺编人数,cap.招聘中人数]:['—','—','—','—'];
            $$('span',row).slice(0,4).forEach((el,i)=>el.textContent=values[i]);
            const free=cap?Math.max(0,cap.缺编人数-cap.招聘中人数+(locked?old.剩余招聘:0)):1;
            const input=$('input',row);
            if(reset===row||input.value==='')input.value=free;
            over||=!!cap&&+input.value>free;
          }
          note.textContent=over?'本次人数超过剩余缺口，仍可提交。':'建议人数按缺编减去已有任务剩余人数计算，填 0 的岗位不提交。';
        }
        function load(){
          const matches=s.caps.filter(x=>x.node===O.initialId(dept.value,db)&&x.状态!=='禁用');
          draw(matches.length?matches.map(x=>[x.岗位名称]):[['']]);
        }
        dept.onchange=load;
        lines.onchange=e=>update(e.target.matches('select')?e.target.closest('[data-role]'):null);
        lines.onclick=e=>{if(e.target.hasAttribute('data-less')){e.target.closest('[data-role]').remove();update();}};
        if(!old)$('[data-more]',f).onclick=()=>draw([...$$('[data-role]',lines).map(x=>[$('select',x).value,$('input',x).value]),['']]);
        draw([[old?.招聘岗位||capacity?.岗位名称,old?.招聘人数]]);
      }});
  }
  register('招聘需求',()=>({
    all:()=>model().needs,filters:'招聘部门:@部门树 招聘岗位:岗位 负责人:@人员 完成时间:range',tools:'新增',
    states:'全部 待确认 待分配 招聘中 已完成 已关闭 已驳回',
    cols:'序号 招聘部门 招聘岗位 招聘人数 已入职 待入职 招聘进度 负责人 完成时间 状态',
    label:k=>({负责人:'招聘负责人',完成时间:'要求完成时间'})[k],minWidths:{招聘进度:136},
    cell:(r,k)=>k==='招聘进度'?progress(r):k==='状态'?stage(r.状态)+(r.状态==='招聘中'&&r.完成时间<date()?'<small class="danger"> 超期</small>':''):undefined,
    ops:r=>'查看 '+({待确认:'确认 驳回',待分配:'分配',招聘中:'招聘 调整 结束',已驳回:'重提',已关闭:'重开'}[r.状态]||''),
    actions:{
      新增:(_,c)=>request(c),查看:(r,c)=>needDetail(r._id,c),招聘:(r,c)=>apply(c,{need:r._id}),
      调整:(r,c)=>request(c,null,r),重提:(r,c)=>request(c,null,r),
      确认:(r,c)=>confirm('确认需求','确认招聘 '+r.招聘部门+' · '+r.招聘岗位+' '+r.招聘人数+' 人吗？',()=>c.save(r,{状态:'待分配'})),
      驳回:(r,c)=>edit('驳回需求','!驳回原因:area',{},v=>c.save(r,{...v,状态:'已驳回'})),
      分配:(r,c)=>edit('分配招聘需求','!负责人:@人员 招聘组:招聘团队 !完成时间:date',{...r,...R.defaults(O.snapshot(),r._node)},v=>c.save(r,{...v,状态:'招聘中'})),
      结束:(r,c)=>confirm('结束招聘','确定提前结束招聘？已有应聘记录将保留。',()=>c.save(r,{状态:'已关闭'})),
      重开:(r,c)=>c.save(r,{状态:'招聘中'})
    }
  }));

  const personal='!姓名 性别:女|男 年龄:number 学历:高中|大专|本科|硕士|其他 工作年限:number 简历:file';
  const personalKeys=split('姓名 手机号 性别 年龄 学历 工作年限 简历');
  function editTalent(c,t){
    const duplicate=phone=>model().talents.some(x=>x.手机号===phone&&x._id!==t?._id);
    // 保留历史人才档案的编辑方式，不要求补录投递信息。
    if(t&&!t._delivery)return edit('编辑人才','!手机号:tel '+personal,t,v=>{
      if(duplicate(v.手机号))return O.problem('人才库中已有此手机号，可直接邀约');
      return persist(c,[['人才库',t._id,{...v,简历:v.简历||t.简历||''}]]);
    },{width:860});
    const db=O.snapshot(),delivery=t?._delivery||{投递时间:date(),招聘者:people[0]};
    const files=t?.简历?t.简历.split('\n'):[];
    let next=false;
    dialog(t?'编辑人才':'新增人才','<div class="form double">'+
      fields('!人才姓名 !手机号:tel',{人才姓名:t?.姓名,手机号:t?.手机号})+
      '<div class="field"><span class="label required">简历附件：</span><div class="control">'+
      '<input type="file" name="简历附件" aria-label="简历附件" multiple hidden data-resume>'+
      button('添加图片/文件','link','data-add-resume','plus')+'<span class="muted" data-file-count></span></div></div>'+
      fields('!性别:女|男',t||{})+
      '<div class="full rc-files" data-files hidden></div>'+
      (t?fields('年龄:number 学历:高中|大专|本科|硕士|其他 工作年限:number',t):'')+
      '<h3 class="full">投递信息</h3>'+fields('!投递时间:date !岗位',delivery)+
      '<div class="field"><span class="label required">用人部门：</span><div class="control" data-dept></div></div>'+
      fields('!招聘者:@人员 !招聘渠道',delivery)+'</div>',(v,f,d)=>{
      if(!files.length)return O.problem('请添加简历附件');
      if(!v.用人部门)return O.problem('请选择用人部门');
      if(duplicate(v.手机号))return O.problem('人才库中已有此手机号，可直接邀约');
      const data={_profile:true,姓名:v.人才姓名,手机号:v.手机号,性别:v.性别,简历:files.join('\n'),
        _delivery:{投递时间:v.投递时间,岗位:v.岗位,_node:v.用人部门,用人部门:R.department(db,v.用人部门),招聘者:v.招聘者,招聘渠道:v.招聘渠道}};
      if(t)Object.assign(data,{年龄:v.年龄,学历:v.学历,工作年限:v.工作年限});
      if(!persist(c,[['人才库',t?._id||id(),data]]))return false;
      if(next){d.close();editTalent(c);}
    },{width:860,ok:'确认',init(f){
      const departments=O.nodes(db).filter(n=>n.enabled).map(n=>({
        id:n.id,parent:n.parent,name:R.department(db,n.id),code:n.code,title:O.label(db,n)
      }));
      OA.choicePicker($('[data-dept]',f),'用人部门',departments,delivery._node,{multi:false,tree:true,placeholder:'请选择部门'});
      const input=$('[data-resume]',f),add=$('[data-add-resume]',f),list=$('[data-files]',f);
      function renderFiles(){
        $('[data-file-count]',f).textContent=files.length+'/5';
        add.disabled=files.length>=5;
        list.hidden=!files.length;
        list.innerHTML=files.map((name,i)=>'<span>'+esc(name)+button('移除','link','data-remove-file="'+i+'"')+'</span>').join('');
      }
      add.onclick=()=>input.click();
      input.onchange=()=>{
        const selected=Array.from(input.files,file=>file.name);
        input.value='';
        if(files.length+selected.length>5)return O.problem('简历附件最多添加 5 个');
        files.push(...selected);
        renderFiles();
      };
      list.onclick=e=>{
        const b=e.target.closest('[data-remove-file]');
        if(b){files.splice(+b.dataset.removeFile,1);renderFiles();}
      };
      renderFiles();
      if(!t){
        $('.dfoot',f).insertAdjacentHTML('beforeend',button('确认并录入下一个','primary','data-next'));
        $('[data-next]',f).onclick=()=>{next=true;f.requestSubmit();next=false;};
      }
    }});
  }
  function apply(c,{talent,need,old}={}){
    const s=model(),p=s.byPerson.get(talent||old?._candidate),current=need||old?._need;
    const vacancies=s.needs.filter(x=>x.状态==='招聘中'||x._id===current);
    const applicant=p||{};
    const work={招聘者:people[0],投递时间:date(),招聘渠道:'BOSS直聘',...old};
    if(p?._delivery&&!p.应聘次数&&!old&&!need){
      const a=p._delivery;
      Object.assign(work,{招聘部门:R.department(s.db,a._node,a.用人部门),面试岗位:a.岗位,投递时间:a.投递时间,招聘者:a.招聘者,
        招聘渠道:a.招聘渠道,招聘组:R.defaults(s.db,a._node).招聘组});
    }
    const head='<div class="field full"><span class="label">关联需求：</span><div class="control">'+
      select('关联需求',vacancies.map(n=>[n._id,needName(n)]),current,'暂不关联，后续可补充')+'</div></div>';
    dialog(old?'编辑应聘':'新增应聘',
      '<div class="form double"><h3 class="full">应聘信息</h3>'+head+
      fields('!招聘部门:@部门树 !面试岗位:岗位 !招聘者:@人员 招聘组:招聘团队 !招聘渠道 !投递时间:date',work)+
      '<h3 class="full">候选人信息</h3>'+fields('!手机号:tel '+personal,applicant)+'<div class="full" data-existing></div>'+
      (old?'':'<h3 class="full">面试安排 <small class="muted">选填</small></h3>'+fields('面试时间:datetime-local 面试官:@+人员 面试方式:到店面试|视频面试|电话面试 面试地点',{面试方式:'到店面试'}))+
      fields('备注:area',work)+'</div>',(v,f)=>{
        const who=p||s.talents.find(x=>x.手机号===v.手机号),personKey=who?._id||id(),n=s.byNeed.get(v.关联需求);
        const data=Object.fromEntries(personalKeys.map(k=>[k,v[k]||'']));
        data.简历||=who?.简历||'';
        if(!who)data._profile=true;
        const node=n?._node||O.initialId(v.招聘部门,s.db);
        const patch={_candidate:personKey,_need:n?._id||'',_node:node,jobId:n?.jobId||OA.positions.get(v.面试岗位)?._id,
          招聘部门:n?.招聘部门||v.招聘部门,面试岗位:n?.招聘岗位||v.面试岗位,招聘组:v.招聘组,招聘者:v.招聘者,
          _recruiter:OA.directory().find(x=>x.name===v.招聘者)?.staff,
          招聘渠道:v.招聘渠道,投递时间:v.投递时间,备注:v.备注,组织路径:n?.组织路径||(node?O.label(s.db,s.db.nodes[node]):v.招聘部门)};
        if(old&&old._need===patch._need&&old._node===node)patch.组织路径=old.组织路径;
        if(!old){
          if(v.面试时间&&!v.面试官)return O.problem('安排面试时请选择面试官');
          patch._stage=v.面试时间?'待面试':'待邀约';
          patch._interviews=v.面试时间?[{id:id(),邀约时间:date(),面试时间:v.面试时间,面试官:v.面试官,面试方式:v.面试方式,面试地点:v.面试地点||v.招聘部门}]:[];
        }
        return persist(c,[['人才库',personKey,data],['应聘记录',old?._id||id(),patch]],old?'应聘信息已更新':'已新增应聘记录');
      },{width:860,ok:'保存',init(f){
        const el=f.elements,box=$('[data-existing]',f);
        function choose(defaults){
          const n=s.byNeed.get(el.关联需求.value);
          if(n){
            el.招聘部门.value=n.招聘部门;el.面试岗位.value=n.招聘岗位;
            if(defaults){el.招聘者.value=n.负责人||people[0];el.招聘组.value=n.招聘组||'';}
          }
          el.招聘部门.readOnly=!!n;
          el.面试岗位.disabled=!!n;
        }
        el.关联需求.onchange=()=>choose(true);choose(!old);
        el.招聘部门.onchange=()=>{
          const d=R.defaults(s.db,O.initialId(el.招聘部门.value,s.db));
          el.招聘组.value=d.招聘组||'';el.招聘者.value=d.负责人||people[0];
        };
        let matched;
        function lookup(){
          const t=p||s.talents.find(x=>x.手机号===el.手机号.value.trim());
          if(t===matched)return;
          matched=t;
          for(const k of personalKeys)if(!['手机号','简历'].includes(k))el[k].value=t?.[k]??'';
          box.innerHTML=t?'<div class="rc-match">已有人才档案　'+esc(t.姓名)+'　历史应聘 '+t.应聘次数+' 次　'+link('人才档案','talent',t._id)+
            s.apps.filter(x=>x._candidate===t._id).slice(0,3).map(x=>'<div>'+[x.投递时间,x.招聘部门,x.面试岗位,x.招聘阶段].map(display).join('　')+'</div>').join('')+'</div>':'';
        }
        if(p)el.手机号.readOnly=true;
        el.手机号.oninput=lookup;lookup();
        box.onclick=e=>{if(matched&&e.target.closest('[data-rc]'))talent(matched._id,c);};
      }});
  }
  const attended=a=>a._interviews.some(x=>x.面试结果&&!['未到面','未面试'].includes(x.面试结果));
  function schedule(a,c,round){
    edit(round?'调整面试':'安排面试','!面试时间:datetime-local !面试官:@+人员 !面试方式:到店面试|视频面试|电话面试 面试地点 面试内容:area',
      {面试时间:date(1)+'T10:00',面试官:people[0],面试方式:'到店面试',面试地点:a.招聘部门,...round},v=>{
        const rows=a._interviews.slice();
        if(round)rows[rows.findIndex(x=>x.id===round.id)]={...round,...v};
        else rows.unshift({...v,id:id(),邀约时间:date()});
        return persist(c,[['应聘记录',a._id,{_interviews:rows,_stage:'待面试'}]],'已更新面试安排');
      });
  }
  function feedback(a,c,round){
    edit('面试反馈','姓名:view 面试岗位:view 面试轮次:view !面试结果:~合适|不合适|待定|未到面 面试评价:area 上传附件:file',
      {姓名:a.姓名,面试岗位:a.面试岗位,面试轮次:round.面试轮次},v=>{
        const rows=a._interviews.map(x=>x.id===round.id?{...x,...v,反馈时间:date(),实际面试日期:x.面试时间>O.now()?date():x.面试时间.slice(0,10)}:x);
        const next={合适:'待录用',不合适:'已结束',待定:'待定',未到面:'待邀约'}[v.面试结果];
        return persist(c,[['应聘记录',a._id,{_interviews:rows,_stage:next,结束原因:next==='已结束'?'面试不合适':''}]],'已提交面试反馈');
      });
  }
  function offer(a,c){
    const today=date();
    let db=O.snapshot(today+'T00:00');
    const content=O.form(fields('姓名:view !预计入职日期:date',{姓名:a.姓名,预计入职日期:today})+
      O.select('钉钉主体',[])+
      '<div class="field"><span class="label required">录用部门：</span><div class="control" data-hire-dept></div></div>'+
      fields('!录用岗位:岗位 录用备注:area',{录用岗位:a.面试岗位}))+
      '<p class="note">提交后进入「入职管理」的待入职名单，由 HR 确认入职。</p>';
    dialog('入职登记',content,v=>{
        const current=appBy(a._id);
        if(current._receipt)return O.problem('已办理录用，请在入职管理查看进度');
        const patch={...v,录用部门:R.department(db,v.录用部门),...R.hireTarget(db,v.录用部门),录用日期:date(),_stage:'待入职'};
        const ticket=R.offer({...current,...patch},id());
        const t=model().byPerson.get(a._candidate);
        if(t._staff&&O.staff().some(p=>p._id===t._staff&&!p._active))ticket._staff=t._staff;
        return persist(c,[['应聘记录',a._id,patch],['入职管理',ticket._id,ticket]],'已录用，可在「入职管理」办理入职');
      },{init(f){
        const {钉钉主体:company,预计入职日期:day}=f.elements;
        function departments(node){
          const nodes=O.nodes(db).filter(n=>n.enabled);
          const allowed=nodes.filter(n=>company.value&&O.corp(db,n)===company.value);
          const ids=new Set(allowed.map(n=>n.id));
          const visible=new Set(allowed.flatMap(n=>O.path(db,n).map(p=>p.id)));
          const items=nodes.filter(n=>visible.has(n.id)).map(n=>({
            id:n.id,parent:n.parent,name:R.department(db,n.id),code:n.code,title:O.label(db,n),selectable:ids.has(n.id)
          }));
          OA.choicePicker($('[data-hire-dept]',f),'录用部门',items,ids.has(node)?node:'',{
            multi:false,tree:true,required:true,placeholder:company.value?'请选择部门':'请先选择钉钉主体'
          });
          f.elements.录用部门.readOnly=!company.value;
        }
        function update(node){
          db=O.snapshot((day.value||today)+'T00:00');
          const co=R.hireTarget(db,node)._hireCo||company.value;
          company.replaceChildren(new Option('请选择钉钉主体',''),
            ...O.corpOptions(db).map(([key,name])=>new Option(name,key,false,key===co)));
          departments(node);
        }
        update(a._node||O.initialId(a.招聘部门,db));
        company.onchange=()=>departments(f.elements.录用部门.value||a._node);
        day.onchange=()=>update(f.elements.录用部门.value);
      }});
  }
  const businessOps=a=>({
    待邀约:'邀约 跟进 结束',待面试:'改约 反馈 跟进 结束',待反馈:'反馈 跟进 结束',
    待定:'复试 跟进 结束',待录用:'入职 跟进 结束',待入职:'进度 跟进',
    已入职:a._staff?'档案':'进度',已结束:'再邀'
  })[a.招聘阶段]||'';
  function step(k,a,c){
    switch(k){
      case '改约':return schedule(a,c,a._interviews[0]);
      case '邀约':case '复试':return schedule(a,c);
      case '反馈':return feedback(a,c,a._interviews[0]);
      case '入职':return offer(a,c);
      case '跟进':return edit('添加跟进','!跟进情况:area 上传附件:file',{},v=>persist(c,[['应聘记录',a._id,{
        _notes:[{...v,时间:O.now().replace('T',' '),跟进人:people[0]},...(a._notes||[])]}]]));
      case '结束':return edit('结束应聘','!结束原因:area',{},v=>persist(c,[['应聘记录',a._id,{...v,_stage:'已结束'}]]));
      case '编辑':return apply(c,{old:a});
      case '再邀':return apply(c,{talent:a._candidate});
      case '档案':return profile(a,c);
      case '进度':return application(a._id,c,'录用结果');
    }
  }
  const roundsTable=rows=>table('面试时间 面试轮次 面试官 面试方式 面试地点 面试结果 面试评价 上传附件',rows,(x,k)=>display(x[k]));
  const notesTable=rows=>table('时间 跟进人 跟进情况 上传附件',rows);
  function application(key,c,first){
    detail(c,'应聘详情','应聘信息 面试记录 跟进记录 录用结果',(s,tab)=>{
      const a=s.apps.find(x=>x._id===key),n=s.byNeed.get(a._need);
      const content={
        应聘信息:()=>'<div class="rc-bar">'+link('人才档案','talent',a._candidate)+(n?link('招聘需求','need',n._id):'<span class="muted">未关联招聘需求</span>')+'</div>'+
          info(a,'姓名 手机号 招聘部门 面试岗位 招聘者 招聘组 招聘渠道 投递时间 简历 最近跟进 备注 结束原因'),
        面试记录:()=>roundsTable(a._interviews),跟进记录:()=>notesTable(a._notes||[]),
        录用结果:()=>info({...a,...a._receipt,钉钉主体:a.钉钉主体||
          (a.招聘阶段==='待入职'?R.plannedTarget(a.录用部门,a.预计入职日期).钉钉主体:'')},
          '录用部门 钉钉主体 录用岗位 录用日期 预计入职日期 入职登记表 四要素验证 实人认证 入职时间 员工状态 转正时间 离职时间 结束原因')
      }[tab]();
      const ops=split(businessOps(a)).filter(k=>k!=='进度');
      if(!['待入职','已入职','已结束'].includes(a.招聘阶段))ops.push('编辑');
      return {head:summary(a.姓名,a.招聘部门+' / '+a.面试岗位+'　·　'+a.手机号,a.招聘阶段),
        content,buttons:ops.reverse().map((x,i)=>link(x,'step',key,i===ops.length-1?'primary':'')).join('')};
    },first);
  }
  function talent(key,c){
    detail(c,'人才详情','基本信息 应聘经历 入职经历 跟进记录',(s,tab)=>{
      const p=s.byPerson.get(key),apps=s.apps.filter(a=>a._candidate===key);
      const content={
        基本信息:()=>info(p,'姓名 手机号 性别 年龄 学历 工作年限 简历 应聘次数 入职次数')+
          (p._delivery?'<h3>投递信息</h3>'+info(p._delivery,'投递时间 岗位 用人部门 招聘者 招聘渠道'):''),
        应聘经历:()=>appTable(apps),
        入职经历:()=>table('录用部门 录用岗位 录用日期 入职时间 员工状态 离职时间 操作',apps.filter(a=>a.录用日期||a.入职时间).map(a=>({
          ...a,录用部门:a.录用部门||a.招聘部门,录用岗位:a.录用岗位||a.面试岗位,员工状态:a.员工状态||a.招聘阶段})),(a,k)=>k==='操作'?link('查看','app',a._id):display(a[k])),
        跟进记录:()=>notesTable(apps.flatMap(a=>a._notes||[]).sort((a,b)=>b.时间.localeCompare(a.时间)))
      }[tab]();
      return {head:summary(p.姓名,p.手机号+'　·　应聘 '+p.应聘次数+' 次',p.人才状态),content,
        buttons:link('编辑','editPerson',key,'')+link('邀约','apply',key,'primary')};
    });
  }
  register('人才库',()=>({
    all:()=>model().talents,
    filters:'关键词:text:姓名或手机号 最近应聘岗位:岗位 最近应聘时间:range 学历:高中|大专|本科|硕士|其他 工作年限:number 人才状态:招聘中|已入职|曾入职|储备人才:全部',
    tools:'新增',cols:'序号 姓名 手机号 性别 年龄 学历 工作年限 最近应聘岗位 应聘次数 入职次数 最近应聘时间 人才状态',
    cell:(x,k)=>k==='姓名'?action(x.姓名,'link','查看'):undefined,ops:'查看 邀约',
    actions:{新增:(_,c)=>editTalent(c),查看:(x,c)=>talent(x._id,c),邀约:(x,c)=>apply(c,{talent:x._id})}
  }));
  register('应聘管理',()=>({
    all:()=>model().apps,states:'全部 '+R.stages,stateKey:'招聘阶段',tools:'新增',
    filters:'关键词:text:姓名或手机号 招聘部门:@部门树 面试岗位:岗位 招聘渠道 招聘组:招聘团队 招聘者:@人员 面试时间:range 投递时间:range 员工状态:试用|在职|转正|已离职',
    cols:'序号 姓名 手机号 招聘部门 面试岗位 招聘渠道 招聘者 面试时间 招聘阶段 最近跟进',
    label:k=>({招聘部门:'应聘部门',面试岗位:'应聘岗位',招聘者:'招聘人员'})[k],
    cell:(x,k)=>k==='姓名'?action(x.姓名,'link','查看'):k==='招聘阶段'?stage(x[k]):k==='最近跟进'&&x[k]?'<span class="rc-note" title="'+esc(x[k])+'">'+esc(x[k])+'</span>':undefined,
    ops:a=>'查看 '+businessOps(a),
    actions:{新增:(_,c)=>apply(c),查看:(a,c)=>application(a._id,c),
      ...Object.fromEntries(split('邀约 改约 反馈 跟进 结束 复试 入职 进度 档案 再邀').map(k=>[k,(a,c)=>step(k,a,c)]))}
  }));

  register('面试日程',()=>({
    filters:'面试时间:range 关键词:text:候选人或手机号 招聘部门:@部门树 面试状态:待面试|待反馈|已完成|已取消 面试范围:我负责的|我面试的:全部',
    defaults:{面试范围:'我负责的'},
    alias:{面试范围:x=>[
      x.招聘者===people[0]&&'我负责的',
      x.面试官?.split('、').includes(people[0])&&'我面试的'
    ].filter(Boolean).join('、')},
    all:()=>model().apps.flatMap(a=>a._interviews.map(round=>({...a,...round,_id:a._id+'-'+round.id,_app:a._id,
      面试状态:a.招聘阶段==='已结束'&&!round.面试结果?'已取消':round.面试状态}))).sort((a,b)=>a.面试时间.localeCompare(b.面试时间)),
    cols:'序号 面试时间 姓名 手机号 招聘部门 面试岗位 面试轮次 面试官 面试方式 面试地点 面试状态',
    label:k=>({姓名:'候选人',面试岗位:'应聘岗位'})[k],cell:(x,k)=>k==='面试状态'?stage(x[k]):undefined,
    ops:x=>['已完成','已取消'].includes(x.面试状态)?'查看':'查看 改约 反馈',
    actions:{查看:(x,c)=>application(x._app,c,'面试记录'),改约:(x,c)=>schedule(appBy(x._app),c,x._interviews.find(y=>y.id===x.id)),
      反馈:(x,c)=>feedback(appBy(x._app),c,x._interviews.find(y=>y.id===x.id))}
  }));

  // 报表以事件实际发生日筛选。相同候选人在同一分组内多轮面试只贡献一个到面人数。
  const dimensions={按招聘人员:'招聘者',按招聘小组:'招聘组',按部门:'招聘部门',按岗位:'面试岗位',按渠道:'招聘渠道'};
  const titles={招聘者:'招聘人员',招聘组:'招聘小组',面试岗位:'应聘岗位'};
  const rate=(a,b)=>b?(100*a/b).toFixed(1)+'%':'—';
  function report(rows,c){
    const dim=dimensions[c.tab],groups=new Map(),q=c.q;
    const inside=t=>t&&(!q.统计时间||t>=q.统计时间)&&(!q.统计时间止||t.slice(0,10)<=q.统计时间止);
    for(const a of rows){
      const key=a[dim]||'未分配';
      if(!groups.has(key))groups.set(key,[]);
      groups.get(key).push(a);
    }
    const out=[];
    for(const [label,apps] of groups){
      const buckets={
        应聘人次:apps.filter(a=>inside(a.投递时间)),
        邀约人数:apps.filter(a=>a._interviews.some(x=>inside(x.邀约时间))),
        到面人数:apps.filter(a=>a._interviews.some(x=>inside(x.实际面试日期||x.面试时间)&&x.面试结果&&!['未到面','未面试'].includes(x.面试结果))),
        录用人数:apps.filter(a=>inside(a.录用日期)),入职人数:apps.filter(a=>inside(a.入职时间)),
        转正人数:apps.filter(a=>inside(a.转正时间)),离职人数:apps.filter(a=>inside(a.离职时间))
      };
      const x={_id:apps[0]._id,[dim]:label,_buckets:buckets};
      for(const [k,list] of Object.entries(buckets))x[k]=k==='应聘人次'?list.length:new Set(list.map(y=>y._candidate)).size;
      x.到面率=rate(x.到面人数,x.邀约人数);x.入职率=rate(x.入职人数,x.到面人数);
      if(Object.keys(buckets).some(k=>x[k]))out.push(x);
    }
    return out;
  }
  register('招聘报表',()=>({
    tabs:Object.keys(dimensions),all(){
      // 日期在各个统计项内分别判断，列表预筛只处理部门、渠道等共同条件。
      return model().apps.map(x=>({...x,统计时间:this.q.统计时间||this.q.统计时间止}));
    },
    filters:'统计时间:range 招聘部门:@部门树 面试岗位:岗位 招聘者:@人员 招聘组:招聘团队 招聘渠道 内推:check:包含内推',
    defaults:{内推:'是'},alias:{内推:()=>'是',招聘部门:r=>[r.组织路径,r.招聘部门].join(' ')},
    filter:(r,c)=>c.q.内推||r.招聘渠道!=='内推',summarize:report,
    tools:'导出',hint:'<span class="note">按各环节发生日期统计，人数在组内去重。到面率按到面 / 邀约，入职率按入职 / 到面。</span>',
    cols:c=>'序号 '+dimensions[c.tab]+' 应聘人次 邀约人数 到面人数 到面率 录用人数 入职人数 入职率 转正人数 离职人数',label:k=>titles[k],
    cell:(x,k)=>x._buckets[k]&&x[k]?button(String(x[k]),'link','data-act="明细" data-count="'+k+'"'):undefined,
    actions:{明细:(r,c,b)=>{
      const group=c.filtered.find(x=>x._id===r._id),key=b.dataset.count,rows=group._buckets[key];
      dialog(group[dimensions[c.tab]]+' · '+key,stats([[key,group[key]],['相关应聘记录',rows.length]])+
        table('姓名 招聘部门 面试岗位 招聘者 招聘阶段 入职时间 员工状态 操作',rows,(x,k)=>k==='操作'?link('查看','app',x._id):display(x[k])),
        null,{width:860,init:f=>f.onclick=e=>{const key=e.target.closest('[data-ref]')?.dataset.ref;if(key)application(key,c);}});
    }}
  }));

  function editConfig(r,c){
    const db=O.snapshot();
    let nodes=r?._nodes || [];
    dialog(r?'编辑招聘分工':'新增招聘分工',O.form(
      '<div class="field"><span class="label required">负责部门：</span><div class="control">'+
      '<button type="button" class="org-trigger" aria-label="负责部门" data-departments><span></span>'+OA.icon('down')+'</button></div></div>'+
      fields('包含下级:check:是 !负责人:@人员 !招聘小组:@+招聘团队 !状态:~启用|禁用',r||{包含下级:'是',状态:'启用'})),
      v=>{
        if(!nodes.length)return O.problem('请选择负责部门');
        const assigned=new Set(c.all().filter(x=>x._id!==r?._id).flatMap(x=>x._nodes));
        const conflicts=nodes.filter(id=>assigned.has(id));
        if(conflicts.length)return O.problem(conflicts.map(id=>R.department(db,id,id)).join('、')+'已有分工，请编辑原分工');
        return c.save(r,{...v,_nodes:nodes,_node:nodes[0],包含下级:v.包含下级||'否',
          大区名称:nodes.map(id=>db.nodes[id]?.name || id).join('、'),创建时间:r?.创建时间||date()});
      },{ok:'保存',init(f){
        const trigger=$('[data-departments]',f);
        function render(){
          const names=nodes.map(id=>R.department(db,id,id));
          trigger.title=names.join('、');
          $('span',trigger).textContent=names.length?trigger.title:'请选择部门';
          trigger.classList.toggle('muted',!names.length);
        }
        trigger.onclick=()=>OA.policy.chooseDepartments(db,nodes,ids=>{nodes=ids;render();});
        render();
      }});
  }
  function editTeam(r,c){
    edit(r?'编辑招聘小组':'新增招聘小组','!小组名称 !组长:@人员 !成员:@+人员 状态:~启用|禁用',r||{状态:'启用'},v=>{
      if(R.teams().some(x=>x.小组名称===v.小组名称&&x._id!==r?._id))return O.problem('已有同名小组');
      const changes=[['招聘小组',r?._id||id(),v]];
      if(r&&v.小组名称!==r.小组名称){
        for(const rule of R.configs(O.snapshot())){
          const names=(rule.招聘小组||'').split('、');
          if(names.includes(r.小组名称))changes.push(['部门设置',rule._id,{招聘小组:names.map(n=>n===r.小组名称?v.小组名称:n).join('、')}]);
        }
      }
      return persist(c,changes);
    });
  }
  const assignmentLists={
    部门分工:()=>({store:'部门设置',all:()=>R.configs(O.snapshot()),filters:'负责部门:@+部门 负责人:@人员 状态',
      tools:'新增',cols:'序号 负责部门 包含下级 负责人 招聘小组 状态',ops:'编辑 删除',
      actions:{新增:editConfig,编辑:editConfig,删除:(r,c)=>confirm('删除招聘分工','删除后下级部门将沿用上级配置，已有招聘任务保留。',()=>c.save(r,null))}}),
    招聘小组:()=>({store:'招聘小组',all:R.teams,filters:'小组名称 组长:@人员 状态',tools:'新增',
      cols:'序号 小组名称 组长 成员 状态',ops:'编辑',actions:{新增:editTeam,编辑:editTeam}})
  };
  function showAssignments(type='部门分工'){
    const cfg=assignmentLists[type]();
    return OA.list('招聘分工',{
      ...cfg,filters:'管理类型:部门分工|招聘小组 '+cfg.filters,
      defaults:{管理类型:type},alias:{管理类型:()=>type},
      ready(){
        const picker=$('.filters [name="管理类型"]',OA.page);
        picker.querySelector('option[value=""]')?.remove();
        picker.onchange=()=>showAssignments(picker.value);
      }
    });
  }
  OA.handlers.招聘分工=()=>showAssignments();
  function capacityStatus(r) {
    return r.编制状态 === '禁用' ? '禁用' : '启用';
  }
  const capacityInfo = (r) => ({ ...r, 当前编制: r.编制人数, 所属部门: r.招聘部门, 编制状态: capacityStatus(r) });
  function adjustCapacity(r, c) {
    const line = (n) =>
      '<label class="check"><input type="radio" name="调整方式" value="' +
      n +
      '" ' +
      (n === '增加' ? 'checked' : '') +
      '>' +
      n +
      '</label>' +
      '<input type="number" required name="' +
      n +
      '" aria-label="' +
      n +
      '人数" min="1" step="1" ' +
      (n === '减少' ? 'disabled max="' + Number(r.编制人数) + '"' : '') +
      '> 人';
    dialog(
      '调整编制',
      '<div class="form">' +
        fields('所属部门:view 岗位名称:view 当前编制:view 在职人数:view', capacityInfo(r)) +
        '<div class="field"><span class="label required">编制调整：</span><div class="control capacity">' +
        line('增加') +
        line('减少') +
        '</div></div>' +
        fields('!编制调整说明:area') +
        '<small class="muted" data-count></small></div>',
      (v) => {
        const delta = Number(v[v.调整方式]),
          total = Number(r.编制人数) + (v.调整方式 === '增加' ? delta : -delta);
        if (!Number.isSafeInteger(total) || total < 0 || !Number.isInteger(delta) || delta < 1) {
          toast('请填写有效的调整人数，编制不能小于零', true);
          return false;
        }
        const time = date() + ' ' + new Date().toTimeString().slice(0, 8);
        const log = {
          时间: time,生效日期:date(),操作人:people[0],调整前:r.编制人数,调整后:total,
          说明: v.编制调整说明,
          内容: r.岗位名称 + '编制' + v.调整方式 + delta + '人，调整后编制为' + total + '人',
        };
        return c.save(r, {
          编制人数: total,
          缺编人数: Math.max(0, total - Number(r.在职人数)),
          操作人: people[0],
          操作时间: time,
          _history: [log, ...(r._history || [])],
        });
      },
      {
        init(f) {
          const el = $('textarea', f);
          el.maxLength = 18;
          el.oninput = () => ($('[data-count]', f).textContent = el.value.length + ' / 18');
          el.oninput();
          f.onchange = (e) => {
            if (e.target.name === '调整方式')
              $$('input[type=number]', f).forEach((x) => (x.disabled = x.name !== e.target.value));
          };
        },
      }
    );
  }
  function capacityHistory(r) {
    const history = (r._history || [])
      .map(
        (x) =>
          '<li><b>编制更新</b>　' + esc(x.时间) + (x.操作人?'　'+esc(x.操作人)+'　'+esc(x.调整前)+' → '+esc(x.调整后)+' 人　生效 '+esc(x.生效日期):'') + '<p>' + esc(x.内容) + '</p>编制调整说明：' + esc(x.说明) + '</li>'
      )
      .join('');
    dialog(
      '编制详情',
      '<h3>岗位编制情况</h3>' +
        table('岗位名称 编制人数 在职人数 缺编人数 所属部门 负责人 编制状态 操作时间', [capacityInfo(r)]) +
        '<h3>操作记录</h3><ol class="timeline">' +
        history +
        '<li><b>创建岗位编制</b>　' +
        esc(r.创建时间 || '') +
        '</li></ol>',
      null,
      { width: 860 }
    );
  }
  function addCapacity(_,c) {
    edit('新增编制','!招聘部门:@部门树 !岗位名称:岗位 !编制人数:number 负责人:@人员',
      {编制人数:1},v=>{
        const db=O.snapshot(),node=O.initialId(v.招聘部门,db),job=OA.positions.get(v.岗位名称);
        if(!node || !job) return O.problem('请选择招聘部门和岗位');
        if(!Number.isSafeInteger(+v.编制人数) || +v.编制人数<0) return O.problem('编制人数应为非负整数');
        if(c.all().some(x=>x.node===node && x.岗位名称===job.岗位名称)) return O.problem('该部门已有此岗位编制，可在列表中更新配置');
        c.q.编制状态='';
        return c.save(null,{...v,node,jobId:job._id,编制人数:+v.编制人数,编制状态:'启用',
          创建时间:date(),操作时间:date(),操作人:people[0]});
      },{ok:'保存'});
  }

  register('编制管理',()=>({
    all:()=>model().caps,filters:'招聘部门:@部门树 岗位名称:岗位 负责人:@人员 编制状态:缺编|满编|超编|禁用:全部',
    alias:{编制状态:'状态'},
    tools:'新增 导入 导出',cols:'序号 招聘部门 岗位名称 编制人数 在职人数 缺编人数 招聘中人数 待入职人数 状态',
    ops:r=>r.状态==='禁用'?'查看':r.缺编人数?'查看 调整 招聘':'查看 调整',
    actions:{新增:addCapacity,调整:adjustCapacity,查看:capacityHistory,招聘:(x,c)=>request(c,x),
      导入:(_,c)=>OA.importRows('导入编制',c,{cols:split('招聘部门 岗位名称 编制人数'),optionalCols:['负责人'],commit:rows=>{
        const s=model(),updates=new Map();
        for(const [i,x] of rows.entries()){
          const node=O.initialId(x.招聘部门,s.db),job=OA.positions.get(x.岗位名称),count=Number(x.编制人数);
          if(!node||!job||!x.编制人数||!Number.isSafeInteger(count)||count<0)return O.problem('请核对第 '+(i+1)+' 行的部门、岗位和编制人数');
          const old=s.caps.find(t=>t.node===node&&t.岗位名称===x.岗位名称);
          const log={时间:O.now(),生效日期:date(),操作人:people[0],调整前:old?.编制人数||0,调整后:count,内容:'导入岗位编制',说明:'批量导入'};
          updates.set(node+'|'+job._id,{...x,_id:old?._id||id(),node,jobId:job._id,编制人数:count,创建时间:old?.创建时间||date(),操作时间:date(),_history:[log,...(old?._history||[])]});
        }
        return c.update([...updates.values()],x=>x,'已导入 '+updates.size+' 条编制');
      }})
    }
  }));
  OA.selectCandidate=done=>dialog('待录用人员','<div class="tools"><input type="search" placeholder="姓名或手机号"></div><div data-options></div>',null,{
    width:860,init(f){
      const input=$('input',f),box=$('[data-options]',f);
      function draw(){
        const rows=model().apps.filter(x=>x.招聘阶段==='待录用'&&[x.姓名,x.手机号].join(' ').includes(input.value.trim()));
        box.innerHTML=table('姓名 手机号 招聘部门 面试岗位 招聘者 操作',rows,(x,k)=>k==='操作'?link('录用','offer',x._id):display(x[k]));
      }
      input.oninput=draw;
      box.onclick=e=>{
        const key=e.target.closest('[data-ref]')?.dataset.ref;
        if(key)offer(appBy(key),{render(){done();draw();}});
      };
      draw();
    }
  });
})();
