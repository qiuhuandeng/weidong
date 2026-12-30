'use strict';
(() => {
  const { $, esc, org:O, date, dialog, fields, status, action }=OA;
  const fixed='固定期限劳动合同', open='无固定期限劳动合同';
  const typeOf=c=>c?.合同类型 || (c?.结束日期?fixed:open);
  const days=(end,start)=>Math.round((Date.parse(end)-Date.parse(start))/86400000);
  const nextDay=day=>new Date(Date.parse(day)+86400000).toISOString().slice(0,10);

  // 清单和首页均从当前在职档案计算，同一员工只计一次。
  function rows() {
    const db=O.snapshot(), labels=O.departmentChoices(db);
    const deptName=n=>labels.has(n.name)?n.name:n.name+'（'+n.code+'）';
    return O.staff(db).filter(p=>p._active).map(p=>{
      const {current,last,state,due}=O.contractOverview(p,db.day);
      const c=due?last:current;
      const left=c?.结束日期?days(c.结束日期,db.day):null;
      const renewed=current!==last && !due;
      const path=O.path(db,db.nodes[p._node]).map(deptName);
      return {_id:p._id,姓名:p.姓名,OA编号:p.OA编号,部门:path.at(-1) || p.部门,组织路径:p.组织路径,path,
        现合同起始日:c?.开始日期 || '',现合同到期日:c?.结束日期 || (c?'长期':''),
        合同公司:c?.合同甲方主体 || '',合同类型:c?typeOf(c):'',
        合同状态:due?(left<0?'已过期':'即将到期'):renewed?'已续签':state,
        到期提示:due?(left<0?'已过期 '+(-left)+' 天':left===0?'今天到期':'剩余 '+left+' 天'):'',
        due,hasContract:!!current,order:due?left:Infinity};
    }).sort((a,b)=>a.order-b.order || a.OA编号.localeCompare(b.OA编号));
  }
  function counts(list) {
    const expired=list.filter(x=>x.合同状态==='已过期').length;
    return status('已过期 '+expired+' 人')+'　'+status('即将到期 '+(list.length-expired)+' 人');
  }
  // 同一个标签页跨日或重新回到前台时刷新，避免在其他业务或录入中弹窗。
  let timer, activePage, watchedHash;
  function watch(refresh) {
    clearTimeout(timer);
    watchedHash=location.hash;
    const day=date();
    activePage=()=>{
      if (watchedHash!==location.hash || document.hidden || day===date()) return;
      clearTimeout(timer);
      if ($('dialog[open]')) {
        timer=setTimeout(activePage,60000);
        return;
      }
      refresh();
    };
    const midnight=new Date();
    midnight.setHours(24,0,1,0);
    timer=setTimeout(activePage,midnight-Date.now());
  }
  window.addEventListener('hashchange',()=>{
    if (watchedHash!==location.hash) {clearTimeout(timer);activePage=null;}
  });
  document.addEventListener('visibilitychange',()=>activePage?.());
  function remind() {
    const list=rows().filter(r=>r.due), today=date(), home=$('.welcome > div',OA.page);
    watch(remind);
    if (home) {
      $('[data-contract-link]',home)?.remove();
      if (list.length) home.insertAdjacentHTML('beforeend','<a class="link" data-contract-link href="'+
        OA.routes.合同管理.url+'">合同到期提醒（'+list.length+' 人）</a>');
    }
    if (!list.length || OA.read('contracts.reminded','')===today || $('dialog[open]')) return;
    dialog('合同到期提醒','<h3>有 '+list.length+' 名在职员工的合同需要跟进</h3>'+
      '<p class="note">含已过期及未来两个月内到期的合同，统计至 '+O.contractLimit(today)+'。</p>'+
      '<div class="tools">'+counts(list)+'</div>',()=>OA.navigate('合同管理'),
      {modal:true,width:440,ok:'查看清单',cancel:'稍后处理'});
    OA.write('contracts.reminded',today);
  }

  // 档案和清单共用同一编辑器。续签新增一份合同，更正仅修改指定记录。
  function editor(person,index,done,renew=false) {
    const list=O.contracts(person), old=list[index], today=date();
    const units=[...new Set([...O.unitNames('合同'),old?.合同甲方主体].filter(Boolean))];
    OA.choices.可签约单位=units;
    const start=renew && old.结束日期>=today?nextDay(old.结束日期):today;
    const initial={合同甲方主体:old?.合同甲方主体,合同类型:fixed,合同签署时间:today,开始日期:start};
    const title=renew?'更新合同信息':old?'编辑合同':'添加合同';
    const options=renew?fields('更新方式:~续签合同|修改现合同'):'';
    const context={员工:person.姓名+' · '+person.OA编号,部门:person.部门};
    if (old) context.原合同期限=old.开始日期+' 至 '+(old.结束日期 || '长期');
    dialog(title,OA.info(context)+'<div class="form">'+options+'<div class="form" data-contract-fields></div></div>',
      v=>{
        const replace=old && (!renew || v.更新方式==='修改现合同');
        delete v.更新方式;
        if (v.合同类型===open) v.结束日期='';
        if (v.结束日期 && v.结束日期<v.开始日期) return O.problem('合同结束日期不能早于开始日期');
        if (v.结束日期 && v.结束日期<person.入职时间) return O.problem('合同结束日期不能早于本次入职日期');
        if (!v.合同 && replace) v.合同=old.合同;
        if (!v.合同) return O.problem('请选择合同文件');
        const p=O.staff().find(x=>x._id===person._id);
        if (!p || p.入职时间!==person.入职时间 || JSON.stringify(O.contracts(p))!==JSON.stringify(list))
          return O.problem('档案已更新，请重新打开合同');
        const next=replace?list.map((x,i)=>i===index?{...x,...v}:x):[v,...list];
        next.sort((a,b)=>(b.结束日期 || '9999').localeCompare(a.结束日期 || '9999'));
        const verb=replace?'修改':renew?'续签':'新增';
        const log={操作模块:'劳动合同',操作内容:verb+'劳动合同（'+v.开始日期+' 至 '+(v.结束日期 || '长期')+'）',
          操作时间:O.now().replace('T',' '),操作人:O.auditAction().actor};
        if (!OA.dataset('员工档案',[]).change([p],{_contracts:next,...O.contractSummary({_contracts:next}),
          _log:[log,...(p._log || [])]})) return false;
        done();
        OA.toast('合同信息已更新');
      },{ok:'保存',init(f){
        const form=$('[data-contract-fields]',f), el=f.elements;
        function render() {
          const replace=old && (!renew || el.更新方式.value==='修改现合同');
          const values=replace?{...old,合同类型:typeOf(old)}:initial;
          form.innerHTML=fields('!合同甲方主体:可签约单位 !合同类型:固定期限劳动合同|无固定期限劳动合同 '+
            '!合同签署时间:date !开始日期:date !结束日期:date '+(replace?'':'!')+'合同:file',values)+
            '<div class="muted">'+(replace?'未选择新文件时保留「'+esc(old.合同)+'」。':'')+'原型仅保存文件名。</div>';
          function toggle(){
            const input=el.结束日期, hidden=el.合同类型.value===open;
            input.disabled=hidden;
            input.closest('.field').hidden=hidden;
          }
          el.合同类型.onchange=toggle;
          toggle();
        }
        if (renew) f.onchange=e=>{if(e.target.name==='更新方式') render();};
        render();
      }});
  }
  function update(r,c) {
    const p=O.staff().find(x=>x._id===r._id);
    if (!p?._active) return c.render();
    const {current,last,due}=O.contractOverview(p), list=O.contracts(p);
    const item=due?last:current;
    const index=list.findIndex(x=>x.合同===item?.合同 && x.开始日期===item?.开始日期 && x.结束日期===item?.结束日期);
    editor(p,index,c.render,due);
  }
  OA.register('合同管理',()=>{
    const reminders=c=>c.tab==='到期提醒';
    OA.choices.到期合同状态=['已过期','即将到期'];
    OA.choices.全部合同状态=[...OA.choices.到期合同状态,'已续签','已签署','待生效','未签署','未上传'];
    return {
      tabs:'到期提醒 全部在职员工',all:rows,size:20,
      filters:c=>'关键词:text:姓名或OA编号 部门:@+部门 合同公司:@+合同公司选项 合同状态:@+'+
        (reminders(c)?'到期合同状态':'全部合同状态')+' 到期日期:range',
      alias:{关键词:r=>r.姓名+' '+r.OA编号,部门:r=>r.path.join('、'),到期日期:'现合同到期日'},
      filter:(r,c)=>!reminders(c) || r.due,
      hint:c=>'<div class="hstack push"><h3>合同管理</h3><span class="muted">'+
        (reminders(c)?'已过期及未来两个月内到期':'在职员工')+'（共 '+c.filtered.length+' 人）</span>'+
        (reminders(c)?counts(c.filtered):'')+'</div>',
      tools:'导出',plain:true,
      cols:'姓名 部门 现合同起始日 现合同到期日 合同公司 合同类型 合同状态',
      minWidths:{现合同起始日:112,现合同到期日:112,合同类型:142,合同状态:122},
      cell:(r,k)=>{
        if (k==='姓名') return action(r.姓名,'link','查看档案');
        if (k==='部门') return '<span title="'+esc(r.组织路径)+'">'+esc(r.部门)+'</span>';
        if (k==='合同状态' && r.due) return r.合同状态==='已过期'?status(r.到期提示):
          '<span class="status" style="--tone:#d9952b">'+esc(r.到期提示)+'</span>';
      },
      ops:r=>r.hasContract?'更新合同信息':'添加合同',
      actions:{查看档案:(r,c)=>OA.openProfile(r._id,'合同',c.render),更新合同信息:update,添加合同:update,
        导出:(_,c)=>OA.download('合同管理-'+c.tab+'-'+date(),['OA编号',...c.cols,'到期提示'],c.filtered)},
      ready:c=>{
        OA.choices.合同公司选项=[...new Set([...O.unitNames('合同'),...c.data.map(r=>r.合同公司)].filter(Boolean))];
        const list=$('.listing',OA.page);
        OA.transfers.watch(list,c.render);
        watch(c.render);
      },
    };
  });
  OA.contractUI={editor,remind};
})();
