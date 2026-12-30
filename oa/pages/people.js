'use strict';
(() => {
  const {
    $,
    $$,
    esc,
    read,
    write,
    fields,
    toast,
    split,
    people,
    depts,
    jobs,
    choices,
    date,
    button,
    action,
    values,
    table,
    info,
    dialog,
    edit,
    confirm,
    register,
    seed,
    cycle,
    person,
    dataset,
    status,
  } = OA;
  const org = OA.org,
    R = OA.records;
  const { contracts, contractOverlaps, contractSummary, contractState } = org;
  // 脱敏证件和手机号只能辅助核对，不能据此合并档案。
  const credential = value => {
    const key = String(value || '').replace(/\s/g,'').toUpperCase();
    return key.includes('*') ? '' : key;
  };
  function matches(value, except, field='身份证') {
    const key = credential(value);
    return key ? org.staff().filter(r => r._id !== except && credential(r[field]) === key) : [];
  }
  const staff = () => {
    const day = org.demoDays();
    return seed(org.names.length, (i) => ({
      ...org.baseStaff(i),
      出生日期: day(i + 1, -9500 - i * 63),
      学历: cycle('本科 大专 硕士', i),
      紧急联系人: cycle(people, i + 4),
      联系地址: '广州市天河区',
      钱包状态: cycle(choices.钱包状态, i),
      薪酬方案: cycle(choices.薪酬方案, i),
    }));
  };
  const sections = {
    基本信息: '姓名 性别 出生日期 手机号 身份证 联系地址',
    紧急联系人: '紧急联系人 联系人关系 联系电话',
    学历信息: '毕业院校 时间 所学专业 学历',
    工作经历: '首次参加工作时间 工作单位 工作时间 职务 离职原因 直属上级 直属上级联系方式',
    家庭信息: '婚姻状况 有无子女 家庭成员姓名 家庭关系 工作单位/职务 联系方式',
    银行卡信息: '银行卡号 开户银行 开户支行 银行行号',
    个税信息: '报税主体 底薪免税额度 绩效免税额度',
    个人材料: '身份证正面 身份证反面 学历证明 个人简历 其他材料',
    社保: '社保方案 缴纳公司 参保地区 缴纳规则 基本养老保险（个人） 基本医疗保险费（个人） 失业保险费（个人） 住房公积金（个人） 其他（个人） 公司社保部分 社保起始缴纳月 社保停止缴纳月 社保账号',
  };
  const titles = {
    手机号: '手机',
    紧急联系人: '联系人',
    部门: '所属部门',
    银行卡号: '银行卡',
    社保方案: '参保方案',
    联系人关系: '关系',
    家庭关系: '关系',
  };
  function spec(n) {
    const explicit = {
      姓名: '!姓名',
      手机号: '!手机号:tel',
      部门: '部门:@部门',
      岗位: '!岗位:在岗岗位',
      性别: '性别:女|男',
      状态: '状态:员工状态',
      缴纳规则: '缴纳规则:按方案|自定义',
      社保方案: '社保方案:档案社保方案',缴纳公司:'缴纳公司:档案缴纳公司',报税主体:'报税主体:档案报税主体',
      婚姻状况: '婚姻状况:未婚|已婚|其他',
      有无子女: '有无子女:有|无',
    };
    if (explicit[n]) return explicit[n];
    if (sections.个人材料.split(' ').includes(n)) return n + ':file';
    if (/缴纳月$/.test(n)) return n + ':month';
    if (/^(入职时间|计划转正日期|转正时间|离职时间|出生日期|首次参加工作时间)$/.test(n)) return n + ':date';
    if (/个人）|社保部分|额度/.test(n)) return n + ':number';
    return n;
  }
  // 返聘时仅归档已结束的任职及其业务数据，身份证件与OA编号继续沿用。
  function rejoinPatch(person, next) {
    const snapshot = {};
    for (const k of split(
      '入职时间 计划转正日期 转正时间 离职时间 部门 岗位 岗位级别 钉钉ID _dingHire _home _posts _contracts 劳动合同 合同开始日期 合同结束日期 _salary 社保方案 _insurance _tax ' + sections.个税信息
    ))
      snapshot[k] = person[k];
    return {
      ...next,
      _past: [...(person._past || []), snapshot],
      _posts: [],
      _contracts: [],
      _salary: [],
      _insurance: {},
      _tax: {},
      _units: [],
      _payment: null,
      报税主体: '',
      底薪免税额度: '',
      绩效免税额度: '',
      劳动合同: '',
      合同开始日期: '',
      合同结束日期: '',
      有效合同状态: '未签署',
      社保方案: '',
      离职时间: '',
      计划转正日期: next.计划转正日期 || '',
      转正时间: next.转正时间 || '',
      状态: '试用',
    };
  }
  // 岗位与主体分别取自任职和当日部门映射。上次任职不按今天的组织树反推。
  function priorJob(person) {
    if (!person) return '';
    const prev=R.periods(person)[0];
    return prev ? [org.shortName(org.snapshot(),prev.co),prev.部门,prev.岗位,person.离职时间 && person.离职时间+' 离职'].filter(Boolean).join(' · ') : '';
  }
  choices.岗位级别选项=[];
  function hireContext(f,templates,plannedCompany) {
    const orgField=f.elements.任职组织 || f.elements.部门, day=f.elements.入职日期 || f.elements.入职时间;
    const companyField=f.elements.钉钉主体, tip=$('[data-hire-tip]',f);
    companyField.disabled=true;
    const start=f.elements.生效日期;
    let node, previousDay=day.value;
    const matchSalary=bindSalaryForm(f,templates,()=>node?.id);
    function update() {
      const db=org.snapshot((day.value || date())+'T00:00');
      node=db.nodes[f.elements.任职组织 ? orgField.value : org.initialId(orgField.value,org.snapshot())];
      const co=node?.enabled && org.corp(db,node), company=db.corp[co];
      if(!start.value || start.value===previousDay || start.value<day.value) start.value=day.value;
      start.min=day.value;
      previousDay=day.value;
      matchSalary();
      companyField.value=companyField.title=company?.name || '';
      companyField.placeholder=!orgField.value?'请先选择部门':!node?.enabled?'请核对部门和入职日期':'未绑定钉钉主体';
      tip.textContent=!orgField.value?'':pushIssue(company)||
        '点击「入职」将推送至「'+company.label+'」钉钉待入职名单。HR 确认到岗、员工同意加入后回填钉钉 ID（本地模拟）。';
      if (plannedCompany && company && plannedCompany!==company.name)
        tip.textContent='录用时的钉钉主体为「'+plannedCompany+'」，将按实际入职日期和部门对应的「'+company.name+'」办理。'+tip.textContent;
    }
    orgField.addEventListener('change',update);
    day.addEventListener('change',update);
    update();
  }
  const hireCompany=fields('钉钉主体:text');
  const salaryParts = [...OA.positions.parts,'城市补贴'];
  const cents = v => Math.round(Number(v || 0) * 100);
  const salarySum = v => salaryParts.reduce((s,k) => s + cents(v[k]),0);
  function salaryTemplates(){
    const packs=dataset('基础包',OA.policy.packs()).all().filter(x=>x.状态==='启用');
    const cities=dataset('城市补贴基础包',OA.policy.packs(true)).all().filter(x=>x.状态==='启用');
    choices.薪资模板=packs.map(x=>x.方案名称);
    choices.城市模板=cities.map(x=>x.方案名称);
    return {packs,cities};
  }
  function salaryItem(v,period,at,job,reference){
    if (['薪资合计',...salaryParts].some(k=>{
      const amount=cents(v[k]);
      return !Number.isSafeInteger(amount)||amount<0||amount/100!==Number(v[k]||0);
    })) return org.problem('薪资金额须为非负数，最多保留两位小数');
    if (cents(v.薪资合计)!==salarySum(v)) return org.problem('薪资合计与各分项之和不符，请核对金额');
    return {...v,岗位:job,参考标准:reference,_period:period,_effectiveAt:at,
      类型:v.薪资类型,薪资标准依据:v.薪资类型,'薪资标准(合计)':v.薪资合计,创建时间:date(),操作人:people[0]};
  }
  // 入职定薪和档案调薪共用金额联动。薪资基础包不含城市补贴，月薪合计包含补贴。
  function bindSalaryAmounts(f,{packs,cities},custom){
    const e=f.elements;
    for (const key of ['薪资合计',...salaryParts]){
      e[key].step='0.01';
      e[key].min='0';
    }
    const total=()=>salarySum(Object.fromEntries(salaryParts.map(k=>[k,e[k].value])));
    const recalc=()=>{e.薪资合计.value=(total()/100).toFixed(2);};
    function fill(base){
      for(const k of OA.positions.parts) e[k].value=base[k] || 0;
      recalc();
    }
    e.薪资基础包.onchange=()=>{
      const pack=packs.find(x=>x.方案名称===e.薪资基础包.value);
      if (pack){custom();fill(pack);}
    };
    e.城市补贴基础包.onchange=()=>{
      const city=cities.find(x=>x.方案名称===e.城市补贴基础包.value);
      e.城市补贴.value=city?.补贴金额 || 0;
      recalc();
    };
    for(const k of salaryParts) e[k].oninput=()=>{
      if(k==='城市补贴') e.城市补贴基础包.value='';
      else custom();
      recalc();
    };
    e.薪资合计.oninput=()=>{
      custom();
      const rest=total()-cents(e.基本工资.value);
      e.基本工资.value=(Math.max(0,cents(e.薪资合计.value)-rest)/100).toFixed(2);
    };
    return fill;
  }
  function salaryForm({hiring=false,job,pay={}}){
    const initial={薪资类型:'按岗位',生效日期:date(),操作说明:hiring?'入职定薪':'',...pay};
    return '<section class="hire-pay"><h3 class="hstack">薪资标准 <small class="muted" data-hire-rate aria-live="polite"></small></h3>'+
      '<div class="form double">'+(job===undefined?'':fields('!岗位 岗位职级:岗位级别选项',{岗位:job}))+
      fields('!薪资类型:按岗位|自定义'+(hiring?'|暂不定薪':'')+' !生效日期:date 薪资基础包:薪资模板:选择基础包 !薪资合计:number',initial)+
      '<div class="full">'+table(OA.positions.parts,[{}],(_,k)=>
        '<input type="number" name="'+k+'" aria-label="'+k+'" value="'+esc(initial[k])+'" placeholder="0">')+'</div>'+
      '<div class="field"><span class="label required">城市补贴：</span><div class="control hire-city">'+
      '<select name="城市补贴基础包" aria-label="城市补贴基础包">'+OA.opts(choices.城市模板,initial.城市补贴基础包,'自定义')+'</select>'+
      '<input type="number" name="城市补贴" aria-label="城市补贴" value="'+esc(initial.城市补贴||0)+'" required></div></div>'+
      fields('!操作说明',initial)+'</div></section>'+(hiring?'<p class="note" data-hire-tip></p>':'');
  }
  function bindSalaryForm(f,templates,nodeAt){
    const e=f.elements, type=e.薪资类型, start=e.生效日期, hint=$('[data-hire-rate]',f);
    const job=e.岗位, grade=e.岗位职级;
    const options=Array.from(type.options);
    const byJobOption=options.find(o=>o.value==='按岗位');
    const canDefer=options.some(o=>o.value==='暂不定薪');
    const parts=canDefer?$$('.hire-pay .form > *',f).filter(part=>!part.contains(type)&&!part.contains(job)&&!part.contains(grade)):[];
    let automatic=type.value==='按岗位';
    const fill=bindSalaryAmounts(f,templates,()=>{
      automatic=false;
      if (type.value==='自定义') return;
      type.value='自定义';
      render();
    });
    function render(original){
      if (grade.dataset.job!==job.value) {
        const levels=OA.positions.get(job.value)?.grades || [];
        grade.replaceChildren(new Option(!job.value?'请先选择岗位':levels.length?'请选择职级':'不分级',''),
          ...levels.map(x=>new Option(x,x)));
        const saved=original?.岗位级别;
        if (saved && !levels.includes(saved)) grade.add(new Option(saved,saved));
        grade.value=saved || (levels.length===1?levels[0]:'');
        grade.disabled=grade.options.length===1;
        grade.required=!grade.disabled;
        grade.closest('.field').querySelector('.label').classList.toggle('required',grade.required);
        grade.dataset.job=job.value;
      }
      const day=start.value||start.min||date(), node=nodeAt(day);
      const ready=(node || !canDefer) && job.value && (!grade.required || grade.value);
      const rate=ready && OA.positions.resolve(job.value,grade.value,node,day);
      const missing=!!ready&&!rate;
      byJobOption.disabled=missing && !original;
      if (automatic && !original) type.value=missing?(canDefer?'暂不定薪':'自定义'):'按岗位';
      const skip=type.value==='暂不定薪', byJob=type.value==='按岗位';
      for(const part of parts){
        part.hidden=skip;
        for(const input of $$('select,input',part)) input.disabled=skip;
      }
      for(const k of ['薪资合计',...OA.positions.parts]) e[k].readOnly=byJob;
      // 打开已保存的标准时保留当时的金额和依据，用户改选后才重新匹配。
      if (original) {
        hint.dataset.reference=original.参考标准 || '';
        hint.textContent=original.参考标准?'岗位参考　'+original.参考标准:'';
        return;
      }
      hint.textContent=!ready?'选择岗位和职级后匹配标准':!rate?(skip?'未匹配岗位标准，可选择自定义定薪':'未匹配岗位标准，请填写薪资或选择基础包'):
        skip?'可稍后在员工档案中定薪':'岗位参考　'+OA.positions.describe(rate);
      hint.dataset.reference=rate?OA.positions.describe(rate)+'（'+rate.from+' 起）':'';
      if (byJob || (automatic && missing && !canDefer)){
        e.薪资基础包.value='';
        if (rate) fill(rate.salary);
        else for(const k of ['薪资合计',...OA.positions.parts]) e[k].value='';
      }
    }
    type.onchange=()=>{automatic=type.value==='按岗位';render();};
    job.onchange=grade.onchange=start.onchange=()=>render();
    return render;
  }
  // 从入职表单取出薪酬字段，仅写入本次任职的个人薪资，不传给招聘和钉钉。
  function hireSalary(v,f){
    const pay={};
    for(const field of $$('.hire-pay [name]:not([name="岗位"],[name="岗位职级"])',f)){
      pay[field.name]=v[field.name]??'';
      delete v[field.name];
    }
    if(pay.薪资类型==='暂不定薪') return null;
    if(pay.生效日期<v.入职时间) return org.problem('薪资生效日期不能早于入职时间');
    const ref=$('[data-hire-rate]',f).dataset.reference;
    if(pay.薪资类型==='按岗位'&&!ref) return org.problem('暂无岗位标准，请选择自定义或暂不定薪');
    return {...pay,岗位级别:v.岗位职级||'',参考标准:ref};
  }
  function setHireSalary(patch,person,pay){
    if (!pay) return true;
    const period=R.periodId(person||patch,patch.入职时间+'T00:00');
    const item=salaryItem(pay,period,pay.生效日期+'T00:00',patch.岗位,pay.参考标准);
    if (!item) return false;
    patch._salary=[item];
    return true;
  }
  function pushIssue(company){
    if (!company?.enabled || !company.corpId) return '待推送，请检查部门绑定的钉钉主体。';
    if (!org.migrationRules(company).preentry) return '待推送，请补充智能人事待入职授权。';
    return '';
  }
  // 待入职回执只标识本次推送，员工同意加入前没有企业用户 ID。
  function hirePush(db,node,v){
    const co=org.corp(db,node), company=db.corp[co], error=pushIssue(company);
    return {钉钉ID:'',岗位级别:v.岗位职级 || '',_dingHire:{
      id:org.id(),co,corpId:company?.corpId,钉钉主体:company?.name,部门:node.name,
      岗位:v.岗位,岗位职级:v.岗位职级||'不分级',入职时间:v.入职时间,
      error,sent:error?'':org.now()
    }};
  }
  function rejoin(person, save) {
    const db = org.snapshot(), templates=salaryTemplates();
    dialog(
      '再次入职',
      '<div class="form double">'+
        fields('OA编号:view 姓名:view 上次任职:view !入职时间:date', { ...person, 上次任职:priorJob(person), 入职时间: date() }) +
          org.select('任职组织', org.orgOptions(db)) + hireCompany +
          fields('!岗位 岗位职级:岗位级别选项')+
      '</div>'+salaryForm({hiring:true}),
      (v,f) => {
        const pay=hireSalary(v,f);
        if(pay===false)return false;
        if (v.入职时间 < person.离职时间 || v.入职时间 > date()) return org.problem('入职日期须在上次离职至今天之间');
        const latest = org.staff().find((x) => x._id === person._id);
        if (!latest || latest.状态 !== '离职' || latest.离职时间 !== person.离职时间)
          return org.problem('原任职已变化，请重新打开档案核对');
        const hireDb=org.snapshot(v.入职时间+'T00:00'), node=hireDb.nodes[v.任职组织];
        if (!node?.enabled) return org.problem('入职时该组织尚未启用');
        const candidate = linkedCandidate(person);
        const updates = candidate ? [['人才库',candidate._id,hireResult(candidate,person._id,v)]] : [];
        const patch=rejoinPatch(person,{入职时间:v.入职时间,岗位:v.岗位,...hirePush(hireDb,node,v),_home:node.id,部门:node.name});
        if(!setHireSalary(patch,person,pay))return false;
        OA.businessAccounts.hire(person,patch,updates,person._id);
        return org.saveLinked(updates,() => save(patch));
      },
      { ok:'入职', width:860, init:f=>hireContext(f,templates) }
    );
  }
  function profileChange(row,module,patch,description='编辑') {
    const log = {
      操作模块: module,
      操作内容: description + module,
      操作时间: date() + ' ' + new Date().toTimeString().slice(0, 8),
      操作人: people[0],
    };
    return { ...patch, _log: [log, ...(row._log || [])] };
  }
  function staffDeparture(row,done) {
    return leaveForm(null,{save:(_,v)=>confirmDeparture(row,v,null,done)},row);
  }
  function staffProfile(
    page = OA.page,
    id = OA.params.get('id'),
    initial = OA.params.has('contract') ? '合同' : OA.params.get('tab'),
    point = '',
    initialPeriod = page === OA.page ? OA.params.get('period') : ''
  ) {
    const db = dataset('员工档案', staff());
    const personalSections = ['基本信息','紧急联系人','学历信息','工作经历','家庭信息','银行卡信息','个人材料'];
    const personalTabs = ['入职档案','面试记录','操作日志'];
    const businessTabs = ['概况','考勤','薪酬','绩效','合同社保'];
    // 旧链接仍可直达合并后的栏目。
    const target = {
      任职概况:'概况', 在岗记录:'概况', 任职概览:'概况', 任职信息:'概况', 任职经历:'概况', 任职变动:'概况',
      历史岗位:'概况', 钉钉同步:'概况', 假勤审批:'考勤', 钉钉与出差:'考勤',
      薪资:'薪酬', 工资单:'薪酬', 历史薪资:'薪酬', 个税信息:'薪酬', 绩效单:'绩效',
      合同与社保:'合同社保', 合同:'合同社保', 社保:'合同社保', 社保信息:'合同社保',
    }[initial] || initial;
    let primary = !point && target === '数字资产' ? '数字资产' :
      target === '个人资料' || personalTabs.includes(target) || personalSections.includes(target)
      ? '个人资料' : '任职经历';
    let tab = businessTabs.includes(target) ? target : '概况';
    let personal = !point && personalTabs.includes(target) ? target : '入职档案';
    const positions = new Map();
    let row;
    // 表格用简称缩短重复的企业名，悬停仍可核对完整名称。
    let brands;
    const companyText = (value) => String(value || '—').split('、').map(name =>
      '<span title="' + esc(name) + '">' + esc(brands.get(name) || name) + '</span>'
    ).join('、');
    const numbered = (cols, rows, cell) =>
      table('序号 ' + cols, rows, (r, k, i) =>
        k === '序号' ? i + 1 : (cell?.(r, k, i) ??
          (['任职主体','钉钉主体','来源主体'].includes(k) ? companyText(r[k]) :
            esc(r[k] || r[k] === 0 ? r[k] : '—')))
      );
    const command = (n, key, title = '') => button(n, 'link', 'data-do="' + esc(key) + '"' +
      (title ? ' title="' + esc(title) + '"' : ''));
    function save(module, patch, description = '编辑') {
      if (!db.change([row], profileChange(row,module,patch,description))) return false;
      if (['任职', '再次入职', '离职'].includes(module)) resetProfile();
      else draw();
      toast('保存成功');
      return true;
    }
    function resetProfile() {
      selected = '';
      primary = '任职经历';
      tab = '概况';
      draw(true);
    }
    function changePost() {
      OA.transferUI.start(id, resetProfile);
    }
    // 旧档案的个税字段只归到该次入职的最后一段任职。
    function taxValues(period) {
      const spell = period.spell;
      if (spell._tax) return spell._tax[period.id] || {};
      return periods.find(s => s.spell === spell)?.id === period.id ? spell : {};
    }
    function editSection(k) {
      choices.在岗岗位 = [...new Set([...choices.岗位, row.岗位].filter(Boolean))];
      const insurance = row._insurance?.[active?.id];
      const social=OA.dataset('社保',OA.policy.insuranceDefaults()).all();
      choices.档案报税主体=[...new Set([...OA.policy.companies(),active && taxValues(active)?.报税主体].filter(Boolean))];
      if (k === '社保') {
        const plans=social.map(x=>x.方案名称);
        choices.档案缴纳公司=[...new Set([...org.unitNames('参保'),insurance?.缴纳公司].filter(Boolean))];
        const saved = insurance?.社保方案 || row.社保方案;
        choices.档案社保方案 = saved && !plans.includes(saved) ? [...plans, saved] : plans;
      }
      edit(
        '编辑' + k,
        split(sections[k]).map(spec),
        k === '社保' ? { ...row, ...insurance } :
          k === '个税信息' && active ? taxValues(active) : row,
        (v) => {
          if (k === '个人材料') for (const n in v) if (!v[n]) delete v[n];
          if (k === '基本信息' && credential(row.身份证) && !credential(v.身份证))
            return org.problem('请保留完整证件号');
          if (k === '基本信息' && matches(v.身份证,id).length)
            return org.problem('该证件已关联其他员工，请核验原档案');
          if (k === '基本信息') {
            if (credential(v.身份证)) v.身份证=credential(v.身份证);
            if (v.手机号!==row.手机号 && matches(v.手机号,id,'手机号').length)
              return org.problem('手机号已关联其他档案，请核对OA编号与手机号');
          }
          if (k === '社保' && active) return save(k, { _insurance: { ...row._insurance, [active.id]: { ...insurance, ...v } } });
          if (k === '个税信息' && active) return save(k, { ...v, _tax: { ...row._tax, [active.id]: v } });
          return save(k, v);
        },
        { width:860,ok:'保存',init(f){
          if(k!=='社保') return;
          const el=f.elements;
          el.社保方案.onchange=()=>{
            const x=social.find(x=>x.方案名称===el.社保方案.value);
            el.缴纳公司.value=x?.缴纳公司 || '';
            el.参保地区.value=x?.参保地区 || '';
            if(x) for(const [key,field] of Object.entries({'基本养老保险（个人）':'基本养老保险费','基本医疗保险费（个人）':'基本医疗保险费','失业保险费（个人）':'失业保险费','住房公积金（个人）':'个人住房公积金','其他（个人）':'其他','公司社保部分':'企业社保部分'})) el[key].value=x[field]??0;
          };
          if(!el.缴纳公司.value && !el.参保地区.value) el.社保方案.onchange();
        }}
      );
    }
    const confidential = new Set(['手机号', '身份证', '银行卡号']);
    const masked = (v) => String(v).slice(0, 2) + '****';
    function profileFields(data, cols) {
      return '<dl class="profile-fields">' + split(cols).map((n) => {
        const v = data[n];
        const value = v == null || v === '' ? '<span class="profile-blank">—</span>' :
          confidential.has(n) ? '<span data-mask>' + esc(masked(v)) + '</span> ' + command('显示', '显示:' + n) : esc(v);
        return '<div' + (n === '组织路径' ? ' class="profile-path"' : '') + '><dt>' +
          esc(n === '组织路径' ? '所属组织' : titles[n] || n) + '</dt><dd>' + value + '</dd></div>';
      }).join('') + '</dl>';
    }
    function profileBlock(heading, body, actions = '', hint = '') {
      return '<section class="profile-section" data-section="' + esc(heading) + '">' +
        '<div class="profile-heading"><h3>' + esc(heading) +
        (hint ? '<small>' + esc(hint) + '</small>' : '') + '</h3>' + actions + '</div>' + body + '</section>';
    }
    function profileNav(employment) {
      if (primary === '数字资产' || (point && !employment)) return '';
      const items = employment ? businessTabs : personalTabs;
      const key = employment ? 'business' : 'personal';
      return '<div class="profile-nav" role="tablist" aria-orientation="horizontal" aria-label="' + (employment ? '任职业务' : '个人资料') + '">' +
        items.map(name => '<button type="button" role="tab" data-' + key + '="' + name +
          '" aria-selected="' + ((employment ? tab : personal) === name) + '">' + name + '</button>').join('') + '</div>';
    }
    function personalInfo() {
      return personalSections.map(k => {
        const filled = split(sections[k]).some(n => row[n] || row[n] === 0);
        return profileBlock(k, filled ? profileFields(row,sections[k]) : '',
          point ? '' : command('编辑','编辑:' + k),filled ? '' : '未填写');
      }).join('');
    }
    function employmentInfo() {
      const atPoint = point && period.id === R.at(periods,point)?.id;
      const current = period.id === active?.id;
      const data = {
        ...period.spell, ...period,
        ...(atPoint ? {组织路径:row.组织路径, 岗位:row.岗位, 岗位级别:row.岗位级别} : {}),
        集团入职:period.spell.入职时间, 任职开始:period.开始时间,
        任职结束:period.状态 === '待入职' && !period.to ? '' : period.结束时间,
      };
      const fields = '钉钉主体 岗位 岗位级别 组织路径 任职编号 集团入职 任职开始 任职结束' +
        (period.结束原因 ? ' 结束原因' : '');
      const db=org.snapshot(), mapped=org.corp(db,db.nodes[period.node]);
      const hint=current && !point && period.co && mapped!==period.co
        ? '<p class="note">'+(mapped?'部门已绑定「'+esc(org.shortName(db,mapped))+'」，员工仍在「'+esc(org.shortName(db,period.co))+'」任职。如需转入，请办理调动。':'部门已解绑，员工原任职保留。')+'</p>' : '';
      return profileBlock('任职信息',hint+profileFields(data,fields),'',period.入职类型);
    }
    const paymentItems = ['底薪', '绩效'];
    function paymentTable() {
      const pay = row._payment;
      return numbered('薪资项目 支付方式 W S G', paymentItems.map(name => {
        const mode = pay?.[name];
        if (!mode) return {薪资项目:name, 支付方式:'未配置'};
        const ratio = mode === '按比例';
        const format = value => ratio ? value + '%' : '¥' + value.toFixed(2);
        const wallet = row.钱包状态 === '已开通';
        const w = wallet ? Number(pay[name + 'W'] || 0) : 0;
        const s = Number(pay[name + 'S'] || 0);
        return {
          薪资项目:name, 支付方式:mode,
          W:wallet ? format(w) : row.钱包状态 || '未开通',
          S:format(s),
          G:ratio ? format(Number((100 - (w + s)).toFixed(10))) : '剩余金额',
        };
      }));
    }
    function payConfig() {
      const markup = paymentItems
        .map(
          (n) =>
            '<h3>' +
            n +
            '</h3>' +
            fields([n + ':~按定额|按比例', n + 'W:number', n + 'S:number', n + 'G:view'], {
              [n + 'W']: 0,
              [n + 'S']: 0,
              ...row._payment,
              [n + 'G']: '剩余',
            })
        )
        .join('');
      dialog(
        '支付方式',
        '<div class="form">' + markup + '</div>',
        (v) => {
          for (const n of paymentItems) {
            const total = Number(v[n + 'W'] || 0) + Number(v[n + 'S'] || 0);
            if (v[n] === '按比例' && total > 100) {
              toast(n + '比例之和不能超过 100%', true);
              return false;
            }
          }
          return save('支付方式', { _payment: v });
        },
        {
          ok: '保存',
          init(f) {
            $$('input[type=number]', f).forEach((x) => {
              x.min = 0;
              if (x.name.endsWith('W') && row.钱包状态 !== '已开通') {
                x.disabled = true;
                x.placeholder = row.钱包状态 || '未开通';
                x.value = '';
              }
            });
          },
        }
      );
    }
    function salaryDetail(band) {
      const item = band.version?.record;
      const data = {
        月薪标准: band.rate == null ? '待定薪' : '¥' + band.rate.toFixed(2),
        标准来源: band.source,
        本段生效: band.from.replace('T',' '),
        截止时间: band.to?.replace('T',' ') || '长期有效',
      };
      if (item) Object.assign(data, {
        定薪主体: band.origin?.钉钉主体, 定薪岗位: item.岗位, 岗位级别:item.岗位级别, 参考标准:item.参考标准, 原生效时间: band.version.from.replace('T',' '),
        薪资基础包:item.薪资基础包,城市补贴基础包:item.城市补贴基础包,薪资类型: item.薪资类型 || item.薪资标准依据, 操作说明: item.操作说明, 操作人: item.操作人,
      });
      return dialog('薪资标准详情', info(data) + (item ?
        '<h3>月薪构成</h3>' + info(item,salaryParts) : ''), null, {width:860});
    }
    function salaryEdit(i) {
      const list = row._salary || [], old = list[i];
      const current = R.at(lookup.salary,org.now());
      const positionOn=day=>active.jobs.findLast(job=>job.生效时间.slice(0,10)<=day) || active;
      const first=!old && current?.rate==null;
      const title=old?'修改薪资标准':first?'定薪':'调薪';
      const templates=salaryTemplates();
      const pay=old || {
        生效日期:first ? current?.from.slice(0,10) || date() : date(),
        操作说明:first?'定薪':'主动调薪',
      };
      const job=pay.岗位 || positionOn(pay.生效日期).岗位 || '';
      const extra='<details'+(pay.失效日期?' open':'')+'><summary>更多</summary><div class="form double">'+
        fields('失效日期:date'+(first?'':' 异动类型:主动调薪|岗位变更|薪资级别变更|部门调动|薪酬方案调整|历史薪资更正'),pay)+
        '</div><p class="muted">修改合计时，差额计入基本工资。新标准从生效日开始计算，已封账的工资单保持不变。</p></details>';
      dialog(title, salaryForm({job,pay})+extra, ({岗位,岗位职级,...v},f) => {
        const latest = db.all().find(x => x._id === id);
        if (!latest || R.periods(latest).find(x => x.状态 === '在职')?.id !== active.id ||
            JSON.stringify(latest._salary || []) !== JSON.stringify(list))
          return org.problem('任职或薪资已更新，请重新打开档案');
        if (v.失效日期 && v.失效日期 < v.生效日期) return org.problem('失效日期不能早于生效日期');
        if (v.生效日期 < active.from.slice(0,10)) return org.problem('生效日期早于本段任职');
        const at = v.生效日期 === active.from.slice(0,10) ? active.from : v.生效日期 + 'T00:00';
        if (org.salaryVersions(row,periods).some(x => x.index !== i && x.from === at))
          return org.problem(v.生效日期 < date() ? '当天已有历史标准，请选择新的生效日期' : '当天已有薪资标准，请在对应记录上修改');
        const reference=$('[data-hire-rate]',f).dataset.reference;
        if (v.薪资类型==='按岗位' && !reference && !old) return org.problem('暂无岗位标准，请选择自定义');
        const item=salaryItem({...v,岗位级别:岗位职级||''},active.id,at,岗位,reference);
        if (!item) return false;
        const persist=()=>save('薪资', { _salary:old ? list.map((r,j) => j === i ? item : r) : [item,...list] },
          v.生效日期 + ' 起月薪 ¥' + Number(v.薪资合计).toFixed(2) + '，' + (old ? '修改' : '新增'));
        const prior=old?.薪资合计 ?? current?.rate;
        if (prior==null || cents(prior)===cents(v.薪资合计)) return persist();
        const post=positionOn(v.生效日期);
        const change={OA编号:row.OA编号,名字:row.姓名,姓名:row.姓名,部门:post.部门,职位:post.岗位,
          任职编号:active.id,生效日期:v.生效日期,异动月份:v.生效日期.slice(0,7),异动前月薪:prior,异动后月薪:v.薪资合计,
          异动金额:(cents(v.薪资合计)-cents(prior))/100,异动理由:v.操作说明,异动类型:v.异动类型 || '主动调薪',
          审批人:OA.policy.approver({...post,ID:row.ID},v.生效日期),确认状态:'待确认'};
        return org.saveLinked([['薪资异动审批',null,change]],persist);
      }, {
        width:860, ok:'确认',
        init(f) {
          const e=f.elements;
          e.生效日期.min=active.from.slice(0,10);
          if(job && !e.岗位.value) e.岗位.add(new Option(job,job,true,true));
          const matchSalary=bindSalaryForm(f,templates,day=>positionOn(day).node);
          matchSalary(old);
        },
      });
    }
    let selected = '', periods = [], period, active;
    function entryPeriod() {
      if (/^\d{4}-\d{2}$/.test(initialPeriod)) {
        return R.owner(periods,{},initialPeriod)?.id || '';
      }
      if (initialPeriod) return initialPeriod;
      if (initial === '合同') {
        const summary = contractSummary(row);
        const latest = contracts(row).find(c => c.合同 === summary.劳动合同 && c.开始日期 === summary.合同开始日期);
        if (latest) return periods.find(s => s.spell === row && contractOverlaps(s,latest))?.id || '';
      }
      return '';
    }
    const lookup = {};
    // 多种表格可同时显示，各自只查找当前展示的行。
    function entryTable(key, cols, data, fn) {
      lookup[key] = data;
      return numbered(cols, data, fn);
    }
    function records() {
      if (!period) return '<p class="note">暂无任职记录</p>';
      if (tab === '概况') return employmentInfo();
      const editable = !point && row._active && period.id === active?.id;
      const includes = (key) => period.id === key;
      const when = point || org.now();
      const day = when.slice(0,10);
      // 即使只有一段任职，也不能把离职后的卡点或归属待核对的回执计入该段。
      const scopedRows = (data, timeOf) =>
        data
          .filter(x => {
            const time = timeOf(x);
            return (!point || time?.slice(0,10) <= day) && includes(R.owner(periods,x,time)?.id);
          })
          .map(x => ({...x, _period:period.id, 钉钉主体:period.钉钉主体, 任职编号:period.id}));
      const head = (name, ops = '') => '<div class="toolbar"><h3>' + esc(name) + '</h3>' + ops + '</div>';
      const stacked = (main, sub) => esc(main || '—') + (sub ? '<small class="profile-sub">' + companyText(sub) + '</small>' : '');
      if (tab === '考勤') {
        const rows = R.daily(R.raw().filter(x => x._staff === id))
          .filter(r => !point || r.日期 <= day)
          .map(r => OA.worktime.project(r, includes)).filter(Boolean)
          .sort((a,b) => b.日期.localeCompare(a.日期));
        const approvals = scopedRows(R.approvals().filter(x => x._staff === id), x => x.日期 + (x.开始时间 ? 'T' + x.开始时间 : ''))
          .sort((a,b) => b.日期.localeCompare(a.日期));
        const approvalCell = (r,k,i) => {
          if (k === '任职主体') return companyText(r.钉钉主体);
          if (k === '审批主体') return companyText(r.来源主体);
          if (k === '申请内容') {
            if (r.补卡方向) return esc(r.补卡方向 + ' ' + r.补卡时间);
            return stacked([r.开始时间,r.结束时间].filter(Boolean).join('–'),[r.目的地,r.时长].filter(Boolean).join(' · '));
          }
          if (k === '类型') return stacked(r.类型,r.子类型);
          if (k === '状态') return r.状态 === '已撤销' ? '<span class="muted">已撤销</span>' : status(r.状态);
          if (k === '操作') return command('详情','审批:' + i);
        };
        return (
          head('每日考勤 · ' + rows.length + ' 天','<span class="note">每人每天一条，跨夜班归起班日。计薪时间按班段相加，不含班间空档。</span>') +
          entryTable('卡',
            '日期 任职主体 上班打卡 下班打卡 打卡结果 核对状态 可计薪(分钟) 操作',
            rows,
            (r, k, i) => k === '操作' ? command('明细', '卡:' + i) :
              k === '上班打卡' ? stacked(r.上班打卡时间,r.上班来源) :
              k === '下班打卡' ? stacked(r.下班打卡时间,r.下班来源) :
              k === '打卡结果' ? stacked(r.打卡结果,r.归集方式) :
              k === '核对状态' ? status(r.核对状态) : undefined
          ) + head('假勤审批','<span class="note">审批在钉钉办理，OA 按审批单展示同步结果。</span>') +
          entryTable('审批','日期 任职主体 审批主体 审批单号 类型 申请内容 状态 操作', approvals, approvalCell)
        );
      }
      const history = tab === '薪酬' || tab === '绩效' ? R.history(row,periods,!!point) : null;
      const warning = history?.unsaved ? '<p class="note">历史记录未能保存到本机，本次仅供查看。</p>' : '';
      if (tab === '薪酬') {
        const wages = scopedRows(history.wages,x => x.发薪时间).sort((a,b) => b.发薪时间.localeCompare(a.发薪时间));
        const total = wages.reduce((sum,w) => sum + Math.round(w.实发工资 * 100),0);
        const standards = R.salaryBands(row,periods,period).reverse();
        lookup.salary = standards;
        const current = R.at(standards,when);
        const standardTable = head('薪资标准', editable ?
          command(current?.rate == null ? '定薪' : '配置','薪资') : '') +
          numbered('岗位 薪资标准依据 类型 状态 薪资标准(合计) 基本工资 岗位薪资 社保补贴 加班费 城市补贴 其他薪资 生效日期 失效日期 创建时间 操作人 操作', standards, (r,k,i) => {
            const item = r.version?.record;
            if (k === '岗位') return esc(item?.岗位 || period.jobs.findLast(job => job.生效时间 <= r.from.replace('T',' '))?.岗位 || '—');
            if (k === '薪资标准依据') return esc(item?.薪资标准依据 || r.source);
            if (k === '类型') return esc(item?.类型 || item?.薪资类型 || '—');
            if (k === '薪资标准(合计)') return r.rate == null ? '—' : '<b>¥' + r.rate.toFixed(2) + '</b>';
            if (salaryParts.includes(k)) {
              const amount = item?.[k];
              return amount == null || amount === '' || !Number.isFinite(Number(amount)) ? '—' : Number(amount).toFixed(2);
            }
            if (k === '生效日期') return esc(r.from.slice(0,10));
            // 任职薪资段不含截止时刻，列表显示最后一个有效日。
            if (k === '失效日期') return r.to ? new Date(Date.parse(r.to + 'Z') - 1).toISOString().slice(0,10) : '—';
            if (k === '创建时间' || k === '操作人') return esc(item?.[k] || '—');
            if (k === '状态') return status(r.to && r.to <= when ? '已结束' : r.rate == null ? '待定薪' :
              r.from > when ? '待生效' : '生效中');
            if (k === '操作') {
              const canEdit = editable && r.version && !r.inherited && r.from.slice(0,10) >= date();
              return command('详情','标准详情:' + i) + (canEdit ? command('修改','薪资:' + r.version.index) : '');
            }
          });
        const taxes = {...taxValues(period),钉钉主体:period.钉钉主体,任职编号:period.id};
        return (
          warning + '<section class="profile-section">' + standardTable +
          (editable ? head('支付方式', command(row._payment ? '编辑' : '配置','支付')) + paymentTable() : '') +
          '</section>' +
          head('历史实发', '<span class="profile-total">实发合计 <b>¥' + (total / 100).toFixed(2) + '</b></span>') +
          numbered('发薪时间 钉钉主体 任职编号 实发工资', wages, (r,k) =>
            k === '实发工资' ? Number(r[k]).toFixed(2) : undefined) +
          head('个税信息', editable ? command('编辑','编辑:个税信息') : '') +
          numbered('钉钉主体 任职编号 报税主体 底薪免税额度 绩效免税额度',[taxes])
        );
      }
      if (tab === '合同社保') {
        const {spell} = period;
        const insurance = spell._insurance?.[period.id];
        const items = contracts(spell).map((c,index) => ({...c,index})).filter(c => contractOverlaps(period,c)).map(c => ({
          ...c,
          合同类型: c.合同类型 || (c.结束日期?'固定期限劳动合同':'无固定期限劳动合同'),
          合同状态: contractState(c,day),
          钉钉主体: period.钉钉主体, 任职编号: period.id,
          有效期: (c.开始日期 || '—') + ' 至 ' + (c.结束日期 || '长期'),
        }));
        const plans = [{...insurance, 钉钉主体:period.钉钉主体, 任职编号:period.id, 社保方案:insurance?.社保方案 || spell.社保方案 || '待配置'}];
        return (
          head('劳动合同', editable ? command('新增', '合同') : '') +
          entryTable('合同详情','合同 钉钉主体 合同甲方主体 合同类型 合同签署时间 有效期 合同状态 操作', items, (r, k, i) =>
            k === '合同状态' ? status(r[k]) : k === '操作'
              ? command('详情', '合同详情:' + i) + (editable ? command('编辑', '合同:' + r.index) : '')
              : undefined
          ) +
          head('参保信息', editable ? command('编辑', '编辑:社保') : '') +
          numbered('钉钉主体 任职编号 社保方案 缴纳公司 参保地区', plans)
        );
      }
      if (tab === '绩效') {
        const rows = scopedRows(history.scores,x => x.考核日期)
          .sort((a,b) => (b.考核日期 || '').localeCompare(a.考核日期 || ''));
        return warning + (point ? '' : OA.settlementUI.profile(id,tab,includes)) +
          head('绩效考核') + numbered('考核日期 钉钉主体 任职编号 考核项目 绩效得分', rows);
      }
    }
    function content() {
      if (primary === '任职经历') return records();
      if (primary === '数字资产') return OA.businessAccounts.assets(row,numbered,command);
      const title = '<div class="toolbar"><h3>' + esc(personal) + '</h3></div>';
      switch (personal) {
        case '操作日志':
          return title + numbered('操作时间 操作人 操作模块 操作内容', row._log || []);
        case '面试记录':
          return title + numbered(
            '邀约时间 面试时间 面试岗位 简历 招聘者 状态 跟进情况 入职时间 离职时间',
            OA.recruitment.snapshot().apps.filter(x=>x._staff===id).flatMap(a=>a._interviews.map(round=>({
              ...a,...round,状态:round.面试结果||round.面试状态,跟进情况:a.最近跟进
            })))
          );
        default:
          return personalInfo();
      }
    }
    // 同一主体可有多段任职，始终按任职编号切换。
    function spellList(view, employment) {
      const items = periods.map(s => {
        const company = org.shortName(view,s.co);
        const title = [s.钉钉主体,s.组织路径 || s.部门,s.岗位,s.状态,
          s.开始时间 + (s.to ? ' 至 ' + s.结束时间 : s.状态 === '在职' ? ' 至今' : ' 起'),s.id].filter(Boolean).join(' · ');
        return '<button type="button" role="tab" data-spell="' + esc(s.id) + '" aria-selected="' +
          (employment && s.id === selected) + '" title="' + esc(title) + '"><span>' + esc(company) + '</span>' +
          (s === active ? '<small class="period-current">当前</small>' : '') + '</button>';
      }).join('');
      const arrow = (step,label) => '<button type="button" data-slide="' + step + '" tabindex="-1" aria-label="' +
        label + '">' + OA.icon('down') + '</button>';
      const profileTab = (name, icon) =>
        '<button type="button" role="tab" data-tab="' + name + '" aria-selected="' + (primary === name) + '">' +
        OA.icon(icon) + '<span>' + name + '</span></button>';
      return '<div class="profile-primary" role="tablist" aria-label="员工档案">' +
        '<div class="profile-periods">' + arrow(-1,'向前滚动任职经历') +
        '<div class="spell-tabs">' + items + '</div>' + arrow(1,'向后滚动任职经历') + '</div>' +
        (point ? '' : profileTab('数字资产','业务账号管理')) + profileTab('个人资料','员工管理') + '</div>';
    }
    function identity(responsible, scoped) {
      const canAct = !scoped || selected === (active || periods[0])?.id;
      const actions = point ? '<span class="muted">历史查询 · 只读</span>' :
        !canAct ? '<span class="muted">历史任职 · 只读</span>' :
        row._active ? button('调动','primary','data-do="任职"') +
          '<button type="button" class="btn" data-profile-more>更多' + OA.icon('down') + '</button>' +
          '<div class="row-more-menu" popover>' + command('更正部门','更正部门') +
          button('离职','link danger','data-do="离职" title="办理集团离职"') + '</div>' :
        row.状态 === '离职' ? button('返聘','primary','data-do="返聘" title="再次入职"') : '';
      // 同一主体的多次任职用档案头部区分，查看各项业务时也能核对所选门店与时间。
      const history = scoped && !point && period?.to && period !== active;
      const job = history ? period : row;
      const company = history ? period.钉钉主体 : row.在岗主体;
      const role = [brands.get(company) || company,job.部门,job.岗位].filter(Boolean).join(' · ');
      const roleLabel = point ? '查询时任职' : history ? '所选任职' : row._active ? '当前任职' : row.状态 === '待入职' ? '拟入职' : '最近任职';
      return '<div class="staff-identity"><span class="profile-avatar" aria-hidden="true">' +
        esc(Array.from(row.姓名 || '员')[0]) + '</span><div class="profile-person"><div class="profile-name"><h2>' +
        esc(row.姓名) + '</h2><span>' + esc(row.OA编号) + '</span>' + status(row.状态) + '</div>' +
        '<div class="staff-meta" title="' + esc([company,job.组织路径].join(' · ')) + '">' +
        '<div><small>' + roleLabel + '</small>' + esc(role || '—') + '</div>' +
        (history ? '<span>' + esc(period.from.slice(0,10) + ' 至 ' + period.to.slice(0,10)) + '</span>' : '') +
        (responsible.length ? '<span>负责组织　' + esc(responsible.join('、')) + '</span>' : '') +
        '</div></div><div class="profile-actions">' + actions + '</div></div>';
    }
    const initialAnchor = {假勤审批:'假勤审批',钉钉与出差:'假勤审批',社保:'参保信息',社保信息:'参保信息',个税信息:'个税信息'}[initial];
    function locate(pane, node) {
      if (!node) return;
      const offset = node.getBoundingClientRect().top - pane.getBoundingClientRect().top;
      pane.scrollTop += offset - parseFloat(getComputedStyle(pane).paddingTop);
    }
    // 任职较多时只滚动任职页签，数字资产与个人资料固定在右侧。
    const resize = new ResizeObserver(([{target:rail}]) => {
      if (!rail.isConnected) return;
      const strip = rail.querySelector('.spell-tabs');
      // 优先按简称自然排布。仅在溢出时等分可见区域，避免滚动后截断名称或当前标记。
      rail.classList.remove('overflowing');
      if (strip.scrollWidth > strip.clientWidth) {
        const width = Math.max(...Array.from(strip.children, b => b.offsetWidth));
        rail.classList.add('overflowing');
        strip.style.setProperty('--visible',Math.max(1,Math.floor(strip.clientWidth / width)));
      }
      // 查看个人资料时仍将上次任职留在可视范围，便于原路返回。
      [...strip.children].find(b => b.dataset.spell === selected)?.scrollIntoView({block:'nearest',inline:'nearest'});
      strip.onscroll();
    });
    function draw(resetScroll = false) {
      resize.disconnect();
      const previous = page.querySelector('.staff-profile');
      if (previous) {
        positions.set(previous.dataset.view, {
          top:previous.querySelector('.staff-content').scrollTop,
          tables:[...previous.querySelectorAll('.staff-content .grid')].map(el => el.scrollLeft),
        });
      }
      const original = db.all().find((x) => x._id === id);
      if (!original) {
        page.innerHTML = '<section class="panel padded">未找到员工档案</section>';
        return;
      }
      const view = org.snapshot(point || org.now());
      brands = new Map(Object.values(view.corp).map(c => [c.name,c.label]));
      row = org.present(original, view);
      periods = R.periods(point ? original : row);
      const responsible = org.responsibleNodes(view, row).map((node) =>
        Object.values(view.nodes).some((other) => other.id !== node.id && other.name === node.name)
          ? node.name + '（' + node.code + '）'
          : node.name
      );
      active = periods.find((p) => p.状态 === '在职');
      if (!previous) selected = entryPeriod();
      // 旧链接和跨任职入口未指定有效任职时，选中当前或最近一段。
      period = periods.find(p => p.id === selected) || (point && R.at(periods,point)) || active || periods[0];
      selected = period?.id || '';
      const employment = primary === '任职经历';
      const section = employment ? tab : primary === '个人资料' ? personal : primary;
      const key = employment ? selected + '/' + tab : section;
      page.innerHTML = '<div class="staff-profile panel" data-view="' + esc(key) + '">' +
        identity(responsible,employment) + spellList(view,employment) +
        '<div class="profile-body">' + profileNav(employment) +
        '<section class="staff-content" role="tabpanel" tabindex="0" aria-label="' + esc(section) +
        '">' + content() + '</section></div></div>';
      const more = page.querySelector('[data-profile-more]');
      if (more) {
        const menu = more.nextElementSibling;
        more.popoverTargetElement = menu;
        menu.onbeforetoggle = e => {
          if (e.newState !== 'open') return;
          const rect = more.getBoundingClientRect();
          menu.style.right = innerWidth - rect.right + 'px';
          menu.style.top = rect.bottom + 5 + 'px';
        };
        menu.onclick = () => { menu.hidePopover(); more.focus({preventScroll:true}); };
      }
      if (!point) OA.transfers.watch(page.querySelector('.staff-profile'), draw);
      const pane = page.querySelector('.staff-content');
      const pos = positions.get(key);
      const rail = page.querySelector('.profile-periods');
      const strip = rail.querySelector('.spell-tabs');
      const arrows = rail.querySelectorAll('[data-slide]');
      strip.onscroll = () => {
        arrows[0].disabled = strip.scrollLeft < 1;
        arrows[1].disabled = strip.scrollLeft + strip.clientWidth >= strip.scrollWidth - 1;
      };
      for (const arrow of arrows) arrow.onclick = () => {
        strip.scrollBy({left: Number(arrow.dataset.slide) * strip.firstElementChild.offsetWidth});
      };
      resize.observe(rail);
      if (!resetScroll && pos) {
        pane.scrollTop = pos.top;
        pane.querySelectorAll('.grid').forEach((el,i) => { el.scrollLeft = pos.tables?.[i] || 0; });
      }
      if (!previous && personalSections.includes(target)) {
        locate(pane,pane.querySelector('[data-section="' + target + '"]'));
      } else if (!previous && initialAnchor) {
        const anchor = [...pane.querySelectorAll('h3')].find(el => el.textContent === initialAnchor);
        locate(pane,anchor);
      }
      for (const bar of page.querySelectorAll('[role="tablist"]')) {
        bar.querySelector('[aria-selected="true"]')?.scrollIntoView({block:'nearest',inline:'nearest'});
        const buttons = [...bar.querySelectorAll('[role="tab"]')];
        for (const b of buttons) b.tabIndex = b.getAttribute('aria-selected') === 'true' ? 0 : -1;
        bar.onkeydown = e => {
          if (!['ArrowLeft','ArrowRight','Home','End'].includes(e.key)) return;
          e.preventDefault();
          if (e.key === 'Home' || e.key === 'End') return chooseTab(e.key === 'Home' ? buttons[0] : buttons.at(-1));
          const index = buttons.indexOf(e.target) + (e.key === 'ArrowLeft' ? -1 : 1);
          chooseTab(buttons[(index + buttons.length) % buttons.length]);
        };
      }
    }
    function chooseTab(b) {
      if (b.getAttribute('aria-selected') === 'true') return;
      const {spell,business,personal:section,tab:area} = b.dataset;
      if (spell) {
        primary = '任职经历';
        selected = spell;
      } else if (section) personal = section;
      else if (business) tab = business;
      else primary = area;
      draw();
      const attr = spell ? 'spell' : section ? 'personal' : business ? 'business' : 'tab';
      page.querySelector('[data-' + attr + '][aria-selected="true"]')?.focus({preventScroll:true});
    }
    page.onclick = (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      if (b.dataset.personal || b.dataset.spell || b.dataset.business || b.dataset.tab) return chooseTab(b);
      const [key, n] = (b.dataset.do || '').split(':');
      if (key === '月结' && tab === '绩效') return OA.settlementUI.detail(n,id,'绩效来源',true);
      if (key === '卡') return R.detail(lookup[key][n], { readOnly: true });
      if (key === '审批') return R.approvalDetail(lookup[key][n]);
      if (key === '合同详情')
        return dialog('合同详情', info(lookup[key][n], '合同 合同状态 合同甲方主体 合同类型 合同签署时间 有效期 钉钉主体 任职编号'));
      if (key === '任职') return changePost();
      if (key === '更正部门') return OA.transferUI.correct(id,resetProfile);
      if (key === '返聘') return rejoin(row, (patch) => save('再次入职', patch, '办理'));
      if (key === '编辑') return editSection(n);
      if (key === '显示') {
        const reveal = b.textContent === '显示';
        b.previousElementSibling.textContent = reveal ? row[n] : masked(row[n]);
        b.textContent = reveal ? '隐藏' : '显示';
      }
      if (key === '合同') OA.contractUI.editor(row,Number(n),()=>draw());
      if (key === '支付') payConfig();
      if (key === '标准详情') return salaryDetail(lookup.salary[n]);
      if (key === '薪资') return salaryEdit(Number(n));
      if (['开通','账号','查看账号'].includes(key)) return OA.businessAccounts.operate(row,key,Number(n),save);
      if (key === '离职') staffDeparture(row,resetProfile);
    };
    draw();
  }
  OA.handlers.档案详情 = () => staffProfile();
  OA.openProfile = (id, tab = '概况', done, point = '', period = '') => {
    const d = dialog('员工档案', '<div data-profile></div>', null, {
      width: 1120,
      init(f) {
        staffProfile($('[data-profile]', f), id, tab, point, period);
      },
    });
    const owner = OA.page.firstElementChild;
    d.addEventListener(
      'close',
      () => {
        if (owner?.isConnected) done?.();
      },
      { once: true }
    );
  };
  function importStaff(_, c) {
    OA.importRows('导入员工档案', c, {
      cols: ['OA编号', '姓名', '手机号', '身份证', '部门', '岗位', '入职时间'],
      optionalCols: ['组织编码'],
      before: '<p class="note">新员工留空OA编号，填写模拟证件号。同名部门请填写组织编码。调动、返聘请在原档案办理。</p>',
      commit: (rows) => {
        const staff = c.all(),
          db = org.snapshot(),
          seen = new Set(),
          changes = [];
        let max = Math.max(2000, ...staff.map((p) => Number(p.ID) || 0));
        for (const [i, x] of rows.entries()) {
          const key = credential(x.身份证),
            person = staff.find((p) => p.OA编号 === x.OA编号),
            node = org.initialId(x.部门, db, x.组织编码);
          const fail = (why) => org.problem('第 ' + (i + 1) + ' 条记录' + why);
          if (!node) return fail('部门未匹配或存在重名，请核对部门和组织编码');
          if (person && key && credential(person.身份证) && key !== credential(person.身份证))
            return fail('证件号与原档案不一致，请核实原档案');
          if (credential(x.手机号) && x.手机号!==person?.手机号 &&
              (matches(x.手机号,person?._id,'手机号').length || changes.some(y=>credential(y.手机号)===credential(x.手机号))))
            return fail('手机号重复，请从入职管理核实身份');
          if (
            !x.姓名 ||
            !x.岗位 ||
            !db.nodes[node]?.enabled ||
            !/^\d{4}-\d{2}-\d{2}$/.test(x.入职时间) ||
            !isFinite(Date.parse(x.入职时间))
          )
            return fail('请核对姓名、部门、岗位及入职时间');
          if (x.OA编号 && !person) return fail('未找到对应OA编号');
          if (!person && !key) return fail('新增员工须填写完整的模拟证件号');
          if (
            person &&
            (person.姓名 !== x.姓名 ||
              person._node !== node ||
              person.岗位 !== x.岗位 ||
              person.入职时间 !== x.入职时间)
          )
            return fail('与原任职不符，请从员工档案办理');
          if (
            (key && seen.has(key)) ||
            (person && seen.has(person.OA编号)) ||
            matches(key, person?._id).length
          )
            return fail('存在重复员工或证件');
          if (key) seen.add(key);
          if (person) seen.add(person.OA编号);
          changes.push(
            person
              ? { _id: person._id, 手机号: x.手机号 || person.手机号, 身份证: key || person.身份证 }
              : { ...x, 身份证:key, 部门:db.nodes[node].name, _home: node, ID: ++max, 钉钉ID:hireMember(node,x.入职时间), 状态: '在职' }
          );
        }
        return c.update(changes, (x) => x, '已导入 ' + changes.length + ' 条档案');
      },
    });
  }
  function pendingHire(r) {
    return r._active && !r.钉钉ID && r._dingHire && !r._dingHire.joined && r._dingHire.co===r._workCo;
  }
  // 与单人模拟回传使用同一推送编号，只回填本次入职所属主体的成员 ID。
  function hireReceipt(r,company) {
    const request=r._dingHire;
    if (!request.id || !request.corpId || company?.corpId!==request.corpId || request.入职时间!==r.入职时间)
      return {error:'员工任职或钉钉主体已变化，请核对入职进度'};
    const uid='DT-'+request.co+'-'+request.id.replaceAll('-','').slice(0,10).toUpperCase();
    const other=R.memberOwner(request.co,uid,r._id,request.入职时间+'T00:00');
    if (other) return {error:'该钉钉主体的成员 ID 已关联 '+other.OA编号+'，请核实后办理'};
    return {钉钉ID:uid,_dingHire:{...request,joined:org.now()}};
  }
  function syncDingIds(_,c) {
    const db=org.snapshot();
    let count=0, skipped=0;
    for (const r of c.all()) {
      if (!pendingHire(r) || !r._dingHire.sent) continue;
      const receipt=hireReceipt(r,db.corp[r._workCo]);
      if (receipt.error) { skipped++;continue; }
      org.previewStaff(r._id,receipt);
      count++;
    }
    c.render();
    if (skipped) return toast('已回填 '+count+' 人的钉钉 ID，另有 '+skipped+' 人需核对入职进度',true);
    toast(count?'已模拟回填 '+count+' 人的钉钉 ID':'同步完成，暂无待回填的钉钉 ID');
  }
  function addDingHire(r,c) {
    if (pendingHire(r)) return dingReceipt(r,c);
    const db=org.snapshot(), node=db.nodes[r._node], company=db.corp[r._workCo];
    const details=info({...r,钉钉主体:company?.name,岗位职级:r.岗位级别 || '不分级'},
      '姓名 OA编号 钉钉主体 部门 岗位 岗位职级 入职时间'+(r.钉钉ID?' 钉钉ID':''));
    const note=r.钉钉ID?'员工已加入当前钉钉主体，无需重复添加。':
      !node || !company || org.corp(db,node)!==r._workCo?'请核对任职部门与钉钉主体的绑定。':'';
    dialog('添加钉钉待入职',details+'<p class="note">'+(note ||
      '将员工添加至该主体的待入职名单，待 HR 确认到岗、员工同意后回填钉钉 ID（本地模拟）。')+'</p>',
      note?null:()=>{
        const fresh=c.find(r._id);
        if (!fresh?._active || fresh.钉钉ID || pendingHire(fresh) || fresh._node!==r._node ||
            fresh._workCo!==r._workCo || fresh.入职时间!==r.入职时间)
          return org.problem('任职或入职进度已更新，请重新查看');
        const {_dingHire}=hirePush(db,node,{...fresh,岗位职级:fresh.岗位级别});
        return c.save(fresh,profileChange(fresh,'钉钉待入职',{_dingHire},_dingHire.sent?'推送':'登记'),
          _dingHire.error || '已模拟推送钉钉待入职');
      },{modal:true,ok:'添加'});
  }
  function dingReceipt(r,c) {
    const request=r._dingHire, retry=!request.sent;
    const details={姓名:r.姓名,...request,推送时间:request.sent?.replace('T',' ')||'—'};
    dialog('钉钉入职进度',OA.info(details,'姓名 钉钉主体 部门 岗位 岗位职级 入职时间 推送时间')+
      '<p class="note">'+esc(request.error||'已推送待入职。可模拟 HR 确认到岗、员工同意加入后，钉钉回传成员 ID。')+'</p>',()=>{
        const fresh=c.find(r._id), db=org.snapshot(), company=db.corp[request.co];
        if (!fresh?._active || fresh._dingHire?.id!==request.id || fresh.钉钉ID || fresh._workCo!==request.co ||
          fresh._dingHire.sent!==request.sent || company?.corpId!==request.corpId)
          return org.problem('员工任职或入职进度已变化，请刷新后查看');
        if (retry) {
          const error=pushIssue(company);
          if (error) return org.problem(error);
          return c.save(r,{_dingHire:{...request,error:'',sent:org.now()}},'已模拟推送待入职');
        }
        const receipt=hireReceipt(fresh,company);
        if (receipt.error) return org.problem(receipt.error);
        return c.save(r,receipt,'已模拟回填钉钉 ID');
      },{ok:retry?'重试':'模拟回传'});
  }
  register('员工档案', () => relationFilters({
      rows: staff(),
      ready: (ctx) => {
        const db=org.snapshot();
        const items=Object.keys(db.corp).map(id=>({id,name:org.shortName(db,id),title:org.cname(db,id)}));
        OA.choicePicker($('.filters [name="历史主体"]',OA.page).closest('.control'),'历史主体',items,ctx.q.历史主体);
        OA.transfers.watch($('.listing', OA.page), ctx.render);
      },
      all: () => {
        const db = org.snapshot();
        return dataset('员工档案', staff())
          .all()
          .map((r) => {
            const p = org.present(r, db);
            const periods = R.periods(p);
            const current=periods.find(x=>x.状态==='在职' && x.co===p._workCo);
            p.钉钉ID=current?.企业用户ID==='待加入'?'':current?.企业用户ID||'';
            p.任职次数 = periods.length;
            p._memberIds = [...new Set(R.memberships(p,periods).map(x=>x.uid).filter(x=>x && x!=='待加入'))].join('、');
            p.历史主体 = [...new Set(periods.filter(s=>s.状态==='已转出' || s.状态==='已离职').map(s=>s.co).filter(Boolean))].join('、');
            p.当前主体 = p._active ? p.在岗主体 : '—';
            return { ...p, ...contractSummary(r,db.day) };
          })
          .sort((a, b) => Number(b._id.startsWith('n')) - Number(a._id.startsWith('n')) || b.任职次数 - a.任职次数);
      },
      alias: { 微动账号状态:OA.businessAccounts.crmStatus, 钉钉ID:r=>r._memberIds, 关键词: (r) => [r.OA编号, r.姓名, r.手机号, r._memberIds, r.岗位, r.组织路径].join(' ') },
      size: 20,
      filters:
        '关键词 当前主体:@+主体 部门:@+部门 岗位:@+岗位 状态:@+员工状态 微动账号状态:未开通|已启用|已禁用|关联异常:全部 入职时间:quick 转正时间:quick 离职时间:quick 合同状态 钱包状态 历史主体:@+主体',
      search: '查看',
      tools: '同步 导出 导入 字段',
      resetWidthLabel: '复原',
      ops: r=>r._active?'查看 更多':'查看',
      more: r=>action('调动')+
        action(pendingHire(r)?'钉钉入职进度':'添加钉钉待入职')+
        action('办理离职','link danger'),
      cols: '序号 OA编号 姓名 部门 岗位 当前主体 钉钉ID 手机号 入职时间 转正时间 离职时间 有效合同状态 劳动合同 钱包状态 状态',
      cell: (r, k) => {
        if (k === '钉钉ID' && pendingHire(r)) return action(r._dingHire.sent?'待加入':'待推送','link','钉钉入职进度');
        if (k === '姓名') return action(r.姓名, 'link', '查看');
        if (k === '劳动合同' && r[k]) return action('查看','link','查看合同');
      },
      actions: {
        同步:syncDingIds,
        钉钉入职进度:dingReceipt,
        调动:(r,c)=>OA.transferUI.start(r._id,c.render),
        添加钉钉待入职:addDingHire,
        办理离职:(r,c)=>staffDeparture(r,c.render),
        导入: importStaff,
        查看: (r, c) => OA.openProfile(r._id, '概况', c.render),
        查看合同: (r, c) => OA.openProfile(r._id, '合同', c.render),
        字段: () =>
          OA.openModule('system', () =>
            dialog('员工档案字段配置', '<div data-fields></div>', null, {
              width: 860,
              init(f) {
                OA.handlers.人员信息字段($('[data-fields]', f));
              },
            })
          ),
      },
    }, ['当前主体','部门',r=>({co:r._active?r._workCo:'',corp:r.当前主体,name:r.部门,node:r._node})]));
  // 默认取入职满三个月的前一天，目标月没有对应日时取月末。
  function plannedRegularDate(day) {
    if (!day) return '';
    const [y,m,d]=day.split('-').map(Number);
    return new Date(Math.min(Date.UTC(y,m+2,d-1),Date.UTC(y,m+3,0))).toISOString().slice(0,10);
  }
  // 招聘录用进入待入职名单，由人事统一确认入职。再次入职只追加任职，不覆盖旧段。
  function onboard(r, c) {
    const templates=salaryTemplates();
    const registered=credential(r.身份证);
    const today=date();
    return dialog(
      '确认入职',
      '<div class="form double">'+fields((r.姓名?'姓名:text':'!姓名')+' '+(r.手机号?'手机号:tel':'!手机号:tel')+
        ' !入职日期:date !计划转正日期:date !部门:@部门',
        {...r,入职日期:today,计划转正日期:r.计划转正日期||plannedRegularDate(today)})+hireCompany+
      '<div class="full hire-match" data-match aria-live="polite" hidden></div></div>'+salaryForm({hiring:true,job:r.岗位||''}),
      (v, f, d) => {
        v.姓名??=r.姓名;
        v.手机号??=r.手机号;
        v.身份证=registered;
        v.入职时间=v.入职日期;
        delete v.入职日期;
        if (r.性别) v.性别=r.性别;
        if (r.备注) v.备注=r.备注;
        const pay=hireSalary(v,f);
        if (pay===false) return false;
        const hits = matches(v.身份证);
        if (hits.length > 1) return org.problem('该证件关联多份档案，请先核对OA编号');
        const duplicate = hits[0];
        const existing = duplicate || (r._staff && org.staff().find((p) => p._id === r._staff));
        if (r._staff && !existing) return org.problem('未找到已关联的原档案，请先核实OA编号');
        if (existing && !credential(v.身份证)) v.身份证=existing.身份证;
        if (credential(v.身份证)) v.身份证=credential(v.身份证);
        if (existing && (existing._active || existing.状态 !== '离职' || existing.姓名 !== v.姓名 ||
          v.入职时间 < existing.离职时间 || (r._staff && r._staff !== existing._id)))
          return org.problem('该记录已关联 ' + existing.OA编号 + '，请核对姓名、任职状态和入职日期');
        if (existing && !duplicate && existing.身份证 && !existing.身份证.includes('*') &&
            credential(existing.身份证) !== credential(v.身份证))
          return org.problem('证件与原档案不一致，请核对后再次入职');
        if (v.入职时间 > date()) return org.problem('尚未到入职日期，请保留在待入职名单');
        if (v.计划转正日期 < v.入职时间) return org.problem('计划转正日期不能早于入职日期');
        v._home = org.initialId(v.部门, org.snapshot());
        if (!v._home) return org.problem('部门未匹配或存在重名，请重新选择带编码的部门');
        const hireDb = org.snapshot(v.入职时间 + 'T00:00'), node = hireDb.nodes[v._home];
        if (!node?.enabled) return org.problem('入职时该组织尚未启用，请核对部门和入职日期');
        v.部门 = node.name;
        const key = existing?._id || 'nnew' + r._id;
        const complete = () => {
          const receipt = read('rows.入职管理',{})[r._id];
          if (receipt?.状态 && receipt.状态 !== '待入职')
            return org.problem('入职记录已处理或取消，请刷新后核对');
          const person = dataset('员工档案', staff()).all().find((p) => p._id === key);
          if (person && (!existing || person.状态 !== '离职' || person.离职时间 !== existing.离职时间) ||
              !person && existing || matches(v.身份证,key).length)
            return org.problem('档案已变化，请重新核对后办理');
          Object.assign(v,hirePush(hireDb,node,v));
          delete v.岗位职级;
          const patch = person ? rejoinPatch(person,v) : {
            ...v, ID:Math.max(2000,...org.staff().map((p) => Number(p.ID) || 0)) + 1,
            状态:'试用', 钱包状态:'未开通', 有效合同状态:'未签署',
          };
          if (!setHireSalary(patch,person,pay)) return false;
          if (r._candidate) patch._candidate = r._candidate;
          const updates = [['员工档案',key,patch]];
          OA.businessAccounts.hire(person,patch,updates,key);
          if (r._candidate) {
            const candidate = read('rows.人才库',{})[r._candidate] || {};
            updates.push(['人才库',r._candidate,{
              ...hireResult(candidate,key,v,r._count), 姓名:v.姓名, 手机号:v.手机号,
            }]);
          }
          const saved = org.saveLinked(updates,() => c.save(r,{ 状态:'已入职', ...v, ...OA.recruitment.hireTarget(hireDb,v._home), _staff:key, _candidate:r._candidate },
            v._dingHire.error || '已推送至「'+v._dingHire.钉钉主体+'」待入职名单（本地模拟）'));
          return saved;
        };
        if (!existing) {
          const similar = matches(v.手机号,null,'手机号');
          if (!similar.length) return complete();
          confirm('核对同号员工','手机号与 '+similar.map(x=>x.OA编号).join('、')+' 相同。请核对入职登记表，确认是另一位员工后再新建档案。',()=>{
            if (!complete()) return false;
            d.close();
          });
          return false;
        }
        confirm('确认再次入职',existing.姓名+' · '+existing.OA编号+' 将入职「'+org.cname(hireDb,org.corp(hireDb,node))+' / '+v.部门+'」。沿用原档案并新增任职，'+
          (pay?pay.生效日期+' 起月薪 ¥'+Number(pay.薪资合计).toFixed(2):'本次暂不定薪')+'。',() => {
          if (!complete()) return false;
          d.close();
        });
        return false;
      },
      { width:860, ok:'入职', init(f) {
        const hint = $('[data-match]',f);
        f.elements.姓名.disabled=!!r.姓名;
        f.elements.手机号.disabled=!!r.手机号;
        const day=f.elements.入职日期, plan=f.elements.计划转正日期;
        let previous=plannedRegularDate(day.value);
        plan.min=day.value;
        day.addEventListener('change',()=>{
          plan.min=day.value;
          const next=plannedRegularDate(day.value);
          if (!plan.value || plan.value===previous || plan.value<day.value) plan.value=next;
          previous=next;
        });
        hireContext(f,templates,r.钉钉主体);
        function check() {
          const hits=matches(registered);
          const mobile=matches(f.elements.手机号?.value??r.手机号,null,'手机号');
          const linked=r._staff && org.staff().find(x=>x._id===r._staff);
          hint.textContent = linked && hits.some(x=>x._id!==linked._id) ? '证件与原档案不一致，请核实身份' :
            linked ? '已关联 '+linked.姓名+' · '+linked.OA编号+'，沿用原档案办理' :
            hits.length>1 ? '证件关联多份档案，请核实身份' :
            hits.length ? '已匹配 '+hits[0].姓名+' · '+hits[0].OA编号+'，'+(hits[0].状态==='离职'?'将沿用原档案办理返聘':'已在职，请从原档案办理调动') :
            mobile.length ? '手机号与 '+mobile.map(x=>x.OA编号).join('、')+' 相同，请核对原档案' :
            '';
          const prior=linked || (hits.length===1 && hits[0]);
          if (prior?.状态==='离职') hint.textContent+='　上次任职　'+priorJob(prior);
          hint.hidden=!hint.textContent;
        }
        f.elements.手机号?.addEventListener('input',check);
        check();
      } }
    );
  }
  function hireResult(candidate, key, v, count = 0) {
    return {
      状态:'入职试用', 在职状态:'试用', 入职时间:v.入职时间, 离职时间:'', 转正时间:v.转正时间 || '',
      未入职原因:'', 入职次数:Number(candidate.入职次数 ?? count) + 1, _staff:key,
      _entries:[{ 入职时间:v.入职时间, 入职结果:'入职试用', 备注:v.备注 || '' },...(candidate._entries || [])],
    };
  }
  // 仅在模拟通讯录可写且归属明确时生成成员回执，未核实的身份不能参与打卡归集。
  function hireMember(node, day, value) {
    const db=org.snapshot(day+'T00:00'), co=org.corp(db,db.nodes[node]);
    if (value?.trim()) return value.trim();
    if (!db.corp[co]?.enabled || !db.corp[co].cap.includes('通讯录维护')) return '';
    return 'DT-'+co+'-'+org.id().replaceAll('-','').slice(0,10).toUpperCase();
  }
  function changeOnboarding(r,c,reason = '') {
    const fresh = c.find(r._id);
    if (!fresh || fresh.状态 !== r.状态) return org.problem('入职状态已更新，请刷新后核对');
    const status = reason ? '已取消入职' : '待入职';
    const updates = r._candidate && !r._application ? [['人才库',r._candidate,{
      状态:reason ? '未入职' : '待入职', 在职状态:'未入职', 未入职原因:reason,
    }]] : [];
    return org.saveLinked(updates,() => c.save(r,{ 状态:status, 取消原因:reason }));
  }
  // 员工关系筛选只读列表记录，原、新主体分别联动各自的部门。保留历史记录中的主体和组织路径。
  function relationFilters(cfg,...pairs) {
    const alias={...cfg.alias};
    const parts=value=>String(value || '').split('、').filter(Boolean);
    const scopes=pairs.map(([company,dept,source])=>{
      const records=new WeakMap();
      alias[company]=r=>records.get(r).co;
      if(dept) alias[dept]=r=>records.get(r).ids.join('、');
      return {company,dept,source,records};
    });
    let db;
    function all(){
      const rows=cfg.all?cfg.all.call(this):this.store.all();
      db=org.snapshot();
      const nodes=org.nodes(db);
      for(const {dept,source,records} of scopes) for(const row of rows){
        const side=source(row), label=side.corp || '';
        const co=side.co || (label && (org.findCorp(db,label)?.id || Object.values(db.corp).find(x=>x.label===label)?.id || label));
        const entry={co,label,ids:[]};
        records.set(row,entry);
        if(!dept || !side.name) continue;
        const id=side.node || org.initialId(side.name,db) || 'name-'+side.name;
        const path=side.path?.split(' / ') || [];
        let parent=db.nodes[db.nodes[id]?.parent];
        // 同一个门店迁移前后可能分属不同大区。先按历史路径确定上级，重名时再核对主体。
        if(path.length>1 && parent?.name!==path.at(-2)){
          const hits=nodes.filter(n=>n.name===path.at(-2) && (path.length<3 || db.nodes[n.parent]?.name===path.at(-3)));
          const matches=hits.length===1?hits:hits.filter(n=>org.corp(db,n)===co);
          if(matches.length===1) parent=matches[0];
        }
        entry.ids=[...org.path(db,parent).map(n=>n.id),id];
        entry.name=side.name;
        entry.title=side.path || side.name;
      }
      return rows;
    }
    function ready(ctx){
      const form=$('.filters',OA.page);
      const host=key=>form.elements[key].closest('.control');
      for(const {company,dept,records} of scopes){
        const rows=ctx.data.map(r=>records.get(r));
        const companies=new Map(org.corpOptions(db,true).filter(([id])=>company!=='主体' || rows.some(r=>r.co===id))
          .map(([id,name])=>[id,{id,name,title:org.cname(db,id)}]));
        for(const {co,label} of rows) if(co && co!=='—' && !companies.has(co))
          companies.set(co,{id:co,name:db.corp[co]?.label || label || co,title:db.corp[co]?.name || label});
        function fill(selected,initial=false){
          if(!dept) return;
          const nodes=org.nodes(db).filter(n=>n.enabled);
          const items=new Map(nodes.map(n=>[n.id,{id:n.id,parent:n.parent,name:OA.orgTree.parentTitle(db,n),code:n.code,title:org.label(db,n)}]));
          const allowed=OA.orgTree.lineage(db,nodes.filter(n=>!selected.length || selected.includes(org.corp(db,n))));
          for(const row of rows){
            if(!row.ids.length || selected.length && !selected.includes(row.co)) continue;
            const id=row.ids.at(-1),parent=row.ids.at(-2);
            // 例如门店已迁出，仍可在原主体的原上级下找到该门店。
            if(!items.has(id) || (!allowed.has(id) && parent && !org.within(db,db.nodes[parent],id)))
              items.set(id,{id,name:row.name,parent,title:row.title});
            row.ids.forEach(key=>allowed.add(key));
          }
          const visible=new Set(allowed);
          for(const id of allowed) org.path(db,db.nodes[id]).forEach(n=>visible.add(n.id));
          const options=[...items.values()].filter(n=>visible.has(n.id)).map(n=>({...n,selectable:allowed.has(n.id)}));
          const current=parts(form.elements[dept].value);
          const next=initial?current:current.filter(id=>allowed.has(id));
          OA.choicePicker(host(dept),dept,options,next.join('、'),{placeholder:'全部（含下级）'});
          if(next.length<current.length) toast('已移除不属于所选主体的'+dept);
        }
        OA.choicePicker(host(company),company,[...companies.values()],ctx.q[company],{placeholder:'全部',onChange:fill});
        fill(parts(ctx.q[company]),true);
      }
      cfg.ready?.(ctx);
    }
    return {...cfg,all,alias,ready};
  }
  const plannedCompany=r=>r.钉钉主体 || OA.recruitment.plannedTarget(r.部门,r.预计入职日期).钉钉主体;
  register('入职管理', () => relationFilters({
    tabs: '待入职 已取消入职',
    filter: (r, c) => r.状态 === c.tab,
    filters: '录用日期:quick 关键词:text:搜索姓名或手机号 钉钉主体:@+主体 部门:@+部门 四要素验证 登记表状态 预计入职:quick 最近登记:quick',
    search: '查看',
    hint: action('录用', 'link', '从应聘管理录用'),
    cols: (c) =>
      '序号 姓名 手机号 部门 钉钉主体 岗位 录用日期 预计入职日期 四要素验证 入职登记表 最近登记日期 实人认证' +
      (c.tab === '已取消入职' ? ' 取消原因' : ''),
    rows: [...OA.recruitment.pending(),...seed(8, (i) => ({
      ...person(i + 9),
      // 两位返聘样例显式关联原档案，其他候选人使用独立的模拟身份。
      ...([0,5].includes(i) ? {_staff:String(i+10)} : {
        姓名:['','邹可欣','吴若兰','黄思悦','罗依依','','白梓涵','黎楚楚'][i],
        手机号:'139****80'+(10+i), 身份证:'DEMO-HIRE-'+(10+i),
      }),
      钉钉ID:'',
      录用日期: date(-i - 1),
      预计入职日期: date(i + 1),
      最近登记日期: date(-i),
      四要素验证: i % 2 ? '已通过' : '未验证',
      入职登记表: i % 3 ? '已提交' : '未填写',
      实人认证: i % 2 ? '已认证' : '未认证',
      状态: i < 6 ? '待入职' : '已取消入职',
      取消原因: i >= 6 ? '个人原因' : '',
    }))],
    cell: (r, k) =>
      k === '钉钉主体' ? esc(plannedCompany(r) || '—') :
      k === '四要素验证' && r[k] === '未验证'
        ? status(r[k]) + ' ' + action('跳过')
        : k === '入职登记表'
          ? esc(r[k]) + ' ' + action('查看', 'link', '登记表')
          : undefined,
    ops: (r) => (r.状态 === '待入职' ? '确认入职 取消入职' : '恢复待入职'),
    actions: {
      从应聘管理录用: (_, c) => OA.openModule('recruit', () => OA.selectCandidate(c.render)),
      确认入职: onboard,
      登记表: (r, c) =>
        edit(
          '入职登记表',
          '!姓名 !手机号:tel 身份证 性别:女|男 部门:@部门 岗位 学历 联系地址 紧急联系人 联系电话',
          r,
          (v) => c.save(r, { ...v, ...(v.部门!==r.部门?OA.recruitment.plannedTarget(v.部门,r.预计入职日期):{}), 最近登记日期: date(), 入职登记表: '已提交' }),
          { width: 860 }
        ),
      跳过: (r, c) => confirm('跳过验证', '确定跳过该成员的四要素验证吗？', () => c.save(r, { 四要素验证: '已跳过' })),
      取消入职: (r, c) =>
        edit('取消入职', '姓名:view !取消原因:area', r, (v) => changeOnboarding(r,c,v.取消原因)),
      恢复待入职: (r, c) => changeOnboarding(r,c),
    },
  },['钉钉主体','部门',r=>({corp:plannedCompany(r),name:r.部门})]));
  function transferRows() {
    return org
      .staff()
      .flatMap((p) => {
        const periods = R.periods(p).reverse(),
          moves = [];
        for (const [i, item] of periods.entries()) {
          let previous = item.入职类型 === '跨主体调入' ? periods[i - 1] : null;
          for (const job of item.jobs) {
            if (previous && !job.correction && (previous.co !== item.co || previous.node !== job.node || previous.岗位 !== job.岗位))
              moves.push({
                来源:previous.node === job.node && previous.co !== item.co ? '组织迁移' : '个人调动',
                _id: p._id + '-' + job.生效时间,
                _staff: p._id,
                OA编号: p.OA编号,
                姓名: p.姓名,
                生效时间: job.生效时间,
                _from:{co:previous.co,node:previous.node,name:previous.部门,path:previous.组织路径},
                _to:{co:item.co,node:job.node,name:job.部门,path:job.组织路径},
                原主体: previous.钉钉主体,
                转入主体: item.钉钉主体,
                原部门: previous.部门,
                转入部门: job.部门,
                原岗位: previous.岗位,
                转入岗位: job.岗位,
                变更类型: previous.co === item.co ? '组织或岗位调整' : '跨主体调动',
                任职编号: item.id,
              });
            previous = { ...item, ...job };
          }
        }
        return moves;
      })
      .sort((a, b) => b.生效时间.localeCompare(a.生效时间));
  }
  OA.handlers.调动管理 = () => {
    OA.views('调动管理', {
      钉钉调动记录:()=>relationFilters(dingTransferConfig(),['主体',null,r=>({corp:r.主体})]),
      员工调动:()=>relationFilters(OA.transferUI.listConfig(transferRows),
        ['原主体','原部门',r=>r._order?.from || r._from],
        ['新主体','新部门',r=>r._order?.to || r._to]),
      组织迁移:()=>relationFilters(OA.handoverUI.listConfig(),['原主体',null,r=>r._from],['新主体',null,r=>r._to]),
    },OA.params.get('tab')==='组织调整'?'组织迁移':OA.params.get('tab'));
    const id=OA.params.get('id') || OA.params.get('batch');
    if (id) OA.handoverUI.detail(id);
  };
  const demoApprovalLinks=new Map();
  function dingTransferConfig() {
    const groups = {
      基础:'钉钉审批编号 标题 审批状态 审批结果 发起时间 完成时间 耗时 发起人钉钉ID 发起人工号 发起人姓名 发起人部门',
      审批:'审批记录(含处理人钉钉ID) 申请事项 历史审批人',
      内容:'实际申请人 入职日期 原部门 原职位 原岗位职级 原主部门 转入部门 转入职位 岗位等级 生效日期',
    };
    const fields = ['主体', ...Object.values(groups).flatMap(split)];
    // 沿用原审批编号和凭证关系，主体及发起人信息按申请时的组织快照展示。
    const records = seed(16, i => {
      const no = 'DD' + (300121 + i);
      const day = org.sampleOffset(-i - 5);
      const db = org.snapshot(day + 'T09:00');
      const p = org.present(org.baseStaff(i), db);
      const approver = org.baseStaff(i + 2);
      const result = i % 4 === 1 ? '拒绝' : '同意';
      return {
        主体:org.shortName(db,p._workCo), 钉钉审批编号:no, 标题:p.姓名 + '岗位调动申请',
        审批状态:'审批完成', 审批结果:result, 发起时间:day + ' 09:00',
        完成时间:org.sampleOffset(-i - 4) + ' 09:00', 耗时:'1天',
        发起人钉钉ID:p.钉钉ID, 发起人工号:p.ID, 发起人姓名:p.姓名, 发起人部门:p.部门,
        '审批记录(含处理人钉钉ID)':p.姓名 + '|' + p.钉钉ID + '|提交 → ' + approver.姓名 + '|' + approver.钉钉ID + '|' + result,
        申请事项:'岗位调动', 历史审批人:approver.姓名, 实际申请人:p.姓名, 入职日期:p.入职日期,
        原部门:p.部门, 原职位:p.岗位, 原岗位职级:p.岗位级别, 原主部门:p.部门,
        转入部门:cycle(depts,i + 2), 转入职位:cycle(jobs,i + 2), 岗位等级:'P3', 生效日期:org.sampleOffset(-i),
      };
    });
    function all() {
      const request = OA.transferReview.otherApprovals().find(x => x.类型 === '调岗');
      const links = read('org.approvalLinks',{});
      return records.map(item => {
        const r = {...item, _link:demoApprovalLinks.get(item.钉钉审批编号) || links[item.钉钉审批编号]};
        if (r.钉钉审批编号 === request?.审批单号) {
          r.主体 = org.shortName(org.snapshot(),request.来源企业);
          r.发起时间 = request.日期;
          r.完成时间 = request.审批完成时间;
          r.耗时 = '—';
          if (request.状态 === '审批中') {
            r.审批状态 = '审批中';
            r.审批结果 = '待处理';
            r.历史审批人 = '—';
            r['审批记录(含处理人钉钉ID)'] = r.发起人姓名 + '|' + r.发起人钉钉ID + '|提交';
          }
        }
        return r;
      }).sort((a,b) => b.发起时间.localeCompare(a.发起时间));
    }
    return {
      columnKey:'钉钉调动记录', groups, cols:['序号', ...fields], all,
      filters:'关键词:text:姓名或钉钉审批编号 主体:@+主体 审批状态:审批完成|审批中:全部 审批结果:同意|拒绝|待处理:全部 发起时间:range',
      alias:{关键词:r => [r.标题,r.钉钉审批编号,r.发起人姓名,r.实际申请人].join(' ')},
      tools:'导出', ops:r => r._link ? '详情 查看调动' : '详情 关联调动',
      cell:(r,k) => {
        if (k === '审批记录(含处理人钉钉ID)' || k === '标题')
          return '<span class="ding-transfer-text" title="' + esc(r[k]) + '">' + esc(r[k]) + '</span>';
      },
      ready:c => OA.transfers.watch($('.listing',OA.page),c.render),
      actions:{
        详情:r => dialog('审批详情',info(r,fields),null,{width:860}),
        查看调动:(r,c) => OA.transferUI.detail(r._link,c.render),
        关联调动:linkTransfer,
        导出:(_,c) => OA.download('钉钉调动记录',fields,c.filtered),
      },
    };
  }
  function linkTransfer(r,c) {
    const no = r.钉钉审批编号;
    const employee = org.staff().find(p => p.OA编号 === 'P' + r.发起人工号);
    // 调动单列表会合并岗位和职级，关联时按原始部门和岗位匹配。
    const options = employee && org.orders(employee).filter(order => order.stage !== '已撤销' &&
      order.to.name === r.转入部门 && order.to.job === r.转入职位);
    if (!options?.length) return org.problem('未找到同一员工且目标部门和岗位一致的调动单');
    dialog('关联调动',org.select('调动单',options.map(x => [x.id,x.id + ' · ' + OA.transfers.stamp(x.at)])),v => {
      demoApprovalLinks.set(no,v.调动单);
      c.render();
      toast('已关联，只作审批凭证');
    });
  }
  const reasons = () => read('reasons', ['个人发展', '家庭原因', '合同到期', '试用不通过', '其他']);
  // 按档案和本次入职日期关联。姓名、手机号、历史候选人均不用于反推任职。
  function linkedCandidate(p) {
    const rows = Object.values(read('rows.人才库',{}));
    return rows.find((x) => x?._staff === p._id && x.入职时间 === p.入职时间 &&
      (!p._candidate || p._candidate === x._id));
  }
  function validateDeparture(p, day) {
    if (!p?._active) return org.problem('此员工已离职或尚未入职，请核对当前任职');
    if (!day || day <= p.入职时间 || day > date()) return org.problem('离职日期须晚于本次入职且不晚于今天');
    const transfer = org.orders(p).find(OA.transfers.unfinished);
    if (transfer) return org.problem('该员工有未完成的调动 ' + transfer.id + '，请先核实或撤销调动，再办理集团离职');
    const later = org.orders(p).find((x) => x.stage === '已生效' && x.hire === p.入职时间 && x.at >= day + 'T00:00');
    if (later) return org.problem('离职日期会覆盖已生效的调动 ' + later.id + '，请核对离职生效日');
    return true;
  }
  function confirmDeparture(source, data, ticket, done) {
    const p = org.staff().find((x) => x._id === source._id);
    if (!p || p.入职时间 !== source.入职时间 || (ticket?.入职日期 && ticket.入职日期 !== p.入职时间))
      return org.problem('该离职记录不属于当前任职，请核对入职日期');
    if (!validateDeparture(p,data.离职日期)) return false;
    const linked = linkedCandidate(p);
    const old = Object.values(read('rows.离职管理',{})).find((x) => x?._staff === p._id &&
      x.离职确认 === '待确认' && x.入职日期 === p.入职时间);
    if (old && !ticket && old.离职日期 !== data.离职日期)
      return org.problem('该员工已有其他日期的待确认离职单，请先核对原单');
    const entry = { ...data, _staff:p._id, 姓名:p.姓名, 部门:p.部门, 岗位:p.岗位, 入职日期:p.入职时间,
      离职前工作状态:p.状态, 离职确认:'已确认', _suspect:false };
    const changes = [['离职管理',ticket?._id || old?._id,entry]];
    if (linked) changes.push(['人才库',linked._id,{
      状态:linked.状态 === '转正' ? '转正离职' : '试用离职', 在职状态:'离职',
      离职时间:entry.离职日期, 离职原因:entry.离职原因,
    }]);
    const log = { 操作模块:'离职', 操作内容:'办理离职', 操作时间:org.now().replace('T',' '), 操作人:people[0] };
    const disabled=OA.businessAccounts.departure(p,changes);
    if (!org.saveLinked(changes,() => dataset('员工档案',[]).change([p],{
      ...disabled,
      入职时间:p.入职时间, 离职时间:entry.离职日期, 状态:'离职', _log:[log,...(p._log || [])],
    }))) return false;
    done();
    toast('已确认离职，保留原任职记录');
    return true;
  }
  function leaveForm(r, c, staffRow) {
    return edit(
      r ? '修改离职信息' : '办理集团离职',
      (staffRow ? '姓名:view' : '!姓名:@人员') +
        ' !离职日期:date !离职类型:主动离职|被动离职 !离职原因:' +
        reasons().join('|') +
        ' 离职备注:area 附件:file',
      r ? { ...r, 姓名:OA.directory().find((x) => x.staff === r._staff)?.name || r.姓名 }
        : { 姓名: staffRow?.姓名, 离职日期: date() },
      (v) => {
        if (staffRow) v.姓名 = staffRow.姓名;
        const selected = OA.directory().find((x) => x.name === v.姓名);
        const p = staffRow || org.staff().find((x) => x._id === selected?.staff);
        if (!p) return org.problem('姓名不能唯一定位员工，请从员工档案办理');
        if (!validateDeparture(p,v.离职日期)) return false;
        if (r && r._staff && r._staff !== p._id) return org.problem('不能将离职单改为其他员工，请核对原档案');
        if (!r && !staffRow && Object.values(read('rows.离职管理',{})).some((x) =>
          x?._staff === p._id && x.入职日期 === p.入职时间 && x.离职确认 === '待确认'))
          return org.problem('该员工已有待确认的离职单，请核对原单');
        v.姓名 = p.姓名;
        v._staff = p._id;
        return c.save(r, {
          部门:p.部门, 岗位:p.岗位, 入职日期:p.入职时间, 离职前工作状态:p.状态,
          ...v,
          离职确认: '待确认',
          附件: v.附件 || r?.附件 || '',
        });
      },
      { width:860, ok:staffRow?'确认集团离职':r?'保存':'提交离职单',
        after:'<div data-exit-scope aria-live="polite"></div>',init(f){
          const scope=$('[data-exit-scope]',f);
          function show() {
            const name=f.elements.姓名?.value;
            const id=OA.directory().find(x=>x.name===name)?.staff;
            const person=staffRow || org.staff().find(p=>p._id===id);
            const job=person && R.periods(person)[0];
            const co=job && org.shortName(org.snapshot(),job.co);
            scope.innerHTML=(job?info({OA编号:person.OA编号,当前部门:job.部门,钉钉主体:job.钉钉主体,岗位:job.岗位}):'')+
              '<p class="ding-warning">集团离职将禁用 OA 和微动账号，保留历史档案。仅更换部门或钉钉主体，请使用「调动」。</p>'+
              (co?'<p class="note">离职前核对考勤、审批与假期余额并备份材料。请到「'+esc(co)+'」核实离职手续及通讯录移出结果。原型仅记录本地操作。</p>':'');
          }
          f.elements.姓名?.addEventListener('change',show);
          show();
        }}
    );
  }
  register('离职管理', () => relationFilters({
    tabs: '疑似离职记录 离职管理',
    defaultTab: '离职管理',
    states: '未确认 已确认 全部',
    byState: (r, c) => r.离职确认 === (c.state === '未确认' ? '待确认' : c.state),
    filter: (r, c) => (c.tab === '离职管理' ? !r._suspect : r._suspect),
    filters: '离职日期:quick 姓名 钉钉主体:@+主体 部门:@+部门',
    search: '查看',
    tools: '办理离职 离职原因管理 一键更新',
    cols: '序号 姓名 部门 钉钉主体 岗位 上级 离职前工作状态 离职确认 入职日期 离职日期 离职类型 离职原因 离职备注 附件',
    cell: (r,k) => k === '钉钉主体' ? R.corpText(r[k]) : undefined,
    all() {
      const staff = new Map(org.staff().map(p => [p._id,p]));
      const rows = seed(18, (i) => ({
        ...person(i),
        上级: people[i + 3],
        离职前工作状态: '在职',
        离职确认: i % 3 ? '待确认' : '已确认',
        离职日期: date(-i),
        离职类型: i % 2 ? '主动离职' : '被动离职',
        离职原因: cycle(reasons(), i),
        _staff: String(i + 1),
        _suspect: i >= 12,
      }));
      return dataset('离职管理',rows).all().map(r => {
        if (r.钉钉主体) return r;
        const p = staff.get(r._staff);
        // 离职日零点结束任职，取生效前的主体，避免返聘或后续调动覆盖历史记录。
        const end = r.离职日期 + 'T00:00';
        const job = p && R.periods(p).find(s => s.from < end && (!s.to || s.to >= end));
        return { ...r, 钉钉主体:job?.钉钉主体 || '—' };
      });
    },
    ops: (r) => (r.离职确认 === '已确认' ? '查看' : '更新钉钉离职信息 修改离职信息 确认离职信息'),
    actions: {
      办理离职: (_, c) => {
        c.tab = '离职管理';
        c.state = '未确认';
        c.reset();
        leaveForm(null, c);
      },
      修改离职信息: (r, c) => leaveForm(r, c),
      更新钉钉离职信息: (r, c) =>
        confirm('更新钉钉离职信息', '更新本地模拟的离职信息吗？', () =>
          c.save(r, { 离职前工作状态: '已离职', _suspect: false })
        ),
      确认离职信息: (r, c) =>
        confirm('确认集团离职',r.姓名+' 将于 '+r.离职日期+' 结束集团任职并禁用 OA 和微动账号。请核对「'+
          org.shortName(org.snapshot(),org.staff().find(x=>x._id===r._staff)?._workCo)+'」的离职手续和通讯录移出结果。', () => {
          const current = c.find(r._id);
          if (!current || current.离职确认 !== '待确认' || current.离职日期 !== r.离职日期 || current._staff !== r._staff)
            return org.problem('离职单已更新，请刷新核对');
          const person = org.staff().find((p) => p._id === r._staff);
          if (!person) return org.problem('未关联员工档案，请核实离职人员');
          return confirmDeparture(person,current,current,c.render);
        }),
      离职原因管理: () => {
        let arr = reasons();
        dialog(
          '离职原因管理',
          '<div class="tools"><input placeholder="离职原因">' +
            button('添加', 'primary', 'data-add') +
            '</div><div data-reasons></div>',
          () => write('reasons', arr),
          {
            init(f) {
              const show = () =>
                ($('[data-reasons]', f).innerHTML = arr
                  .map(
                    (a, i) =>
                      '<div class="line hstack"><span class="push">' +
                      esc(a) +
                      '</span>' +
                      button('删除', 'link danger', 'data-index="' + i + '"') +
                      '</div>'
                  )
                  .join(''));
              f.onclick = (e) => {
                const b = e.target.closest('button');
                if (!b) return;
                const input = $('input', f);
                if (b.hasAttribute('data-add') && input.value.trim()) {
                  arr.push(input.value.trim());
                  input.value = '';
                  show();
                }
                if (b.dataset.index !== undefined && arr.length > 1) {
                  arr.splice(+b.dataset.index, 1);
                  show();
                }
              };
              show();
            },
          }
        );
      },
    },
  },['钉钉主体','部门',r=>({corp:r.钉钉主体,name:r.部门})]));
})();
