// 报表以固定的历史入组样本为分母，每层按客户去重。实时待办使用当前队列。
const outcome = c => c.depth === 6 ? '已成交' : '已流失';
function memberList(ids, title) {
    const list = ids.map(contact).filter(Boolean);
    layer(title, table(['客户', '项目', '当前阶段', '结果', '查看'], list.map(c => [profileLink(c), esc(c.project), esc(c.stage), badge(outcome(c), c.depth === 6 ? 'green' : 'gray'), convoLink(c)])), {
        wide: true
    });
}
const recentCohort = () => cohort().filter(c => (ui.analysisChannel || '全部渠道') === '全部渠道' || c.channel === ui.analysisChannel);
function funnel() {
    const list = recentCohort(), counts = funnels.map((_, i) => list.filter(c => c.depth > i).length), loss = counts.map((n, i) => i && counts[i - 1] ? 1 - n / counts[i - 1] : 0), peak = loss.indexOf(Math.max(...loss));
    return panel('预约金转化漏斗', '<div class="toolbar">' + selectUI('analysisChannel', ['全部渠道', ...channels], ui.analysisChannel || '全部渠道') + '<small>近 14 天历史入组样本 · ' + list.length + ' 位客户</small></div><div class="pad">' + funnels.map((f, i) => '<div class="funnelrow"><b>' + f + '</b><div><div class="funnelbar" style="width:' + Math.max(1, 100 * counts[i] / (counts[0] || 1)) + '%;background:hsl(' + (217 + i * 2) + ' 65% ' + (44 + i * 4) + '%)"></div></div><b>' + counts[i] + '</b></div>').join('') + '</div>' + table(['漏斗环节', '客户数', '本步转化', '流失率', '平均停留', '样本'], funnels.map((f, i) => {
        const members = list.filter(c => c.depth > i), dur = members.map(c => c.durations[i]).filter(Number.isFinite);
        return [esc(f) + (peak === i ? ' ' + badge('流失最高', 'red') : ''), counts[i], i ? pct(counts[i], counts[i - 1]) : '—', i ? pct(counts[i - 1] - counts[i], counts[i - 1]) : '—', dur.length ? (dur.reduce((a, b) => a + b, 0) / dur.length).toFixed(1) + ' 小时' : '—', btn('查看客户', 'funnelMembers', i, 'link')];
    })));
}
inputs.analysisChannel = v => {
    ui.analysisChannel = v;
    render();
};
actions.funnelMembers = i => memberList(recentCohort().filter(c => c.depth > Number(i)).map(c => c.id), funnels[i] + ' · 客户样本');
function blockAnalysis() {
    const stats = db.blocks.map((b, t) => ({
        ...blockStats(t), b, t
    })), avg = stats.reduce((n, x) => n + x.count, 0) / stats.length, rate = stats.reduce((n, x) => n + x.success, 0) / (stats.reduce((n, x) => n + x.count, 0) || 1), zones = [[], [], [], []];
    stats.forEach(x => {
        const high = x.count >= avg, good = x.count && x.success / x.count >= rate;
        zones[high ? (good ? 1 : 0) : (good ? 3 : 2)].push(x);
    });
    return panel('卡点频次 × 化解成功率', '<div class="pad"><p class="chartnote">横轴为化解率，纵轴为命中频次。以均值 ' + avg.toFixed(1) + ' 次和整体化解率 ' + pct(rate, 1) + ' 划分。</p><div class="quadrant">' + zones.map((z, i) => '<section><h3>' + ['高频 · 低化解', '高频 · 高化解', '低频 · 低化解', '低频 · 高化解'][i] + '</h3><small>' + ['优先优化', 'AI 擅长', '观察需求', '保持策略'][i] + '</small>' + z.map(x => '<div class="audit">' + esc(x.b.name) + ' · ' + x.count + ' 次 / ' + pct(x.success, x.count) + '</div>').join('') + '</section>').join('') + '</div></div>', anchor('管理卡点', 'sticking-point.html', 'btn', 'sliders'));
}
function ranking() {
    const list = [...db.scripts].sort((a, b) => b.success / (b.used || 1) - a.success / (a.used || 1));
    return panel('话术效果排行', '<div class="pad"><small>按推进成功率排序。使用超过 50 次且推进成功率低于 45% 的话术标记为低效。</small></div>' + table(['排名', '话术名称', '适用阶段', '使用次数', '推进成功率', '正向情绪率', '操作'], list.map((s, i) => [i + 1, esc(s.name) + ' ' + (s.used > 50 && s.success / s.used < .45 ? badge('低效', 'red') : ''), esc(s.stage), s.used, pct(s.success, s.used), s.used ? s.positive.toFixed(1) + '%' : '—', anchor('优化话术', scriptURL(s), 'btn link')])));
}
function humanCompare() {
    const seg = ui.compSeg || segments[0], stage = ui.compStage || stageNames[3], list = cohort().filter(c => segments[c.seg] === seg && c.entryStage === stage);
    return panel('同类客户接待结果', '<div class="toolbar"><b>画像</b>' + selectUI('compSeg', segments, seg) + '<b>入组阶段</b>' + selectUI('compStage', stageNames, stage) + '</div><div class="grid2 pad">' + ['AI', '人工'].map(mode => {
        const cs = list.filter(c => c.mode === mode), paid = cs.filter(c => c.depth === 6).length;
        return '<div class="softbox"><h3>' + mode + ' 接待</h3><div class="metricnumber">' + pct(paid, cs.length) + '</div><p>预约金转化率</p>' + info('同类样本', cs.length + ' 人') + info('已支付', paid + ' 人') + btn('查看样本', 'compareSamples', mode, 'link') + '</div>';
    }).join('') + '</div><p class="pad muted">相同画像与入组阶段下的描述性对比；样本数随筛选变化。</p>');
}
for (const key of ['compSeg', 'compStage'])
    inputs[key] = v => {
        ui[key] = v;
        render();
    };
actions.compareSamples = mode => memberList(cohort().filter(c => segments[c.seg] === (ui.compSeg || segments[0]) && c.entryStage === (ui.compStage || stageNames[3]) && c.mode === mode).map(c => c.id), mode + ' · 同类样本');
function addSample(c, r, source, suggest = '待判断', reason = '') {
    const x = db.labels.find(x => x.cid === c.id && x.rid === r.id);
    if (x) {
        if (x.state === '待标注' && suggest !== '待判断') {
            x.suggest = suggest;
            x.note = reason;
        }
        return x;
    }
    const l = {
        id: uid('q'), cid: c.id, rid: r.id, source, suggest, note: reason, state: '待标注', time: nowTime()
    };
    db.labels.unshift(l);
    return l;
}
function dailySamples() {
    const stamp = new Date().toLocaleDateString('sv-SE');
    if (db.sampleDay === stamp)
        return;
    const offset = Math.floor(nowTime() / day);
    for (const [source, list] of [['高意向抽样', active().filter(c => c.high)], ['流失抽样', cohort().filter(c => c.depth < 6 && c.depth >= 2)], ['卡点抽样', active().filter(c => c.fail >= 2)]]) {
        if (list.length) {
            const c = list[offset % list.length];
            addSample(c, last(c), source);
        }
    }
    db.sampleDay = stamp;
}
function nominate(c, r, kind) {
    layer('提交会话标记', info('客户与轮次', c.name + ' · 第 ' + (c.rounds.indexOf(r) + 1) + ' 轮') + '<blockquote>' + esc(r.a || r.q) + '</blockquote>' + field('初步判定', 'suggest', kind, 'select', ['好案例', '坏案例']) + field('标记理由', 'note', '', 'textarea'), {
        submit: '进入标注池', save: v => {
            const x = addSample(c, r, '人工推荐', v.suggest, v.note);
            changed(x.state === '待标注' ? '已进入质量抽检标注池' : '该轮已有质检结论');
        }
    });
}
actions.nominate = id => {
    const c = contact(id);
    nominate(c, traceRound(c), '好案例');
};
function quality() {
    const k = ui.quality || '待标注', list = db.labels.filter(l => k === '已标注' ? l.state !== '待标注' : l.state === '待标注');
    return panel('对话质检池', '<div class="toolbar">' + ['待标注', '已标注', '优化任务'].map(s => pill(s, 'qualityTab', s, k === s)).join('') + '<small>最近抽样 ' + esc(db.sampleDay) + '</small></div>' + (k === '优化任务' ? table(['问题来源', '原因', '状态', '操作'], db.fixes.map(f => [convoLink(contact(f.cid)), esc(f.reason), badge(f.done ? '已完成' : '待优化', f.done ? 'green' : 'amber'), anchor('编辑话术', 'playbook-edit.html?id=' + encodeURIComponent(f.script || 's0'), 'btn link') + ' ' + (f.done ? '' : btn('完成优化', 'fixDone', f.id, 'link'))])) : table(['客户', '样本来源', '案例判定', '原因', '操作'], list.map(l => [profileLink(contact(l.cid)), esc(l.source), badge(l.state === '待标注' ? l.suggest : l.state, l.state === '坏案例' ? 'red' : 'blue'), esc(l.reason || l.note || '等待质检意见'), anchor('原始轮次', detailHref(l.cid, l.rid), 'btn link') + ' ' + (k === '待标注' ? btn('标注', 'reviewSample', l.id, 'link') : l.state === '好案例' ? anchor('查看示例库', 'knowledge-base.html?type=examples', 'btn link') : btn('优化任务', 'qualityTab', '优化任务', 'link'))]))));
}
actions.qualityTab = k => {
    ui.quality = k;
    render();
};
actions.fixDone = id => {
    db.fixes.find(f => f.id === id).done = true;
    changed('优化任务已完成');
};
actions.reviewSample = id => {
    const l = db.labels.find(l => l.id === id), c = contact(l.cid), r = c.rounds.find(r => r.id === l.rid);
    layer(c.name + ' · 质量标注', info('来源', l.source) + info('客户原话', r.q || r.evidence) + info('实际回复', r.a || '尚未发送') + field('质检结论', 'kind', l.suggest === '坏案例' ? '坏案例' : '好案例', 'select', ['好案例', '坏案例']) + field('判定依据', 'reason', l.note, 'textarea') + field('可复用或修正后的表达', 'example', r.a || recommended(c), 'textarea'), {
        submit: '完成标注', save: v => {
            if (l.state !== '待标注')
                return;
            Object.assign(l, {
                state: v.kind, reason: v.reason
            });
            if (v.kind === '好案例')
                db.knowledge.unshift({
                    id: uid('case'), name: c.name + ' · ' + r.intent, cat: themes[c.theme][0], type: '话术示例', body: v.example, live: true, cid: c.id, rid: r.id
                });
            else
                db.fixes.unshift({
                    id: uid('fix'), cid: c.id, rid: r.id, reason: v.reason, example: v.example, script: r.script, done: false
                });
            ui.quality = '已标注';
            changed(v.kind === '好案例' ? '好案例已进入话术示例库' : '已创建关联优化任务');
        }
    });
};
function report(c) {
    const pivot = c.rounds.find(r => r.stage === '异议处理') || last(c), peers = cohort().filter(x => x.seg === c.seg), s = db.scripts.find(s => s.id === pivot.script);
    return info('复盘结果', outcome(c) + ' · 最远到达「' + funnels[c.depth - 1] + '」') + info('关联画像', segments[c.seg] + ' · ' + c.project) + info('关键话术', s?.name || pivot.rule) + '<blockquote>' + esc(pivot.evidence) + '</blockquote>' + info('转折节点', c.depth === 6 ? '客户明确同意预约，随后出现预约金支付记录。' : '最后记录到「' + funnels[c.depth - 1] + '」，观察窗口内未记录预约金支付。') + info('同画像成交', peers.filter(x => x.depth === 6).length + ' / ' + peers.length + ' 位历史客户支付预约金') + info('关键回复', pivot.a || '本轮未发送回复') + info('复盘线索', c.depth === 6 ? '确认顾虑后复核意愿和档期。' : '复核本轮顾虑与应对方式，具体流失原因待确认。') + anchor('查看证据轮次', detailHref(c.id, pivot.id), 'btn link', 'arrow');
}
function attribution() {
    const filter = ui.outcome || '全部结果', list = cohort().filter(c => filter === '全部结果' || outcome(c) === filter), selected = list.find(c => c.id === (ui.reportId || params.get('cid'))) || list[0];
    return panel('客户复盘报告', '<div class="toolbar">' + selectUI('outcome', ['全部结果', '已成交', '已流失'], filter) + '<small>' + list.length + ' 份报告</small></div><div class="grid2 pad"><div class="reportList">' + list.map(c => '<button class="reportitem ' + (c === selected ? 'active' : '') + '" data-action="pickReport" data-arg="' + c.id + '">' + av(c) + '<b>' + esc(c.name) + '</b>' + badge(outcome(c), c.depth === 6 ? 'green' : 'gray') + '</button>').join('') + '</div><section><div class="paneltitle"><h2>' + esc(selected.name) + '</h2>' + profileLink(selected) + '</div>' + report(selected) + '</section></div>');
}
inputs.outcome = v => {
    ui.outcome = v;
    render();
};
actions.pickReport = id => {
    ui.reportId = id;
    render();
};
views.analytics = () => [funnel, blockAnalysis, ranking, humanCompare, quality, attribution][ui.tab]();
