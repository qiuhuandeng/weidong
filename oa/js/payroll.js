'use strict';
(() => {
  const {policy:P,org:O,read,dataset}=OA;
  const cents=n=>Math.round((Number(n)||0)*100);
  const payrollKey=(month,id)=>'pay-'+month+'-'+id;
  function eligibility(person,month,periods,overrides=read('rows.算薪员工',{})){
    const patch=overrides[payrollKey(month,person._id)];
    return patch?._type || (periods.length && periods.every(x=>x.from>=month+'-01T00:00')?'新增员工':'算薪员工');
  }
  function inputs(month){
    return {
      roster:read('rows.算薪员工',{}),
      changes:dataset('月结浮动',[]).all().filter(x=>x.薪期===month),
      taxes:dataset('个税',P.taxSeeds()).all().filter(x=>x.个税税期===month && x.算税类型==='工资薪金'),
      insurance:P.insurance()
    };
  }
  function insuranceFor(period,plans,month){
    const row=period.spell._insurance?.[period.id] || period.spell;
    const plan=plans.find(x=>x.方案名称===row.社保方案);
    const from=row.社保起始缴纳月?.slice(0,7), to=row.社保停止缴纳月?.slice(0,7);
    if((from && month<from)||(to && month>to))return;
    const value=(k,n)=>cents(row[k]==null||row[k]===''?plan?.[n]:row[k]);
    return {company:row.缴纳公司||plan?.缴纳公司,name:row.社保方案,
      social:value('基本养老保险（个人）','基本养老保险费')+value('基本医疗保险费（个人）','基本医疗保险费')+
        value('失业保险费（个人）','失业保险费')+value('其他（个人）','其他'),
      fund:value('住房公积金（个人）','个人住房公积金')};
  }
  // 计算日奖扣时以起班时刻命中的方案为准。月奖按任职时长分摊，跨段不能重复取得整月奖励。
  function evaluate(b,p,days,periods,config,duration){
    const input=config.input, count={迟到扣款:0,早退扣款:0};
    const flags={迟到:days.some(d=>d['迟到(分钟)']),早退:days.some(d=>d['早退(分钟)']),
      漏打卡:days.some(d=>d.上班||d.下班),补卡:days.some(d=>d.考勤场景?.includes('补卡')),
      请假:days.some(d=>d.事假||d.病假||d.婚假||d.丧假||d.年假),调休:days.some(d=>d.调休),
      中途离职:p.离职时间?.startsWith(b.month)};
    const extras=b.extras=[],deductions=b.deductions=[];
    function line(part,item,amount,source,at=part?.start,collection=extras){
      if(!part || !amount)return;
      const {period,corp,store,path,payer,account,start,end}=part;
      collection.push({period,corp,store,path,payer,account,start,end,item,amount:Math.round(amount),source,at});
    }
    const lookup=t=>b.parts.find(x=>x.start<=t && x.end>t);
    const assigned=new Map();
    for(const d of days){
      const slot=d._slots.find(s=>!s.excluded);
      const t=slot?OA.worktime.label(slot.start).replace(' ','T'):d.日期+'T12:00';
      const part=lookup(t);
      if(part) (assigned.get(part) || assigned.set(part,[]).get(part)).push(d);
    }
    for(const part of b.parts){
      const period=periods.find(x=>x.id===part.period), cfg=part.rules;
      delete part.rules;
      if(!cfg || part.rate===null)continue;
      const proportion=part.minutes/duration;
      const perDay=part.rate/(duration/1440);
      const from=period.spell.入职时间?.slice(0,10)||period.from.slice(0,10);
      const leave=period.spell.离职时间?.slice(0,10);
      if(cfg.不计薪规则 && leave && (Date.parse(leave)-Date.parse(from))/86400000+1<=+cfg.不计薪规则.入职天数){
        line(part,'不计薪扣减',-part.amount,'入职天数以内离职');
        continue;
      }
      const full=cfg.全勤奖;
      if(full && days.length && !Object.keys(flags).some(k=>full[k] && flags[k]))
        line(part,'全勤奖',cents(full.全勤奖)*proportion,part.rule);
      const age=cfg.工龄工资,day=part.start.slice(0,10);
      if(age){
        const years=Math.max(0,+day.slice(0,4)-Number(from.slice(0,4))-(day.slice(5)<from.slice(5)?1:0));
        line(part,'工龄工资',Math.min(years*cents(age['每满1年（元）']),cents(age['上限（元）']))*proportion,years+' 年');
      }
      for(const d of assigned.get(part)||[]){
        const apply=(label,v,units=1)=>{
          if(!v||!units)return;
          const pct=+(v.比例??v['比例（%）']??v['扣款比例（%）'])/100;
          const mult=v.规则==='旷工'?+(cfg.旷工扣款?.['扣款比例（%）']??100)/100:1;
          line(part,label,-perDay*units*pct*mult,(v.规则||label)+' · 日薪 × '+(pct*100).toFixed(2)+'% × '+units,d.日期);
        };
        for(const key of ['迟到扣款','早退扣款']){
          const minutes=d[key.slice(0,2)+'(分钟)'];
          if(!minutes)continue;
          count[key]++;
          const match=(cfg[key]||[]).filter(v=>minutes>=+v.分钟 && count[key]>=+v.次数)
            .sort((a,c)=>c.分钟-a.分钟 || c.次数-a.次数)[0];
          apply(key,match);
        }
        apply('旷工扣款',cfg.旷工扣款,+d['旷工(天)']||0);
        apply('漏打卡扣款',cfg.漏打卡扣款,(+d.上班||0)+(+d.下班||0));
        const special=cfg.请假扣款?.指定请假日期;
        if(!special || (special==='周末请假'?[0,6].includes(new Date(d.日期).getUTCDay()):+d.节假日))
          apply('请假扣款',cfg.请假扣款,+d.事假||0);
        for(const name of ['病假','婚假','丧假']){
          const v=cfg[name+'工资'];
          if(!v||!+d[name])continue;
          const value=+v['比例（%）'];
          const paid=v.规则==='固定金额'?cents(value):(v.规则==='按最低工资算'?cents(v.最低月薪)/(duration/1440):perDay)*value/100;
          line(part,name+'工资差额',(paid-perDay)*d[name],v.规则,d.日期);
        }
        if(cfg.加班工资)line(part,'加班工资',cents(cfg.加班工资.每小时金额)*Number(d['加班(小时)']||0),'核定加班小时',d.日期);
      }
    }
    for(const x of extras)x.attendance=true;
    for(const x of input.changes.filter(x=>x.OA编号===b.number)){
      const part=lookup(x.业务日期+'T12:00')||b.parts.find(a=>a.start.slice(0,10)===x.业务日期);
      if(!part)b.issues.push(x.业务日期+' 浮动项目未匹配任职');
      line(part,x.项目,cents(x.金额),x.原因,x.业务日期);
    }
    const charged=new Set();
    for(const part of b.parts){
      const period=periods.find(x=>x.id===part.period);
      const r=insuranceFor(period,input.insurance,b.month);
      if(!r)continue;
      const key=[r.company,r.name].join('/');
      if(charged.has(key))continue;
      charged.add(key);
      line(part,'个人社保',r.social,key,part.start,deductions);
      line(part,'个人公积金',r.fund,key,part.start,deductions);
    }
    const last=b.parts.at(-1);
    for(const x of input.taxes.filter(x=>x.OA编号===b.number)){
      const part=b.parts.find(s=>periods.find(y=>y.id===s.period)?.spell._tax?.[s.period]?.报税主体===x.报税主体)||last;
      line(part,'个税',cents(x.本期应扣个税),x.报税主体,part?.start,deductions);
    }
    b.variable=extras.reduce((a,x)=>a+x.amount,0);
    b.deduct=deductions.reduce((a,x)=>a+x.amount,0);
    b.bank=p.银行卡号||'';
    b.bankName=p.开户银行||'';
  }
  OA.wageInputs={inputs,evaluate,eligibility,payrollKey,insuranceFor};
})();
