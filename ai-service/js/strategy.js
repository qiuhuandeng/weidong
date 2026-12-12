function stagesPage() {
    return panel('销售阶段流程', '<div class="pad"><small>拖动阶段卡片调整推进顺序，也可以使用左右移动按钮。阶段配置保存后用于后续演示会话。</small></div><div class="stageflow">' + db.stages.map((s, i) => '<article class="stagebox" tabindex="0" draggable="true" data-stage="' + i + '"><small>阶段 ' + String(i + 1).padStart(2, '0') + '</small><b>' + esc(s.name) + '</b><p class="chartnote">必填 · ' + esc(s.slots) + '</p>' + btn('配置', 'stageEdit', i, 'link', 'sliders') + '<div class="buttonrow">' + (i ? btn('前移', 'moveStage', i + '|' + (i - 1), 'link', 'back') : '') + (i < db.stages.length - 1 ? btn('后移', 'moveStage', i + '|' + (i + 1), 'link', 'chev') : '') + '</div></article>').join('') + '</div>' + table(['阶段', '进入条件', '必填槽位', '推进条件', '允许话术'], db.stages.map(s => [badge(s.name, 'blue'), esc(s.entry), esc(s.slots), esc(s.exit), esc(s.allowed)])), btn('新增阶段', 'stageEdit', '', 'primary', 'plus'));
}
actions.stageEdit = idx => {
    const s = idx === '' ? null : db.stages[Number(idx)];
    layer(s ? '配置销售阶段' : '新增销售阶段', [['阶段名称', 'name'], ['进入条件', 'entry'], ['必填槽位（以顿号分隔）', 'slots'], ['推进触发条件', 'exit'], ['允许的话术类型', 'allowed']].map(([l, k]) => field(l, k, s?.[k])).join(''), {
        submit: '发布阶段配置', save: v => {
            if (db.stages.some(st => st !== s && st.name === v.name))
                return toast('该阶段名称已存在');
            if (s) {
                for (const obj of [...db.contacts, ...db.scripts])
                    if (obj.stage === s.name)
                        obj.stage = v.name;
                Object.assign(s, v);
            }
            else
                db.stages.push(v);
            db.revision++;
            changed('阶段配置已发布');
        }
    });
};
actions.moveStage = arg => {
    const [from, to] = arg.split('|').map(Number);
    if (!db.stages[from] || !db.stages[to] || from === to)
        return;
    db.stages.splice(to, 0, ...db.stages.splice(from, 1));
    db.revision++;
    changed('阶段顺序已更新');
};
document.addEventListener('dragstart', e => {
    const el = e.target.closest('[data-stage]');
    if (el)
        e.dataTransfer.setData('text/stage', el.dataset.stage);
});
document.addEventListener('dragover', e => {
    if (e.target.closest('[data-stage]'))
        e.preventDefault();
});
document.addEventListener('drop', e => {
    const el = e.target.closest('[data-stage]'), from = e.dataTransfer.getData('text/stage');
    if (el && from !== '') {
        e.preventDefault();
        actions.moveStage(from + '|' + el.dataset.stage);
    }
});
function ruleHit(r, c) {
    if (!r.live)
        return false;
    if (r.field === '已填槽位')
        return tokens(r.val).every(k => c.tags[k] || last(c).filled.includes(k));
    const n = r.field === '意向分' ? c.score : c.wait ? (nowTime() - c.time) / 3600000 : 0;
    return r.op === '≥' ? n >= Number(r.val) : n <= Number(r.val);
}
function applyRules(c) {
    const hit = db.rules.filter(r => ruleHit(r, c));
    for (const r of hit) {
        if (r.action === '推进至促单')
            c.stage = db.stages.at(-1).name;
        else
            taskFor(c, r.action === '创建待接管' ? '待接管' : '待跟进', r.name);
    }
    return hit;
}
function rulePage() {
    return panel('推进规则', table(['规则', '触发条件', '动作', '状态', '操作'], db.rules.map(r => [esc(r.name), esc(r.field + ' ' + r.op + ' ' + r.val), badge(r.action, 'blue'), badge(r.live ? '已启用' : '已停用', r.live ? 'green' : 'gray'), btn('配置', 'ruleEdit', r.id, 'link')])), '<div class="actions">' + btn('试运行', 'ruleTrial', '', '', 'flask') + btn('新增规则', 'ruleEdit', '', 'primary', 'plus') + '</div>');
}
actions.ruleEdit = id => {
    const r = db.rules.find(r => r.id === id);
    layer('推进规则', field('规则名称', 'name', r?.name) + field('判断字段', 'field', r?.field, 'select', ['意向分', '沉默小时', '已填槽位']) + field('比较方式', 'op', r?.op, 'select', ['≥', '≤', '包含全部']) + field('条件值', 'val', r?.val) + field('执行动作', 'action', r?.action, 'select', ['创建待接管', '创建待跟进', '推进至促单']) + field('状态', 'status', r?.live === false ? '停用' : '启用', 'select', ['启用', '停用']), {
        submit: '发布规则', save: v => {
            const slots = v.field === '已填槽位';
            if (slots !== (v.op === '包含全部') || (!slots && (!Number.isFinite(Number(v.val)) || Number(v.val) < 0 || (v.field === '意向分' && Number(v.val) > 100))))
                return toast('请核对判断字段、比较方式和条件值');
            const out = {
                name: v.name, field: v.field, op: v.op, val: v.val, action: v.action, live: v.status === '启用'
            };
            if (r)
                Object.assign(r, out);
            else
                db.rules.push({
                    ...out, id: uid('p')
                });
            db.revision++;
            changed('推进规则已发布');
        }
    });
};
function chooseCustomer() {
    return '<label class="field"><span>客户样本</span><select name="cid" data-input="trialCustomer">' + active().map(c => '<option value="' + c.id + '">' + esc(c.name + ' · ' + c.stage + ' · ' + c.score + ' 分') + '</option>').join('') + '</select></label>';
}
function trialHits(id) {
    const hit = db.rules.filter(r => ruleHit(r, contact(id)));
    return hit.map(r => info(r.name, r.action)).join('') || empty('当前客户未匹配推进规则');
}
actions.ruleTrial = () => layer('推进策略试运行', chooseCustomer() + '<div id="trialHits">' + trialHits(active()[0].id) + '</div>', {
    submit: '应用命中动作', save: v => {
        const c = contact(v.cid), hit = applyRules(c);
        if (hit.length)
            audit(c, '执行推进规则：' + hit.map(r => r.name).join('、'));
        changed('已应用 ' + hit.length + ' 条匹配规则');
    }
});
inputs.trialCustomer = id => document.querySelector('#trialHits').innerHTML = trialHits(id);
function outgoingRisk(body) {
    const r = db.risks.find(r => r.live && r.action === '阻止发送' && tokens(r.words).some(w => body.includes(w)));
    const banned = tokens(db.persona.ban).find(w => body.includes(w));
    return r ? '已拦截发送：' + r.name : banned ? '已拦截禁用词「' + banned + '」' : '';
}
function riskPage() {
    return panel('风控与边界', table(['规则名称', '匹配词', '触发动作', '状态', '操作'], db.risks.map(r => [esc(r.name), esc(r.words), badge(r.action, r.action === '阻止发送' ? 'red' : 'purple'), badge(r.live ? '已启用' : '已停用', r.live ? 'green' : 'gray'), btn('配置', 'riskEdit', r.id, 'link')])), '<div class="actions">' + btn('测试文本', 'riskTrial', '', '', 'flask') + btn('新增边界', 'riskEdit', '', 'primary', 'plus') + '</div>');
}
actions.riskEdit = id => {
    const r = db.risks.find(r => r.id === id);
    layer('配置风险边界', field('名称', 'name', r?.name) + field('匹配词（用 | 分隔）', 'words', r?.words) + field('命中动作', 'action', r?.action, 'select', ['阻止发送', '转人工']) + field('启用状态', 'state', r?.live === false ? '停用' : '启用', 'select', ['启用', '停用']), {
        save: v => {
            const out = {
                name: v.name, words: v.words, action: v.action, live: v.state === '启用'
            };
            if (r)
                Object.assign(r, out);
            else
                db.risks.push({
                    id: uid('risk'), ...out
                });
            changed('风控规则已发布');
        }
    });
};
actions.riskTrial = () => layer('风控文本测试', '<textarea id="riskText" class="fullinput" placeholder="输入要检查的消息"></textarea>' + btn('检测', 'riskCheck', '', 'primary') + '<div id="riskResult"></div>');
actions.riskCheck = () => {
    const text = document.querySelector('#riskText').value.trim();
    if (!text)
        return toast('请先输入文本');
    const rs = db.risks.filter(r => r.live && tokens(r.words).some(w => text.includes(w)));
    document.querySelector('#riskResult').innerHTML = rs.length ? rs.map(r => info(r.name, r.action)).join('') : info('结果', outgoingRisk(text) || '未命中已配置的边界');
};
const personaFields = [['客服名称', 'name'], ['语气风格', 'tone'], ['常用口头禅', 'phrase'], ['禁用词', 'ban'], ['消息拆分', 'split'], ['输入速度（字/分钟）', 'speed'], ['最小延迟（秒）', 'min'], ['最大延迟（秒）', 'max']];
function personaPage() {
    const p = db.persona;
    return panel('人设与发送节奏', '<div class="grid2 pad"><div>' + personaFields.map(([l, k]) => info(l, p[k])).join('') + '</div><div class="softbox"><h3>' + ic('bot') + ' 回复预览</h3><div class="msg outgoing"><p>' + esc(p.phrase) + '，我是' + esc(p.name) + '。您想先了解服务内容，还是可约时间？</p></div><small>' + esc(p.tone) + ' · ' + esc(p.split) + ' · 延迟 ' + esc(p.min) + '–' + esc(p.max) + ' 秒</small></div></div>', btn('编辑配置', 'personaEdit', '', 'primary', 'edit'));
}
actions.personaEdit = () => layer('编辑人设与风格', personaFields.map(([l, k], i) => field(l, k, db.persona[k], i > 4 ? 'number' : 'text')).join(''), {
    save: v => {
        if (+v.speed <= 0 || +v.min < 0 || +v.max < +v.min)
            return toast('请核对输入速度及延迟范围');
        db.persona = v;
        changed('人设配置已保存');
    }
});
views.strategy = () => [stagesPage, rulePage, riskPage, personaPage][ui.tab]();
// 本地回放入口：使用已发布的规则、卡点、标签抽取配置与话术生成下一轮业务快照。
actions.inbound = id => {
    const c = contact(id);
    layer('演示客户来信', info('客户', c.name) + field('客户原话', 'body', '', 'textarea'), {
        submit: '生成本轮记录', save: v => {
            const at = nowTime(), priorStage = c.stage, previous = last(c), block = db.blocks.find(b => tokens(b.words).some(w => v.body.includes(w)) || v.body.includes(b.semantic)), risk = db.risks.find(r => r.live && r.action === '转人工' && tokens(r.words).some(w => v.body.includes(w))), matched = db.extract.filter(x => x.live && tokens(x.words).some(w => v.body.includes(w))), changedTags = [];
            for (const x of matched) {
                if (c.tags[x.name] !== x.value)
                    changedTags.push(x.name + ' → ' + x.value);
                c.tags[x.name] = x.value;
            }
            if (block)
                c.theme = db.blocks.indexOf(block);
            c.fail = block && previous.block === block.id ? c.fail + Number(Boolean(previous.a)) : 0;
            c.negative = /不满|失望|投诉/.test(v.body);
            c.high = /下单|预[约订]|确认付款/.test(v.body);
            c.score = Math.max(0, Math.min(100, c.score + (c.high ? 6 : c.negative ? -8 : 1)));
            c.trend = [...c.trend.slice(-6), c.score];
            c.time = at;
            c.wait = false;
            c.follow = false;
            const conf = db.stages.find(s => s.name === c.stage), next = db.stages[db.stages.indexOf(conf) + 1], filled = Object.keys(c.tags);
            if (next && conf && tokens(conf.slots).every(k => filled.includes(k)) && (v.body.includes(conf.exit) || v.body.includes(next.entry)))
                c.stage = next.name;
            const r = {
                id: uid('turn'), q: v.body, a: '', time: at, who: c.mode, stage: c.stage, intent: block?.semantic || '常规咨询', mood: c.negative ? '负面' : c.high ? '积极' : '平静', confidence: 88, block: block?.id, filled, missing: tokens(conf?.slots || '').filter(k => !filled.includes(k)), rule: risk?.name || (block ? (c.fail >= 2 ? block.end : c.fail === 1 ? block.second : block.first) : '需求确认'), version: 'v' + db.revision, evidence: v.body, options: [recommended(c)], change: changedTags.join('、') || '本轮无新增标签'
            };
            c.rounds.push(r);
            if (risk || c.fail >= 2) {
                taskFor(c, '待接管', risk?.name || block.end);
            }
            else {
                const hits = applyRules(c);
                if (hits.length)
                    r.rule += ' · ' + hits.map(x => x.name).join('、');
            }
            r.stage = c.stage;
            const lastTest = previous.experiment;
            if (lastTest?.sent && !lastTest.measured) {
                const previousTest = db.experiments.find(e => e.id === lastTest.id);
                if (previousTest && (c.high || c.stage !== priorStage))
                    previousTest.variants[lastTest.index].ok++;
                lastTest.measured = true;
            }
            const trial = db.experiments.find(e => e.status === '运行中' && db.scripts.some(s => s.id === e.script && s.live && (!s.project || s.project===c.project) && s.theme === c.theme && s.seg === c.seg && s.stage === c.stage));
            if (trial && c.mode === 'AI' && !risk) {
                const assignments = trial.assignments ||= {};
                if (assignments[c.id] === undefined) {
                    let draw = Math.random() * 100;
                    assignments[c.id] = trial.variants.findIndex(v => (draw -= v.weight) < 0);
                    if (assignments[c.id] < 0)
                        assignments[c.id] = trial.variants.length - 1;
                }
                const ix = assignments[c.id];
                r.experiment = {
                    id: trial.id, index: ix
                };
                r.options = [trial.variants[ix].body, ...trial.variants.filter((_, i) => i !== ix).map(v => v.body)];
                r.rule += ' · 实验 ' + trial.name + ' / ' + String.fromCharCode(65 + ix);
                r.script = trial.script;
            }
            if (priorStage !== c.stage)
                audit(c, '规则推进：' + priorStage + ' → ' + c.stage);
            changed('已记录来信，并应用已发布的演示规则');
            nav('monitor', 1, id);
        }
    });
};
