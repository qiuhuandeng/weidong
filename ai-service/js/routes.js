// 每个条目使用独立 HTML 入口。顺序对应所属模块中的页面页签。
const pages = {
    monitor: [['dashboard', '实时对话大盘'], ['conversation-detail', '单条对话详情'], ['conversation-intervention', '对话干预']],
    customers: [['customers', '客户档案'], ['customer-segments', '客户分层'], ['extraction-rules', '画像抽取规则'], ['customer-profile', '客户画像卡']],
    knowledge: [['knowledge-base', '知识库'], ['playbook-matrix', '三维话术矩阵'], ['sticking-point', '卡点管理'], ['ab-tests', '话术 A/B 实验'], ['playbook-edit', '话术编辑']],
    strategy: [['sales-stages', '销售阶段状态机'], ['progression-rules', '推进策略'], ['risk-policy', '风控边界'], ['persona', '人设与风格']],
    team: [['sales-worktable', '销售待办'], ['takeover', '接管工作台'], ['handoffs', '交接与回流']],
    analytics: [['funnel-analysis', '转化漏斗'], ['block-analysis', '卡点分析'], ['playbook-ranking', '话术效果排行'], ['ai-vs-human', '人机对照'], ['quality-review', '质量抽检'], ['attribution', '归因回溯']]
};
const filePage = location.pathname.split('/').pop().replace(/\.html$/, '') || 'index';
const params = new URLSearchParams(location.search);
function hrefFor(m, t = 0, id = '') {
    return pages[m][t][0] + '.html' + (id ? '?cid=' + encodeURIComponent(id) : '');
}
function anchor(label, url, cls = 'btn', icon = '') {
    return '<a href="' + esc(url) + '" class="' + cls + '">' + (icon ? ic(icon, 16) : '') + esc(label) + '</a>';
}
