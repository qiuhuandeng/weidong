function taskCards() {
    const focus = params.get('cid');
    if (!ui.todoPicked && focus) {
        const t = db.tasks.find(t => !t.done && t.cid === focus);
        if (t)
            ui.todo = t.type;
        ui.todoPicked = true;
    }
    const list = db.tasks.filter(t => t.type === ui.todo && !t.done).sort((a, b) => Number(b.cid === focus) - Number(a.cid === focus));
    return panel('我的待办', '<div class="toolbar">' + ['待确认', '待接管', '待跟进'].map(type => pill(type + ' ' + db.tasks.filter(t => !t.done && t.type === type).length, 'todoType', type, ui.todo === type)).join('') + '</div><div class="cardgrid pad">' + (list.map(t => {
        const c = contact(t.cid);
        return '<article class="card taskcard"><div class="person">' + av(c) + '<div><h3>' + profileLink(c) + '</h3><small>' + esc(c.channel) + ' · ' + esc(c.project) + '</small></div>' + badge(c.score + ' 分', 'green') + '</div>' + info('画像摘要', segments[c.seg] + ' · ' + c.stage) + info('最近对话', last(c).q || last(c).evidence) + info('处理建议', t.reason) + '<div class="strategynote"><strong>' + ic('spark', 14) + ' 推荐话术</strong><p>' + esc(recommended(c)) + '</p></div><div class="actions">' + (t.type === '待接管' ? btn('接管会话', 'takeover', c.id, 'primary', 'headset') : btn(t.type === '待确认' ? '确认发送' : '发送跟进', 'taskSend', t.id, 'primary', 'send') + btn('修改', 'reply', c.id + '|' + t.id)) + convoLink(c) + '</div></article>';
    }).join('') || empty('本组待办已处理完毕')) + '</div>');
}
actions.todoType = v => {
    ui.todoPicked = true;
    ui.todo = v;
    render();
};
actions.taskSend = id => {
    const t = db.tasks.find(t => t.id === id);
    if (!t || t.done)
        return;
    const c = contact(t.cid);
    if (postReply(c, recommended(c), t.id))
        changed('待办已完成，回复已写回会话');
};
function copilotFacts(q) {
    const list = db.knowledge.filter(k => k.type === '事实知识' && k.live && [k.name, k.body, k.cat].some(s => s.includes(q)));
    return list.length ? list.map(k => '<details class="fact"><summary>' + esc(k.name) + '</summary><p>' + esc(k.body) + '</p>' + btn('引用到草稿', 'useFact', k.id, 'link') + '</details>').join('') : empty('没有匹配的知识条目');
}
function cockpitTeam() {
    const assigned = active().filter(c => c.mode === '人工'), c = assigned.find(c => c.id === ui.teamId) || assigned[0];
    if (!c)
        return panel('接管工作台', empty('当前没有已接管会话') + anchor('前往待接管任务', 'sales-worktable.html', 'btn'));
    ui.teamId = c.id;
    const similar = cohort().find(x => x.seg === c.seg && x.depth === 6), draft = ui.drafts?.[c.id] || '';
    return '<div class="grid2"><section class="panel"><div class="panelhead"><h2>人工接待</h2><select aria-label="已接管客户" data-input="teamPick">' + assigned.map(x => '<option value="' + x.id + '" ' + (x === c ? 'selected' : '') + '>' + esc(x.name) + '</option>').join('') + '</select></div><div class="pad"><div class="person">' + av(c, 'lg') + '<div><h2>' + esc(c.name) + '</h2><small>' + esc(c.project) + ' · ' + esc(c.stage) + '</small></div></div></div>' + chatBody(c) + '<div class="composer"><label class="field"><span>人工回复</span><textarea data-input="teamDraft" id="teamDraft" placeholder="输入回复，或引用副驾驶建议">' + esc(draft) + '</textarea></label><div class="actions">' + btn('发送回复', 'teamSend', c.id, 'primary', 'send') + btn('交回 AI', 'handback', c.id) + convoLink(c) + '</div></div></section><div class="liststack">' + panel('AI 副驾驶', '<div class="pad">' + info('画像速览', segments[c.seg] + ' · ' + c.score + ' 分') + '<div class="strategynote"><strong>' + ic('spark', 15) + ' 话术建议</strong><p id="coachHint">' + esc(coachHint(c, draft)) + '</p></div><blockquote>' + esc(recommended(c)) + '</blockquote>' + btn('使用建议', 'useSuggestion', c.id, 'soft', 'edit') + '</div>', profileLink(c)) + panel('知识速查', '<div class="pad">' + searchUI('copilotSearch', ui.factQ || '', '搜索服务、政策或流程') + '<div id="factResults">' + copilotFacts(ui.factQ || '') + '</div></div>') + panel('相似客户成交路径', '<div class="pad">' + (similar ? info(similar.name, segments[c.seg] + ' · 已付预约金') + anchor('查看成交复盘', 'attribution.html?cid=' + similar.id, 'btn link', 'arrow') : empty()) + '</div>') + '</div></div>';
}
function coachHint(c, draft) {
    return outgoingRisk(draft) || ((c.seg === 0 || /价格|元|费/.test(draft)) ? '客户在意费用，先明确服务包含项，再说明金额。' : db.blocks[c.theme].first);
}
inputs.teamPick = id => {
    ui.teamId = id;
    render();
};
inputs.teamDraft = v => {
    (ui.drafts ||= {})[ui.teamId] = v;
    document.querySelector('#coachHint').textContent = coachHint(contact(ui.teamId), v);
};
inputs.copilotSearch = q => {
    ui.factQ = q;
    document.querySelector('#factResults').innerHTML = copilotFacts(q);
};
function fillDraft(value) {
    const el = document.querySelector('#teamDraft');
    el.value = value;
    inputs.teamDraft(value);
    el.focus();
}
actions.useSuggestion = id => fillDraft(recommended(contact(id)));
actions.useFact = id => fillDraft((document.querySelector('#teamDraft').value + ' ' + db.knowledge.find(k => k.id === id).body).trim());
actions.teamSend = id => {
    const c = contact(id), body = document.querySelector('#teamDraft').value.trim();
    if (!body)
        return toast('请先输入回复');
    if (c.mode === '人工' && postReply(c, body)) {
        if (ui.drafts)
            delete ui.drafts[id];
        changed('已发送，人工回复可在交接记录中回流');
    }
};
function handoffsPage() {
    return panel('交接记录', table(['时间', '客户', '事件', '处理摘要 / 原话', '操作'], db.logs.map(l => {
        const c = contact(l.cid);
        return [fmt(l.time), profileLink(c), badge(l.type, 'blue'), esc(l.note), anchor('来源会话', detailHref(c.id, l.rid), 'btn link') + (l.type === '人工回复' ? ' ' + btn('提交质检', 'logSample', l.id, 'link') : '')];
    })), anchor('查看质检池', 'quality-review.html', 'btn link'));
}
actions.logSample = id => {
    const l = db.logs.find(l => l.id === id), c = contact(l.cid), r = c.rounds.find(r => r.id === l.rid);
    nominate(c, r, '好案例');
};
views.team = () => [taskCards, cockpitTeam, handoffsPage][ui.tab]();
