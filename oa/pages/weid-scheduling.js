'use strict';
(() => {
  const { org:O, records:R, support:S, esc, info, table, dialog, button, action, fields, toast, $ }=OA;
  const note=text=>'<p class="note">'+esc(text)+'</p>';
  const pair=(a,b)=>esc(a)+'<br><span class="muted">'+esc(b)+'</span>';
  const cmd=(label,op,cls='link',ref='')=>button(label,cls,'data-op="'+op+'" data-ref="'+esc(ref)+'"');
  const state=r=>S.bad(r)?'<span class="status" style="--tone:var(--red)">'+esc(r.状态)+'</span>':
    ['已取消','已过期'].includes(r.状态)?'<span class="muted">'+r.状态+'</span>':OA.status(r.状态);
  const range=r=>r.开始日期===r.结束日期?r.开始日期:r.开始日期+' 至 '+r.结束日期;
  const find=(db,id)=>db.plans.find(r=>r._id===id);
  const count=r=>r.days.reduce((n,d)=>n+d.cards.length,0);
  const receipt=(staff,id)=>R.detail(R.daily().find(x=>x._staff===staff && x._cards.some(y=>y.微动排班号===id)));
  function groupDetail(db,g) {
    if (!g) return O.problem('未找到对应的钉钉考勤组');
    const org=O.snapshot(), rows=db.plans.filter(r=>!r.hidden && [r.support,r.original].includes(g._id));
    dialog('钉钉考勤组详情',info({
      考勤组名称:g.考勤组名称,钉钉主体:O.shortName(org,g.co),考勤组编号:g._id,用途:g.用途,
      创建来源:g.创建来源,适用对象:g.适用对象,状态:g.状态,同步时间:g.同步时间,
      ...(g.考勤组时间?{考勤组时间:g.考勤组时间}:{}),
      关联门店:g.关联门店 || '未关联',...S.storeInfo(org,g.storeId),地点标识:g.position,
    })+(g.用途==='支援考勤'?note('支援组由微动排班自动关联。支援门店有变更时，请在微动调整排班。'):'')+
    '<h3>关联支援记录</h3>'+table('OA编号 员工 支援日期 支援门店 处理状态 当前考勤组',rows,(r,k)=>{
      if (k==='处理状态') return state(r);
      return esc(({OA编号:r.OA编号,员工:r.姓名,支援日期:range(r),支援门店:r.支援门店,
        当前考勤组:S.groupName(db,S.currentGroup(db,r))})[k]);
    }),null,{width:860});
  }
  function editLink(r,c,remove=false) {
    const db=S.process(), error=S.linkProblem(db,db.groups[r._id]);
    if (error) return O.problem(error);
    function save(id) {
      if (!S.linkStore(r,id)) return false;
      c.render();
      toast(id?'已关联'+O.linkedStore(id).name:'已解除门店关联');
    }
    if (remove) return OA.confirm('解除关联','确认解除「'+r.钉钉主体+' · '+r.考勤组名称+'」与「'+
      r.关联门店+'」的关联？现有成员和历史考勤记录将保留。',()=>save(),'解除关联');
    const org=O.snapshot();
    const owner=s=>O.corp(org,org.nodes[s.id]);
    const stores=S.stores.filter(s=>org.nodes[s.id]?.enabled && owner(s))
      .sort((a,b)=>Number(owner(b)===r.co)-Number(owner(a)===r.co));
    const labels=new Map(stores.map(s=>[s.id,s.name+' · '+s.code+' · '+O.shortName(org,owner(s))]));
    let selected=r.storeId;
    const content=O.form(fields('钉钉主体:view 考勤组名称:view !关联门店:@微动门店:请选择微动门店',r)+
      '<div class="form" data-store-info></div>')+note('门店地址和经纬度来自微动档案，打卡范围默认 '+S.radius+' 米。关联仅用于 OA 匹配门店，保留原考勤组成员。');
    dialog(r.storeId?'修改关联':'关联门店',content,()=>selected?save(selected):O.problem('请选择微动门店'),{
      ok:'保存',
      init(f) {
        const input=f.elements.关联门店;
        function show(id) {
          selected=id;
          input.value=O.linkedStore(id)?.name || '';
          $('[data-store-info]',f).innerHTML=fields('门店编码:view 门店主体:view 门店地址:view 门店经纬度:view 打卡范围:view',
            S.storeInfo(org,id));
        }
        $('[data-pick]',f).onclick=e=>{
          e.stopPropagation();
          OA.picker('微动门店',[...labels.keys()],selected,id=>id?show(id):O.problem('请选择微动门店'),false,labels);
        };
        input.onchange=()=>show();
        show(selected);
      },
    });
  }
  function groups(initial) {
    const synced=OA.dataset('考勤组',initial);
    return {
      store:'考勤组',rows:initial,columnKey:'钉钉考勤组.门店',
      filters:'用途:常规考勤|支援考勤 关联状态:已关联|未关联 状态:启用|禁用 关键词:text:主体、门店、考勤组名称或编号',
      alias:{关键词:r=>[r.钉钉主体,r.关联门店,r.考勤组名称,r.storeId,r._id].join(' ')},
      cols:'序号 考勤组名称 钉钉主体 关联门店 用途 打卡范围 创建来源 适用对象 状态',
      tools:'一键同步',
      ops:r=>r.用途==='支援考勤'?'查看':r.storeId?'查看 修改关联 解除关联':'查看 关联门店',
      all() {
        const org=O.snapshot();
        return S.groupList(synced.all()).map(g=>({...g,钉钉主体:O.shortName(org,g.co),
          关联状态:g.storeId?'已关联':'未关联',适用对象:g.适用对象 || (g.用途==='支援考勤'?'支援员工':g.关联门店)}));
      },
      cell(r,k) {
        if (k==='状态') return OA.toggle(r.状态==='启用',k);
        if (k==='关联门店' && !r.storeId) return OA.status('未关联');
        if (k==='考勤组名称') return action(r[k],'link','查看');
      },
      actions:{
        查看:r=>groupDetail(S.process(),r),
        关联门店:(r,c)=>editLink(r,c),修改关联:(r,c)=>editLink(r,c),解除关联:(r,c)=>editLink(r,c,true),
        切换(r,c) {
          const enable=r.状态!=='启用', op=enable?'启用':'禁用';
          OA.confirm(op+'考勤组','确认'+op+'「'+r.考勤组名称+'」？'+(enable?'':'停用后，涉及该组的支援计划将在执行时重新核对。'),()=>{
            if (!S.setGroup(r._id,enable)) return false;
            c.render();
          });
        },
        一键同步:(_,c)=>OA.confirm('一键同步','按当前钉钉主体和门店关联重新核对本地模拟考勤组。',()=>{
          const db=S.process();
          if (!S.syncGroups(db)) return false;
          c.render();
          toast('已同步钉钉考勤组');
        }),
      },
    };
  }
  function punch(r,d,run) {
    const off=d.cards.length===1, kind=off?'下班':'上班';
    const content=info({员工:r.姓名,打卡主体:O.shortName(O.snapshot(),r.co),应到门店:r.支援门店,打卡日期:off?S.endDay(d):d.日期})+
      O.form(O.select('实际所在门店',S.stores.map(s=>[s.id,s.name+' · '+s.code]),r.storeId)+
      fields('!距门店中心(米):number !打卡时间:time',{'距门店中心(米)':off?23:36,打卡时间:off?d.end:d.start}))+
      '<p data-check aria-live="polite"></p>';
    function check(v) {
      if (v.实际所在门店!==r.storeId) return '当前班次仅允许在'+r.支援门店+'打卡';
      if (!v['距门店中心(米)'] || +v['距门店中心(米)']<0) return '请填写有效的定位距离';
      if (+v['距门店中心(米)']>S.radius) return '超出 '+S.radius+' 米打卡范围';
      return '';
    }
    dialog('模拟'+kind+'打卡',content,v=>{
      if (check(v)) return O.problem(check(v));
      return run('打卡',{store:v.实际所在门店,distance:+v['距门店中心(米)'],time:v.打卡时间});
    },{ok:'模拟'+kind+'打卡',init(f){
      function preview() {
        const error=check(OA.values(f)), hint=$('[data-check]',f);
        hint.className='note '+(error?'time-issue':'positive');
        hint.textContent=error?'无法打卡 · '+error:'在允许范围内 · 本地模拟钉钉回执';
      }
      f.oninput=preview; preview();
    }});
  }
  function detail(id,c) {
    dialog('支援考勤详情','<div data-support></div>',null,{width:860,init(f){
      const main=$('[data-support]',f),foot=$('.dfoot',f);
      function render(db) {
        const r=find(db,id);
        if (!r) {main.textContent='记录已变化，请重新打开';return;}
        const g=db.groups[r.support],org=O.snapshot(), d=S.nextPunch(r);
        const active=r.状态==='支援中',waiting=r.状态==='待生效',open=$('details[open]',main);
        const alt=S.alternative(r);
        const change=(waiting||active)?'<details '+(open?'open':'')+'><summary>模拟微动排班变更</summary><div class="tools">'+
          cmd('支援延期一天','延期','')+(!count(r)&&alt?cmd('改派至'+O.linkedStore(alt).name,'换店',''):'')+
          cmd('取消支援','取消','danger')+'</div></details>':'';
        main.innerHTML='<div class="tools"><h3>'+esc(r.姓名+' · '+r.OA编号+'　'+range(r))+'</h3>'+state(r)+'</div>'+
          (r.error?'<p class="time-issue">'+esc(r.error)+'</p>':'')+
          info({归属门店:r.归属门店,支援门店:r.支援门店,打卡主体:O.shortName(org,r.co),门店主体:O.shortName(org,r.target),
            原考勤组:S.groupName(db,r.original),支援考勤组:g?.考勤组名称,当前考勤组:S.groupName(db,S.currentGroup(db,r)),
            [r.closed?'结束时间':'计划恢复']:S.show(r.closed||r.until)})+
          '<div class="tools"><strong>打卡权限</strong>'+cmd('查看原组','原组')+cmd('查看支援组','支援组')+'</div>'+
          note('员工使用「'+O.shortName(org,r.co)+'」打卡，服务门店为「'+r.支援门店+'」。'+
            (g?'定位范围 '+g.打卡范围+'，不启用 Wi-Fi。':'尚未关联打卡地点。'))+
          info({坐标来源:'微动门店档案 · '+r.storeId,经纬度:g?.coords?.join(', ')})+
          '<h3>每日排班与考勤</h3>'+table('考勤日期 微动排班号 计划时段 上班卡 下班卡 考勤归集',r.days,(x,k)=>{
            const a=x.cards[0],b=x.cards[1];
            if (k==='考勤归集') return a?cmd('归集明细','归集','link',x._id):r.状态==='已恢复'||r.状态==='已转组'?'未收到卡点':'—';
            return esc(({考勤日期:x.日期,微动排班号:x._id,计划时段:x.start+'–'+(x.end<x.start?'次日 ':'')+x.end,
              上班卡:a?.上班打卡时间,下班卡:b?.下班打卡时间})[k]||'—');
          })+change+'<h3>执行记录</h3>'+table('时间 事件 处理结果',r.log)+
          note('本地模拟 · 按员工原主体处理，支援不变更正式任职。');
        for (const el of foot.querySelectorAll('[data-op]')) el.remove();
        const controls=S.bad(r)?cmd('重试','重试','primary'):waiting?cmd('模拟到达生效时间','生效','primary'):
          active?cmd('模拟支援到期','到期',d?'':'primary')+(d?cmd(d.cards.length?'模拟下班打卡':'模拟上班打卡','打卡','primary'):''):'';
        foot.insertAdjacentHTML('beforeend',controls);
        function run(op,values) {
          const updated=S.act(id,db.revision,op,values);
          if (!updated) { render(S.process()); return false; }
          c.render();render(updated);
          const latest=find(updated,id);
          toast(latest.error || latest.log.at(-1).处理结果,!!latest.error);
          return true;
        }
        f.onclick=e=>{
          const b=e.target.closest('[data-op]');
          if (!b) return;
          const op=b.dataset.op;
          if (op==='归集') return receipt(r._staff,b.dataset.ref);
          if (op==='原组'||op==='支援组') return groupDetail(db,op==='原组'?db.groups[r.original]:g);
          if (op==='打卡') return punch(r,d,run);
          if (op==='取消'||op==='到期'&&d) return OA.confirm(b.textContent,op==='取消'?
            '确认模拟收到微动取消回执？已产生的考勤记录会保留。':'还有卡点未回传。确认模拟到期？系统将保留缺卡情况并核对考勤组。',()=>run(op));
          run(op);
        };
      }
      OA.transfers.watch(main,()=>render(S.process()));
      render(S.process());
    }});
  }
  const options='全部 待生效 支援中 已恢复 已转组 切换失败 恢复失败 已取消 已过期';
  OA.register('支援考勤记录',()=>({
    filters:'支援日期:range 支援类型:跨主体支援|同主体支援 处理状态:'+options.replaceAll(' ','|')+' 关键词:text:姓名、OA编号、门店或排班号',
    alias:{关键词:r=>[r.姓名,r.OA编号,r.归属门店,r.支援门店,r.主体,r.门店主体,...r.days.map(d=>d._id)].join(' '),
      处理状态:'状态',支援日期:'筛选日期'},
    cols:'序号 员工 归属门店 支援门店 支援日期 原考勤组 支援考勤组 处理状态 每日考勤汇总',
    all() {
      const db=S.process(),org=O.snapshot();
      const totals=new Map();
      for (const day of R.daily()) for (const card of day._cards) {
        if (card.微动排班号) totals.set(day._staff+'/'+card.微动排班号,day.打卡结果);
      }
      const from=this.q.支援日期;
      return db.plans.filter(r=>!r.hidden).map(r=>({...r,主体:O.shortName(org,r.co),门店主体:O.shortName(org,r.target),
        汇总:r.days.map(d=>({...d,结果:totals.get(r._staff+'/'+d._id)})).filter(d=>d.结果),
        // 多日支援只要与查询区间相交就应显示。
        筛选日期:from && r.开始日期<from && from<=r.结束日期 ? from : r.开始日期,
        原考勤组:S.groupName(db,r.original),支援考勤组:S.groupName(db,r.support),revision:db.revision}));
    },
    hint:c=>'<span class="note">共 '+c.filtered.length+' 条支援记录　支援中 '+c.filtered.filter(r=>r.状态==='支援中').length+
      ' 条　需处理 '+c.filtered.filter(S.bad).length+' 条</span>',
    tools:'刷新',plain:true,
    cell(r,k) {
      if (k==='员工') return action(r.姓名,'link','详情')+'<br><span class="muted">'+esc(r.OA编号)+'</span>';
      if (k==='归属门店') return pair(r.归属门店,r.主体);
      if (k==='支援门店') return pair(r.支援门店,r.门店主体);
      if (k==='支援日期') return r.days.length===1?esc(r.开始日期):pair(r.开始日期,'至 '+r.结束日期);
      if (k==='处理状态') return state(r);
      if (k==='每日考勤汇总') return r.汇总.length?r.汇总.map(d=>button(
        (r.days.length>1?d.日期.slice(5)+' ':'')+d.结果,'link','data-act="汇总" data-day="'+esc(d._id)+'"'
      )).join('<br>'):'<span class="muted">暂无打卡</span>';
    },
    ops:r=>S.bad(r)?'详情 重试':'详情',
    actions:{
      汇总:(r,c,el)=>receipt(r._staff,el.dataset.day),
      详情:(r,c)=>detail(r._id,c),
      重试(r,c) {
        const db=S.act(r._id,r.revision,'重试');
        c.render();
        if (db) { const next=find(db,r._id); toast(next.error||next.log.at(-1).处理结果,!!next.error); }
      },
    },
    ready:c=>OA.transfers.watch($('.listing',OA.page),c.render),
  }));
  OA.supportUI={groups};
})();
