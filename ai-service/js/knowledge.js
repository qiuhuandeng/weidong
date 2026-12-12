const scriptURL = s => 'playbook-edit.html?id=' + encodeURIComponent(s.id);
const currentScript = () => db.scripts.find(s => s.id === params.get('id')) || db.scripts[0];
function knowledgeBase() {
    const list = db.knowledge.filter(k => k.type === ui.kind && [k.name, k.body, k.cat].some(s => s.includes(ui.kq || '')));
    return panel('知识条目', '<div class="toolbar">' + ['事实知识', '话术示例'].map(k => pill(k, 'kind', k, ui.kind === k)).join('') + searchUI('kq', ui.kq || '', '搜索名称或正文') + '</div><div class="pad"><small>' + (ui.kind === '事实知识' ? 'RAG 检索 · 提供可核对的项目、政策及服务流程' : 'Few-shot 示例 · 提供经审核的回复表达与适用场景') + '</small></div>' + table(['条目名称', '内容分类', '正文', '状态', '操作'], list.map(k => [esc(k.name), badge(k.cat, 'blue'), esc(k.body), badge(k.live ? '已上线' : '已下线', k.live ? 'green' : 'gray'), btn('编辑', 'knowledgeEdit', k.id, 'link') + (k.cid ? ' ' + anchor('来源会话', detailHref(k.cid, k.rid), 'btn link') : '')])), btn('新增条目', 'knowledgeEdit', '', 'primary', 'plus'));
}
actions.kind = k => {
    ui.kind = k;
    render();
};
inputs.kq = v => {
    ui.kq = v;
    render();
};
actions.knowledgeEdit = id => {
    const k = db.knowledge.find(k => k.id === id);
    layer(k ? '编辑知识条目' : '新增知识条目', field('条目名称', 'name', k?.name) + field('知识层级', 'type', k?.type || ui.kind, 'select', ['事实知识', '话术示例']) + field('适用分类', 'cat', k?.cat) + field('正文', 'body', k?.body, 'textarea') + field('状态', 'status', k?.live === false ? '下线' : '上线', 'select', ['上线', '下线']), {
        save: v => {
            const out = {
                name: v.name, type: v.type, cat: v.cat, body: v.body, live: v.status === '上线'
            };
            if (k)
                Object.assign(k, out);
            else
                db.knowledge.unshift({
                    id: uid('k'), ...out
                });
            ui.kind = v.type;
            changed('知识条目已保存');
        }
    });
};
function matrixPage() {
    const stage = ui.matrixStage;
    const rows = db.blocks.map((b, t) => [esc(b.name), ...segments.map((s, seg) => {
            const list = db.scripts.filter(x => x.theme === t && x.seg === seg && x.stage === stage);
            return (list.map(x => '<a class="scene" href="' + scriptURL(x) + '">' + esc(x.name) + '<small>' + x.used + ' 次 · ' + pct(x.success, x.used) + ' 推进' + (x.live ? '' : ' · 已下线') + '</small></a>').join('') || btn('添加话术', 'addScript', t + '|' + seg, 'link', 'plus'));
        })]);
    return panel('三维话术矩阵', '<div class="toolbar"><b>销售阶段</b>' + selectUI('matrixStage', db.stages.map(s => s.name), stage) + '</div>' + table(['卡点 / 画像', ...segments], rows), anchor('A/B 实验', 'ab-tests.html', 'btn', 'flask'));
}
inputs.matrixStage = v => {
    ui.matrixStage = v;
    render();
};
actions.addScript = val => {
    const [t, s] = val.split('|').map(Number);
    layer('添加场景话术', info('场景', [db.blocks[t].name, segments[s], ui.matrixStage].join(' / ')) + field('名称', 'name') + field('话术内容', 'body', '', 'textarea'), {
        save: v => {
            db.scripts.push({
                id: uid('s'), theme: t, seg: s, stage: ui.matrixStage, used: 0, success: 0, positive: 0, live: true, ...v
            });
            changed('话术已加入矩阵');
        }
    });
};
function scriptPage() {
    const s = currentScript();
    return panel(esc(s.name), '<div class="pad">' + info('适用场景', [db.blocks[s.theme].name, segments[s.seg], s.stage].join(' / ')) + info('使用表现', s.used + ' 次使用 · ' + pct(s.success, s.used) + ' 推进成功') + info('当前状态', s.live ? '已上线' : '已下线') + '<blockquote>' + esc(s.body) + '</blockquote><div class="actions">' + btn('编辑话术', 'editScript', s.id, 'primary', 'edit') + btn(s.live ? '下线话术' : '上线话术', 'toggleScript', s.id) + btn('创建 A/B 实验', 'abEdit', s.id, 'soft', 'flask') + anchor('返回矩阵', 'playbook-matrix.html', 'btn link') + '</div></div>');
}
actions.editScript = id => {
    const s = db.scripts.find(s => s.id === id);
    layer('编辑话术', field('话术名称', 'name', s.name) + field('销售阶段', 'stage', s.stage, 'select', db.stages.map(x => x.name)) + field('内容', 'body', s.body, 'textarea'), {
        save: v => {
            Object.assign(s, v);
            changed('话术已更新');
        }
    });
};
actions.toggleScript = id => {
    const s = db.scripts.find(s => s.id === id);
    s.live = !s.live;
    changed(s.live ? '话术已上线' : '话术已下线');
};
function blockStats(t) {
    const list = cohort().filter(c => c.theme === t && c.depth >= 3);
    return {
        count: list.length, success: list.filter(c => c.depth >= 5).length
    };
}
function blocksPage() {
    return panel('卡点策略', '<div class="cardgrid pad">' + db.blocks.map((b, t) => {
        const h = blockStats(t);
        return '<article class="card taskcard"><div class="paneltitle"><h3>' + esc(b.name) + '</h3>' + badge(b.level, b.level === '重度' ? 'red' : 'amber') + '</div>' + info('识别关键词', b.words) + info('首次应对', b.first) + info('再次触发', b.second) + info('连续失败', b.end) + '<small>' + h.count + ' 次命中 · ' + pct(h.success, h.count) + ' 化解</small><div>' + btn('配置卡点', 'editBlock', b.id, 'link', 'sliders') + '</div></article>';
    }).join('') + '</div>', anchor('查看分布', 'block-analysis.html', 'btn link'));
}
actions.editBlock = id => {
    const b = db.blocks.find(b => b.id === id);
    layer('编辑卡点', field('卡点名称', 'name', b.name) + field('关键词（用 | 分隔）', 'words', b.words) + field('语义特征', 'semantic', b.semantic) + field('分级', 'level', b.level, 'select', ['轻度', '中度', '重度']) + field('首次触发', 'first', b.first) + field('再次触发', 'second', b.second) + field('连续两次失败', 'end', b.end), {
        save: v => {
            Object.assign(b, v);
            changed('卡点识别与应对策略已更新');
        }
    });
};
function experimentsPage() {
    return panel('话术实验', '<div class="liststack pad">' + db.experiments.map(e => '<section class="card pad"><div class="paneltitle"><h3>' + esc(e.name) + '</h3>' + badge(e.status, e.status === '运行中' ? 'green' : 'gray') + '</div><p class="chartnote">场景话术 · ' + esc(db.scripts.find(s => s.id === e.script)?.name) + '</p>' + table(['版本', '候选内容', '分流', '使用次数', '成功推进', '推进率'], e.variants.map((v, i) => [badge(String.fromCharCode(65 + i), 'blue'), esc(v.body), v.weight + '%', v.n, v.ok, pct(v.ok, v.n)])) + '<div class="actions spaced">' + (e.status === '运行中' ? btn('模拟 30 次分流', 'abRun', e.id, 'soft', 'flask') + btn('结束并选用版本', 'abFinish', e.id) : '') + anchor('查看场景话术', 'playbook-edit.html?id=' + encodeURIComponent(e.script), 'btn link') + '</div></section>').join('') + '</div>', btn('新建实验', 'abEdit', '', 'primary', 'plus'));
}
actions.abEdit = id => {
    const s = db.scripts.find(s => s.id === id) || db.scripts[0];
    layer('创建话术 A/B 实验', field('实验名称', 'name', s.name + ' · 对照实验') + '<label class="field"><span>场景话术</span><select name="script" data-input="abScript">' + db.scripts.map(x => '<option value="' + esc(x.id) + '" ' + (x === s ? 'selected' : '') + '>' + esc(x.name + ' / ' + x.stage) + '</option>').join('') + '</select></label>' + field('版本 A', 'a', s.body, 'textarea') + field('版本 B', 'b', '', 'textarea') + '<label class="field"><span>版本 C（可选）</span><textarea name="c"></textarea></label>' + field('分流比例（总计 100，如 50 / 50）', 'weights', '50 / 50'), {
        submit: '启动实验', save: v => {
            const bodies = [v.a, v.b, v.c].filter(Boolean), w = v.weights.split(/[\/／,，]/).map(Number);
            if (w.length !== bodies.length || w.some(n => !Number.isInteger(n) || n <= 0) || w.reduce((a, b) => a + b, 0) !== 100) {
                toast('请按候选数量填写正整数比例，总和需为 100');
                return;
            }
            db.experiments.unshift({
                id: uid('ab'), script: v.script, name: v.name, status: '运行中', variants: bodies.map((body, i) => ({
                    body, weight: w[i], n: 0, ok: 0
                }))
            });
            changed('实验已启动');
            if (filePage !== 'ab-tests')
                nav('knowledge', 3);
        }
    });
};
inputs.abScript = id => {
    document.querySelector('[name=a]').value = db.scripts.find(s => s.id === id).body;
};
actions.abRun = id => {
    const e = db.experiments.find(e => e.id === id);
    if (e.status !== '运行中')
        return;
    for (let i = 0; i < 30; i++) {
        let r = Math.random() * 100;
        const v = e.variants.find(v => (r -= v.weight) < 0) || e.variants.at(-1);
        v.n++;
        v.ok += Number(Math.random() < .55);
    }
    changed('30 条演示流量已按比例分配，统计已更新');
};
actions.abFinish = id => {
    const e = db.experiments.find(e => e.id === id);
    layer('结束实验并上线版本', field('选用候选', 'choice', 'A', 'select', e.variants.map((_, i) => String.fromCharCode(65 + i))) + e.variants.map((v, i) => info(String.fromCharCode(65 + i) + ' · ' + pct(v.ok, v.n), v.body)).join(''), {
        submit: '选用并结束', save: v => {
            const s = db.scripts.find(s => s.id === e.script);
            s.body = e.variants[v.choice.charCodeAt(0) - 65].body;
            s.live = true;
            e.status = '已结束 · 已选 ' + v.choice;
            changed('选用版本已上线');
        }
    });
};
views.knowledge = () => [knowledgeBase, matrixPage, blocksPage, experimentsPage, scriptPage][ui.tab]();
