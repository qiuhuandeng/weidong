'use strict';
(() => {
  const { $, $$, esc, fields, button, dialog, table, toast, date, org:O, orgTree:tree, positions:J }=OA;
  const amount=value=>Number(value).toLocaleString('zh-CN',{maximumFractionDigits:2});
  function job(r,c) {
    const levels=r?.grades || [];
    const gradeRow=value=>'<div class="control"><input name="职级名称" aria-label="职级名称" placeholder="请输入职级名称" value="'+esc(value)+'">'+
      button('移除','link danger','data-remove-level')+'</div>';
    dialog(r?'编辑岗位':'新增岗位','<div class="form">'+
      fields('!岗位名称',r || {})+
      '<div class="field job-levels"><span class="label">岗位职级：</span><div class="control">'+
      '<div data-levels>'+levels.map(gradeRow).join('')+'</div>'+
      button('添加','link','data-add-level','plus')+'</div></div>'+
      fields('!状态:~启用|禁用',r || {})+'</div>'+
      '<p class="note">保存后自动同步至所有已启用的钉钉主体（本地模拟）。</p>',(v,f)=>{
      if (J.all().some(x=>x._id!==r?._id && x.岗位名称===v.岗位名称)) return O.problem('已有同名岗位，请直接维护该岗位的薪资标准');
      const grades=$$('[data-levels] input',f).map(el=>el.value.trim()).filter(Boolean);
      if (new Set(grades.map(x=>x.toUpperCase())).size!==grades.length) return O.problem('职级名称不能重复');
      if (!J.save(r,{岗位名称:v.岗位名称,状态:v.状态,grades})) return false;
      c.reset();toast('岗位已保存，可查看同步记录');
    },{ok:'保存',init(f){
      const group=$('.job-levels',f), list=$('[data-levels]',group);
      $('[data-add-level]',group).onclick=()=>{
        list.insertAdjacentHTML('beforeend',gradeRow(''));
        $('input',list.lastElementChild).focus();
      };
      list.onclick=e=>{
        const remove=e.target.closest('[data-remove-level]');
        if (remove) remove.closest('.control').remove();
      };
    }});
  }
  function syncHistory(r,c) {
    dialog('同步记录','<div class="tools job-heading"><h3></h3>'+button('同步','primary','data-sync')+
      '</div><div data-history></div><p class="note">本地模拟，仅同步岗位、职级和启用状态。点击「同步」可向当前已启用的主体重新下发。</p>',
      null,{width:860,init(f){
        function draw(){
          const job=c.find(r._id);
          $('h3',f).textContent=job.岗位名称;
          const rows=job.syncs.flatMap(batch=>batch.targets.map(t=>({
            同步时间:batch.at.replace('T',' '),操作:batch.action,钉钉主体:t.name,岗位名称:batch.name,
            岗位职级:batch.grades.join('、')||'不分级',状态:batch.status,同步结果:t.result
          })));
          $('[data-history]',f).innerHTML=table('同步时间 操作 钉钉主体 岗位名称 岗位职级 状态 同步结果',rows);
        }
        $('[data-sync]',f).onclick=()=>{
          if(J.save(r,{},true)){c.render();draw();toast('同步记录已更新');}
        };
        draw();
      }});
  }
  const {scopeName,chooseScope}=OA.policy;
  function editStandard(job,plan,save) {
    const db=O.snapshot(), columns=['职级',...J.parts,'合计','绩效'];
    let ids=plan?.nodes.slice() || [];
    // 职级由岗位统一维护，按名称回填，避免增删或调整顺序时串档。
    const levels=job.grades.length?job.grades:[''];
    const saved=[...(plan?.salaries || []),...(plan?.archivedSalaries || [])];
    const rates=levels.map(级别=>saved.find(row=>(row.级别 || '')===级别) || {级别});
    function cell(r,k) {
      if (k==='职级') return esc(r.级别 || '不分级');
      if (k==='合计') return '<strong data-total>'+amount(J.total(r))+'</strong>';
      return '<input type="number" step="0.01" min="0" required data-part="'+k+'" aria-label="'+esc([r.级别,k].filter(Boolean).join(' '))+'" value="'+esc(r[k]??0)+'">';
    }
    dialog(plan?'编辑标准':'新增标准','<div class="form double"><div class="field"><span class="label required">适用组织：</span>'+
      '<div class="control"><button type="button" class="org-trigger" data-scope><span></span>'+OA.icon('down')+'</button></div></div>'+
      fields('包含下级:check:包含下级部门 !生效日期:date 失效日期:date',{包含下级:plan?.children===false?'否':'是',生效日期:plan?.from || date(),失效日期:plan?.to})+'</div><div class="toolbar job-heading"><h3>'+esc(job.岗位名称)+
      ' · 薪资构成</h3><span class="muted">月薪合计不含绩效（元）</span></div><div class="job-rates">'+
      table(columns,rates,cell)+'</div>',
      (v,f)=>{
        if (!ids.length) return O.problem('请选择适用组织');
        if(v.失效日期 && v.失效日期<v.生效日期) return O.problem('失效日期不能早于生效日期');
        const duplicate=job.standards.some(x=>x.id!==plan?.id && x.from===v.生效日期 && x.nodes.some(id=>ids.includes(id)));
        if (duplicate) return O.problem('同一组织在该日已有标准，请编辑原标准或更换生效日期');
        const salaries=$$('.job-rates tbody tr',f).map((tr,i)=>({级别:levels[i],...readRow(tr)}));
        const item={id:plan?.id || O.id(),from:v.生效日期,to:v.失效日期,children:f.elements.包含下级.checked,nodes:ids,salaries};
        const archived=saved.filter(row=>!levels.includes(row.级别 || ''));
        if (archived.length) item.archivedSalaries=archived;
        return save(plan?job.standards.map(x=>x.id===plan.id?item:x):[...job.standards,item]);
      },{width:1120,ok:'保存',init(f){
        const control=$('[data-scope]',f);
        function render(){
          $('span',control).textContent=ids.length?ids.map(id=>scopeName(db,id)).join('、'):'请选择适用组织';
          control.title=ids.map(id=>O.label(db,db.nodes[id]) || id).join('、');
        }
        control.onclick=()=>chooseScope(db,ids,next=>{ids=next;render();});
        render();
        $('.job-rates tbody',f).oninput=e=>{
          const tr=e.target.closest('tr');
          $('[data-total]',tr).textContent=amount(J.total(readRow(tr)));
        };
      }});
    function readRow(tr){return Object.fromEntries($$('[data-part]',tr).map(x=>[x.dataset.part,Number(x.value)]));}
  }
  function standards(r,c) {
    dialog('薪资标准','<div class="tools job-heading"><h3 class="push"></h3>'+
      button('新增','primary','data-add','plus')+'</div><div data-plans></div>'+
      '<p class="note">从任职组织逐级向上匹配，同一组织取生效日期最近的标准。修改标准不影响已确认的个人薪资。</p>',
      null,{width:860,init(f){
        const root=$('[data-plans]',f);
        let job;
        function draw(){
          job=J.all().find(x=>x._id===r._id);
          const db=O.snapshot();
          $('h3',f).textContent=job.岗位名称;
          root.innerHTML=table('适用组织 职级 月薪合计 有效期 操作',job.standards,(plan,k)=>{
            if (k==='适用组织') return plan.nodes.map(id=>'<span title="'+esc(O.label(db,db.nodes[id]))+'">'+esc(scopeName(db,id))+'</span>').join('、')+(plan.children===false?'<br>仅本级':'');
            if (k==='有效期') return esc(plan.from)+'<br>至 '+esc(plan.to || '长期');
            if (k==='操作') return '<div class="row-actions">'+button('编辑','link','data-edit="'+esc(plan.id)+'"')+
              button('删除','link danger','data-delete="'+esc(plan.id)+'"')+'</div>';
            return plan.salaries.map(x=>{
              const value=k==='职级'?esc(x.级别 || '不分级'):amount(J.total(x));
              return '<div class="job-band" title="'+value+'">'+value+'</div>';
            }).join('') || '—';
          });
        }
        function save(list){
          if (!J.save(job,{standards:list})) return false;
          c.render();draw();toast('薪资标准已更新');
        }
        $('[data-add]',f).onclick=()=>editStandard(job,null,save);
        root.onclick=e=>{
          const b=e.target.closest('button');
          if(!b)return;
          if (b.dataset.edit) editStandard(job,job.standards.find(x=>x.id===b.dataset.edit),save);
          if (b.dataset.delete) OA.confirm('删除薪资标准','确认删除这套标准？已确认的个人薪资保持不变。',()=>save(job.standards.filter(x=>x.id!==b.dataset.delete)),'删除');
        };
        draw();
      }});
  }
  OA.register('岗位管理',()=>{
    J.syncDirectory();
    return {
      filters:'岗位名称 状态',tools:'新增',all:J.all,
      cols:'岗位名称 岗位职级 薪资标准 钉钉同步 更新时间 状态',switches:'状态',ops:'编辑 薪资标准 同步记录 删除',
      cell:(r,k)=>{
        if(k==='岗位职级')return esc(r.grades.join('、')||'不分级');
        if(k==='薪资标准')return OA.action(r.standards.length+' 套','link','薪资标准');
        if(k==='钉钉同步'){
          const targets=r.syncs[0]?.targets;
          return !targets?'未同步':!targets.length?'暂无主体':targets.filter(x=>x.result==='模拟成功').length+' / '+targets.length+' 个主体';
        }
      },
      actions:{新增:job,编辑:job,薪资标准:standards,同步记录:syncHistory,删除:(r,c)=>{
        OA.confirm('删除岗位','确认删除「'+r.岗位名称+'」？该岗位及其薪资标准将不再可选，已有编制、员工档案和已确认薪资保留。',()=>{
          if (!J.save(r,{_deleted:true})) return false;
          c.render();
          toast('岗位已删除');
        },'删除');
      },切换:(r,c)=>{
        const 状态=r.状态==='启用'?'禁用':'启用';
        OA.confirm(状态+'岗位','确认'+状态+'「'+r.岗位名称+'」？',()=>{
          if (!J.save(r,{状态})) return false;
          c.render();
        });
      }},
    };
  });
})();
