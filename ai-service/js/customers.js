const profileLink = c => anchor(c.name, hrefFor('customers', 3, c.id), 'btn link');
const convoLink = c => anchor('查看会话', detailHref(c.id), 'btn link');
function customerTable(list) {
    return table(['客户', '来源渠道', '意向分', '销售阶段', '画像类型', '操作'], list.map(c => ['<div class="person">' + av(c) + profileLink(c) + '</div>', esc(c.channel), badge(c.score + ' 分', c.score >= 80 ? 'green' : 'blue'), esc(c.stage), segments[c.seg], convoLink(c)]));
}
function tagValues(c, g) {
    return Object.entries(c.tags).filter(([k]) => tagCatalog[g].includes(k) || db.extract.some(x => x.name === k && x.group === g));
}
function profilePage() {
    const c = current(), r = last(c), blocks = c.rounds.filter(x => x.stage === '异议处理'), gaps = r.missing;
    return '<section class="profilehero"><div class="person">' + av(c, 'lg') + '<div><h2>' + esc(c.name) + '</h2><small>' + esc(c.id) + ' · ' + esc(c.channel) + ' · ' + esc(c.project) + '</small></div></div><div class="score">' + c.score + ' <small>意向分</small></div></section><div class="grid2 stackgap"><div class="liststack">' + panel('基础信息', '<div class="pad">' + info('来源渠道', c.channel) + info('加微时间', fmt(c.add)) + info('首次对话', fmt(c.start)) + info('销售阶段', c.stage) + info('当前负责人', c.owner) + '</div>', convoLink(c)) + panel('画像标签', '<div class="pad">' + groups.map((g, i) => '<h3>' + g + '</h3><div class="tagcloud spaced">' + (tagValues(c, i).map(([k, v]) => badge(k + ' · ' + v, ['blue', 'teal', 'amber', 'purple'][i])).join('') || '<small>待补充</small>') + '</div><details class="fact"><summary>待补充字段（' + tagCatalog[i].filter(k => !c.tags[k]).length + '）</summary><p>' + esc(tagCatalog[i].filter(k => !c.tags[k]).join('、') || '已补齐') + '</p></details>').join('') + '</div>', btn('补充标签', 'tagEditor', c.id, 'link', 'plus')) + '</div><div class="liststack">' + panel('意向分趋势', '<div class="pad"><div class="chartframe" data-series="' + c.trend.join(',') + '">' + plot(c.trend, 'blue', 340, 110) + '</div><small>最近七次评估 · ' + c.trend.join(' → ') + '</small></div>') + panel('成交缺口', '<div class="pad">' + info('待确认信息', gaps.join('、')) + info('客户顾虑', c.id === 'EDU015' ? '价格顾虑已缓解，待确认班期' : themes[c.theme][0]) + info('建议动作', c.id === 'EDU015' ? '核对班期与预约金说明' : themes[c.theme][7]) + '</div>') + panel('历史卡点与摘要', '<div class="pad">' + (blocks.length ? blocks.slice(-3).map(b => '<div class="audit">' + badge(b.intent, 'amber') + ' ' + esc(b.evidence) + '</div>').join('') : '<p class="muted">暂无异议处理记录</p>') + c.rounds.slice(-3).map(rr => '<div class="audit"><time>' + fmt(rr.time) + '</time>' + esc(rr.intent) + ' · ' + esc(rr.stage) + '</div>').join('') + '</div>') + '</div></div>';
}
function bucket(c) {
    return c.score >= 80 ? '高意向' : c.score >= 60 ? '中意向' : '低意向';
}
function segmentList(key) {
    if (key === '沉默三天')
        return active().filter(c => bucket(c) === '中意向' && c.wait && nowTime() - c.time >= 3 * day);
    if (key === '价格异议')
        return active().filter(c => bucket(c) === '高意向' && c.theme === 0 && c.stage === '异议处理');
    const [b, s] = key.split('|');
    return active().filter(c => bucket(c) === b && c.stage === s);
}
function segmentsPage() {
    return panel('客户分层矩阵', '<div class="pad"><p class="chartnote">高意向 ≥80 分，中意向 60–79 分，低意向 &lt;60 分。选择人数查看客户。</p>' + table(['意向层级', ...db.stages.map(s => s.name)], ['高意向', '中意向', '低意向'].map(b => [b, ...db.stages.map(s => {
            const key = b + '|' + s.name, n = segmentList(key).length;
            return '<button class="mapcell" data-action="segment" data-arg="' + esc(key) + '">' + n + '</button>';
        })])) + '<div class="actions spaced">' + btn('高意向 · 价格异议（' + segmentList('价格异议').length + '）', 'segment', '价格异议') + btn('中意向 · 沉默三天（' + segmentList('沉默三天').length + '）', 'segment', '沉默三天') + '</div></div>', anchor('销售待办', 'sales-worktable.html', 'btn link'));
}
actions.segment = key => {
    const list = segmentList(key);
    layer(key.replace('|', ' · '), customerTable(list) + (list.length ? btn('为这 ' + list.length + ' 位客户创建跟进待办', 'batchTasks', key, 'primary', 'plus') : ''), {
        wide: true
    });
};
actions.batchTasks = key => {
    const n = segmentList(key).filter(c => taskFor(c, '待跟进', '分层运营 · ' + key.replace('|', ' / '))).length;
    changed(n ? '已新增 ' + n + ' 项跟进待办' : '这些客户已有跟进待办');
};
actions.tagEditor = id => {
    const c = contact(id);
    layer('补充画像标签', field('标签', 'key', '预算区间', 'select', tagCatalog.flat()) + field('标签值', 'value', ''), {
        save: v => {
            c.tags[v.key] = v.value;
            audit(c, '人工标记：' + v.key + ' → ' + v.value);
            changed('客户标签已保存');
        }
    });
};
function extractPage() {
    const group = ui.extractGroup || groups[0];
    return panel('标签抽取规则', '<div class="toolbar">' + groups.map(g => pill(g, 'extractGroup', g, g === group)).join('') + '</div>' + table(['标签', '抽取提示词', '版本', '状态', '操作'], db.extract.filter(x => groups[x.group] === group).map(x => [esc(x.name), esc(x.prompt), badge('v' + x.version, 'blue'), badge(x.live ? '已上线' : '已停用', x.live ? 'green' : 'gray'), btn('配置与测试', 'extractEdit', x.id, 'link')])));
}
actions.extractGroup = g => {
    ui.extractGroup = g;
    render();
};
actions.extractEdit = id => {
    const x = db.extract.find(y => y.id === id);
    layer(x.name + ' · 抽取配置', field('LLM 抽取提示词', 'prompt', x.prompt, 'textarea') + field('演示匹配词（用 | 分隔）', 'words', x.words) + field('匹配后标签值', 'value', x.value) + field('发布状态', 'status', x.live ? '上线' : '停用', 'select', ['上线', '停用']) + '<h3>本地规则测试</h3><textarea id="testSource" class="fullinput" placeholder="输入一段客户原话"></textarea>' + btn('测试当前草稿', 'testExtract', id, 'soft', 'flask') + '<p id="testResult" class="sample" hidden></p>', {
        submit: '发布配置', save: v => {
            Object.assign(x, {
                prompt: v.prompt, words: v.words, value: v.value, live: v.status === '上线', version: x.version + 1
            });
            changed('抽取配置已发布');
        }
    });
};
function tokens(s) {
    return String(s).split(/[|、，,]/).map(s => s.trim()).filter(Boolean);
}
actions.testExtract = id => {
    const f = document.querySelector('#layerForm'), src = document.querySelector('#testSource').value.trim(), x = db.extract.find(x => x.id === id), hit = tokens(f.elements.words.value).find(w => src.includes(w)), el = document.querySelector('#testResult');
    el.hidden = false;
    el.textContent = hit ? x.name + ' → ' + f.elements.value.value + '。原文命中「' + hit + '」。' : '未命中，返回待确认。';
};
views.customers = () => [() => panel('客户档案', '<div class="toolbar">' + searchUI('profileQ', ui.profileQ, '搜索客户、来源或项目') + '</div>' + customerTable(active().filter(c => [c.name, c.project, c.channel].some(s => s.includes(ui.profileQ))))), segmentsPage, extractPage, profilePage][ui.tab]();
inputs.profileQ = v => {
    ui.profileQ = v;
    render();
};
function drawCharts() {
    if (!window.Chart)
        return;
    document.querySelectorAll('.chartframe[data-series]').forEach(box => {
        if (box.querySelector('canvas'))
            return;
        const values = box.dataset.series.split(',').map(Number);
        box.innerHTML = '<canvas aria-label="七次意向分评估趋势"></canvas>';
        new Chart(box.firstChild, {
            type: 'line', data: {
                labels: values.map((_, i) => '第' + (i + 1) + '次'), datasets: [{
                        label: '意向分', data: values, borderColor: '#3675de', backgroundColor: '#3675de16', fill: true, tension: .25
                    }]
            }, options: {
                maintainAspectRatio: false, animation: false, plugins: {
                    legend: {
                        display: false
                    }
                }, scales: {
                    y: {
                        min: 0, max: 100
                    }
                }
            }
        });
    });
}
