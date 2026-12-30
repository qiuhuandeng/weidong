'use strict';
(() => {
  const {
    $,
    $$,
    esc,
    toast,
    split,
    people,
    date,
    month,
    button,
    action,
    tabBar,
    opts,
    select,
    fields,
    info,
    dialog,
    edit,
    download,
    register,
    dataset,
    importRows,
  } = OA;
  const { payrollRows, recalc } = OA;
  const verifyFilters =
    '发薪时间:month 关键字 OA编号 员工状态 部门:@部门 岗位 计算完成:是否 核对状态 是否反馈:是否 是否相差:是否 是否已发:是否 银行卡号 最近核对:quick';
  const sheetFilters = '发薪时间:month 关键词 OA编号 部门:@部门 岗位 ';
  const sheetCols =
    '序号 姓名 手机 状态 允许发放 发薪资料 离职风险 计算完成 是否已发 发放金额 OA编号 部门 职位 职级 薪酬方案 薪资标准依据 最近计算时间 入职时间 离职时间 发薪时间 薪资总计 基本工资 岗位薪资 社保补贴 加班费 其他薪资 城市补贴 其它补贴 应出勤 实际出勤 计薪天数 加班核算 迟到扣款 早退扣款 旷工扣款 周末请假额外扣款 漏打卡扣款 事假扣款 病假薪资 婚嫁薪资 丧假薪资 工龄薪资 满勤奖 其他 备注 应税工资 社保扣款 公积金扣款 个税扣款 实发工资';
  const perfCols =
    '序号 钉钉id 姓名 状态 允许发放 底薪核对状态 是否发放 确认绩效 绩效异常 发放金额 身份证号码 部门 职位 发薪月 实际出勤 底薪 实发底薪 薪酬总计 绩效 绩效差异 其它 备注 应税绩效 个税扣款 应发绩效 银行卡号 银行支行 银行行号';
  const prefix = '序号 钉钉id 姓名 ',
    payPrefix =
      '序号 姓名 计算完成 核对状态 发放状态 已发金额 相差 身份证号 钉钉id 部门 职位 入职时间 离职时间 状态 发薪月 实际出勤 ';
  const bank = ' 银行卡号 银行支行 银行行号 ',
    payEnd = ' D应发 G应发 G已发 S应发 S已发 W应发 W已发' + bank + '发放说明 最近核对人员 最近核对完成时间';
  const verifyCols =
    prefix +
    '计算完成 身份证号 部门 职位 入职时间 离职时间 状态 发薪月 实际出勤 工资 其它 备注 应付' +
    bank +
    '核对状态 反馈内容 已发金额 相差 是否发工资 发放说明 最近计算人员 最近计算完成时间';
  const perfVerifyCols =
    prefix +
    '计算状态 核对状态 成员状态 入职时间 离职时间 发放金额 身份证号 部门 职位 发薪月 实际出勤 底薪 实发底薪 薪酬总计 绩效 绩效差异 其它 备注 应发绩效' +
    bank +
    '反馈内容 最近计算人员 最近计算时间';
  const payCols = payPrefix + '工资 其它 备注 应发' + payEnd;
  const perfPayCols = payPrefix + '实底薪 实发底薪 薪酬总计 绩效 绩效差异 其它 备注 应发绩效' + payEnd;
  function copyLink(_, c) {
    const url = location.href;
    dialog(
      '复制通用链接',
      '<p class="note">当前原型的本地页面链接</p><input readonly style="width:100%" value="' + esc(url) + '">',
      null,
      {
        footer: button('复制', 'primary', 'data-copy'),
        init(f) {
          $('[data-copy]', f).onclick = async () => {
            const el = $('input', f);
            el.select();
            try {
              await navigator.clipboard.writeText(url);
              toast('链接已复制');
            } catch {
              toast('已选中链接，请使用复制快捷键');
            }
          };
        },
      }
    );
  }
  function detail(r, c) {
    const tabs = ['基础信息', c.name.includes('绩效') ? '绩效明细' : '工资明细', '核对记录', '发放记录'];
    const base = '姓名 手机 部门 职位 入职时间 离职时间 状态 OA编号 薪酬方案 发薪时间';
    dialog(c.name + '详情 · ' + r.姓名, tabBar(tabs, tabs[0], 'part') + '<div data-pane></div>', null, {
      width: 860,
      init(f) {
        function show(n) {
          $$('[data-part]', f).forEach((b) => b.setAttribute('aria-selected', b.dataset.part === n));
          $('[data-pane]', f).innerHTML =
            n === tabs[0]
              ? info(r, base)
              : n === tabs[1]
                ? info(
                    r,
                    c.cols.filter((k) => k !== '序号' && !split(base).includes(k))
                  )
                : n === tabs[2]
                  ? info(r, '核对状态 是否反馈 反馈内容 最近核对人员 最近核对完成时间')
                  : info(r, '银行支行 银行卡号 发放状态 已发金额 相差 发放说明');
        }
        $$('[data-part]', f).forEach((b) => (b.onclick = () => show(b.dataset.part)));
        show(tabs[0]);
      },
    });
  }
  function bulkOptions(verify, perf) {
    return verify
      ? [perf ? '批量发绩效条' : '批量发工资条', '批量核对完成']
      : ['批量计算完成', '批量允许发放', '批量停止发放', '批量算税'];
  }
  function batch(r, c, b) {
    const selected = r ? [r] : c.selected;
    const perf = c.name.includes('绩效');
    const act = b.dataset.choice || b.dataset.act;
    const batch = act.startsWith('批量');
    const sent = { 核对状态: '未查看', 发送时间: date() };
    const verified = { 核对状态: '已核对', 最近核对人员: people[0], 最近核对完成时间: date() };
    const patches = {
      批量发工资条: sent,
      批量发绩效条: sent,
      发送核对: sent,
      批量核对完成: verified,
      确认核对: verified,
      撤回核对: { 核对状态: '未发送' },
      批量允许发放: { 允许发放: '是' },
      批量停止发放: { 允许发放: '否' },
      确认绩效: { 确认绩效: '是', 绩效异常: '否' },
      批量计算完成: {
        计算完成: '是',
        计算状态: '已完成',
        最近计算人员: people[0],
        最近计算时间: date(),
        最近计算完成时间: date(),
      },
    };
    const all = selected.length ? selected : c.filtered;
    dialog(
      act,
      '<div class="form">' +
        (!batch
          ? ''
          : fields('处理范围:~已选记录|筛选结果', {
              处理范围: selected.length ? '已选记录' : '筛选结果',
            })) +
        fields('备注:area') +
        '</div><p class="note">已选 ' +
        selected.length +
        ' 条，筛选结果 ' +
        c.filtered.length +
        ' 条。仅更新本地记录。' +
        (act === '批量算税' ? '按个税页面同月的演示扣税记录回填，无匹配记录时沿用原扣款。' : '') +
        '</p>',
      (v) => {
        const rs = !batch ? all : v.处理范围 === '已选记录' ? selected : c.filtered;
        if (!rs.length) {
          toast('请先选择记录', true);
          return false;
        }
        const taxes = act === '批量算税' ? dataset('个税', OA.taxRows()).all() : [];
        return c.update(
          rs,
          (row) => {
            const patch = { ...patches[act], ...(v.备注 ? { 备注: v.备注 } : {}) };
            if (act === '批量算税') {
              const match = taxes.find((t) => t.个税税期 === row.发薪时间 && t.姓名 === row.姓名);
              const tax = Number(match?.本期应扣个税 ?? row.个税扣款 ?? 0);
              const key = perf ? '应发绩效' : '实发工资';
              patch.个税扣款 = tax;
              patch[key] = Number((Number(row[key] || 0) + Number(row.个税扣款 || 0) - tax).toFixed(2));
              patch.最近计算时间 = date();
            }
            return patch;
          },
          '已处理 ' + rs.length + ' 条本地记录'
        );
      }
    );
  }
  function modify(r, c) {
    const perf = c.name.includes('绩效'),
      verify = c.name.includes('核对');
    edit(
      '修改' + c.name,
      '姓名:view 发薪时间:view ' +
        (verify ? '反馈内容:area ' : '') +
        (perf ? '绩效:number 绩效差异:number 其它:number' : '实际出勤:number 计薪天数:number 其他:number') +
        ' 备注:area',
      r,
      (v) => {
        if (perf) v.应发绩效 = +v.绩效 + Number(v.绩效差异) + Number(v.其它);
        else
          v.实发工资 =
            Number(r.薪资总计) + Number(v.其他) - Number(r.社保扣款) - Number(r.公积金扣款) - Number(r.个税扣款);
        if (verify) v.是否反馈 = v.反馈内容 ? '是' : '否';
        return c.save(r, v);
      }
    );
  }
  function upload(_, c, b) {
    const perf = b.dataset.act === '上传绩效',
      cols = split(perf ? 'OA编号 姓名 绩效 备注' : 'OA编号 姓名 已发金额 发放说明');
    importRows(b.dataset.act, c, {
      cols,
      commit(data) {
        const wages = c.name === '底薪发放';
        const staff = wages && new Map(OA.org.staff().map(p => [p._id,p]));
        const matches = c.data.filter(r => (r.发薪时间 === c.q.发薪时间) &&
          data.some(x => x.OA编号 === r.OA编号 && x.姓名 === r.姓名));
        if (!matches.length || matches.length!==data.length || new Set(data.map(x=>x.OA编号)).size!==data.length || data.some((x) => !x.OA编号 || !Number.isFinite(+x[cols[2]]))) {
          toast('请检查员工信息和金额', true);
          return false;
        }
        return c.update(
          matches,
          (r) => {
            const x = data.find(v => v.OA编号 === r.OA编号 && v.姓名 === r.姓名);
            if (perf) return { ...x, 应发绩效: +x.绩效, 绩效差异: +x.绩效 - r.绩效 };
            const diff = Math.round((Number(wages ? r.应发 : r.应发绩效) - Number(x.已发金额)) * 100) / 100;
            const patch = { ...x, 发放状态: '已发放', 是否已发: '是', 相差: diff, 是否相差: diff ? '是' : '否' };
            if (wages && staff.has(r._staff)) {
              const ref = OA.records.attribution(OA.records.periods(staff.get(r._staff)),r,r.发薪时间);
              const receipt = { ...ref, 发薪时间:r.发薪时间, 实发工资:Number(x.已发金额) };
              Object.assign(patch, { _staff:r._staff, 发薪时间:r.发薪时间,
                _receipts:{ ...r._receipts, [r.发薪时间]:receipt } });
            }
            return patch;
          },
          '已更新本地记录'
        );
      },
    });
  }
  for (const [name, cols, mode] of [
    ['工资单', sheetCols, '单'],
    ['绩效单', perfCols, '单'],
    ['工资核对', verifyCols, '核对'],
    ['绩效核对', perfVerifyCols, '核对'],
    ['底薪发放', payCols, '发放'],
    ['绩效发放', perfPayCols, '发放'],
  ]) {
    const perf = name.includes('绩效'),
      isSheet = mode === '单',
      finance = mode === '发放';
    const config = () => {
      const period = name === '工资单' ? OA.payPeriod : null;
      if (period) delete OA.payPeriod;
      const numbers = new Map(OA.org.staff().map(p => [p._id,p.OA编号]));
      return {
        store: perf ? '绩效记录' : '工资记录',
        rows: payrollRows().map((r) => ({
          ...r,
          OA编号:numbers.get(r._staff),
          成员状态: r.状态,
          是否发工资: r.是否已发,
          ...(perf
            ? { 已发金额: r.是否已发 === '是' ? r.应发绩效 : 0, 相差: r.是否已发 === '是' ? 0 : r.应发绩效 }
            : {}),
        })),
        cols:cols.includes('OA编号')?cols:cols.replace('姓名 ', '姓名 OA编号 '),
        multi: true,
        size: 20,
        filters: isSheet
          ? sheetFilters +
            (perf
              ? '确认绩效:是否 底薪核对:已核对|未核对 应发绩效:等于0|大于0|小于0 允许发放:是否 绩效异常:是否'
              : '薪酬方案 计算完成:是否 计薪天数:等于0|大于0 实际出勤:等于0|大于0 实发工资:等于0|大于0|小于0 允许发放:是否')
          : finance
            ? verifyFilters
            : verifyFilters.replace(' 核对状态 ', ' 核对状态:@+核对状态 '),
        alias: {
          底薪核对: (r) => (r.底薪核对状态 === '已核对' ? '已核对' : '未核对'),
          ...Object.fromEntries(
            ['计薪天数', '实际出勤', '实发工资', '应发绩效'].map((k) => [
              k,
              (r) => (Number(r[k]) > 0 ? '大于0' : Number(r[k]) < 0 ? '小于0' : '等于0'),
            ])
          ),
        },
        toolMenus: finance ? {} : { 批量操作: bulkOptions(!isSheet, perf) },
        defaults: {
          发薪时间: period || (finance && OA.params.get('month')) || month(-1),
          ...(finance && OA.params.get('keyword') ? { OA编号: OA.params.get('keyword') } : {}),
          ...(isSheet ? {} : { 计算完成: '是' }),
          ...(finance ? { 核对状态: '已核对' } : isSheet ? {} : { 核对状态: '未发送、未查看、待核对' }),
        },
        tools: finance
          ? '复制通用链接 下载工资表 上传发放记录 自定义列'
          : isSheet
            ? perf
              ? '批量操作 从BI同步绩效 下载表 上传绩效'
              : '批量操作 导出考勤确认单 导出数据'
            : '批量操作 复制通用链接',
        ops: (r) =>
          finance
            ? '详情 发放说明'
            : isSheet
              ? perf
                ? '详情 编辑 确认绩效'
                : '详情 编辑 重新计算'
              : '详情 编辑 ' +
                (r.核对状态 === '未发送'
                  ? '发送核对'
                  : ['未查看', '待核对'].includes(r.核对状态)
                    ? '确认核对'
                    : '撤回核对'),
        cell: (r, k) => k === '姓名' ? action(r.姓名, 'link', '详情') :
          k === 'OA编号' && r[k] ? action(r[k], 'link', '查看档案') : undefined,
        actions: {
          查看档案: (r,c) => OA.openModule('people', () => {
            const month = (r.发薪时间 || r.发薪月 || '').slice(0,7);
            OA.openProfile(r._staff,perf ? '绩效' : '薪酬',c.render,'',r._period || month || 'all');
          }),
          详情: detail,
          编辑: modify,
          重新计算: recalc,
          批量操作: batch,
          发送核对: batch,
          撤回核对: batch,
          确认核对: batch,
          确认绩效: batch,
          复制通用链接: copyLink,
          上传绩效: upload,
          上传发放记录: upload,
          导出考勤确认单: (_, c) =>
            download(
              '考勤确认单',
              split('姓名 部门 职位 发薪时间 应出勤 实际出勤 计薪天数 迟到扣款 早退扣款'),
              c.selected.length ? c.selected : c.filtered
            ),
          发放说明: (r, c) =>
            edit('发放说明', '姓名:view 发薪时间:view 发放状态:view 已发金额:view 发放说明:area', r, (v) =>
              c.save(r, v)
            ),
          从BI同步绩效: (_, c) =>
            edit('从BI同步绩效', '!发薪时间:month 部门:@部门', c.q, (v) =>
              c.update(
                c.data.filter((r) => r.发薪时间 === v.发薪时间 && (!v.部门 || v.部门 === r.部门)),
                { 确认绩效: '否', 备注: '本地模拟同步 ' + date() },
                '已模拟同步绩效'
              )
            ),
        },
      };
    };
    function legacyConfig(){
      const cfg=config();
      cfg.filters=cfg.filters.replace('部门:@部门','部门:@+部门');
      if(perf || finance) cfg.filters=cfg.filters.replace(' 岗位 ',' 岗位:@+岗位 ');
      if(isSheet && !perf) cfg.filters=cfg.filters.replace(' 薪酬方案 ',' 薪酬方案:@+薪酬方案 ');
      return OA.salaryUI.salaryFilters(cfg);
    }
    if (finance) register(name,legacyConfig);
    else if (!isSheet) OA.handlers[name]=()=>{
      const tabs='月度核对 原核对记录',state={};
      function switchTab(tab){
        if(tab==='原核对记录'){
          return OA.list(name,{...legacyConfig(),tabs,defaultTab:tab,switchTab});
        }
        return OA.payFlow.list(tab,tabs,switchTab,perf,true,state);
      }
      switchTab('月度核对');
    };
    else OA.handlers[name] = () => {
      const legacy = '试算' + name, tabs = '月度结算 ' + legacy, state = {};
      const trial = (name === '工资单' && OA.payPeriod) || [name, legacy].includes(OA.params.get('tab'));
      const original=legacyConfig();
      const switchTab = (tab) => tab === legacy
        ? OA.list(name,{ ...original, tabs, defaultTab:tab, switchTab, hint:'<span class="note push">原有试算记录独立展示，不计入月度结算</span>' })
        : OA.payFlow.list(tab,tabs,switchTab,perf,false,state);
      switchTab(trial ? legacy : '月度结算');
    };
  }
})();
