'use strict';
(() => {
  const {settlement:S,org:O,confirm,toast,dialog,edit,table,info,esc}=OA;
  const {money}=S;
  const net=(b,kind)=>kind==='底薪'?b.pay-(b.deduct||0):b.perf;
  const batchMonth=()=>OA.params.get('month')||S.demoMonth;
  function floating(tabs,switchTab,state){
    const store=OA.dataset('月结浮动',[]);
    const locked=x=>S.load().bills['JS-'+x.薪期.replace('-','')+'-'+x.OA编号]?.closed;
    const activeOn=(p,day)=>OA.records.periods(p).some(x=>x.from.slice(0,10)<=day && (!x.to||x.to>day+'T00:00'));
    const importChanges=(_,c)=>OA.importRows('导入浮动数据',c,{
      cols:OA.split('OA编号 业务日期 项目 金额 原因'),
      before:'<p class="note">业务日期须在当前薪期，补贴填正数，扣减填负数。重复的明细请在列表中编辑。</p>',
      commit:rows=>{
        const key=x=>JSON.stringify([x.OA编号,x.业务日期,x.项目,x.原因]);
        const used=new Set(store.all().map(key)),staff=O.staff();
        for(const x of rows){
          const p=staff.find(p=>p.OA编号===x.OA编号);
          x.薪期=c.q.薪期;
          if(!p||!x.项目.trim()||!x.原因.trim()||!/^\d{4}-\d{2}-\d{2}$/.test(x.业务日期)||
              x.业务日期.slice(0,7)!==x.薪期||isNaN(Date.parse(x.业务日期))||new Date(x.业务日期).toISOString().slice(0,10)!==x.业务日期||
              !activeOn(p,x.业务日期)||!/^[-]?\d+(\.\d{1,2})?$/.test(x.金额)||!+x.金额)
            return O.problem('请核对OA编号、业务日期、项目、金额和原因');
          if(locked(x)||used.has(key(x)))return O.problem(x.OA编号+' 存在重复明细或已封账');
          used.add(key(x));x.姓名=p.姓名;
        }
        return c.update(rows,x=>x,'已导入 '+rows.length+' 条浮动数据');
      }
    });
    function change(row,c){
      const month=c.q.薪期;
      const staff=O.staff();
      const names=staff.map(p=>p.姓名+' · '+p.OA编号);
      OA.choices.浮动员工=names;
      if(row && locked(row))return O.problem('已封账，请使用跨期调整');
      edit(row?'编辑浮动数据':'新增浮动数据','!员工:浮动员工 !业务日期:date !项目 !金额:number !原因:area',
        row?{...row,员工:row.姓名+' · '+row.OA编号}:{业务日期:month+'-01'},v=>{
          const p=staff[names.indexOf(v.员工)];
          if(!p||!+v.金额||!v.原因.trim()||!v.项目.trim())return O.problem('请填写项目、非零金额及原因');
          const data={...v,薪期:v.业务日期.slice(0,7),姓名:p.姓名,OA编号:p.OA编号};
          if(data.薪期!==month)return O.problem('请选择当前薪期内的业务日期');
          if(locked(data)||row&&locked(row))return O.problem('已封账，请使用跨期调整');
          if(!activeOn(p,v.业务日期))return O.problem('当天没有有效任职，请调整业务日期');
          return c.save(row,data);
        },{after:'<p class="note">补贴填正数，扣减填负数。只计入业务日期所在薪期的底薪。</p>',init(f){f.elements.金额.step='0.01';}});
    }
    return OA.list('浮动数据',OA.salaryUI.salaryFilters({tabs,defaultTab:'浮动数据',switchTab,store:'月结浮动',
      filters:'薪期:month 部门:@+部门 钉钉主体:@+主体 关键词:text:姓名或OA编号',defaults:{薪期:state.query?.薪期||state.floating||batchMonth()},
      alias:{关键词:r=>r.姓名+r.OA编号},all(){
        state.floating=this.q.薪期||=batchMonth();
        if(state.query)state.query.薪期=this.q.薪期;
        const records=store.all().filter(r=>r.薪期===state.floating);
        if(!records.length) return [];
        const bills=new Map(S.calculate(state.floating).map(v=>[v.b.number,v.b]));
        const staff=new Map(O.staff().map(p=>[p.OA编号,p]));
        return records.map(r=>{
          const at=r.业务日期+'T12:00', parts=bills.get(r.OA编号)?.parts || [];
          const part=parts.find(x=>x.start<=at && at<x.end) || parts.find(x=>x.start.startsWith(r.业务日期));
          if(part) return {...r,_paths:part.path,钉钉主体:part.corp};
          const p=staff.get(r.OA编号),job=p && O.present(p,O.snapshot(at));
          return {...r,_paths:job?.组织路径,钉钉主体:job?.在岗主体};
        });
      },
      cols:'姓名 OA编号 薪期 业务日期 项目 金额 原因',tools:'新增 导入浮动数据 导出',ops:'编辑 删除',
      actions:{导入浮动数据:importChanges,新增:change,编辑:change,删除:(r,c)=>confirm('删除浮动数据','确定删除本项并重新计算未封账工资吗？',()=>{
        if(S.load().bills['JS-'+r.薪期.replace('-','')+'-'+r.OA编号]?.closed)return O.problem('已封账，请使用跨期调整');
        return c.save(r,null);
      })}}));
  }
  function receipt(view,kind){
    const x=view.saved?.checks?.[kind];
    if(!view.frozen && (view.changed || !view.saved?.snapshot))return;
    return x;
  }
  const isDone=x=>x?.state==='已核对';
  const actions=['确认底薪','确认绩效','撤回计算','停发','允许发放','发送工资条','发送绩效条','员工签名','员工反馈','核对完成','重新发送','撤回核对'];
  function allowed(v,kind,review){
    const bill=v.saved,check=receipt(v,kind),perf=kind==='绩效';
    if(bill?.receipt || bill?.pending?.some(t=>t.kind===kind))return [];
    const paid=(bill?.transfers||[]).filter(t=>t.kind===kind).reduce((sum,t)=>sum+t.amount,0);
    if(paid>0 && paid>=net(v.b,kind))return [];
    if(!review){
      const opts=[];
      if(!check && (!perf||isDone(receipt(v,'底薪'))) && v.stage!=='待处理')opts.push('确认'+kind);
      if(check && !v.frozen)opts.push('撤回计算');
      opts.push(bill?.holds?.[kind]?'允许发放':'停发');
      return opts;
    }
    if(!check)return [];
    if(isDone(check))return !bill?.transfers?.some(t=>t.amount&&(!perf||t.kind===kind)) &&
      !bill?.pending?.some(t=>!perf||t.kind===kind)?['撤回核对']:[];
    const opts=check.state==='未发送'?[perf?'发送绩效条':'发送工资条']:
      check.state==='有反馈'?['重新发送']:['员工签名','员工反馈'];
    return [...opts,'核对完成'];
  }
  function run(row,c,kind,review,action){
    const v=row._view,b=v.b;
    const commit=(text='')=>{
      const db=S.load(),live=S.current(b.month,b.person);
      if(!live || JSON.stringify(live.b)!==JSON.stringify(b) || JSON.stringify(db.bills[b.id])!==JSON.stringify(v.saved) ||
        !allowed(live,kind,review).includes(action))return O.problem('工资或确认状态已变化，请刷新后重试');
      const entry=db.bills[b.id]||={log:[]}, at=O.now().replace('T',' ');
      const checks=entry.checks||={}, holds=entry.holds||={};
      let record=checks[kind];
      // 覆盖和撤回前保留原签名与反馈，记录按结算单、工资类型、版本追溯。
      const archive=key=>{
        if(checks[key])(entry.checkHistory||=[]).unshift({...checks[key],kind:key,at,reason:action});
        delete checks[key];
      };
      const who=action.startsWith('员工')?b.name:OA.people[0];
      if(action==='停发'||action==='允许发放')holds[kind]=action==='停发';
      else if(action==='确认'+kind){
        if(!v.frozen){
          if(v.changed || !entry.snapshot) {archive('底薪');archive('绩效');}
          entry.snapshot=b;
        }
        const versions=entry.versions||={};
        versions[kind]=(versions[kind]||0)+1;
        record=checks[kind]={version:versions[kind],state:'未发送',amount:net(b,kind),confirmed:at,by:who};
      }else if(action==='撤回计算'){
        archive(kind);
        if(kind==='底薪'){archive('绩效');delete entry.snapshot;}
      }else if(action==='撤回核对'){
        archive(kind);
        if(kind==='底薪')archive('绩效');
        const versions=entry.versions||={};
        versions[kind]=record.version+1;
        checks[kind]={version:versions[kind],state:'未发送',amount:record.amount,confirmed:at,by:who};
      }else if(action==='员工签名'||action==='核对完成'){
        record.state='已核对';record.signed=at;record.method=action==='员工签名'?'本人签名':'线下核对';record.signer=text;
      }else if(action==='员工反馈'){
        record.state='有反馈';record.feedback=text;
      }else {
        record.state='待核对';record.sent=at;delete record.feedback;
      }
      entry.log.unshift({时间:at,操作人:who,操作:action,说明:[kind,record&&'V'+record.version,'¥'+money(net(b,kind)),text].filter(Boolean).join(' · ')});
      if(!S.save(db))return false;
      c.reset();toast(action+'成功');return true;
    };
    if(['员工签名','员工反馈','核对完成'].includes(action)){
      const field=action==='员工签名'?'本人姓名':action==='员工反馈'?'反馈内容':'线下核对依据';
      return dialog(action,slip(b,kind)+OA.fields('!'+field+(action==='员工签名'?':text':':area')),v=>{
        if(!v[field] || action==='员工签名' && v[field]!==b.name)return O.problem('请填写'+field);
        return commit(v[field]);
      },{width:860,ok:action});
    }
    const msg={'撤回计算':'本次确认失效，更正后需重新确认并发送。','撤回核对':'本次签名失效，撤回底薪核对时同月绩效需重新确认。','停发':'暂停该类型付款，保留算薪资格。','允许发放':'解除停发，仍需员工核对并封账。'};
    confirm(action,b.name+' · '+b.month+' · '+kind+' ¥'+money(net(b,kind))+'。'+(msg[action]|| (review?'工资条仅在本机演示发送。':'确认后生成员工核对记录。')),()=>commit(),action);
  }
  function slip(b,kind){
    const perf=kind==='绩效';
    const lines=(perf?b.orders.map(x=>[x.kind,x.order,x.amount]):[
      ...b.parts.map(x=>['固定工资',x.store+' · '+x.start.slice(0,10),x.amount]),
      ['考勤津贴',b.minutes+' 分钟',b.allowance],
      ...(b.extras||[]).map(x=>[x.item,x.source,x.amount]),
      ...(b.deductions||[]).map(x=>[x.item,x.source,-x.amount])])
      .concat(b.adjustments.filter(x=>(x.kind==='退款冲回')===perf).map(x=>[x.kind,x.ref,x.amount]));
    return info({姓名:b.name,薪期:b.month,工资类型:kind,实发金额:money(net(b,kind))})+
      table('项目 依据 金额',lines.map(([项目,依据,n])=>({项目,依据,金额:money(n)})));
  }
  function list(tab,tabs,switchTab,perf,review,state){
    const kind=perf?'绩效':'底薪', sheet=perf?'绩效单':'工资单', title=review?(perf?'绩效核对':'工资核对'):sheet;
    const {join,salaryFilters,companyCell}=OA.salaryUI;
    OA.choices.月结核对状态=['待确认',...(perf?['待底薪核对']:[]),'未发送','待核对','有反馈','已核对'];
    function row(v){
      const b=v.b,x=receipt(v,kind);
      // 只取对应工资类型的付款明细，任职主体筛选仍保留整张月结单。
      const lines=perf?[...b.orders,...b.adjustments.filter(x=>x.kind==='退款冲回')]:
        [...b.parts,...b.work.flatMap(x=>x.parts || [x]),...(b.extras || []),...(b.deductions || []),
          ...b.adjustments.filter(x=>x.kind!=='退款冲回')];
      return {_id:b.id,_view:v,姓名:b.name,OA编号:b.number,薪期:b.month,
        成本组织:join((perf?lines:b.costs).map(s=>s.path)),钉钉主体:join(b.parts.map(s=>s.corp)),
        发放公司:join(lines.map(s=>s.payer || b.payer)),
        版本:x?'V'+x.version:'—',应发:money(perf?b.perf:b.pay),个人扣款:money(perf?0:b.deduct||0),实发:money(net(b,kind)),
        结算状态:v.stage,复核提示:v.stage==='待处理'?b.issues.join('，'):v.stage==='待重核'?'依据已变更':v.frozen?'已封账':'—',核对状态:x?.state||(perf&&!isDone(receipt(v,'底薪'))?'待底薪核对':'待确认'),
        发放限制:v.saved?.holds?.[kind]?'停发':'正常',发送时间:x?.sent,确认时间:x?.signed,确认方式:x?.method,反馈内容:x?.feedback,
        发薪资料:b.bank?'已登记':'待补充'};
    }
    const actionsMap=Object.fromEntries(actions.map(k=>[k,(r,c)=>run(r,c,kind,review,k)]));
    const cfg={tabs,defaultTab:tab,switchTab,
      filters:'薪期:month 成本组织:@+部门 钉钉主体:@+主体 '+(review?'':'发放公司:@+付款单位 ')+
        '核对状态:@+月结核对状态 关键词:text:姓名或OA编号',
      defaults:{薪期:state.month||batchMonth(),关键词:OA.params.get('keyword')||''},alias:{关键词:r=>r.姓名+r.OA编号},
      cell(r,k){
        if(k==='钉钉主体')return companyCell(r);
        if(k==='成本组织')return '<span title="'+esc(r.成本组织)+'">'+esc(join(r.成本组织.split('、').map(path=>path.split(' / ').at(-1))) || '—')+'</span>';
      },
      all(){
        state.month=this.q.薪期||=batchMonth();
        return S.calculate(state.month).filter(v=>!perf||v.b.orders.length||v.b.perf).filter(v=>!review||receipt(v,kind)).map(row);
      },
      cols:'姓名 OA编号 薪期 '+(perf&&!review?'成本组织 ':'')+'钉钉主体 '+(review?'':'发放公司 ')+'版本 应发 个人扣款 实发 核对状态 '+(review?'发送时间 确认方式 确认时间 反馈内容':'复核提示 发薪资料 发放限制'),
      tools:(review?'查看'+sheet+' ':'重新计算 ')+'本月 调整示例月 导出',hint:()=>'<span class="note push">'+(review?'仅显示已确认的'+kind+'，签名和反馈在本机演示':perf?'底薪核对完成后确认绩效':'确认后到工资核对发送工资条')+'</span>',
      ops:r=>['详情',...(r._view.saved?.checkHistory?.some(x=>x.kind===kind)?['历史版本']:[]),...allowed(r._view,kind,review),
        ...(!review&&receipt(r._view,kind)?[perf?'绩效核对':'工资核对']:[]),
        ...(review&&r.核对状态==='已核对'&&r._view.frozen?[kind+'发放']:[]),
        ...(review&&r.核对状态==='已核对'&&!r._view.frozen?['确认封账']:[])].join(' '),
      actions:{...actionsMap,['查看'+sheet]:(_,c)=>OA.navigate(sheet,{month:c.q.薪期,keyword:c.q.关键词||''}),...Object.fromEntries(['绩效核对','工资核对','底薪发放','绩效发放'].map(name=>[name,r=>OA.navigate(name,{month:r.薪期,keyword:r.OA编号})])),详情:r=>OA.settlementUI.detail(r.薪期,r._view.b.person,perf?'绩效来源':'结算明细',true),
        历史版本:r=>dialog(r.姓名+' · '+r.薪期+' · '+kind+'核对历史',table('版本 金额 核对状态 确认方式 签名或依据 反馈内容 失效时间',r._view.saved.checkHistory.filter(x=>x.kind===kind).map(x=>({
          版本:'V'+x.version,金额:money(x.amount),核对状态:x.state,确认方式:x.method,签名或依据:x.signer,反馈内容:x.feedback,失效时间:x.at
        }))),null,{width:860}),
        本月:(_,c)=>{c.q={薪期:OA.month()};c.reset();},调整示例月:(_,c)=>{c.q={薪期:S.demoMonth};c.reset();},
        重新计算:(r,c)=>{c.reset();toast('已按最新依据重算，金额变更需重新确认');},
        确认封账:(r,c)=>confirm('确认封账','锁定本月计算结果。封账后更正金额需走跨期调整。',()=>S.update([r._view],'确认封账')&&c.reset())}
    };
    return OA.list(title,salaryFilters(cfg,kind));
  }
  OA.payFlow={list,floating,receipt,isDone,net};
})();
