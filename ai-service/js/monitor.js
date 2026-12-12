const traceRound = c => c.rounds.find(r => r.id === ui.r) || last(c);
function priority(c) {
    return c.fail >= 2 ? 4 : c.negative ? 3 : c.high ? 2 : signals(c).includes('超时未回') ? 1 : 0;
}
function queueData() {
    return active().filter(c => (ui.signal === '全部' || (ui.signal === '异常' ? signals(c).some(x => x !== '高意向') : signals(c).includes(ui.signal))) && [c.name, c.id, c.project].some(x => x.includes(ui.mq)) && (ui.stage === '全部阶段' || ui.stage === c.stage) && (ui.mode === '全部模式' || ui.mode === c.mode) && (ui.channel === '全部渠道' || ui.channel === c.channel)).sort((a, b) => priority(b) - priority(a) || b.time - a.time);
}
function metrics() {
    const all = active(), cfg = [['活跃会话', all, 'monitor', 'indigo', '当前会话总数'], ['AI 接待中', all.filter(c => c.mode === 'AI'), 'bot', 'blue', 'AI 持有发言权'], ['需关注会话', all.filter(c => signals(c).some(x => x !== '高意向')), 'alert', 'amber', '异常信号去重'], ['高意向客户', all.filter(c => c.high), 'target', 'teal', '已识别意向信号']];
    return '<div class="metrics">' + cfg.map(([name, list, icon, color, desc]) => {
        const vals = Array.from({
            length: 12
        }, (_, i) => list.filter(c => c.rounds.some(r => r.time <= db.now - (11 - i) * 4 * 3600000 && r.time > db.now - (17 - i) * 4 * 3600000)).length);
        return '<article class="metric ' + color + '"><div class="metriclabel"><span class="tileicon">' + ic(icon, 17) + '</span>' + name + '</div><div class="metricnumber">' + list.length + '<small>' + (name === '高意向客户' ? '位' : '通') + '</small></div><div class="metricdesc">' + desc + '</div>' + plot(vals, color, 94, 32) + '</article>';
    }).join('') + '</div>';
}
function queueItem(c, sel) {
    const s = signals(c);
    return '<button class="qitem ' + (sel ? 'chosen' : '') + '" data-action="pickchat" data-arg="' + c.id + '"><div class="qtop">' + av(c) + '<div class="qname"><b>' + esc(c.name) + '</b><small>' + esc(c.stage) + ' <span>·</span> 意向 ' + c.score + '</small></div><time>' + ago(c.time) + '</time></div><p>' + esc(last(c).q || last(c).a) + '</p><div class="qflags">' + (s.length ? s.map(dot).join('') : dot('正常跟进')) + '<span>' + esc(c.follow ? '已跟进' : '待跟进') + '</span></div></button>';
}
function chatBody(c, full = false) {
    return '<div class="chatlog">' + (full ? c.rounds : c.rounds.slice(-2)).map(r => '<div class="round"><div class="msg"><div class="msgmeta">' + esc(c.name) + ' <time>' + hm(r.time) + '</time></div>' + (r.q ? '<p>' + esc(r.q) + '</p>' : '') + '</div>' + (r.a ? '<div class="msg outgoing"><div class="msgmeta">' + (r.who === 'AI' ? ic('bot', 13) + ' AI 客服' : '人工顾问') + ' <time>' + hm(r.sent || r.time + 1000) + '</time></div><p>' + esc(r.a) + '</p></div>' : '') + (full ? btn('查看本轮决策', 'showround', c.id + '|' + r.id, 'link', 'flow') : '') + '</div>').join('') + '</div>';
}
function traceBody(c, r) {
    return '<div class="traceintro">' + badge('第 ' + (c.rounds.indexOf(r) + 1) + ' 轮', 'indigo') + ' ' + esc(fmt(r.time)) + '</div><blockquote>' + esc(r.evidence || '人工发起消息') + '</blockquote>' + info('意图识别', r.intent) + info('情绪识别', r.mood) + info('阶段快照', r.stage) + info('已填槽位', r.filled.join('、')) + info('待补槽位', r.missing.join('、')) + info('命中规则', r.rule + ' · ' + r.version) + info('画像更新', r.change) + '<details class="candidates"><summary>候选回复（' + r.options.length + '）</summary>' + r.options.map((s, i) => '<div class="sample"><small>候选 ' + String.fromCharCode(65 + i) + ' · ' + (r.a === s ? '已采用' : '未发送') + '</small><p>' + esc(s) + '</p></div>').join('') + '</details>' + (r.a ? info('实际发送', r.a) : badge('等待处理', 'amber'));
}
function snapshot(c) {
    const r = traceRound(c);
    return '<aside class="snapshot"><h3>' + ic('flow', 16) + ' 决策快照</h3><small class="muted">第 ' + (c.rounds.indexOf(r) + 1) + ' 轮对话</small><dl><dt>销售阶段</dt><dd>' + badge(r.stage, 'indigo') + '</dd><dt>意向评分</dt><dd class="score">' + c.score + '<small> / 100</small></dd><div class="meter"><i style="width:' + c.score + '%"></i></div><dt>本轮意图</dt><dd>' + esc(r.intent) + '</dd><dt>情绪信号</dt><dd>' + esc(r.mood) + '</dd><dt>当前卡点</dt><dd>' + esc(themes[c.theme][0]) + '</dd></dl><div class="strategynote"><strong>' + ic('spark', 14) + ' 命中策略</strong><p>' + esc(r.rule) + '</p></div>' + btn('查看决策记录', 'showround', c.id + '|' + r.id, 'link', 'log') + '</aside>';
}
function selectedCard(c) {
    return '<section class="panel detail"><div class="detailhead"><div class="person">' + av(c, 'lg') + '<div><h2>' + esc(c.name) + ' ' + badge(c.mode === 'AI' ? 'AI 接待' : '人工接管', c.mode === 'AI' ? 'indigo' : 'teal') + '</h2><small>' + esc(c.channel) + '<em>·</em>' + esc(c.project) + '</small></div></div>' + anchor('客户画像', hrefFor('customers', 3, c.id), 'btn light', 'user') + '</div><div class="detailsplit"><div class="conversation"><div class="subhead"><h3>' + ic('monitor', 16) + ' 对话记录</h3>' + anchor('完整记录', detailHref(c.id), 'btn link') + '</div>' + chatBody(c) + '<div class="convfoot">' + btn(c.mode === 'AI' ? '接管会话' : '进入接管台', c.mode === 'AI' ? 'takeover' : 'copilot', c.id, '', 'headset') + btn(c.mode === 'AI' ? '审核下一条回复' : '人工回复', 'reply', c.id, 'soft', 'edit') + '</div></div>' + snapshot(c) + '</div><div class="detailfoot">' + ic('activity', 14) + ' 最近互动 ' + esc(ago(c.time)) + '<span>' + anchor('更多干预', hrefFor('monitor', 2, c.id), 'btn link') + '</span></div></section>';
}
views.monitor = () => {
    const queue = queueData(), pinned = current()?.history && params.get('cid') === ui.cid, c = pinned ? current() : queue.find(x => x.id === ui.cid) || queue[0];
    if (c)
        ui.cid = c.id;
    return metrics() + '<div class="sectionheading"><h2><i></i>实时会话</h2><span class="live"><i></i> 监控中</span></div><div class="cockpit"><section class="panel queue"><div class="panelhead"><h2>会话队列 <small>' + queue.length + '</small></h2><span class="muted">' + ic('filter', 13) + ' 优先级排序</span></div><div class="qfilters">' + searchUI('mq', ui.mq, '搜索客户或会话编号') + '<div class="pills">' + ['全部', '异常', '高意向'].map(x => pill(x, 'qsignal', x, ui.signal === x)).join('') + '</div></div><div class="qlist">' + (queue.map(x => queueItem(x, x === c)).join('') || empty('没有匹配的会话')) + '</div></section>' + (c ? selectedCard(c) : '<section class="panel">' + empty('调整筛选条件查看会话') + '</section>') + '</div>';
};
inputs.mq = v => {
    ui.mq = v;
    render();
};
actions.pickchat = id => {
    ui.cid = id;
    ui.r = null;
    render();
};
actions.qsignal = v => {
    ui.signal = v;
    render();
};
actions.filters = () => layer('筛选会话', field('关注信号', 'signal', ui.signal, 'select', ['全部', '异常', ...Object.keys(signalColors)]) + field('销售阶段', 'stage', ui.stage, 'select', ['全部阶段', ...db.stages.map(s => s.name)]) + field('来源渠道', 'channel', ui.channel, 'select', ['全部渠道', ...channels]) + field('接待模式', 'mode', ui.mode, 'select', ['全部模式', 'AI', '人工']) + btn('重置筛选', 'clearfilters'), {
    save: v => {
        Object.assign(ui, v);
        closeLayer();
        render();
    }, submit: '应用筛选'
});
actions.clearfilters = () => {
    Object.assign(ui, {
        signal: '全部', stage: '全部阶段', channel: '全部渠道', mode: '全部模式', mq: ''
    });
    closeLayer();
    render();
};
function roundSelect(c) {
    return '<label class="field"><span>选择轮次</span>' + selectUI('round', c.rounds.map((r, i) => '第 ' + (i + 1) + ' 轮'), '第 ' + (c.rounds.indexOf(traceRound(c)) + 1) + ' 轮') + '</label>';
}
function auditList(c) {
    return c.notes.length ? c.notes.slice().reverse().map(n => '<div class="audit"><time>' + fmt(n.time) + '</time>' + esc(n.text) + '</div>').join('') : empty('暂无人工操作记录');
}
actions.jump = id => {
    const c = contact(id);
    layer('调整销售阶段', field('目标阶段', 'stage', c.stage, 'select', db.stages.map(s => s.name)) + field('调整依据', 'reason', '', 'textarea'), {
        save: v => {
            audit(c, '阶段调整：' + c.stage + ' → ' + v.stage + '。' + v.reason);
            c.stage = v.stage;
            changed('销售阶段已更新');
        }
    });
};
function claim(c) {
    if (c.mode === '人工')
        return;
    c.mode = '人工';
    c.owner = '林悦';
    db.tasks.filter(t => t.cid === c.id && !t.done && t.type !== '待跟进').forEach(t => t.done = true);
    db.logs.unshift({
        id: uid('log'), cid: c.id, time: nowTime(), type: '人工接管', note: '顾问接管会话，AI 自动回复暂停。', rid: last(c).id
    });
    audit(c, '林悦接管会话');
}
actions.takeover = id => {
    const c = contact(id);
    claim(c);
    ui.teamId = id;
    changed('已接管会话');
    nav('team', 1, id);
};
actions.copilot = id => {
    ui.teamId = id;
    nav('team', 1, id);
};
actions.handback = id => {
    const c = contact(id);
    layer('交回 AI', field('交接摘要', 'note', '', 'textarea'), {
        submit: '确认交回', save: v => {
            if (c.mode !== '人工')
                return;
            c.mode = 'AI';
            db.logs.unshift({
                id: uid('log'), cid: id, time: nowTime(), type: '交回 AI', note: v.note, rid: last(c).id
            });
            audit(c, '交回 AI：' + v.note);
            changed('已记录交接摘要并交回 AI');
        }
    });
};
function recommended(c) {
    const turn = last(c);
    if (!turn.a && turn.experiment)
        return turn.options[0];
    if (c.id === 'EDU015') {
        const courseScript = db.scripts.find(script => script.project === c.project && script.stage === c.stage && script.live);
        return courseScript?.body || '我来帮您核对课程与试听安排。';
    }
    const s = db.scripts.find(s => s.live && (!s.project || s.project===c.project) && s.theme === c.theme && s.seg === c.seg && s.stage === c.stage) || db.scripts.find(s => s.live && (!s.project || s.project===c.project) && s.theme === c.theme && s.stage === c.stage) || db.scripts.find(s => s.live && (!s.project || s.project===c.project) && s.theme === c.theme);
    return s?.body || '我来帮您确认具体情况，您目前最关心哪一点？';
}
function postReply(c, body, tid) {
    const violation = outgoingRisk(body);
    if (violation) {
        toast(violation);
        return false;
    }
    const mode = c.mode === 'AI' ? '人工审发' : '人工';
    if (c.mode === 'AI' && db.tasks.some(t => !t.done && t.cid === c.id && t.type === '待接管' && db.risks.some(r => r.live && r.action === '转人工' && r.name === t.reason))) {
        toast('该会话触发人工介入规则，请先接管');
        return false;
    }
    let r = last(c);
    if (r.a) {
        r = {
            ...r, id: uid('turn'), q: '', a: '', time: nowTime(), options: [recommended(c)], evidence: '顾问根据上轮信息主动跟进', intent: '主动跟进', change: '本轮无新增标签'
        };
        c.rounds.push(r);
    }
    r.a = body;
    r.who = mode;
    r.sent = nowTime();
    c.time = r.sent;
    c.follow = true;
    c.wait = true;
    if (r.experiment && !r.experiment.sent) {
        const exp = db.experiments.find(e => e.id === r.experiment.id);
        if (exp && r.options[0] === body) {
            exp.variants[r.experiment.index].n++;
            r.experiment.sent = true;
        }
    }
    if (tid) {
        const task = db.tasks.find(t => t.id === tid);
        if (task)
            task.done = true;
    }
    audit(c, mode + '发送回复');
    if (mode === '人工')
        db.logs.unshift({
            id: uid('log'), cid: c.id, time: c.time, type: '人工回复', note: body, rid: r.id
        });
    return true;
}
actions.reply = (value) => {
    const [id, tid] = value.split('|'), c = contact(id);
    layer(c.name + ' · ' + (c.mode === 'AI' ? '审核回复' : '人工回复'), '<blockquote>' + esc(last(c).q || last(c).evidence) + '</blockquote>' + field('回复内容', 'body', recommended(c), 'textarea'), {
        submit: '确认发送', save: v => {
            if (postReply(c, v.body, tid))
                changed('回复已写入会话');
        }
    });
};
// 独立详情页的选择仅改变回放轮次，绝不改写历史快照。
const renderDashboard = views.monitor;
const detailHref = (id, r = '') => hrefFor('monitor', 1, id) + (r ? '&round=' + encodeURIComponent(r) : '');
function customerDetails(c) {
    return info('画像标签', Object.values(c.tags).join(' · ')) + info('已填充槽位', traceRound(c).filled.join('、')) + '<div class="missing">' + info('待填充槽位', traceRound(c).missing.join('、')) + '</div>' + anchor('打开客户画像', hrefFor('customers', 3, c.id), 'btn link', 'user');
}
function timeline(c) {
    const steps = [];
    c.rounds.forEach(r => {
        if (steps.at(-1)?.stage !== r.stage)
            steps.push({
                stage: r.stage, rs: []
            });
        steps.at(-1).rs.push(r);
    });
    return '<div class="timeline">' + steps.map((s, i) => '<div><b>' + esc(s.stage) + '</b><p>' + s.rs.length + ' 轮 · ' + Math.max(0, Math.round(((steps[i + 1]?.rs[0].time ?? (s.rs.at(-1).sent || s.rs.at(-1).time)) - s.rs[0].time) / minute)) + ' 分钟</p><small>' + hm(s.rs[0].time) + ' 起</small></div>').join('') + '</div>';
}
function coreDetail() {
    const c = current(), r = traceRound(c), tab = ui.inspect || '本轮决策';
    return '<div class="deep"><section class="panel deepqueue"><div class="panelhead"><h2>会话队列</h2></div>' + [...active()].sort((a, b) => priority(b) - priority(a) || b.time - a.time).map(x => '<a class="deepitem ' + (x === c ? 'here' : '') + '" href="' + detailHref(x.id) + '"><div class="person">' + av(x) + '<div><b>' + esc(x.name) + '</b><small>' + esc(x.stage) + ' · ' + x.score + ' 分</small></div></div><div class="qflags">' + signals(x).map(dot).join('') + '</div></a>').join('') + '</section><section class="panel"><div class="detailhead"><div class="person">' + av(c, 'lg') + '<div><h2>' + esc(c.name) + ' ' + badge(c.score + ' 分', 'teal') + '</h2><small>' + esc(c.channel) + ' · 加微 ' + Math.floor((nowTime() - c.add) / day) + ' 天</small></div></div></div><div class="deepchat">' + c.rounds.map((rr, i) => '<div id="turn-' + i + '" class="round ' + (rr === r ? 'roundpicked' : '') + '"><div class="msg"><p>' + esc(rr.q || '顾问主动触达') + '</p><time>' + hm(rr.time) + '</time></div>' + (rr.a ? '<div class="msg outgoing"><p>' + esc(rr.a) + '</p><div class="msgmeta">' + esc(rr.who) + ' · ' + hm(rr.sent || rr.time) + ' ' + btn('查看本轮决策', 'inspectTurn', rr.id, 'link') + '</div></div>' : '') + '</div>').join('') + '</div><div class="composer"><div class="actions">' + (c.history ? badge('历史会话','gray') : c.mode === 'AI' ? btn('接管对话', 'claimHere', c.id, 'primary', 'headset') : btn('交回 AI', 'handback', c.id)) + btn('好案例', 'quicklabel', '好案例') + btn('坏案例', 'quicklabel', '坏案例') + '</div><textarea id="directMsg" ' + (c.history ? 'readonly placeholder="历史会话已归档"' : c.mode === 'AI' ? 'readonly placeholder="AI 托管中，点击接管后可输入"' : 'placeholder="输入人工回复"') + '></textarea><div class="buttonrow">' + (!c.history && c.mode === '人工' ? btn('发送', 'directSend', c.id, 'primary', 'send') : '') + (c.history ? anchor('归因报告','attribution.html?cid='+c.id,'btn link') : anchor('更多干预', hrefFor('monitor', 2, c.id), 'btn link')) + ' ' + anchor('客户画像', hrefFor('customers', 3, c.id), 'btn link') + '</div></div></section><section class="panel inspector"><div class="panelhead"><h2>' + ic('flow') + ' AI 决策回放</h2></div><div class="pad"><div class="pills">' + ['本轮决策', '画像摘要', '状态快照'].map(s => pill(s, 'inspectTab', s, s === tab)).join('') + '</div>' + roundSelect(c) + (tab === '本轮决策' ? info('识别置信度', (r.confidence || 92) + '%') + info('命中卡点', c.id === 'EDU015' && r.stage === '异议处理' ? '#17 价格异议' : r.stage === '异议处理' ? themes[c.theme][0] : '本轮未触发') + traceBody(c, r) + (r.script ? anchor('编辑关联话术', 'playbook-edit.html?id=' + encodeURIComponent(r.script), 'btn link') : anchor('查看话术矩阵', 'playbook-matrix.html', 'btn link')) : tab === '画像摘要' ? customerDetails(c) : timeline(c)) + '</div></section></div>';
}
function intervention() {
    const c = current();
    return panel('会话干预', '<div class="pad"><div class="person">' + av(c, 'lg') + '<div><h2>' + esc(c.name) + '</h2><small>' + esc(c.stage) + ' · ' + esc(c.mode) + ' 接待</small></div></div><blockquote>' + esc(last(c).q || last(c).a) + '</blockquote><div class="actions">' + btn('编辑下一条回复', 'reply', c.id, 'primary', 'edit') + btn(c.mode === 'AI' ? '接管会话' : '交回 AI', c.mode === 'AI' ? 'takeover' : 'handback', c.id) + btn('调整销售阶段', 'jump', c.id) + btn('补充画像标签', 'tagEditor', c.id) + btn('标记本轮', 'nominate', c.id) + btn('演示客户来信', 'inbound', c.id, '', 'monitor') + '</div><h3 class="spaced">操作记录</h3>' + auditList(c) + '</div>', anchor('返回会话', detailHref(c.id), 'btn link', 'back'));
}
views.monitor = () => {
    if (ui.tab === 1) {
        if (!contact(params.get('cid')))
            ui.cid = 'EDU015';
        return coreDetail();
    }
    return ui.tab === 2 ? intervention() : renderDashboard();
};
actions.detail = id => location.href = detailHref(id);
actions.showround = v => {
    const [id, r] = v.split('|');
    location.href = detailHref(id, r);
};
actions.intervene = id => nav('monitor', 2, id);
actions.profile = id => nav('customers', 3, id);
actions.inspectTurn = id => {
    ui.r = id;
    ui.inspect = '本轮决策';
    refreshDetail();
};
actions.inspectTab = v => {
    ui.inspect = v;
    refreshDetail();
};
function refreshDetail() {
    const before = document.querySelector('.deepchat')?.scrollTop;
    render();
    if (before != null)
        document.querySelector('.deepchat').scrollTop = before;
}
inputs.round = v => {
    ui.r = current().rounds[+v.match(/\d+/)[0] - 1].id;
    refreshDetail();
    document.querySelector('.roundpicked')?.scrollIntoView({
        block: 'nearest'
    });
};
actions.claimHere = id => {
    claim(contact(id));
    changed('已切换为人工接待');
};
actions.quicklabel = kind => nominate(current(), traceRound(current()), kind);
actions.directSend = id => {
    const body = document.querySelector('#directMsg').value.trim();
    if (!body)
        return toast('请填写回复内容');
    if (contact(id).mode === '人工' && postReply(contact(id), body))
        changed('人工回复已发送');
};
