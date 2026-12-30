'use strict';
(() => {
  const { org: O, records: R, read, write } = OA;
  const previewReceipts = {};
  const receipts = () => ({...previewReceipts,...read('attendance.receipts', {})});
  const reviews = () => read('attendance.reviews', {});
  function weidPlans() {
    // 直达日汇总或异常统计时也能读取支援回执。
    const db=read('attendance.support',null) || OA.support?.process();
    if (!db) return read('attendance.weidPlans',[]);
    return db.plans.flatMap(r=>r.days.map(d=>r.hidden?d:{...d,cards:d.cards.map(c=>({
      ...c,支援门店:c.应到门店 || r.支援门店,支援类型:r.支援类型,
      微动排班号:c.微动排班号 || d._id,考勤日期:c.考勤日期 || d.日期,
    }))}));
  }
  const plus = (day, n) => new Date(Date.parse(day) + n * 86400000).toISOString().slice(0, 10);
  const time = (day, t) => Date.parse(day + 'T' + t + 'Z') / 60000;
  const label = (n) => new Date(n * 60000).toISOString().slice(0, 16).replace('T', ' ');
  const clock = (n, day) => Number.isFinite(n) ? (label(n).slice(0,10) === day ? '' : '次日 ') + label(n).slice(11) : '';
  const join = (list) => [...new Set(list.filter(Boolean))].join('、');
  const sum = (list, key) => list.reduce((s, x) => s + x[key], 0);
  const anchor = plus(O.events().find((e) => e.id === 'ORG-001').at.slice(0, 10), 35);
  const example = plus(anchor, -1);
  const night = plus(anchor, -36);
  const storeChange = plus(night, 1);
  const saleDay = plus(storeChange, -Math.min(4, Math.max(1, Number(storeChange.slice(8)) - 1)));
  const serviceDay = plus(storeChange, 3).slice(0, 7) === storeChange.slice(0, 7) ? plus(storeChange, 3) : storeChange;
  // 沈望舒的审批与原始卡共用业务日期和单号。调动前的外出仍归半角。
  const storeSlips = {
    morning: { 来源企业:'A', 日期:plus(example,-3), 审批单号:'QJ-1028-AM', 类型:'请假', 子类型:'事假',
      开始时间:'09:02', 结束时间:'10:00', 时长:'58分钟' },
    trip: { 来源企业:'A', 日期:example, 审批单号:'CC-1028', 类型:'出差', 开始时间:'15:00', 结束时间:'20:00', 时长:'5小时',
      _legs:[{ node:'S042', co:'B', day:example, from:'15:00', to:'20:00', mode:'目的企业打卡', state:'已就绪' }] },
    correction: { 来源企业:'A', 日期:plus(example,-1), 审批单号:'BK-1028', 类型:'补卡', 补卡方向:'下班', 补卡时间:'18:06',
      审批完成时间:plus(example,-1) + ' 18:35', 回执版本:1 },
    leave: { 来源企业:'A', 日期:plus(example,-2), 审批单号:'QJ-1028', 类型:'请假', 子类型:'事假', 状态:'已撤销',
      开始时间:'14:00', 结束时间:'18:00', 时长:'4小时' },
    outing: { 来源企业:'B', 日期:plus(storeChange,-2), 审批单号:'WC-1028', 类型:'外出', 开始时间:'10:00', 结束时间:'12:00', 时长:'2小时' },
  };
  const changes = {
    make33: '补卡审批通过，核准下班时间 18:03',
    make34: '原补卡已撤销，撤回下班补卡 18:00',
    approved33: '补卡单 BK-1033 已通过，等待钉钉考勤结果回写',
    leave37: '请假单 QJ-1037 已在贝颜撤销，审批人待办已关闭',
    late29: '收到早班下班卡和晚班上班卡',
    late36: '收到延迟的上下班卡',
    ...Object.fromEntries(['1','7','13','19'].map((id)=>['off'+id,'收到原班次下班卡 18:07'])),
    off40: '收到贝颜末班下班卡 18:00',
    late35: '收到延迟的上班卡 09:00 和下班卡 18:00',
  };
  // 审批通过与补卡回写是两份回执。所有入口按同一顺序消费。
  function pendingReceipt(c,feed=receipts()) {
    const key=c._receipt;
    if (!key || feed[key]) return '';
    if (key==='make33' && !feed.approved33) return 'approved33';
    if (key==='off40' && O.now()<anchor+'T18:00') return '';
    if (/^off\d+$/.test(key) && O.now()<c.考勤日期+'T18:07') return '';
    return key;
  }
  function slips() {
    const feed = receipts();
    const leave = { ...O.baseStaff(36), _id:'leave-37', _staff:'37', _approver:'38', 日期:anchor,
      来源企业:'A', 审批单号:'QJ-1037', 类型:'请假', 开始时间:'14:00', 结束时间:'18:00', 时长:'4小时',
      状态:feed.leave37 ? '已撤销' : '审批中', 来源:'钉钉', 写入方式:'钉钉同步',
      审批完成时间:feed.leave37?.at || '—', 回执版本:feed.leave37 ? 2 : 1 };
    const store = Object.values(storeSlips).map(a => ({
      ...O.baseStaff(27), _id:'slip-' + a.审批单号, _staff:'28', 来源:'钉钉', 写入方式:'钉钉同步',
      状态:'已通过', 审批完成时间:plus(a.日期,-1) + ' 16:30', ...a,
    }));
    return [leave,...store,...['33', '34'].map((id) => {
      const receipt = (id==='33' && feed.approved33) || feed['make' + id];
      const state = id === '33' ? receipt ? '已通过' : '审批中' : receipt ? '已撤销' : '已通过';
      return {
        ...O.baseStaff(Number(id) - 1), _id: 'slip-' + id, _staff: id, 日期: example, 来源企业: 'A',
        审批单号: 'BK-10' + id, 类型: '补卡', 补卡方向: '下班', 补卡时间: id === '33' ? '18:03' : '18:00',
        状态: state, 来源: '钉钉', 写入方式: '钉钉同步', 回执版本: receipt ? 2 : 1,
        审批完成时间: receipt?.at || (state === '已通过' ? example + ' 18:30' : '—'),
      };
    })];
  }
  // 模拟导入的排班、卡点与外部回执。跨夜的下班卡保留实际次日日期。
  function samples() {
    const feed = receipts();
    // 仅已收到的微动排班卡点参与归集。排班下发、改排、撤销本身不产生考勤记录。
    const rows = weidPlans().flatMap(plan => plan.cards);
    function add(key, person, co, start, end, extra = {}) {
      const store = extra.应到门店 || (co==='B' ? '越秀店' : '天河店');
      rows.push({ _id: 'att-' + key, _staff: person, _corp: co, 日期: example,
        考勤组: co==='H' ? '总部考勤组' : store+'考勤组',
        上班打卡时间: start, 下班打卡时间: end, 写入方式: '钉钉同步', ...extra });
    }
    const { trip, correction, leave, outing, morning } = storeSlips;
    add('28-am-leave','28','A','10:00','18:05',{日期:morning.日期,关联的审批单:morning.审批单号});
    for (const id of ['28','29']) {
      add(id + 'a', id, 'A', '09:00', id === '28' ? '12:00' : '', {
        _receipt:id==='29'?'late29':'', 班段编号: 'AM', 计划上班: '09:00', 计划下班: '12:00', 应到门店: '天河店' });
      add(id + 'b', id, 'B', id === '28' ? '15:00' : '', '20:00', {
        班段编号: 'PM', 计划上班: '15:00', 计划下班: '20:00', 应到门店: '越秀店',
        ...(id === '28' ? { 关联的审批单:trip.审批单号, _approvalCorp:trip.来源企业 } : {}) });
    }
    add('28-makeup','28',correction.来源企业,'08:57','',{ 日期:correction.日期, 关联的审批单:correction.审批单号 });
    add('28-leave','28',leave.来源企业,'09:08','18:02',{ 日期:leave.日期, 关联的审批单:leave.审批单号 });
    add('28-out','28',outing.来源企业,'08:54','18:03',{
      日期:outing.日期, 关联的审批单:outing.审批单号, 企业用户ID:O.baseStaff(27).钉钉ID });
    if (feed.late29) {
      add('29-in','29','A','','12:00',{班段编号:'AM',计划上班:'09:00',计划下班:'12:00',应到门店:'天河店'});
      add('29-out','29','B','15:00','',{班段编号:'PM',计划上班:'15:00',计划下班:'20:00',应到门店:'越秀店'});
    }
    for (const id of ['1','7','13','19']) {
      const key='off'+id, day=O.demoDays()(id,-(Number(id)-1)%7);
      if (feed[key]) add(key,id,id==='7'?'A':'H','','18:07',{日期:day,考勤组:OA.cycle(OA.choices.考勤组,Number(id)-1),写入方式:'延迟回执'});
    }
    add('40-in','40','A','08:56','',{日期:anchor,_receipt:'off40'});
    if (feed.off40) add('40-out','40','A','','18:00',{日期:anchor});
    if (feed.late36) add('36-late','36','A','09:00','18:00',{写入方式:'延迟回执'});
    const shift = { 考勤日期: night, 班段编号: 'N1', 计划上班: '22:00', 计划下班: '02:00' };
    add('31a', '31', 'B', '22:00', '', { ...shift, 日期: night });
    add('31b', '31', 'A', '', '02:00', { ...shift, 日期: plus(night, 1) });
    // 上午在半角，午间移出后下午在贝颜。两边的本地班段编号恰好相同。
    add('39-am','39','B','08:56','12:00',{计划上班:'09:00',计划下班:'12:00',应到门店:'越秀店'});
    add('39-pm','39','A','13:00','18:04',{计划上班:'13:00',计划下班:'18:00',应到门店:'天河店'});
    add('32a', '32', 'A', '08:59', '18:01', { 应到门店: '天河店' });
    add('32b', '32', 'B', '09:10', '17:55', { 班段编号: 'D2', 应到门店: '越秀店' });
    for (const id of ['33','34'])
      add(id, id, 'A', '08:58', '', { 关联的审批单: 'BK-10' + id, _receipt: 'make' + id });
    add('30', '30', 'A', '08:55', '18:02', { 明细ID: 'DD-1030' });
    add('30-copy', '30', 'A', '08:55', '18:02', { 明细ID: 'DD-1030' });
    add('30-void', '30', 'B', '06:12', '', { 无效原因: '来源标记无效' });
    add('35', '35', 'A', '', '', { _receipt: 'late35', 写入方式: '排班回执' });
    if (feed.late35) add('35-late', '35', 'A', '09:00', '18:00', { 写入方式: '延迟回执' });
    add('36', '36', 'A', '', '', { _receipt:'late36', 写入方式: '排班回执' });
    // 同一员工在天河店调整前售卡、调整后履约，考勤与结算引用相同的业务日期。
    add('27-sale', '27', 'B', '08:55', '18:06', { 日期: saleDay, 应到门店: '天河店' });
    add('27-service', '27', 'A', '08:58', '18:03', { 日期: serviceDay, 应到门店: '天河店' });
    return rows;
  }
  function linked(cards, approvals) {
    return approvals.filter((a) => a.审批单号 && cards.some((r) => r._staff === a._staff && r.关联的审批单 === a.审批单号 &&
      (a.类型!=='补卡' || a.日期===(r.考勤日期 || r.日期)) &&
      (r._approvalCorp || r._corp) === a.来源企业));
  }
  // 只为归集时已按员工、来源企业和单号匹配的审批提供反查入口。
  function approvalDayIndex(rows) {
    const index = new Map();
    rows.forEach((r,i) => {
      for (const a of r._slips) if (a.日期 === r.考勤日期) index.set(a._id,i);
    });
    return index;
  }
  const leaveTypes=OA.split('事假 年假 婚假 病假 丧假 加班调休 福利假 正常休息');
  const overtimeTypes=OA.split('工作日 休息日 节假日');
  function approvalMinutes(a,day) {
    if (a.状态!=='已通过' || a.日期!==day || (a.结束日期 && a.结束日期!==day)) return 0;
    const duration=time(day,a.结束时间)-time(day,a.开始时间);
    return duration>0 ? duration : 0;
  }
  // 每张已通过的关联审批只计算一次。审批时长与实际打卡时长分别列示。
  function approvedHours(slips,day) {
    const minutes=Object.fromEntries([...leaveTypes,...overtimeTypes,'外出(小时)','出差(小时)'].map(k=>[k,0]));
    const seen=new Set();
    for (const a of slips) {
      const id=a.来源企业+'/'+a.审批单号;
      const duration=approvalMinutes(a,day);
      if (seen.has(id) || !duration) continue;
      seen.add(id);
      if (a.类型==='请假' && leaveTypes.includes(a.子类型)) minutes[a.子类型]+=duration;
      if (a.类型==='外出' || a.类型==='出差') minutes[a.类型+'(小时)']+=duration;
      if (a.类型==='加班') {
        const kind=a.加班类型 || a.子类型;
        minutes[overtimeTypes.includes(kind)?kind:[0,6].includes(new Date(day).getUTCDay())?'休息日':'工作日']+=duration;
      }
    }
    minutes['加班(小时)']=overtimeTypes.reduce((n,k)=>n+minutes[k],0);
    return Object.fromEntries(Object.entries(minutes).map(([k,n])=>[k,Math.round(n/60*100)/100]));
  }
  const range = (p) => {
    const day = p.考勤日期 || p.日期;
    const cross = p.计划上班 > p.计划下班;
    return { start: time(day, p.计划上班), end: time(cross ? plus(day,1) : day, p.计划下班), cross };
  };
  function overnight(person, at) {
    const n = time(at.slice(0,10), at.slice(11));
    for (const card of R.raw()) {
      if (card._staff !== person || card.计划上班 <= card.计划下班) continue;
      const span = range(card);
      if (span.start < n && n < span.end) return label(span.start) + ' 至 ' + label(span.end);
    }
    return '';
  }
  function segment(c, jobList, person) {
    const day = c.考勤日期 || c.日期;
    const span = range(c);
    const job = R.at(jobList, label(span.start).replace(' ', 'T'));
    const position = job?.jobs.findLast((j) => j.生效时间 <= label(span.start));
    const ends = job?.to ? time(job.to.slice(0,10),job.to.slice(11)) : Infinity;
    const next = ends < span.end && R.at(jobList, job.to);
    const invalid = !person ? 'OA编号未匹配' : !job?.co ? '未匹配有效任职' :
      ends < span.end && (!next?.co || next.spell!==job.spell || next.to && next.to.replace('T',' ') < label(span.end)) ? '任职中断或多次变更' : '';
    return {
      ...span, day, job, next, position, invalid, id: c.班段编号, store: c.应到门店 || position?.所属门店 || position?.部门 || c.部门,
      cards: [], points: [], overlaps: [], boundary: ends < span.end ? ends : null,
    };
  }
  const compare = (a,b) => a.at - b.at || a.key.localeCompare(b.key);
  // 班段编号属于各自的钉钉主体。先匹配实际时段，同一员工的两段独立排班分别核算。
  function matchSlot(item,c,approvals) {
    const plan=range(c);
    const local=item.slots.find(s=>s.cards.some(x=>x._corp===c._corp && x.班段编号===c.班段编号));
    if (local) return local;
    const same=item.slots.filter(s=>s.start===plan.start && s.end===plan.end);
    const exact=same.find(s=>s.cards.some(x=>x.班段编号===c.班段编号));
    if (exact) return exact;
    if (!same.length) return;
    const trips=linked([c],approvals).filter(a=>a.类型==='出差' && a.状态==='已通过');
    const trip=trips.length===1 && trips[0];
    const matched=same.filter(s=>s.cards.some(x=>{
      if (s.boundary && s.job?.co===x._corp && s.next?.co===c._corp) return true;
      // 仅收到两端回执时先配对，后续按卡点身份和归集依据判定是否需要核对。
      const pair=x.上班打卡时间 && !x.下班打卡时间 && !c.上班打卡时间 && c.下班打卡时间 ||
        c.上班打卡时间 && !c.下班打卡时间 && !x.上班打卡时间 && x.下班打卡时间;
      if (pair && !(x.微动排班号 && c.微动排班号) && (x._corp!==c._corp || x.支援门店 || c.支援门店)) return true;
      return trip && x._corp!==c._corp && linked([x],[trip]).length &&
        trip._legs?.some(l=>l.day===item.day && l.state==='已就绪' && l.mode==='目的企业打卡' &&
          ((l.co===c._corp && trip.来源企业===x._corp) || (l.co===x._corp && trip.来源企业===c._corp)));
    }));
    if (matched.length===1) return matched[0];
  }
  function evidence(s, approvals, feed, members) {
    const { day, points } = s;
    const seen = new Map(), times = new Set();
    s.waiting = s.cards.some((c) => c._receipt === 'late35' && !feed.late35);
    function point(c, kind, t, slip) {
      if (!t) return;
      const stamp = time(s.cross && c.日期 === day && kind === '下班' && t < c.计划上班 ? plus(day,1) : c.日期, t);
      const id = slip ? slip.审批单号 : c.明细ID;
      const key = [c._corp, slip?'审批':'打卡', id, kind].join('/');
      const instant = [c._corp, kind, stamp].join('/');
      let reason = c.无效原因;
      if (!reason) {
        const uid=R.identityAt(members,c._corp,label(stamp).replace(' ','T'),kind==='下班'?label(s.start).replace(' ','T'):'');
        if (!uid || uid!==c.企业用户ID) reason = s.invalid = uid ? '成员身份冲突' : '来源成员待核对';
      }
      if (!reason && seen.has(key) && seen.get(key) !== stamp) reason = s.invalid = '同一明细时间冲突';
      if (!reason && (seen.has(key) || times.has(instant))) reason = '重复卡';
      if (!reason) { seen.set(key, stamp); times.add(instant); }
      points.push({ key, kind, at: stamp, source: c.来源主体, co:c._corp, sourceSlot:c.班段编号, id, uid: c.企业用户ID, reason, slip,
        考勤组:c.考勤组, method: slip ? '审批补卡' : c.写入方式 });
    }
    for (const c of s.cards) {
      if (!c._corp || !c.来源主体 || c.来源主体 === '未配置') s.invalid = '来源企业未匹配';
      point(c,'上班',c.上班打卡时间);
      point(c,'下班',c.下班打卡时间);
    }
    const slips = linked(s.cards, approvals);
    for (const a of slips) {
      if (a.类型 !== '补卡' || a.状态 !== '已通过' || a.日期 !== day || !a.补卡时间) continue;
      const c = s.cards.find((r) => r.关联的审批单 === a.审批单号 && r._corp === a.来源企业);
      if (points.some(x=>x.kind===a.补卡方向 && !x.reason)) continue;
      if (c?._receipt==='make33' && !feed.make33) {
        s.waiting=s.awaitingCorrection=true;
        continue;
      }
      if (c) point(c,a.补卡方向,a.补卡时间,a);
    }
    points.sort(compare);
    s.first = points.find((x) => x.kind === '上班' && !x.reason);
    s.last = points.findLast((x) => x.kind === '下班' && !x.reason);
    for (const x of points) x.use = x.reason || (x === s.first || x === s.last ? '采用' : '班内卡');
    s.missingIn = Number(!s.first && !s.waiting);
    s.missingOut = Number(!s.last && !s.waiting);
    const from = Math.max(s.start, s.first?.at ?? s.end);
    const to = Math.min(s.end, s.last?.at ?? s.start);
    const rest = (a, b) => Math.max(0, Math.min(b,time(day,'13:00')) - Math.max(a,time(day,'12:00')));
    const duration = (a,b) => Math.max(0, b - a - rest(a,b));
    s.minutes = duration(from,to);
    s.breakTime = rest(from,to);
    s.before = s.boundary ? duration(from,Math.min(s.boundary,to)) : s.minutes;
    s.after = s.minutes - s.before;
    s.late = s.first ? Math.max(0,s.first.at - s.start) : 0;
    s.early = s.last ? Math.max(0,s.end - s.last.at) : 0;
    for (const a of slips) {
      if (a.类型!=='请假' || a.状态!=='已通过' || a.日期!==day || (a.结束日期 && a.结束日期!==day)) continue;
      const start=time(day,a.开始时间),end=time(day,a.结束时间);
      if (!(end>start)) continue;
      if (s.first && end>=s.first.at) s.late=Math.min(s.late,Math.max(0,start-s.start));
      if (s.last && start<=s.last.at) s.early=Math.min(s.early,Math.max(0,s.end-end));
    }
    const receipt = slips.find(x=>x.类型==='补卡' && (x.补卡方向==='上班'?s.missingIn:s.missingOut));
    const valid=points.filter(x=>!x.reason);
    // 同一编号可能由不同企业各自生成。只在行程或任职边界可核实时自动合并。
    const sources=new Set(valid.map(x=>x.co));
    if (!s.invalid && sources.size>1) {
      const covered=slips.some(a=>a.类型==='出差' && a.状态==='已通过' && a.来源企业===s.job?.co &&
        [...sources].every(co=>linked(s.cards.filter(c=>c._corp===co),[a]).length &&
          (co===a.来源企业 || a._legs?.some(l=>l.day===day && l.co===co &&
            l.mode==='目的企业打卡' && l.state==='已就绪'))));
      if (!covered && !(s.boundary && valid.every(x=>x.co===(x.at<s.boundary?s.job?.co:s.next?.co))))
        s.checkSources=true;
    }
    if (!s.invalid) {
      if (s.waiting) s.invalid = s.awaitingCorrection ? '补卡已通过，待回写' : '等待打卡同步';
      else if (s.missingIn || s.missingOut) s.invalid = receipt && receipt.状态 !== '已通过' ? '补卡' + receipt.状态 :
        s.missingIn && s.missingOut ? '整班缺卡' : s.missingIn ? '缺上班卡' : '缺下班卡';
      else if (!s.minutes) s.invalid = '卡点与班段时间不符';
      else if (valid.findLast(x=>x.kind==='上班').at>s.last.at) s.invalid='末次上班后缺下班卡';
    }
  }
  // 旧版核对凭证在每个卡点中保存了企业全称。仅统一来源名称，保留原始凭证。
  function reviewVersion(version) {
    if (typeof version !== 'string' || !version.startsWith('[[')) return version;
    let data;
    try { data = JSON.parse(version); } catch { return version; }
    for (const slot of data[0]) {
      if (!Array.isArray(slot) || !Array.isArray(slot[8])) return version;
      for (const point of slot[8]) {
        if (!Array.isArray(point)) return version;
        point[0] = O.displayCorpName(point[0]);
      }
    }
    return JSON.stringify(data);
  }
  // 旧核对记录没有保存来源明细号。仅当旧证据逐项一致且无需新增核实时兼容旧格式。
  function sameEvidence(saved,current) {
    if (saved===current || reviewVersion(saved)===current) return true;
    if (typeof saved!=='string' || !saved.startsWith('[[') || typeof current!=='string' || !current.startsWith('[[')) return false;
    let data;
    try {data=JSON.parse(current);} catch {return false;}
    const [slots,slips]=data;
    if (!slots.every(s=>Array.isArray(s?.[8]))) return false;
    if (slots.some(s=>s[10])) return false;
    const legacy=slots.map(s=>[...s.slice(0,8),s[8].map(p=>p.slice(0,4))]);
    return JSON.stringify([legacy,slips])===reviewVersion(saved);
  }
  // 按考勤日显示首末卡，工时只在相应班段内核定。核对结论仅对同一版证据生效。
  function calculate(item, saved, feed) {
    const { slots, cards, day, person, slips, key } = item;
    const version = JSON.stringify([slots.map((s) => [s.id,s.start,s.end,s.store,s.job?.id,s.next?.id,s.invalid,s.overlaps,
      s.points.filter((x) => !x.reason).map((x) => [x.source,x.kind,x.at,x.uid,x.co,x.id,x.method,x.sourceSlot]),
      s.boundary,s.checkSources,s.job?.co,s.next?.co]),
      slips.map((a) => [a.来源企业,a.审批单号,a.状态,a.回执版本])]);
    const history = saved[key] || [];
    const latest = history.find((h) => h.action !== '记录跟进');
    const decision = latest?.action === '确认核对' &&
      sameEvidence(latest.version,version) ? latest : null;
    const conflicts = slots.filter((s) => s.overlaps.length);
    const selected = slots.find((s) => s.id === decision?.choice);
    const eligible = conflicts.length ? conflicts.filter((s) => !s.invalid &&
      conflicts.every((x) => s === x || s.overlaps.includes(x.id))) : [];
    const reviewable = conflicts.length ? !!eligible.length : slots.some((s) => (s.boundary || s.checkSources) && !s.invalid && !s.overlaps.length);
    for (const s of slots) {
      const skip = s.overlaps.length && selected && selected !== s;
      const needs = s.overlaps.length ? '班段重叠' : s.boundary ? '跨任职' : s.checkSources ? '跨主体卡点待核实' : '';
      s.reason = skip ? '' : s.invalid || (needs && !decision ? needs : '');
      s.state = skip ? '已排除' : s.reason || (needs ? '已核对' : '自动核定');
      s.approved = s.reason || skip ? 0 : s.minutes;
      s.excluded = !!skip;
    }
    const orders=O.orders(person);
    const batches = orders.filter((r) => {
      if (!r.batch || r.stage !== '已生效') return false;
      const t = time(r.at.slice(0,10),r.at.slice(11));
      return r.at.slice(0,10) === day || slots.some((s) => s.start < t && t < s.end);
    });
    const batchIds = batches.map((r) => r.batch);
    const original = O.events().find((e) => e.id === 'ORG-001');
    if (original && slots.some(s=>s.job?.node===original.node &&
      (s.boundary && label(s.boundary)===original.at.replace('T',' ') ||
       s.job.from===original.at && s.job.入职类型==='跨主体调入' && day===original.at.slice(0,10))))
      batchIds.push(original.id);
    const pending=cards.map(c=>pendingReceipt(c,feed)).find(Boolean);
    const orderIds=orders.filter(r=>!r.batch && r.stage==='已生效' && (r.at.slice(0,10)===day ||
      slots.some(s=>s.boundary && label(s.boundary)===r.at.replace('T',' ')))).map(r=>r.id);
    const row = {
      ...cards[0], _cards: cards, _slots: slots, _review: { key, version, history, decision, eligible, reviewable, pendingReceipt:pending },
      _slips: slips, _batches: batchIds, _orders:orderIds,
    };
    return project(row);
  }
  // 先在完整工作日内去重，再按任职筛选，避免切换档案页签时重复核算。
  function project(row,includes) {
    const { _batches: batchIds, 考勤日期: day } = row;
    const slots=includes ? row._slots.filter(s=>includes(s.job?.id,s.job)) : row._slots;
    const active = slots.filter(s=>!s.excluded);
    const cards=active.flatMap(s=>s.cards);
    const slips=linked(cards,row._slips);
    if (!active.length) return null;
    const firstSlot = active[0];
    const pts = active.flatMap((s) => s.points).filter((x) => !x.reason).sort(compare);
    const first = pts.find((x) => x.kind === '上班'), last = pts.findLast((x) => x.kind === '下班');
    const due = active.filter((s) => s.reason);
    const late = sum(active,'late'), early = sum(active,'early');
    const missing = sum(active,'missingIn') + sum(active,'missingOut');
    const result = active.some((s) => s.waiting) ? '待同步' : missing ? '缺卡' : due.length ? '待核对' :
      late && early ? '迟到早退' : late ? '迟到' : early ? '早退' : '正常';
    const multiple = new Set(pts.map((x) => x.co)).size > 1;
    const approvals = slips.some((s) => s.类型 === '补卡');
    const jobs=active.flatMap(s=>[s.job,s.next]).filter(Boolean);
    const switched=new Set(jobs.map(j=>j.id)).size>1;
    const changed=batchIds.length || row._orders.length || switched;
    const special = join([cards.some(c=>c.微动排班号) && '微动排班', ...cards.map(c=>c.支援类型 || (c.跨主体支援 && '跨主体支援')),
      active.some((s) => s.cross) && '跨夜班', changed && '调整日',
      switched && '跨任职', slots.some((s) => s.overlaps.length) && '班段重叠', approvals && '补卡',
      slots.some((s) => s.points.some((x) => x.reason === '重复卡')) && '重复卡', slots.length > 1 && '多班段',
      slips.some((s) => s.类型 === '出差') && '出差', missing && '缺卡', (result === '待同步' || row._review.pendingReceipt) && '待同步']);
    return {
      ...row, _period:firstSlot.job?.id, _partial:slots.length!==row._slots.length,
      _slots:slots, _cards:includes?slots.flatMap(s=>s.cards):row._cards, _slips:includes?slips:row._slips, _activeSlips:slips,
      任职编号: join(jobs.map(j=>j.id)), 任职主体: join(jobs.map(j=>j.钉钉主体)) || '待核对',
      考勤规则: join(active.map(s=>s.ruleName)) || '—',
      部门: firstSlot.position?.部门 || row.部门, 岗位: firstSlot.position?.岗位 || row.岗位,
      日期: day, 考勤日期: day, 月份: day.slice(0,7),
      上班打卡时间: clock(first?.at,day), 下班打卡时间: clock(last?.at,day),
      上班来源: first?.source, 下班来源: last?.source, 来源主体: join(cards.map((x) => x.来源主体)),
      归集方式: multiple ? '跨主体' : '单主体', 考勤场景: special || '常规班',
      微动排班号: join(cards.map(c=>c.微动排班号)),
      支援门店: join(cards.map(c=>c.支援门店 || (c.跨主体支援 && c.应到门店))),
      考勤组: join(cards.map(c=>c.考勤组)),
      关联的审批单: join(cards.map((x) => x.关联的审批单)), 调整单号: join([...batchIds,...row._orders]),
      班次: join(active.map((s) => s.id + ' ' + clock(s.start,day) + '–' + clock(s.end,day))),
      服务组织: join(active.map((s) => s.store)), ...approvedHours(slips,day), '旷工(天)': 0,
      上班: sum(active,'missingIn'), 下班: sum(active,'missingOut'), '迟到(分钟)': late, '早退(分钟)': early,
      '工作时长(分钟)': sum(active.filter(s=>!s.overlaps.length || !s.reason),'minutes'), '可计薪(分钟)': sum(active,'approved'), 未核班段: due.length,
      打卡结果: result, 核对状态: due.length ? '待核对' : active.some((s) => s.state === '已核对') ? '已核对' : '自动核定',
      核对原因: join(due.map((s) => s.reason)), _changes: cards.flatMap((x) => x._changes || []),
    };
  }
  function daily(source = R.raw()) {
    const staff = new Map(O.staff().map((p) => [p._id,p]));
    const jobs = new Map(), members = new Map(), groups = new Map(), byPerson = new Map();
    const approvals = R.approvals(), feed = receipts(), saved = reviews();
    for (const c of source) {
      const person = staff.get(c._staff), day = c.考勤日期 || c.日期;
      const key = (person?.OA编号 || 'unknown-' + c._id) + '/' + day;
      if (person && !jobs.has(c._staff)) {
        jobs.set(c._staff,R.periods(person));
        members.set(c._staff,R.memberships(person,jobs.get(c._staff)));
      }
      if (!groups.has(key)) groups.set(key,{ key, person, day, slots: [], cards: [] });
      const item = groups.get(key);
      item.cards.push(c);
    }
    for (const item of groups.values()) {
      // 固定先读取起班企业，再读取外部卡点，回执先后顺序不改变班段编号及核算编号。
      const { person }=item, periods=jobs.get(person?._id) || [];
      const rank=c=>R.at(periods,label(range(c).start).replace(' ','T'))?.co===c._corp?0:1;
      const cards=[...item.cards].sort((a,b)=>rank(a)-rank(b) || a.计划上班.localeCompare(b.计划上班) || a.班段编号.localeCompare(b.班段编号) ||
        String(a.明细ID).localeCompare(String(b.明细ID)));
      for (const c of cards) {
        let s = matchSlot(item,c,approvals);
        if (!s) {
          s = segment(c, jobs.get(c._staff) || [], person);
          if (item.slots.some(x=>x.id===s.id)) s.id+='@'+c._corp;
          item.slots.push(s);
          if (!byPerson.has(c._staff)) byPerson.set(c._staff,[]);
          byPerson.get(c._staff).push(s);
        } else if (range(c).start !== s.start || range(c).end !== s.end) s.invalid = '同一班段计划不一致';
        // 出差只改变卡点来源。已保存的起班任职与回溯结果冲突时，保留卡点并暂停计薪。
        const ref=s.next && c._corp===s.next.co && c._period===s.next.id?s.next:s.job;
        if (c._period != null && (!c._period || c._period !== ref?.id || (c._periodCorp && c._periodCorp !== ref?.co))) {
          s.invalid = '起班任职待核对';
          s.job = s.position = null;
        }
        s.cards.push(c);
      }
    }
    const rules=OA.dataset('考勤规则',OA.policy.attendanceDefaults()).all(), dates=new Map();
    for (const [personId,slots] of byPerson) {
      slots.sort((a,b) => a.start - b.start || a.id.localeCompare(b.id));
      const seen = new Map();
      for (const [i,s] of slots.entries()) {
        evidence(s,approvals,feed,members.get(personId) || []);
        if (!dates.has(s.day)) dates.set(s.day,O.snapshot(s.day+'T00:00'));
        const rule=OA.policy.best(rules,{...s.position,ID:staff.get(personId)?.ID,_workCo:s.job?.co},s.day,dates.get(s.day));
        s.ruleName=rule?.规则名称;
        if(s.late<=Number(rule?.迟到宽限分钟)) s.late=0;
        if(s.early<=Number(rule?.早退宽限分钟)) s.early=0;
        for (const x of s.points.filter((v) => !v.reason)) {
          const other = seen.get(x.key);
          if (other && (s.day !== other.day || other.end <= s.start))
            other.invalid = s.invalid = '同一来源卡点跨班段重复使用';
          seen.set(x.key,s);
        }
        for (let j = i+1; j < slots.length && slots[j].start < s.end; j++) {
          const x = slots[j];
          if (s.day !== x.day) s.invalid = x.invalid = '跨考勤日排班重叠';
          else { s.overlaps.push(x.id); x.overlaps.push(s.id); }
        }
      }
    }
    return [...groups.values()].map((item) => {
      item.slots.sort((a,b) => a.start - b.start || a.id.localeCompare(b.id));
      item.slips = linked(item.cards,approvals);
      return calculate(item,saved,feed);
    });
  }
  function current(r) {
    return daily(R.raw().filter((x) => x._staff === r._staff)).find((x) => x._review.key === r._review.key);
  }
  function commit(r, action, note, choice = '') {
    const latest = current(r);
    const prior = r._review, fresh = latest?._review;
    if (!fresh || prior.version !== fresh.version || fresh.history.length !== prior.history.length)
      return O.problem('证据或核对记录已更新，请重新打开明细核对');
    if (!note.trim()) return O.problem('请填写核对依据');
    if (action === '确认核对') {
      if (fresh.decision || !fresh.reviewable) return O.problem('该记录当前不可核定');
      if (fresh.eligible.length && !fresh.eligible.some((s) => s.id === choice)) return O.problem('请选择有效班段');
    } else if (action === '记录跟进') {
      if (!latest.未核班段) return O.problem('该日已核定，无需跟进');
    } else if (action !== '撤销核对' || !fresh.decision) return O.problem('没有可撤销的核对记录');
    const all = reviews();
    all[fresh.key] = [{ action, note, choice, at: O.now(), user: OA.people[0], version: fresh.version }, ...fresh.history];
    if (!write('attendance.reviews',all)) return false;
    OA.transfers.refresh();
    return true;
  }
  function receive(input,preview=false) {
    const list = receipts();
    const keys = Array.isArray(input) ? input : [input];
    for (const key of keys) {
      if (key==='make33' && !list.approved33) return O.problem('请先同步补卡审批结果');
      if (['off1','off7','off13','off19'].includes(key)) {
        const id=key.slice(3);
        if (O.now()<O.demoDays()(id,-(Number(id)-1)%7)+'T18:07') return O.problem('班次尚未结束，请等待原企业下班卡回传');
      }
      if (key==='off40' && O.now()<anchor+'T18:00') return O.problem('本班尚未结束，请在贝颜完成下班打卡后再同步');
      if (!changes[key] || list[key]) return O.problem('该回执已同步，请刷新查看');
      list[key] = { at: OA.transfers.stamp(O.now()), message: changes[key] };
    }
    const updates=Object.fromEntries(keys.map(k=>[k,list[k]]));
    if (preview) Object.assign(previewReceipts,updates);
    else if (!write('attendance.receipts',{...read('attendance.receipts',{}),...updates})) return false;
    OA.transfers.refresh();
    return true;
  }
  function payroll(rows) {
    return rows.flatMap((r) => r._slots.filter((s) => s.approved > 0).map((s) => ({
      核算编号: [r.OA编号,r.日期,s.id].join('/'), OA编号:r.OA编号, 姓名:r.姓名,
      考勤日期:r.日期, 班段编号:s.id, 任职编号:s.job.id, 任职主体:s.job.钉钉主体, 服务组织:s.store,
      班段开始:label(s.start), 班段结束:label(s.end), 上班来源:s.first.source, 下班来源:s.last.source,
      '可计薪(分钟)':s.approved, 核对状态:s.state, 调整单号:r.调整单号,
    })));
  }
  OA.worktime = { weidPlans, project, overnight, samples, slips, approvalDayIndex, clock, label, current, commit, receive, receipts, pendingReceipt, changes, payroll, leaveTypes, overtimeTypes,
    storeChange, saleDay, serviceDay, reviewVersion, sameEvidence, approvalMinutes };
  R.daily = daily;
  window.addEventListener('storage', (e) => {
    if (['attendance.support','attendance.weidPlans','attendance.reviews','attendance.receipts','rows.打卡','rows.假勤审批'].some((k) => e.key?.endsWith(k)))
      OA.transfers.refresh();
  });
})();
