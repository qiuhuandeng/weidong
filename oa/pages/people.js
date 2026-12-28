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
    tabBar,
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
    工作信息: '计划转正日期 转正时间 带教人 成才部门',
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
      带教人: '带教人:@人员',
      成才部门: '成才部门:@部门',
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
    const job=f.elements.岗位, grade=f.elements.岗位职级;
    const matchSalary=bindHireSalary(f,templates,day);
    job.addEventListener('change',update);
    grade.addEventListener('change',update);
    function update() {
      const db=org.snapshot((day.value || date())+'T00:00');
      const node=db.nodes[f.elements.任职组织 ? orgField.value : org.initialId(orgField.value,org.snapshot())];
      const co=node?.enabled && org.corp(db,node), company=db.corp[co];
      if (grade.dataset.job!==job.value) {
        const levels=OA.positions.get(job.value)?.grades || [];
        grade.replaceChildren(new Option(!job.value?'请先选择岗位':levels.length?'请选择职级':'不分级',''),
          ...levels.map(x=>new Option(x,x)));
        if (levels.length===1) grade.value=levels[0];
        grade.disabled=!levels.length;
        grade.required=!!levels.length;
        grade.closest('.field').querySelector('.label').classList.toggle('required',grade.required);
        grade.dataset.job=job.value;
      }
      matchSalary(node?.id);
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
  function bindSalaryAmounts(f,{packs,cities},onCustom){
    const e=f.elements;
    for (const key of ['薪资合计',...salaryParts]){
      e[key].step='0.01';
      e[key].min='0';
    }
    const total=()=>salarySum(Object.fromEntries(salaryParts.map(k=>[k,e[k].value])));
    const recalc=()=>{e.薪资合计.value=(total()/100).toFixed(2);};
    const custom=()=>{
      if (e.薪资类型.value==='自定义') return;
      e.薪资类型.value='自定义';
      onCustom?.();
    };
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
      if (!onCustom) custom();
      recalc();
    };
    for(const k of salaryParts) e[k].oninput=()=>{
      if(k==='城市补贴') e.城市补贴基础包.value='';
      if(k!=='城市补贴'||!onCustom) custom();
      recalc();
    };
    e.薪资合计.oninput=()=>{
      custom();
      const rest=total()-cents(e.基本工资.value);
      e.基本工资.value=(Math.max(0,cents(e.薪资合计.value)-rest)/100).toFixed(2);
    };
    return fill;
  }
  function hireSalaryForm(candidate){
    return '<section class="hire-pay"><h3 class="hstack">薪资标准 <small class="muted" data-hire-rate aria-live="polite"></small></h3>'+
      '<div class="form double">'+(candidate?fields('!岗位 岗位职级:岗位级别选项',candidate):'')+
      fields('!薪资类型:按岗位|自定义|暂不定薪 !生效日期:date 薪资基础包:薪资模板:选择基础包 !薪资合计:number',
        {薪资类型:'按岗位',生效日期:date()})+
      '<div class="full">'+table(OA.positions.parts,[{}],(_,k)=>
        '<input type="number" name="'+k+'" aria-label="'+k+'" placeholder="0">')+'</div>'+
      '<div class="field"><span class="label required">城市补贴：</span><div class="control hire-city">'+
      '<select name="城市补贴基础包" aria-label="城市补贴基础包">'+OA.opts(choices.城市模板,'','自定义')+'</select>'+
      '<input type="number" name="城市补贴" aria-label="城市补贴" value="0" required></div></div>'+
      fields('!操作说明',{操作说明:'入职定薪'})+'</div></section><p class="note" data-hire-tip></p>';
  }
  function bindHireSalary(f,templates,hireDay){
    const e=f.elements, type=e.薪资类型, start=e.生效日期, hint=$('[data-hire-rate]',f);
    const byJobOption=Array.from(type.options).find(o=>o.value==='按岗位');
    const parts=$$('.hire-pay .form > *',f).filter(part=>!part.contains(type)&&!part.contains(e.岗位)&&!part.contains(e.岗位职级));
    let node, previousDay=hireDay.value, automatic=true;
    const fill=bindSalaryAmounts(f,templates,()=>{automatic=false;render();});
    function render(){
      const job=e.岗位.value, level=e.岗位职级.value, day=start.value||previousDay;
      const ready=node && job && (!e.岗位职级.required || level);
      const rate=ready && OA.positions.resolve(job,level,node,day);
      const missing=!!ready&&!rate;
      byJobOption.disabled=missing;
      if (automatic) type.value=missing?'暂不定薪':'按岗位';
      const skip=type.value==='暂不定薪', byJob=type.value==='按岗位';
      for(const part of parts){
        part.hidden=skip;
        for(const input of $$('select,input',part)) input.disabled=skip;
      }
      for(const k of ['薪资合计',...OA.positions.parts]) e[k].readOnly=byJob;
      hint.textContent=!ready?'选择岗位和职级后匹配标准':!rate?(skip?'未匹配岗位标准，可选择自定义定薪':'未匹配岗位标准，请填写薪资或选择基础包'):
        skip?'可稍后在员工档案中定薪':'岗位参考　'+OA.positions.describe(rate);
      hint.dataset.reference=rate?OA.positions.describe(rate)+'（'+rate.from+' 起）':'';
      if (byJob){
        e.薪资基础包.value='';
        if (rate) fill(rate.salary);
        else for(const k of ['薪资合计',...OA.positions.parts]) e[k].value='';
      }
    }
    type.onchange=()=>{automatic=type.value==='按岗位';render();};
    start.onchange=render;
    return id=>{
      node=id;
      const day=hireDay.value;
      if(!start.value || start.value===previousDay || start.value<day) start.value=day;
      start.min=day;
      previousDay=day;
      render();
    };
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
      '</div>'+hireSalaryForm(),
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
  function staffProfile(
    page = OA.page,
    id = OA.params.get('id'),
    initial = OA.params.has('contract') ? '合同' : OA.params.get('tab'),
    point = '',
    initialPeriod = page === OA.page ? OA.params.get('period') : ''
  ) {
    const db = dataset('员工档案', staff());
    const primaryTabs = ['个人资料','任职经历'];
    const personalSections = ['基本信息','紧急联系人','学历信息','工作经历','家庭信息','银行卡信息','个人材料'];
    const personalTabs = ['入职档案','面试记录','数字资产','操作日志'];
    const businessTabs = ['任职概况','考勤','薪酬','绩效','合同与社保'];
    // 旧链接仍可直达合并后的栏目。
    const target = {
      在岗记录:'任职概况', 任职概览:'任职概况', 任职信息:'任职概况', 任职经历:'任职概况', 任职变动:'任职概况',
      历史岗位:'任职概况', 钉钉同步:'任职概况', 假勤审批:'考勤', 钉钉与出差:'考勤',
      薪资:'薪酬', 工资单:'薪酬', 历史薪资:'薪酬', 个税信息:'薪酬', 绩效单:'绩效',
      合同:'合同与社保', 社保:'合同与社保', 社保信息:'合同与社保',
    }[initial] || initial;
    let primary = businessTabs.includes(target) ? '任职经历' : '个人资料';
    let tab = businessTabs.includes(target) ? target : '任职概况';
    let personal = !point && personalTabs.includes(target) ? target : '入职档案';
    const positions = {个人资料:{},任职经历:{}};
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
      const log = {
        操作模块: module,
        操作内容: description + module,
        操作时间: date() + ' ' + new Date().toTimeString().slice(0, 8),
        操作人: people[0],
      };
      if (!db.change([row], { ...patch, _log: [log, ...(row._log || [])] })) return false;
      if (['任职', '再次入职', '离职'].includes(module)) resetProfile();
      else draw();
      toast('保存成功');
      return true;
    }
    function resetProfile() {
      selected = '';
      primary = '任职经历';
      tab = '任职概况';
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
    function personalNav() {
      if (point) return '';
      return '<div class="profile-nav" role="tablist" aria-label="个人资料">' +
        personalTabs.map(name => '<button type="button" role="tab" data-personal="' + name +
          '" aria-selected="' + (personal === name) + '">' + name + '</button>').join('') + '</div>';
    }
    function personalInfo() {
      return personalSections.map(k => {
        const filled = split(sections[k]).some(n => row[n] || row[n] === 0);
        return profileBlock(k, filled ? profileFields(row,sections[k]) : '',
          point ? '' : command('编辑','编辑:' + k),filled ? '' : '未填写');
      }).join('');
    }
    function employmentInfo(period, editable) {
      if (!period) return '';
      const atPoint = point && period.id === R.at(periods,point)?.id;
      const current = period.id === active?.id;
      const heading = atPoint ? '查询时任职' : current ? '当前任职' :
        period.状态 === '待入职' ? '待入职' : '历史任职';
      const data = {
        ...period.spell, ...period,
        ...(atPoint ? {组织路径:row.组织路径, 岗位:row.岗位} : {}),
        集团入职:period.spell.入职时间, 任职开始:period.开始时间, 任职结束:period.结束时间,
      };
      const fields = current ? '任职编号 钉钉主体 岗位 岗位级别 组织路径 集团入职 任职开始 ' + sections.工作信息 :
        '任职编号 钉钉主体 岗位 岗位级别 组织路径 集团入职 任职开始 任职结束 结束原因';
      const db=org.snapshot(), mapped=org.corp(db,db.nodes[period.node]);
      const hint=current && !point && period.co && mapped!==period.co
        ? '<p class="note">'+(mapped?'部门已绑定「'+esc(org.shortName(db,mapped))+'」，员工仍在「'+esc(org.shortName(db,period.co))+'」任职。如需转入，请办理调动。':'部门已解绑，员工原任职保留。')+'</p>' : '';
      return profileBlock(heading,hint+profileFields(data,fields),
        editable ? command('编辑','编辑:工作信息') : '',period.入职类型);
    }
    function payConfig() {
      const names = ['底薪', '绩效'];
      const markup = names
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
        '支付方式配置',
        '<div class="form">' + markup + '</div>',
        (v) => {
          for (const n of names) {
            const total = Number(v[n + 'W'] || 0) + Number(v[n + 'S'] || 0);
            if (v[n] === '按比例' && total > 100) {
              toast(n + '比例之和不能超过 100%', true);
              return false;
            }
          }
          return save('支付方式配置', { _payment: v });
        },
        {
          ok: '保存',
          init(f) {
            $$('input[type=number]', f).forEach((x) => {
              x.min = 0;
              if (x.name.endsWith('W') && row.钱包状态 !== '已开通') {
                x.disabled = true;
                x.placeholder = '未开通';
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
      const values = old || {
        ...current?.version?.record, 岗位:row.岗位, 薪资类型:'自定义',
        生效日期:current?.rate == null ? current?.from.slice(0,10) || date() : date(),
        失效日期:'', 操作说明:'', 薪资合计:current?.rate ?? '',
        基本工资:current?.version?.record.基本工资 ?? current?.rate ?? '',
      };
      const positionOn=day=>active.jobs.findLast(job=>job.生效时间.slice(0,10)<=day) || active;
      let reference=old?.参考标准;
      if (!old && current?.rate==null) values.薪资类型='按岗位';
      const title = old ? '修改薪资标准' : current?.rate == null ? '定薪' : '调薪';
      const templates=salaryTemplates();
      edit(title, [
        '岗位:view','岗位级别:岗位级别选项','!生效日期:date','失效日期:date','!薪资类型:按岗位|自定义','岗位标准:view',
        '#月薪构成','薪资基础包:薪资模板','城市补贴基础包:城市模板','!薪资合计:number', ...salaryParts.map(k => k + ':number'),...(current?.rate!=null || old?['异动类型:主动调薪|岗位变更|薪资级别变更|部门调动|薪酬方案调整|历史薪资更正']:[]),'!操作说明:area',
      ], values, (v) => {
        const latest = db.all().find(x => x._id === id);
        if (!latest || R.periods(latest).find(x => x.状态 === '在职')?.id !== active.id ||
            JSON.stringify(latest._salary || []) !== JSON.stringify(list))
          return org.problem('任职或薪资已更新，请重新打开档案');
        if (v.失效日期 && v.失效日期 < v.生效日期) return org.problem('失效日期不能早于生效日期');
        if (v.生效日期 < active.from.slice(0,10)) return org.problem('生效日期早于本段任职');
        const at = v.生效日期 === active.from.slice(0,10) ? active.from : v.生效日期 + 'T00:00';
        if (org.salaryVersions(row,periods).some(x => x.index !== i && x.from === at))
          return org.problem(v.生效日期 < date() ? '当天已有历史标准，请选择新的生效日期' : '当天已有薪资标准，请在对应记录上修改');
        const item=salaryItem(v,active.id,at,positionOn(v.生效日期).岗位,reference);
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
        after:'<p class="muted">修改合计时，差额计入基本工资。新标准从生效日开始计算，已封账的工资单保持不变。</p>',
        init(f) {
          const fields = f.elements;
          const fill=bindSalaryAmounts(f,templates);
          fields.生效日期.min = active.from.slice(0,10);
          const jobLabel=$$('output',f)[0], rateLabel=$$('output',f)[1];
          const grades=fields.岗位级别;
          function match(initial=false){
            const day=fields.生效日期.value || date(), job=positionOn(day);
            jobLabel.textContent=job.岗位;
            const plan=OA.positions.standard(job.岗位,job.node,day);
            const preferred=initial || grades.dataset.day!==day?(initial && old?.岗位级别) || job.岗位级别:grades.value;
            let rate=OA.positions.selectGrade(grades,plan,preferred);
            if (preferred && grades.value!==preferred && (initial && old || fields.薪资类型.value==='自定义')) {
              grades.add(new Option(preferred,preferred));
              grades.disabled=false;
              grades.value=preferred;
              rate=OA.positions.rateFor(plan,preferred);
            }
            grades.dataset.day=day;
            rateLabel.textContent=OA.positions.describe(rate);
            if (initial && old) return;
            reference=rate?rateLabel.textContent+'（'+rate.from+' 起）':'';
            if (fields.薪资类型.value!=='按岗位') return;
            if (!rate) {fields.薪资类型.value='自定义';return;}
            fields.薪资基础包.value='';
            fill(rate.salary);
          }
          fields.生效日期.onchange=grades.onchange=fields.薪资类型.onchange=()=>match();
          match(true);
        },
      });
    }
    let selected = '', periods = [], subset = [], active;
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
    let memberOpen = initial === '钉钉同步';
    const syncTitle = '钉钉成员信息';
    const lookup = {};
    // 多种表格可同时显示，各自只查找当前展示的行。
    function entryTable(key, cols, data, fn) {
      lookup[key] = data;
      return numbered(cols, data, fn);
    }
    function records() {
      const editable = !point && row._active && subset.some((x) => x.id === active?.id);
      const includes = (id) => subset.some((x) => x.id === id);
      const full = periods.length === 1;
      const scopedRows = (data, when) =>
        data
          .map((x) => {
            const item = R.owner(periods,x,when(x));
            return { ...x, _period:item?.id, 钉钉主体:item?.钉钉主体 || '待核对', 任职编号:item?.id || x._period || x.任职编号 || '待核对' };
          })
          .filter(x => full || includes(x._period));
      const head = (name, ops = '') => '<div class="toolbar"><h3>' + esc(name) + '</h3>' + ops + '</div>';
      const stacked = (main, sub) => esc(main || '—') + (sub ? '<small class="profile-sub">' + companyText(sub) + '</small>' : '');
      if (tab === '任职概况') {
        const tickets = OA.transfers.orders(row).filter(r =>
          !point && (includes(r.from.period) || includes(r.to.period))
        );
        // 有调动单时以单据为准，旧档案只补充没有对应单据的调动。
        const moves = tickets.map(r => ({
          id:r.id, 生效时间:OA.transfers.stamp(r.at), 调动前:r.from, 调动后:r.to,
          办理进度:OA.transferUI.progress(r), planned:!OA.transfers.applied(r),
        }));
        for (const s of subset) {
          const position = j => ({ node:j.node, name:j.部门, job:j.岗位, grade:j.岗位级别, path:j.组织路径, co:s.co, corp:s.钉钉主体 });
          for (const {from,to} of R.jobChanges(s)) {
            if (tickets.some(r => OA.transfers.applied(r) && r.from.period === s.id &&
              OA.transfers.stamp(r.at) === to.生效时间)) continue;
            moves.push({生效时间:to.生效时间, 调动前:position(from), 调动后:position(to), 办理进度:'已生效'});
          }
        }
        moves.sort((a,b) => b.生效时间.localeCompare(a.生效时间));
        const changes = !moves.length ? '' : head('调动记录') + numbered(
          '生效时间 调动前 调动后 办理进度' + (tickets.length ? ' 操作' : ''),moves,(r,k) => {
            if (k === '操作') return r.id ? command('详情','调动单:' + r.id) : '—';
            if (k === '办理进度') return status(r[k]);
            if (k === '生效时间' && r.planned) return stacked(r[k],'计划时间');
            if (k === '调动前' || k === '调动后') {
              const x = r[k], showCorp = r.调动前.co !== r.调动后.co;
              const namesake = r.调动前.node !== r.调动后.node && r.调动前.name === r.调动后.name;
              const dept = namesake && x.path ? x.path : x.name;
              return '<span class="profile-org" title="' + esc(x.path || x.name) + '">' +
                stacked([dept,x.job,x.grade].filter(Boolean).join(' · '),showCorp && OA.transferUI.companyName(x)) + '</span>';
            }
          }
        );
        const when=point || org.now(), db=org.snapshot(when);
        const accounts=R.memberships(row,periods).filter(x=>x.from<=when && (!point || !x.pending)).map(x=>({
          钉钉主体:org.shortName(db,x.co),企业用户ID:x.uid || '—',用途:x.purpose,
          成员状态:x.state || (x.to && x.to<=when?(x.converted?'转为正式任职':'已移出'):x.pendingExit && x.workEnd<=when?'待移出':x.uid && x.uid!=='待加入'?'已加入':
            row._dingHire && row._dingHire.co===x.co && !row._dingHire.joined ? (row._dingHire.sent?'待加入':'待推送') : '待核实'),
          生效时间:x.from.replace('T',' '),结束时间:x.to && x.to<=when?x.to.replace('T',' '):'—',
        }));
        const members = '<details class="profile-members"' + (memberOpen ? ' open' : '') +
          '><summary>' + OA.icon('down') + syncTitle + '</summary>' +
          numbered('钉钉主体 企业用户ID 用途 成员状态 生效时间 结束时间',accounts) +
          head('本段任职同步记录') + numbered('时间 企业用户ID 操作 同步结果',
            R.ledger(row).filter(r => includes(r.任职编号))) +
          '</details>';
        return employmentInfo(subset[0],editable) + changes + members;
      }
      if (tab === '考勤') {
        const daily = R.daily(R.raw().filter((x) => x._staff === id)).sort((a,b) => b.日期.localeCompare(a.日期));
        const rows = full ? daily : daily.map((r) => OA.worktime.project(r, includes)).filter(Boolean);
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
      const history = R.history(row,periods,!!point);
      const warning = history.unsaved ? '<p class="note">历史记录未能保存到本机，本次仅供查看。</p>' : '';
      if (tab === '薪酬') {
        const wages = scopedRows(history.wages,x => x.发薪时间).sort((a,b) => b.发薪时间.localeCompare(a.发薪时间));
        const total = wages.reduce((sum,w) => sum + Math.round(w.实发工资 * 100),0);
        const when = point || org.now();
        const standards = subset.flatMap(p => R.salaryBands(row,periods,p)).reverse();
        lookup.salary = standards;
        const current = R.at(standards,when);
        const standardTable = head('薪资标准', editable ?
          command(current?.rate == null ? '定薪' : '调薪','薪资') + command('支付方式','支付') : '') +
          numbered('月薪标准 标准来源 本段生效 截止时间 状态 操作', standards, (r,k,i) => {
            if (k === '月薪标准') return r.rate == null ? '—' : '<b>¥' + r.rate.toFixed(2) + '</b>';
            if (k === '标准来源') return r.rate == null ? '—' : esc(r.source);
            if (k === '本段生效') return esc(r.from.replace('T',' '));
            if (k === '截止时间') return esc(r.to?.replace('T',' ') || '—');
            if (k === '状态') return status(r.to && r.to <= when ? '已结束' : r.rate == null ? '待定薪' :
              r.from > when ? '待生效' : '生效中');
            if (k === '操作') {
              const canEdit = editable && r.version && !r.inherited && r.from.slice(0,10) >= date();
              return command('详情','标准详情:' + i) + (canEdit ? command('修改','薪资:' + r.version.index) : '');
            }
          });
        const taxes = subset.map(s => {
          const saved = taxValues(s);
          return {钉钉主体:s.钉钉主体,任职编号:s.id,报税主体:saved.报税主体,底薪免税额度:saved.底薪免税额度,绩效免税额度:saved.绩效免税额度};
        });
        return (
          warning + '<section class="profile-section">' + standardTable + '</section>' +
          (point ? '' : OA.settlementUI.profile(id,tab,includes,full)) +
          head('历史实发', '<span class="profile-total">实发合计 <b>¥' + (total / 100).toFixed(2) + '</b></span>') +
          numbered('发薪时间 钉钉主体 任职编号 实发工资', wages, (r,k) =>
            k === '实发工资' ? Number(r[k]).toFixed(2) : undefined) +
          (editable && row._payment ? info(row._payment) : '') +
          head('个税信息', editable ? command('编辑','编辑:个税信息') : '') +
          numbered('钉钉主体 任职编号 报税主体 底薪免税额度 绩效免税额度',taxes)
        );
      }
      if (tab === '合同与社保') {
        const items = [];
        for (const spell of new Set(subset.map((s) => s.spell))) {
          contracts(spell).forEach((c, i) => {
            const ranges = subset.filter(s => s.spell === spell && contractOverlaps(s,c));
            if (!ranges.length) return;
            items.push({
              ...c,
              合同类型: c.合同类型 || (c.结束日期?'固定期限劳动合同':'无固定期限劳动合同'),
              合同状态: contractState(c,point ? point.slice(0,10) : date()),
              钉钉主体: [...new Set(ranges.map((x) => x.钉钉主体))].join('、'),
              index: spell === row ? i : -1,
              有效期: (c.开始日期 || '—') + ' 至 ' + (c.结束日期 || '长期'),
              任职编号: ranges.map((x) => x.id).join('、'),
              可编辑: editable && ranges.some((x) => x.id === active.id),
            });
          });
        }
        const plans = subset.map((s) => ({
          钉钉主体: s.钉钉主体,
          任职编号: s.id,
          缴纳公司:s.spell._insurance?.[s.id]?.缴纳公司,参保地区:s.spell._insurance?.[s.id]?.参保地区,
          社保方案: s.spell._insurance?.[s.id]?.社保方案 || s.spell.社保方案 || '待配置',
        }));
        return (
          warning + head('劳动合同', editable ? command('新增', '合同') : '') +
          entryTable('合同详情','合同 钉钉主体 合同甲方主体 合同类型 合同签署时间 有效期 合同状态 操作', items, (r, k, i) =>
            k === '合同状态' ? status(r[k]) : k === '操作'
              ? command('详情', '合同详情:' + i) + (r.可编辑 ? command('编辑', '合同:' + r.index) : '')
              : undefined
          ) +
          head('参保信息', editable ? command('编辑', '编辑:社保') : '') +
          numbered('钉钉主体 任职编号 社保方案 缴纳公司 参保地区', plans)
        );
      }
      if (tab === '绩效') {
        const rows = scopedRows(history.scores,x => x.考核日期);
        return warning + (point ? '' : OA.settlementUI.profile(id,tab,includes,full)) +
          head('绩效考核') + numbered('考核日期 钉钉主体 任职编号 考核项目 绩效得分', rows);
      }
    }
    function content() {
      if (primary === '任职经历') return records();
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
        case '数字资产':
          return OA.businessAccounts.assets(row,numbered,command);
        default:
          return personalInfo();
      }
    }
    // 同一主体可有多段任职，始终按任职编号切换。
    function spellList(view) {
      if (periods.length < 2) return '';
      const choice = (key, label, title) =>
        '<button type="button" role="tab" data-spell="' + esc(key) + '" aria-selected="' + (key === selected) +
        '" title="' + esc(title) + '">' + label + '</button>';
      const items = periods.map(s => {
        const company = view.corp[s.co]?.label || s.钉钉主体;
        const label = [company,s.部门].filter(Boolean).join(' · ');
        return choice(s.id,
          '<strong>' + esc(label) + '</strong><span class="period-state" data-state="' + esc(s.状态) + '">' +
          esc(s.状态) + '</span><small>' +
          esc(s.from.slice(0,10) + (s.to ? ' 至 ' + s.to.slice(0,10) : ' 至今')) + '</small>',
          [s.钉钉主体,s.组织路径,s.开始时间 + (s.to ? ' 至 ' + s.结束时间 : ' 至今')].join(' · '));
      }).join('');
      return '<div class="spell-tabs" role="tablist" aria-label="任职记录">' + items + '</div>';
    }
    function identity(responsible, scoped) {
      const canAct = !scoped || selected === (active || periods[0])?.id;
      const actions = point ? '<span class="note">历史查询 · 只读</span>' : !canAct ? '' :
        row._active ? button('更正部门','','data-do="更正部门"') + button('调动','','data-do="任职"') + button('离职','','data-do="离职"') :
        row.状态 === '离职' ? button('返聘','primary','data-do="返聘" title="再次入职"') : '';
      const role = [brands.get(row.在岗主体),row.部门,row.岗位].filter(Boolean).join(' · ');
      const roleLabel = point ? '查询时任职' : row._active ? '当前任职' : row.状态 === '待入职' ? '拟入职' : '最近任职';
      return '<div class="staff-identity"><span class="profile-avatar" aria-hidden="true">' +
        esc(Array.from(row.姓名 || '员')[0]) + '</span><div class="profile-person"><div class="profile-name"><h2>' +
        esc(row.姓名) + '</h2><span>' + esc(row.OA编号) + '</span>' + status(row.状态) +
        (scoped ? '<span>任职次数 ' + periods.length + '</span>' : '') + '</div>' +
        '<div class="staff-meta" title="' + esc([row.在岗主体,row.组织路径].join(' · ')) + '">' +
        '<div><small>' + roleLabel + '</small>' + esc(role || '—') + '</div>' +
        (responsible.length ? '<span>负责组织　' + esc(responsible.join('、')) + '</span>' : '') +
        '</div></div>' + actions + '</div>';
    }
    const initialAnchor = {假勤审批:'假勤审批',钉钉与出差:'假勤审批',社保:'参保信息',社保信息:'参保信息',个税信息:'个税信息',
      钉钉同步:syncTitle,历史岗位:'调动记录',任职变动:'调动记录'}[initial];
    function locate(pane, node) {
      if (!node) return;
      const offset = node.getBoundingClientRect().top - pane.getBoundingClientRect().top;
      pane.scrollTop += offset - parseFloat(getComputedStyle(pane).paddingTop);
    }
    function draw(resetScroll = false) {
      const previous = page.querySelector('.staff-profile');
      if (previous) {
        const nav = previous.querySelector('.profile-nav,.spell-tabs');
        positions[previous.dataset.primary] = {
          top:previous.querySelector('.staff-content').scrollTop,
          tables:[...previous.querySelectorAll('.staff-content .grid')].map(el => el.scrollLeft),
          navTop:nav?.scrollTop, navLeft:nav?.scrollLeft,
        };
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
      const period = periods.find(p => p.id === selected) || (point && R.at(periods,point)) || active || periods[0];
      selected = period?.id || '';
      subset = period ? [period] : [];
      const employment = primary === '任职经历';
      const list = employment ? spellList(view) : personalNav();
      page.innerHTML = '<div class="staff-profile panel" data-primary="' + primary + '">' +
        identity(responsible,employment) + tabBar(primaryTabs,primary) +
        '<div class="profile-body">' + list + '<div class="profile-main">' +
        (employment ? tabBar(businessTabs,tab,'business') : '') +
        '<section class="staff-content" aria-label="' + esc(employment ? tab : personal) +
        '">' + content() + '</section></div></div></div>';
      if (!point) OA.transfers.watch(page.querySelector('.staff-profile'), draw);
      const members = page.querySelector('.profile-members');
      if (members) members.ontoggle = () => { memberOpen = members.open; };
      const pane = page.querySelector('.staff-content');
      const nav = page.querySelector('.profile-nav,.spell-tabs');
      const pos = positions[primary];
      if (nav) {
        nav.scrollTop = pos.navTop || 0;
        nav.scrollLeft = pos.navLeft || 0;
      }
      if (!resetScroll) {
        pane.scrollTop = pos.top || 0;
        pane.querySelectorAll('.grid').forEach((el,i) => { el.scrollLeft = pos.tables?.[i] || 0; });
      }
      if (!previous && personalSections.includes(target)) {
        locate(pane,pane.querySelector('[data-section="' + target + '"]'));
      } else if (!previous && initialAnchor) {
        const anchor = [...pane.querySelectorAll('h3,summary')].find(el => el.textContent === initialAnchor);
        locate(pane,anchor);
      }
      page.querySelector('.profile-main [aria-selected="true"]')?.scrollIntoView({block:'nearest',inline:'nearest'});
      if (resetScroll || !previous)
        nav?.querySelector('[aria-selected="true"]')?.scrollIntoView({block:'nearest',inline:'nearest'});
      for (const bar of page.querySelectorAll('[role="tablist"]')) {
        if (bar === nav) bar.setAttribute('aria-orientation',getComputedStyle(bar).display === 'flex' ? 'horizontal' : 'vertical');
        else bar.setAttribute('aria-label',bar.closest('.profile-main') ? '任职业务' : '档案分类');
        const buttons = [...bar.querySelectorAll('[role="tab"]')];
        for (const b of buttons) b.tabIndex = b.getAttribute('aria-selected') === 'true' ? 0 : -1;
        bar.onkeydown = e => {
          const keys = bar === nav && getComputedStyle(bar).display !== 'flex' ? ['ArrowUp','ArrowDown'] : ['ArrowLeft','ArrowRight'];
          if (!keys.includes(e.key)) return;
          e.preventDefault();
          const index = buttons.indexOf(e.target) + (e.key === keys[0] ? -1 : 1);
          chooseTab(buttons[(index + buttons.length) % buttons.length]);
        };
      }
    }
    function chooseTab(b) {
      if (b.getAttribute('aria-selected') === 'true') return;
      const {spell,business,personal:section,tab:area} = b.dataset;
      if (spell) selected = spell;
      else if (section) personal = section;
      else if (business) tab = business;
      else primary = area;
      draw(!area);
      const attr = spell ? 'spell' : section ? 'personal' : business ? 'business' : 'tab';
      page.querySelector('[data-' + attr + '][aria-selected="true"]')?.focus({preventScroll:true});
    }
    page.onclick = (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      if (b.dataset.personal || b.dataset.spell || b.dataset.business || b.dataset.tab) return chooseTab(b);
      const [key, n] = (b.dataset.do || '').split(':');
      if (key === '月结') return OA.settlementUI.detail(n,id,tab === '绩效' ? '绩效来源' : '结算明细',true);
      if (key === '卡') return R.detail(lookup[key][n], { readOnly: true });
      if (key === '审批') return R.approvalDetail(lookup[key][n]);
      if (key === '合同详情')
        return dialog('合同详情', info(lookup[key][n], '合同 合同状态 合同甲方主体 合同类型 合同签署时间 有效期 钉钉主体 任职编号'));
      if (key === '任职') return changePost();
      if (key === '更正部门') return OA.transferUI.correct(id,resetProfile);
      if (key === '调动单') return OA.transferUI.detail(n, draw);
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
      if (key === '离职') leaveForm(null,{
        save:(_,v) => confirmDeparture(row,v,null,resetProfile),
      },row);
    };
    draw();
  }
  OA.handlers.档案详情 = () => staffProfile();
  OA.openProfile = (id, tab = '个人资料', done, point = '', period = '') => {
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
        const uid='DT-'+request.co+'-'+request.id.replaceAll('-','').slice(0,10).toUpperCase();
        if (!checkMember(fresh._home,request.入职时间,uid,r._id)) return false;
        return c.save(r,{钉钉ID:uid,_dingHire:{...request,joined:org.now()}},'已模拟回填钉钉 ID');
      },{ok:retry?'重试':'模拟回传'});
  }
  register('员工档案', () => {
    choices.档案企业 = org.corpOptions(org.snapshot()).map((x) => x[1]);
    return {
      rows: staff(),
      ready: (ctx) => OA.transfers.watch($('.listing', OA.page), ctx.render),
      all: () => {
        const db = org.snapshot();
        return dataset('员工档案', staff())
          .all()
          .map((r) => {
            const p = org.present(r, db);
            const periods = R.periods(p);
            const current=periods.find(x=>x.状态==='在职' && x.co===p._workCo);
            p.钉钉ID=current?.企业用户ID==='待加入'?'':current?.企业用户ID||'';
            p._deptLabel = org.path(db,db.nodes[p._node]).flatMap(n=>[n.name,n.name+'（'+n.code+'）']).join('、') || p.部门;
            p.任职次数 = periods.length;
            p._memberIds = [...new Set(R.memberships(p,periods).map(x=>x.uid).filter(x=>x && x!=='待加入'))].join('、');
            p.任职主体 = [...new Set(periods.map((s) => s.钉钉主体))].join('、');
            p.当前主体 = p._active ? p.在岗主体 : '—';
            return { ...p, ...contractSummary(r,db.day) };
          })
          .sort((a, b) => Number(b._id.startsWith('n')) - Number(a._id.startsWith('n')) || b.任职次数 - a.任职次数);
      },
      alias: { 部门:r=>r._deptLabel, 钉钉ID:r=>r._memberIds, 关键词: (r) => [r.OA编号, r.姓名, r.手机号, r._memberIds, r.岗位, r.组织路径].join(' ') },
      size: 20,
      filters:
        '关键词 部门:@+部门 岗位 状态:员工状态 入职时间:quick 转正时间:quick 离职时间:quick 合同状态 钱包状态 任职主体:档案企业',
      search: '查看',
      tools: '导出 导入 字段',
      resetWidthLabel: '复原',
      ops: (r) => r._active ? '查看 更正部门 调动' : '查看',
      cols: '序号 OA编号 姓名 钉钉ID 部门 岗位 当前主体 手机号 入职时间 转正时间 离职时间 有效合同状态 劳动合同 钱包状态 状态',
      cell: (r, k) =>
        k==='钉钉ID' && !r.钉钉ID && r._active && r._dingHire && !r._dingHire.joined && r._dingHire.co===r._workCo
          ? action(r._dingHire.sent?'待加入':'待推送','link','钉钉入职进度') :
        k === '姓名' ? action(r.姓名, 'link', '查看') : k === '劳动合同' && r[k] ? action('查看','link','查看合同') : undefined,
      actions: {
        钉钉入职进度:dingReceipt,
        调动:(r,c)=>OA.transferUI.start(r._id,c.render),
        更正部门:(r,c)=>OA.transferUI.correct(r._id,c.render),
        导入: importStaff,
        查看: (r, c) => OA.openProfile(r._id, '个人资料', c.render),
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
    };
  });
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
      '<div class="full hire-match" data-match aria-live="polite" hidden></div></div>'+hireSalaryForm(r),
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
  function checkMember(node, day, uid, except) {
    if (!uid) return true;
    const at = day + 'T00:00', db = org.snapshot(at), co = org.corp(db,db.nodes[node]);
    const other = R.memberOwner(co,uid,except,at);
    return !other || org.problem('该钉钉主体的成员 ID 已关联 ' + other.OA编号 + '，请核实后办理');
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
  register('入职管理', () => ({
    tabs: '待入职 已取消入职',
    filter: (r, c) => r.状态 === c.tab,
    filters: '录用日期:quick 关键词:text:搜索姓名或手机号 四要素验证 登记表状态 预计入职:quick 最近登记:quick',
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
      k === '钉钉主体' ? esc(r.钉钉主体 || OA.recruitment.plannedTarget(r.部门,r.预计入职日期).钉钉主体 || '—') :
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
  }));
  const transferCols =
    '序号 钉钉审批编号 标题 审批状态 审批结果 发起时间 完成时间 耗时 发起人钉钉ID 发起人工号 发起人姓名 发起人部门 审批记录(含处理人钉钉ID) 申请事项 历史审批人 实际申请人 入职日期 原部门 原职位 原岗位职级 原主部门 转入部门 转入职位 岗位等级 生效日期';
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
      员工调动: () => OA.transferUI.listConfig(transferRows, (r) =>
        dialog(
          '调动详情',
          info(r, 'OA编号 姓名 变更类型 生效时间 原主体 转入主体 原部门 转入部门 原岗位 转入岗位 任职编号') +
            '<h3>钉钉同步</h3>' +
            table(
              '时间 钉钉主体 操作 同步结果',
              R.ledger(org.staff().find((p) => p._id === r._staff)).filter((x) => x.时间 === r.生效时间)
            ),
          null,
          { width: 860 }
        )
      ),
      组织迁移:()=>OA.handoverUI.listConfig(),
    },OA.params.get('tab')==='组织调整'?'组织迁移':OA.params.get('tab'));
    const id=OA.params.get('id') || OA.params.get('batch');
    if (id) OA.handoverUI.detail(id);
  };
  OA.transferApprovals = (c) => {
    const request=OA.transferReview.otherApprovals().find((x)=>x.类型==='调岗');
    const entries=seed(16, (i) => {
          const tracked=request.审批单号==='DD'+(300121+i), pending=tracked && request.状态==='审批中';
          let p = person(i);
          return {
            ...p,
            钉钉审批编号: 'DD' + (300121 + i),
            标题: p.姓名 + '岗位调动申请',
            审批状态: pending ? '审批中' : '已完成',
            审批结果: pending ? '待处理' : '同意',
            发起时间: tracked ? request.日期 : date(-i - 5),
            完成时间: tracked ? request.审批完成时间 : date(-i - 4),
            耗时: '1天',
            发起人钉钉ID: p.钉钉ID,
            发起人工号: p.ID,
            发起人姓名: p.姓名,
            发起人部门: p.部门,
            '审批记录(含处理人钉钉ID)': '同意',
            申请事项: '岗位调动',
            历史审批人: people[i + 2],
            实际申请人: p.姓名,
            原部门: p.部门,
            原职位: p.岗位,
            原岗位职级: 'P2',
            原主部门: p.部门,
            转入部门: cycle(depts, i + 2),
            转入职位: cycle(jobs, i + 2),
            岗位等级: 'P3',
            生效日期: date(-i),
          };
        });
    dialog('钉钉调动审批','<div class="tools"><input type="search" aria-label="搜索调动审批" placeholder="姓名或钉钉审批编号">' +
      button('重置','','data-clear') + button('导出','','data-export') + '</div><div data-requests></div>',null,{width:1120,init(f){
        const body=$('[data-requests]',f),input=$('input',f);
        let matches;
        function show(){
          const linked=read('org.approvalLinks',{});
          matches=entries.filter((r)=>[r.标题,r.钉钉审批编号].join(' ').includes(input.value.trim()));
          body.innerHTML=table('钉钉审批编号 标题 审批状态 发起时间 转入部门 操作',matches,(r,k,i)=>{
            if(k!=='操作')return esc(r[k]);
            return '<div class="row-actions">'+button('详情','link','data-check="'+i+'"') +
              button(linked[r.钉钉审批编号]?'查看调动':'关联调动','link','data-relate="'+i+'"')+'</div>';
          });
        }
        f.onsubmit=(e)=>{e.preventDefault();show();};
        input.oninput=show;
        $('[data-clear]',f).onclick=()=>{input.value='';show();};
        $('[data-export]',f).onclick=()=>OA.download('钉钉调动审批',split(transferCols).slice(1),matches);
        body.onclick=(e)=>{
          const d=e.target.closest('button')?.dataset;
          if(!d)return;
          if(d.check!=null)return dialog('审批详情',info(matches[d.check],split(transferCols).slice(1)),null,{width:860});
          const r=matches[d.relate], no=r.钉钉审批编号;
          const link=read('org.approvalLinks',{})[no];
          if(link)return OA.transferUI.detail(link,c.render);
          const options=c.all().filter((x)=>x.调动单号 && x.OA编号==='P'+r.发起人工号 &&
            x.转入部门===r.转入部门 && x.转入岗位===r.转入职位 && x.办理进度!=='已撤销');
          if(!options.length)return org.problem('未找到同一员工且目标部门和岗位一致的调动单');
          dialog('关联调动',org.select('调动单',options.map((x)=>[x.调动单号,x.调动单号+' · '+x.生效时间])),(v)=>{
            const saved=read('org.approvalLinks',{});
            if(!OA.write('org.approvalLinks',{...saved,[no]:v.调动单}))return false;
            show();toast('已关联，只作审批凭证');
          });
        };
        show();
    }});
  };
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
  register('离职管理', () => ({
    tabs: '疑似离职记录 离职管理',
    defaultTab: '离职管理',
    states: '未确认 已确认 全部',
    byState: (r, c) => r.离职确认 === (c.state === '未确认' ? '待确认' : c.state),
    filter: (r, c) => (c.tab === '离职管理' ? !r._suspect : r._suspect),
    filters: '离职日期:quick 姓名 部门:@部门',
    search: '查看',
    tools: '办理离职 离职原因管理 一键更新',
    cols: '序号 姓名 部门 岗位 上级 离职前工作状态 离职确认 入职日期 离职日期 离职类型 离职原因 离职备注 附件',
    rows: seed(18, (i) => ({
      ...person(i),
      上级: people[i + 3],
      离职前工作状态: '在职',
      离职确认: i % 3 ? '待确认' : '已确认',
      离职日期: date(-i),
      离职类型: i % 2 ? '主动离职' : '被动离职',
      离职原因: cycle(reasons(), i),
      _staff: String(i + 1),
      _suspect: i >= 12,
    })),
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
  }));
})();
