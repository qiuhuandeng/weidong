'use strict';
const KEY = 'weid.ai-service.v1';
const stageNames = ['破冰', '需求挖掘', '价值塑造', '异议处理', '促单'];
const funnels = ['加微', '首次回复', '需求表达', '价值认同', '异议处理', '预约金支付'];
const segments = ['价格敏感型', '理性比较型', '效率优先型', '体验导向型'];
const channels = ['企业微信', '小红书', '抖音', '门店转介'];
const groups = ['人口属性', '需求特征', '行为偏好', '心理特征'];
const tagCatalog = [['年龄段', '所在城市', '所在商圈', '职业线索', '日常通勤', '生活节奏', '到店距离', '可约时段'], ['意向项目', '预算区间', '核心痛点', '决策期限', '首要诉求', '护理频次', '档期偏好', '同行需求'], ['回复速度', '消息长度', '提问频次', '咨询时段', '内容偏好', '渠道活跃度', '比较行为', '跟进回应'], ['价格敏感度', '决策风格', '信任程度', '效果预期', '风险偏好', '品牌倾向', '体验诉求', '自主性']];
const themes = [
    ['费用顾虑', '这个价格比我预期高一些，到店还会有额外收费吗？', '费用透明', '我先帮您拆开看一下项目包含的服务，再一起判断是否符合预算。', '价格敏感度', '高', '价格|贵|费用|预算', '核对套餐包含项'],
    ['方案比较', '我还在看另外一家，你们的服务有什么区别？', '方案对比', '可以先按服务内容和护理时长对照，您最想比较哪一项？', '决策风格', '比较型', '对比|比较|区别', '对比服务清单'],
    ['时间协调', '平时下班比较晚，周末还能约到吗？', '档期咨询', '我可以帮您核实周末的时段，周六上午或下午哪个更方便？', '档期偏好', '周末', '周末|时间|档期', '核实可约时段'],
    ['服务信任', '以前有过不太好的体验，这次有点担心。', '体验顾虑', '理解您希望先了解体验，我们可以先从您最在意的服务环节聊起。', '信任程度', '待建立', '担心|不满意|失望', '安抚并确认顾虑'],
    ['预约意愿', '项目我已经了解了，周六下午可以安排预约吗？', '预约咨询', '我来核对门店与档期，确认后把预约说明发给您。', '决策期限', '本周', '预约|下单|订金', '确认预约意愿']
];
const names = '林小满 陈思雨 沈知夏 许安然 王若宁 苏棠 周筱 赵可欣 宋予安 徐佳宁 顾念 叶清 程悦 方圆 刘语桐 陆以晴 丁一 张可 李沐 禹宁 江南 陶子 郑晓 林希'.split(' ');
const surnames = '顾陈郑许张王周刘苏宋杜叶方孙林沈高吴赵陆';
const given = '南枝 之遥 明月 听澜 子安 沐晴 安夏 言秋 可心 若瑜 静宜 舒然 云川 星语'.split(' ');
const minute = 60000, day = 86400000;
function uid(prefix) {
    return prefix + '-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 7);
}
function makeRound(c, i, t, when, question, reply, who = 'AI') {
    const th = themes[t], phase = i === 0 ? '破冰' : i === 1 ? '需求挖掘' : c.stage;
    const filled = i === 0 ? ['来源渠道'] : i === 1 ? ['来源渠道', '意向项目'] : ['来源渠道', '意向项目', th[4]];
    return {
        id: c.id + '-r' + i, time: when, q: question, a: reply, who, stage: phase, intent: i === 0 ? '初次咨询' : i === 1 ? '需求表达' : th[2], mood: i < 2 ? '平静' : t === 3 ? '负面' : t === 4 ? '积极' : '审慎', filled, missing: i < 2 ? ['预算区间', '可约时段'] : ['确认门店', '到店日期'], rule: i < 2 ? '需求识别规则' : '卡点 ' + String(t + 1).padStart(2, '0') + ' · ' + th[7], version: 'v1.0', evidence: question, options: i < 2 ? [reply] : [th[3], '您更希望先了解服务细节，还是先确定到店安排？'], change: i === 0 ? '来源渠道 → ' + c.channel : i === 1 ? '意向项目 → ' + c.project : th[4] + ' → ' + th[5], script: i < 2 ? null : 's' + (t * 4 + c.seg)
    };
}
function createContact(i, history, now) {
    const t = i % 5, seg = i % 4, age = history ? (1 + i % 14) * 1440 : ([2, 1460, 6, 12, 9, 68, 4380, 26, 40, 14, 90, 120, 108, 88, 21, 159, 220, 177, 96, 310, 3180, 340, 190, 420][i]);
    const when = now - age * minute, c = {
        id: (history ? 'H' : 'C') + String(101 + i), name: history ? surnames[i % surnames.length] + given[Math.floor(i / surnames.length) % given.length] : names[i], theme: t, seg, project: ['净颜护理', '水润修护', '肩颈舒缓', '基础面护'][seg], channel: channels[(i + Math.floor(i / 4)) % 4], stage: stageNames[history ? i % 5 : [3, 2, 1, 3, 4, 2, 1, 0, 3, 4, 2, 1][i % 12]], score: [86, 73, 67, 59, 94, 72, 54, 41, 62, 90, 66, 76][i % 12], fail: !history && [0, 8, 15].includes(i) ? 2 : 0, negative: !history && [3, 18].includes(i), high: t === 4, follow: i % 3 !== 0, mode: !history && [5, 11, 16, 19].includes(i) ? '人工' : 'AI', time: when, add: when - (3 + i % 6) * day, start: when - 2 * day, history, depth: history ? 1 + ((i * 37 % 173) < 33 ? 0 : (i * 37 % 173) < 58 ? 1 : (i * 37 % 173) < 81 ? 2 : (i * 37 % 173) < 125 ? 3 : (i * 37 % 173) < 148 ? 4 : 5) : null, owner: i % 3 === 0 ? '顾言' : '林悦', tags: {}, notes: [], rounds: [], wait: !history && age >= 1440, seq: i
    };
    c.tags = {
        '所在城市': ['上海', '杭州', '苏州'][i % 3], '意向项目': c.project, '核心痛点': themes[t][0], '回复速度': c.wait ? '较慢' : '较快', '决策风格': segments[seg], '价格敏感度': seg === 0 ? '高' : '待确认'
    };
    c.trend = [36 + i % 7, 38 + i % 12, 48 + i % 9, 44 + i % 12, Math.max(40, c.score - 14), c.score - 5, c.score];
    const first = '你好，我想了解一下你们的' + c.project + '。';
    c.rounds = [makeRound(c, 0, t, c.start, first, '您好，欢迎咨询。您之前体验过类似的护理项目吗？'), makeRound(c, 1, t, when - 18 * minute, '之前体验过，这次比较关心服务内容。', '明白了，我先给您介绍' + c.project + '的服务流程和包含项目。'), makeRound(c, 2, t, when, themes[t][1], history || c.wait ? themes[t][3] : '', c.mode)];
    if (history && c.depth === 6)
        c.rounds.push(makeRound(c, 3, 4, when + 5 * minute, '时间合适，我已经付好预约金啦。', '已记录您的预约金支付，门店会与您核对到店安排。', c.mode));
    if (history)
        c.mode = i % 3 === 0 ? '人工' : 'AI';
    return c;
}
function seed() {
    const now = Date.now(), contacts = [...names.map((_, i) => createContact(i, false, now)), ...Array.from({
            length: 168
        }, (_, i) => createContact(i, true, now))];
    const scripts = themes.flatMap((th, t) => segments.map((seg, s) => ({
        id: 's' + (t * 4 + s), name: [th[7], th[2] + '对照说明', th[2] + '快速确认', th[2] + '体验引导'][s], theme: t, seg: s, stage: stageNames[[3, 2, 1, 4][s]], body: [th[3], '可以帮您把不同选项逐项对照，您希望优先比较哪一点？', '我先把关键信息整理给您，您看哪一步最方便？', '我们先聊聊您期望的体验，再一起确认适合的安排。'][s], used: 85 + (t * 73 + s * 49) % 280, success: Math.round((85 + (t * 73 + s * 49) % 280) * (.31 + ((t + s * 3) % 7) * .085)), positive: 48 + (t * 7 + s * 9) % 46, live: true
    })));
    const facts = [['基础护理服务清单', '项目服务', '净颜护理包含肤况沟通、清洁、基础补水和护理后说明，全程约 60 分钟。加选服务需单独确认。'], ['预约金与抵扣说明', '预约政策', '预约金用于抵扣本次服务费用。付款前应由顾问核对项目、门店和预约时段。'], ['门店营业时间', '门店服务', '静安店营业时间为 10:00 至 21:00，节假日档期由门店确认。'], ['改期服务流程', '服务流程', '客户提出改期后，先核对原预约记录，再向门店查询新的可约时段。']];
    return {
        v: 1, now, contacts, scripts, knowledge: [...facts.map(([name, cat, body], i) => ({
                id: 'k' + i, name, cat, body, type: '事实知识', live: true
            })), {
                id: 'e1', name: '先确认顾虑再比较方案', cat: '方案比较', body: themes[1][3], type: '话术示例', live: true
            }], blocks: themes.map((th, i) => ({
            id: 'b' + i, name: th[0], words: th[6], semantic: th[2], level: ['中度', '轻度', '轻度', '重度', '轻度'][i], first: th[7], second: '结合客户顾虑提供替代方案', end: '请求人工接管'
        })), tasks: [0, 1, 2, 3, 4, 6, 8, 9, 12, 14].map((n, i) => ({
            id: 'T' + i, cid: contacts[n].id, type: ['待接管', '待跟进', '待确认'][i % 3], reason: ['连续推进失败或需要顾问介入', '根据上次沟通安排再次触达', '关键节点回复需要审核'][i % 3], done: false
        })), logs: [], labels: [], fixes: [], extract: tagCatalog.flatMap((g, ix) => g.map((name, j) => ({
            id: 'x' + ix + j, name, group: ix, prompt: '从客户原话提取' + name + '，引用原文作为证据。信息不足返回待确认。', words: ix === 1 && j === 1 ? '预算|元|价格' : themes[(ix + j) % 5][6], value: ix === 1 && j === 1 ? '已说明预算' : themes[(ix + j) % 5][5], live: true, version: 1
        }))), stages: stageNames.map((name, i) => ({
            name, entry: ['新增客户', '客户有效回复', '意向项目已确认', '出现费用或体验顾虑', '预约意愿明确'][i], slots: ['来源渠道', '意向项目、核心痛点', '预算区间', '核心顾虑', '门店、档期'][i], exit: ['客户表达需求', '需求与项目匹配', '客户表达顾虑', '客户同意预约', '预约金支付'][i], allowed: ['欢迎与开场', '开放式提问', '价值说明', '异议处理', '预约确认'][i]
        })), rules: [{
                id: 'p1', name: '高意向转人工', field: '意向分', op: '≥', val: '85', action: '创建待接管', live: true
            }, {
                id: 'p2', name: '沉默客户唤醒', field: '沉默小时', op: '≥', val: '12', action: '创建待跟进', live: true
            }, {
                id: 'p3', name: '需求信息齐备', field: '已填槽位', op: '包含全部', val: '预算区间、可约时段、核心痛点', action: '推进至促单', live: true
            }], risks: [{
                id: 'r1', name: '保证性效果承诺', words: '保证有效|百分百有效', action: '阻止发送', live: true
            }, {
                id: 'r2', name: '内部经营信息', words: '内部底价|内部库存', action: '阻止发送', live: true
            }, {
                id: 'r3', name: '投诉与退款', words: '投诉|退款|法律咨询', action: '转人工', live: true
            }], persona: {
            name: '小微', tone: '亲切、专业', phrase: '我来帮您确认', ban: '绝对有效、保证见效', split: '按完整语义拆分', speed: '60', min: '2', max: '8'
        }, experiments: [{
                id: 'ab1', name: '费用顾虑 · 价值说明对照', script: 's0', status: '运行中', variants: [{
                        body: themes[0][3], weight: 50, n: 120, ok: 65
                    }, {
                        body: '我们先逐项对照包含的服务，再看哪种安排适合您的预算。', weight: 50, n: 116, ok: 75
                    }]
            }], sampleDay: '', revision: 1
    };
}
function readState() {
    try {
        const s = JSON.parse(localStorage.getItem(KEY));
        if (s?.v === 1 && s.contacts?.length)
            return s;
    }
    catch {
    }
    return seed();
}
let db = readState();
// 教育咨询的完整评审样本。每轮保存当时的识别与状态，后续操作只更新当前客户状态。
function courseContact(now) {
    const c = createContact(23, false, now);
    Object.assign(c, {
        id: 'EDU015', name: '唐可心', project: '数据分析实战课', stage: '促单', score: 91, seg: 0, channel: '企业微信', theme: 0, high: true, wait: false, mode: 'AI', seq: 23, fail: 0, negative: false
    });
    const talks = [
        ['你好，看到了你们的数据分析试听课，零基础可以学吗？', '可以从基础单元开始。您想把数据分析用在哪类工作里？'],
        ['我做门店运营，每周都要整理业绩。', '那可以从您熟悉的门店报表入手，您平时用什么工具整理？'],
        ['Excel，函数也不熟，拼表花很多时间。', '明白，您主要想减少手工汇总时间。我们会用一份门店样表讲清洗、汇总和复核。'],
        ['上班没法固定时间，落课了怎么办？', '课程有回放，练习可以在周末提交。您每周大概能安排几小时？'],
        ['周末两三个小时吧。', '可以先用一节试听课估算练习时间，再决定适不适合。'],
        ['能不能给我看看最后做出来的东西？', '结课练习是一份经营周报，会呈现门店差异、环比变化及异常记录。'],
        ['这倒是我需要的。价格是多少？', '本期实战班为 2,400 元，含八节课、作业点评及两次报表答疑。'],
        ['有点贵，我看到录播课只要几百块。', '您的比较很合理。录播适合自己练习，实战班的主要差别是有人逐次点评您做的报表。'],
        ['如果只发个模板，其实我自己也能找。', '您可以先交一份脱敏样表。试听时用它做一次诊断，您看过反馈后再决定。'],
        ['我手里有个老表，每次汇总都要重做。', '正好可以用作练习，老师会说明哪一步可以重复使用，也会指出仍需人工核对的地方。'],
        ['那我想看看老师怎么改。', '可以，我发您本期样例的批注版，包含字段核对、透视表和结果解释三个环节。'],
        ['看过了，批注挺具体。还有别的费用吗？', '上述八节课和点评均在本期费用内。可选进阶课程单独报名。'],
        ['这样算下来我能接受。周六下午有试听吗？', '演示班表中周六 14:00 有试听名额，您愿意按这个时段预留吗？'],
        ['可以，预留需要交多少预约金？', '预约金为 100 元，正式报名时可抵扣。付款前顾问会再与您确认班期及退改说明。'],
        ['好，就定周六下午，先发我确认信息吧。', '好的，我已整理课程、时段及预约金说明，请顾问核对后发给您。']
    ];
    c.time = now - 3 * minute;
    c.start = c.time - 84 * minute;
    c.add = now - 3 * day;
    c.tags = {
        '所在城市': '上海', '职业线索': '门店运营', '意向项目': c.project, '预算区间': '约 2,400 元', '可约时段': '周六下午', '核心痛点': '报表重复汇总', '决策风格': '比较型', '价格敏感度': '高', '消息长度': '简短', '回复速度': '较快'
    };
    c.trend = [35, 42, 57, 54, 67, 82, 91];
    c.rounds = talks.map(([q, a], i) => {
        const r = makeRound(c, i, 0, c.start + i * 6 * minute, q, a);
        r.stage = stageNames[i < 2 ? 0 : i < 5 ? 1 : i < 7 ? 2 : i < 12 ? 3 : 4];
        r.intent = ['课程咨询', '工作目标', '工具能力', '上课安排', '学习投入', '成果确认', '价格咨询', '价格异议', '价值质疑', '需求补充', '样例请求', '费用确认', '试听意向', '预约金咨询', '预约确认'][i];
        r.filled = ['来源渠道', ...(i >= 1 ? ['职业线索'] : []), ...(i >= 2 ? ['核心痛点'] : []), ...(i >= 4 ? ['可约时段'] : []), ...(i >= 12 ? ['预算区间'] : [])];
        r.missing = i >= 12 ? ['班期确认'] : ['预算区间', '班期确认'];
        r.rule = i < 7 ? '课程需求识别' : i < 12 ? '#17 价格异议 · 价值重构' : '预约确认 · 人工审发';
        r.mood = i === 7 || i === 8 ? '略焦虑' : i >= 12 ? '积极' : '平静';
        r.change = ({
            1: '职业线索 → 门店运营', 2: '核心痛点 → 报表重复汇总', 4: '学习投入 → 周末 2–3 小时', 7: '价格敏感度 → 高', 12: '可约时段 → 周六下午', 14: '决策期限 → 本周'
        })[i] || '本轮无新增标签';
        r.options = [a, '我先为您整理' + r.intent + '的具体信息，您看过后再决定。'];
        r.confidence = 90 + i % 9;
        r.script = null;
        return r;
    });
    return c;
}
if (!contactPresent('EDU015'))
    db.contacts.splice(1, 0, courseContact(db.now));
function contactPresent(id) {
    return db.contacts.some(c => c.id === id);
}
// 历史样本的阶段停留时长和进入节点用于漏斗与归因。按客户保留源事件。
for (const c of db.contacts.filter(c => c.history && !c.durations)) {
    c.durations = Array.from({
        length: c.depth
    }, (_, i) => Math.round((1 + (c.seq * 3 + i * 13) % 22) / 2 * 10) / 10);
    c.entryStage = stageNames[Math.floor(c.seq / 4) % 5];
    const depth = c.depth;
    c.stage = stageNames[Math.max(0, Math.min(4, depth - 2))];
    c.rounds.forEach(r => r.who = c.mode);
    if (depth === 1) {
        c.rounds = [{
                ...c.rounds[0], q: '', a: '您好，欢迎咨询。有想了解的项目可以随时告诉我。', evidence: '首次触达后观察期内无客户回复', intent: '首次触达', change: '已记录来源渠道', stage: '破冰', options: []
            }];
    }
    if (depth === 2)
        c.rounds = c.rounds.slice(0, 1);
    if (depth === 3)
        c.rounds = c.rounds.slice(0, 2);
    if (depth >= 4) {
        c.rounds[2].stage = depth === 4 ? '价值塑造' : '异议处理';
        c.rounds[2].rule = '应对 ' + themes[c.theme][0] + ' · ' + themes[c.theme][7];
    }
    if (depth === 6)
        c.rounds.at(-1).stage = '促单';
}
if (!db.initialHandoffs) {
    for (const c of db.contacts.filter(c => !c.history && c.mode === '人工')) {
        db.logs.push({
            id: 'start-' + c.id, cid: c.id, time: c.time - 16 * minute, type: '人工接管', note: '顾问承接客户的' + themes[c.theme][0] + '。', rid: c.rounds[1].id
        });
        const r = c.rounds[1];
        r.who = '人工';
        db.logs.push({
            id: 'reply-' + c.id, cid: c.id, time: r.time, type: '人工回复', note: r.a, rid: r.id
        });
    }
    db.logs.sort((a, b) => b.time - a.time);
    db.initialHandoffs = true;
}
// 不从无关词汇推断人口属性；每项抽取规则提供可独立验证的示例输入及输出。
if (!db.extractionBaseline) {
    const examples = [
        [['三十岁|30岁', '30 岁左右'], ['在上海|住上海', '上海'], ['静安寺附近', '静安寺'], ['做门店运营', '门店运营'], ['坐地铁', '地铁'], ['经常加班', '下班较晚'], ['步行十分钟', '步行约十分钟'], ['周六下午', '周六下午']],
        [['水润修护', '水润修护'], ['预算五百|预算500', '约 500 元'], ['容易干燥', '干燥'], ['这周决定', '本周'], ['想放松', '放松'], ['每月一次', '每月一次'], ['想约周末', '周末'], ['跟朋友一起来', '两人同行']],
        [['刚才就看到了', '及时'], ['长话短说', '偏简短'], ['还有几个问题', '多次提问'], ['晚上方便聊', '晚间'], ['发张图看看', '图文'], ['微信上联系', '企微活跃'], ['比较几家', '正在比较'], ['谢谢提醒', '接受提醒']],
        [['太贵|有点贵', '高'], ['我想对比|比较一下', '比较型'], ['我相信|比较放心', '较高'], ['希望能改善', '希望改善'], ['先体验再决定', '谨慎'], ['认准你们品牌', '品牌偏好明确'], ['想先体验', '先体验'], ['我自己决定', '自主决策']]
    ];
    db.extract.forEach(x => {
        if (x.version === 1) {
            const [words, value] = examples[x.group][tagCatalog[x.group].indexOf(x.name)];
            Object.assign(x, {
                words, value
            });
        }
    });
    db.extractionBaseline = true;
}
// 课程案例与本行业话术关联，复盘时保留实际命中的话术名称。
if (!db.scripts.some(script => script.id === 'course-value')) {
    const course = db.contacts.find(customer => customer.id === 'EDU015');
    const scenarios = [
        {id: 'course-value', name: '课程价值重构', theme: 0, stage: '异议处理', turn: 7},
        {id: 'course-book', name: '试听预约确认', theme: 4, stage: '促单', turn: 14}
    ];
    for (const item of scenarios) {
        db.scripts.push({id: item.id, name: item.name, theme: item.theme, stage: item.stage,
            seg: 0, body: course.rounds[item.turn].a, used: 18, success: 12, positive: 78, live: true, project: course.project});
        course.rounds.filter(turn => turn.stage === item.stage).forEach(turn => { turn.script = item.id; });
    }
}
