'use strict';
(() => {
  const {
    $,
    $$,
    page,
    handlers,
    esc,
    toast,
    split,
    button,
    fields,
    values,
    tabBar,
    table,
    opts,
    dataset,
    navigate,
    toggle,
  } = OA;
  function editPage(title, body, row, back, submit) {
    page.innerHTML =
      '<form class="panel" autocomplete="off"><div class="toolbar"><h3>' +
      title +
      '</h3>' +
      button('取消', '', 'data-back') +
      '<button class="btn primary" type="submit">保存</button></div>' +
      '<div class="padded"><div class="field"><span class="label required">状态：</span>' +
      toggle(row.状态 === '启用') +
      '</div>' +
      body +
      '</div></form>';
    const form = $('form', page),
      sw = $('.switch', form);
    $('.setup-name', form).prepend(sw.closest('.field'));
    sw.type = 'button';
    sw.onclick = () => sw.setAttribute('aria-checked', sw.getAttribute('aria-checked') !== 'true');
    $('[data-back]', form).onclick = back;
    page.onsubmit = (e) => {
      e.preventDefault();
      const v = values(form);
      v.状态 = sw.getAttribute('aria-checked') === 'true' ? '启用' : '禁用';
      if (submit(v, form)) {
        toast('保存成功');
        back();
      }
    };
    return form;
  }
  const groups = split(
    '迟到扣款 早退扣款 请假扣款 旷工扣款 漏打卡扣款 不计薪规则 全勤奖 工龄工资 病假工资 婚假工资 丧假工资 加班工资'
  );
  const policy = '!规则:~扣款|事假|旷工 !比例（%）:number';
  function ruleSpec(n) {
    return (
      {
        加班工资:'!每小时金额:number',
        请假扣款: '指定请假日期:~周末请假|节假日请假 ' + policy,
        旷工扣款: '!扣款比例（%）:number',
        漏打卡扣款: policy,
        不计薪规则: '!入职天数:number',
        全勤奖: '!全勤奖:number 漏打卡:check 补卡:check 迟到:check 早退:check 请假:check 调休:check 中途离职:check',
        工龄工资: '!每满1年（元）:number !上限（元）:number',
      }[n] || '!规则:~按薪资标准算|按最低工资算|固定金额 !比例（%）:number'
    );
  }
  function interval(row = {}) {
    return (
      '<div class="hstack interval"><input type="number" min="0" required aria-label="区间（分钟）" value="' +
      esc(row.分钟 || 0) +
      '"> 分钟以上' +
      '<input type="number" min="0" required aria-label="次数" value="' +
      esc(row.次数 || 0) +
      '"> 次以上<select aria-label="规则">' +
      opts('扣款 事假 旷工', row.规则 || '扣款', '') +
      '</select>' +
      '<input type="number" step="any" min="0" required aria-label="比例" value="' +
      esc(row.比例 || 0) +
      '"> %' +
      button('添加', 'link', 'data-more') +
      button('删除', 'link danger', 'data-remove') +
      '</div>'
    );
  }
  function legacyInfo(r) {
    if (!r) return '';
    const names = split('计薪方式 计薪天数 加班核算 迟到扣款 早退扣款 旷工扣款 漏打卡扣款 事假扣款 备注').filter(
      (n) => r[n] != null && r[n] !== ''
    );
    if (!names.length) return '';
    return (
      '<details class="line"><summary>原计薪设置</summary><div class="form double">' +
      fields(
        names.map(
          (n) =>
            n +
            ':' +
            (n === '计薪方式'
              ? '按月计薪|按日计薪'
              : n === '加班核算'
                ? '按小时|按天'
                : n === '备注'
                  ? 'area'
                  : 'number')
        ),
        r
      ) +
      '</div></details>'
    );
  }
  handlers.新增计薪规则 = () => {
    const db = dataset('计薪规则', OA.rules()),
      id = OA.params.get('id'),
      copy=OA.params.get('copy'),
      r = db.all().find((x) => x._id === (id || copy));
    const range=OA.policy.range(r);
    const rules = r?._rules || {};
    if (r && !r._rules) {
      if (r.满勤奖) rules.全勤奖 = { 全勤奖: r.满勤奖,迟到:true,早退:true,请假:true,漏打卡:true };
      for (const name of ['病假工资', '婚假工资', '丧假工资']) {
        const value = r[name.replace('工资', '薪资')];
        if (value) rules[name] = { 规则: '固定金额', '比例（%）': value };
      }
    }
    const markup =
      '<div class="form setup-name">' +
      fields('!规则包名称 !每分钟津贴:number !生效日期:date 失效日期:date', {
        规则包名称:copy && r?r.名称+'（副本）':r?.名称,每分钟津贴:r?.每分钟津贴??(r?'0.10':'0.00'),
        生效日期:r && !copy?range.start:OA.date(),失效日期:copy?'':range.end}) +
      '</div>' +
      legacyInfo(r) + '<p class="note">每分钟津贴按核准分钟数和起班时的标准计算，不发放填 0。日薪按当月自然日折算。迟到、早退按符合的最高分钟和次数档计扣，旷工按配置比例折算。请假与加班按已核定数据计算。</p>' +
      groups
        .map(
          (n, i) =>
            '<section class="line" data-section="' +
            i +
            '"><div class="hstack"><h3>' +
            n +
            '</h3>' +
            button('添加', 'link', 'data-rule') +
            '</div><div data-body></div></section>'
        )
        .join('');
    const form = editPage(
      copy?'复制规则包':r ? '编辑规则包' : '新增规则包',
      markup,
      r || {},
      () => navigate('计薪规则'),
      (v, f) => {
        if (!v.规则包名称 || db.all().some(x=>x._id!==id && x.名称===v.规则包名称)) {
          toast(v.规则包名称?'规则包名称已存在':'请输入规则包名称', true);
          return false;
        }
        if(!v.生效日期 || v.失效日期 && v.失效日期<v.生效日期) return OA.org.problem('请核对生效和失效日期');
        const rules = {};
        for (const el of $$('[data-section]', f)) {
          const k = groups[el.dataset.section];
          if (!el.hasAttribute('data-on')) continue;
          if (+el.dataset.section < 2) {
            const records = $$('.interval', el).map((line) => {
              const [minutes, times, rule, rate] = $$('input,select', line);
              return { 分钟: minutes.value, 次数: times.value, 规则: rule.value, 比例: rate.value };
            });
            if (new Set(records.map((x) => x.分钟)).size !== records.length) {
              toast(k + '的起始分钟不能相同', true);
              return false;
            }
            rules[k] = records;
          } else {
            rules[k] = {};
            for (const input of $$('input,select', el)) {
              if (input.matches('[type=radio],[type=checkbox]') && !input.checked) continue;
              rules[k][input.name.split('.')[1]] = input.value;
            }
          }
        }
        const target=copy?null:r;
        const {规则包名称:名称,...other}=v;
        // 模板只记录有效期，原版本按原样留存，复制时不继承历史及人员限制。
        const {_versions=[],...prior}=target || {};
        return db.change([target],{名称,...Object.fromEntries(Object.entries(other).filter(([k])=>!k.includes('.'))),
          _template:true,_rules:rules,_range:{start:v.生效日期,end:v.失效日期},_versions:target?[prior,..._versions]:[]});
      }
    );
    form.elements.每分钟津贴.step='0.01';
    form.elements.每分钟津贴.min=0;
    for (const section of $$('[data-section]', form)) {
      const i = +section.dataset.section,
        n = groups[i],
        body = $('[data-body]', section),
        btn = $('[data-rule]', section);
      function paint(on, existing) {
        section.toggleAttribute('data-on', on);
        btn.textContent = on ? '删除' : '添加';
        btn.classList.toggle('danger', on);
        if (!on) {
          body.innerHTML = '<p class="note">默认不启用，点击“添加”设置' + n + '。</p>';
          return;
        }
        if (i < 2) {
          body.innerHTML = (existing || [{}]).map(interval).join('');
          return;
        }
        body.innerHTML =
          '<div class="form">' +
          fields(ruleSpec(n), existing || {}) +
          '</div>' +
          (i === 5 ? '<p class="note">入职天数以内（含）发生离职不计薪。</p>' : '');
        for (const input of $$('input,select', body)) {
          input.name = i + '.' + input.name;
          if (input.type === 'number') input.min = 0;
        }
        if(i===6)body.insertAdjacentHTML('beforeend','<p class="note">勾选的情况发生时不发全勤奖。奖项按该标准在本月的有效时长折算。</p>');
        if(i>=8 && i<=10){
          const amount = $('input[type=number]', body);
          body.insertAdjacentHTML('beforeend',fields('最低月薪:number',existing||{}));
          const minimum=$$('input[type=number]',body).at(-1);
          minimum.name=i+'.最低月薪';minimum.min=0;
          const sync = () =>{
            const mode=$('input:checked',body)?.value;
            $('.label',amount.closest('.field')).textContent=mode==='固定金额'?'每天金额（元）：':'比例（%）：';
            minimum.required=mode==='按最低工资算';
            minimum.closest('.field').hidden=!minimum.required;
          };
          body.onchange = sync;
          sync();
        }
      }
      btn.onclick = () => paint(!section.hasAttribute('data-on'));
      body.onclick = (e) => {
        if (e.target.hasAttribute('data-more'))
          e.target.closest('.interval').insertAdjacentHTML('afterend', interval());
        if (e.target.hasAttribute('data-remove')) {
          e.target.closest('.interval').remove();
          if (!$('.interval', body)) paint(false);
        }
      };
      paint(!!rules[n], rules[n]);
    }
  };
  OA.editSalaryPlan = (r,c) => {
    const available=dataset('计薪规则',OA.rules()).all();
    const bound=OA.policy.boundRule(r,available);
    const legacy=OA.policy.legacyLimit(r,bound,'9999-12-31');
    const options=available.filter(x=>x.状态==='启用' || x===bound).map(x=>
      '<option value="'+esc(x._id)+'" '+(x===bound?'selected':'')+'>'+esc(x.名称)+'</option>').join('');
    const items = OA.itemRows(),
      tabs = '基本信息 工资条设置';
    const markup =
      tabBar(tabs, '基本信息') +
      '<section class="form" data-basic>' +
      '<div class="field"><span class="label required">状态：</span>'+toggle(!r || r.状态==='启用')+'</div>'+
      fields('!方案名称',r || {})+
      '<div class="field"><span class="label required">计薪规则包：</span><div class="control">'+
      '<select name="计薪规则包" aria-label="计薪规则包" required><option value="">请选择</option>'+options+'</select></div></div>'+
      (legacy?'<div class="full" data-legacy><p class="note">原规则包仍限定适用人员为 '+esc(OA.policy.display(legacy))+'。</p>'+
        '<label class="check"><input type="checkbox" data-release>解除原限制，仅使用下方方案范围</label></div>':'')+
      '</section>'+
      '<section data-items hidden>' +
      table('选择 序号 薪酬核算项目 规则 数据来源', items, (row, k, i) => {
        if (k === '选择')
          return (
            '<input type="checkbox" value="' +
            i +
            '" aria-label="' +
            esc(row.薪酬核算项目) +
            '" ' +
            (r?._items?.includes(i) ? 'checked' : '') +
            '>'
          );
        return k === '序号' ? i + 1 : esc(row[k]);
      }) +
      '</section>';
    const drawer = OA.dialog(
      r ? '修改薪酬方案' : '新增薪酬方案',
      markup,
      (v, f) => {
        v.状态=sw.getAttribute('aria-checked')==='true'?'启用':'禁用';
        const pack=available.find(x=>x._id===v.计薪规则包);
        if (!v.方案名称 || !pack) {
          show(true);
          toast('请填写方案名称并选择计薪规则包', true);
          return false;
        }
        if (c.store.all().some((x) => x.方案名称 === v.方案名称 && x._id !== r?._id)) {
          show(true);
          toast('方案名称已存在', true);
          return false;
        }
        const patch=OA.policy.patch(f,r,{方案名称:v.方案名称,状态:v.状态,考勤计薪规则:pack.名称,_ruleId:pack._id,
          _planScope:usePlanScope(),核算进度:'未核算',_items:$$('tbody input:checked',f).map(x=>+x.value)});
        if(!patch) {show(true);return false;}
        if(v.状态==='启用' && !OA.policy.effective(pack,patch._range.start>OA.date()?patch._range.start:OA.date())){
          show(true);
          return OA.org.problem('请为方案选择在生效时可用的计薪规则包');
        }
        return c.save(r,patch);
      },
      {width:860,ok:'保存'}
    );
    const form=$('form',drawer), sw=$('.switch',form);
    sw.type='button';
    sw.onclick=()=>sw.setAttribute('aria-checked',sw.getAttribute('aria-checked')!=='true');
    const selector=form.elements.计薪规则包,release=$('[data-release]',form);
    const usePlanScope=()=>!legacy || selector.value!==bound._id || release.checked;
    const refresh=OA.policy.mountTyped(form,r,a=>
      OA.salaryUI.previewPlan({...r,_planScope:usePlanScope()},a,selector.value));
    selector.onchange=()=>{
      if(legacy) $('[data-legacy]',form).hidden=selector.value!==bound._id;
      refresh();
    };
    if(release) release.onchange=refresh;
    function show(basic) {
      $('[data-basic]', form).hidden = !basic;
      $('[data-items]', form).hidden = basic;
      $$('[data-tab]', form).forEach((b) => b.setAttribute('aria-selected', (b.dataset.tab === '基本信息') === basic));
    }
    form.addEventListener('invalid',()=>show(true),true);
    $$('[data-tab]', form).forEach((b) => (b.onclick = () => show(b.dataset.tab === '基本信息')));
    $('th', form).innerHTML = '<input type="checkbox" aria-label="全选项目">';
    const all = $('th input', form),
      checks = $$('tbody input', form);
    const selected = () => {
      all.checked = checks.every((x) => x.checked);
      all.indeterminate = !all.checked && checks.some((x) => x.checked);
    };
    all.onchange = () => {
      checks.forEach((x) => (x.checked = all.checked));
      selected();
    };
    $('tbody', form).onchange = selected;
    selected();
  };
})();
