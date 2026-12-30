'use strict';
(() => {
  const { org:O, support:S, esc, info, table, dialog, action, fields, toast, $ }=OA;
  const note=text=>'<p class="note">'+esc(text)+'</p>';
  const state=r=>S.bad(r)?'<span class="status" style="--tone:var(--red)">'+esc(r.状态)+'</span>':
    ['已取消','已过期'].includes(r.状态)?'<span class="muted">'+r.状态+'</span>':OA.status(r.状态);
  const range=r=>r.开始日期===r.结束日期?r.开始日期:r.开始日期+' 至 '+r.结束日期;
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
    const items=stores.map(s=>({id:s.id,name:s.name,code:s.code,suffix:' · '+s.code+' · '+O.shortName(org,owner(s))}));
    let selected=r.storeId;
    const content=O.form(fields('钉钉主体:view 考勤组名称:view',r)+
      '<div class="field"><span class="label required">关联门店：</span><div class="control" data-store></div></div>'+
      '<div class="form" data-store-info></div>')+note('门店地址和经纬度来自微动档案，打卡范围默认 '+S.radius+' 米。关联仅用于 OA 匹配门店，保留原考勤组成员。');
    dialog(r.storeId?'修改关联':'关联门店',content,()=>selected?save(selected):O.problem('请选择微动门店'),{
      ok:'保存',
      init(f) {
        function show(id) {
          selected=id;
          $('[data-store-info]',f).innerHTML=fields('门店编码:view 门店主体:view 门店地址:view 门店经纬度:view 打卡范围:view',
            S.storeInfo(org,id));
        }
        OA.choicePicker($('[data-store]',f),'关联门店',items,selected,{multi:false,clearable:true,
          placeholder:'请选择微动门店',onChange:([id])=>show(id)});
        show(selected);
      },
    });
  }
  function groups(initial) {
    const synced=OA.dataset('考勤组',initial);
    return {
      store:'考勤组',rows:initial,columnKey:'钉钉考勤组.门店',
      filters:'钉钉主体:@+主体 用途:常规考勤|支援考勤 关联状态:已关联|未关联 状态:启用|禁用 关键词:text:主体、门店、考勤组名称或编号',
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
  OA.supportUI={groups};
})();
