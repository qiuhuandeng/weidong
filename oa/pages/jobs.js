'use strict';
(() => {
  const { $, $$, esc, fields, button, dialog, table, toast, date, org:O, orgTree:tree, positions:J }=OA;
  const amount=value=>Number(value).toLocaleString('zh-CN',{maximumFractionDigits:2});
  function job(r,c) {
    dialog(r?'编辑岗位':'新增岗位','<div class="form">'+fields('!岗位名称 !状态:~启用|禁用',r || {})+'</div>',(v)=>{
      if (J.all().some(x=>x._id!==r?._id && x.岗位名称===v.岗位名称)) return O.problem('已有同名岗位，请直接维护该岗位的薪资标准');
      if (!J.save(r,{岗位名称:v.岗位名称,状态:v.状态})) return false;
      c.reset();toast('岗位已保存');
    },{ok:'保存'});
  }
  const {scopeName,chooseScope}=OA.policy;
  function editStandard(job,plan,save) {
    const db=O.snapshot(), columns=['级别',...J.parts,'合计','绩效','操作'];
    let ids=plan?.nodes.slice() || [];
    const rates=plan?.salaries.length?plan.salaries:[{级别:''}];
    function cell(r,k) {
      if (k==='级别') return '<input type="text" data-grade maxlength="24" aria-label="级别" placeholder="不分级" value="'+esc(r.级别 || '')+'">';
      if (k==='合计') return '<strong data-total>'+amount(J.total(r))+'</strong>';
      if (k==='操作') return button('移除','link danger','data-remove');
      return '<input type="number" step="0.01" min="0" required data-part="'+k+'" aria-label="'+esc([r.级别,k].filter(Boolean).join(' '))+'" value="'+esc(r[k]??0)+'">';
    }
    dialog(plan?'编辑标准':'新增标准','<div class="form double"><div class="field"><span class="label required">适用组织：</span>'+
      '<div class="control"><button type="button" class="org-trigger" data-scope><span></span>'+OA.icon('down')+'</button></div></div>'+
      fields('包含下级:check:包含下级部门 !生效日期:date 失效日期:date',{包含下级:plan?.children===false?'否':'是',生效日期:plan?.from || date(),失效日期:plan?.to})+'</div><div class="toolbar job-heading"><h3>'+esc(job.岗位名称)+
      ' · 薪资构成</h3><span class="muted">级别留空表示不分级，月薪合计不含绩效（元）</span></div><div class="job-rates">'+
      table(columns,rates,cell)+'</div>'+button('添加级别','link','data-add-grade','plus'),
      (v,f)=>{
        if (!ids.length) return O.problem('请选择适用组织');
        if(v.失效日期 && v.失效日期<v.生效日期) return O.problem('失效日期不能早于生效日期');
        const duplicate=job.standards.some(x=>x.id!==plan?.id && x.from===v.生效日期 && x.nodes.some(id=>ids.includes(id)));
        if (duplicate) return O.problem('同一组织在该日已有标准，请编辑原标准或更换生效日期');
        const salaries=$$('.job-rates tbody tr',f).map(tr=>({级别:$('[data-grade]',tr).value.trim(),...readRow(tr)}));
        if (salaries.length>1 && salaries.some(x=>!x.级别)) return O.problem('有多档薪资时，请填写每档的级别');
        if (new Set(salaries.map(x=>x.级别.toUpperCase())).size!==salaries.length) return O.problem('同一套标准内的级别不能重复');
        const item={id:plan?.id || O.id(),from:v.生效日期,to:v.失效日期,children:f.elements.包含下级.checked,nodes:ids,salaries};
        return save(plan?job.standards.map(x=>x.id===plan.id?item:x):[...job.standards,item]);
      },{width:1120,ok:'保存',init(f){
        const control=$('[data-scope]',f);
        function render(){
          $('span',control).textContent=ids.length?ids.map(id=>scopeName(db,id)).join('、'):'请选择适用组织';
          control.title=ids.map(id=>O.label(db,db.nodes[id]) || id).join('、');
        }
        control.onclick=()=>chooseScope(db,ids,next=>{ids=next;render();});
        render();
        const body=$('.job-rates tbody',f);
        function refresh(tr){
          const grade=$('[data-grade]',tr).value.trim();
          for(const el of $$('[data-part]',tr)) el.setAttribute('aria-label',[grade,el.dataset.part].filter(Boolean).join(' '));
          $('[data-total]',tr).textContent=amount(J.total(readRow(tr)));
        }
        body.oninput=e=>refresh(e.target.closest('tr'));
        body.onclick=e=>{
          const remove=e.target.closest('[data-remove]');
          if (!remove) return;
          remove.closest('tr').remove();
        };
        $('[data-add-grade]',f).onclick=()=>{
          const inputs=$$('[data-grade]',body), used=new Set(inputs.map(x=>x.value.trim().toUpperCase()));
          let n=1;
          function next(){
            while(used.has('P'+n)) n++;
            return 'P'+n++;
          }
          for (const input of inputs) if (!input.value.trim()) {
            input.value=next();
            refresh(input.closest('tr'));
          }
          const row={级别:next()}, tr=body.insertRow();
          for(const k of columns) tr.insertCell().innerHTML=cell(row,k);
          $('[data-grade]',tr).select();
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
          root.innerHTML=table('适用组织 级别 月薪合计 有效期 操作',job.standards,(plan,k)=>{
            if (k==='适用组织') return plan.nodes.map(id=>'<span title="'+esc(O.label(db,db.nodes[id]))+'">'+esc(scopeName(db,id))+'</span>').join('、')+(plan.children===false?'<br>仅本级':'');
            if (k==='有效期') return esc(plan.from)+'<br>至 '+esc(plan.to || '长期');
            if (k==='操作') return '<div class="row-actions">'+button('编辑','link','data-edit="'+esc(plan.id)+'"')+
              button('删除','link danger','data-delete="'+esc(plan.id)+'"')+'</div>';
            return plan.salaries.map(x=>{
              const value=k==='级别'?esc(x.级别 || '不分级'):amount(J.total(x));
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
  OA.register('岗位管理',()=>({
    filters:'岗位名称 状态',tools:'新增岗位',all:J.all,
    cols:'岗位名称 薪资标准 更新时间 状态',switches:'状态',ops:'编辑 薪资标准 删除',
    cell:(r,k)=>k==='薪资标准'?OA.action(r.standards.length+' 套','link','薪资标准'):undefined,
    actions:{新增岗位:job,编辑:job,薪资标准:standards,删除:(r,c)=>{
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
  }));
})();
