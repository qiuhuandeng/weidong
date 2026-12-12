# 对话干预 · conversation-intervention.html

## 任务和页面行为

改写下一条回复，跳转销售阶段，修正标签，标记会话轮次。

入口为 dashboard,conversation-detail。复用主框架和本地 mock 数据，关联客户通过 cid 传递。

业务去向为 conversation-detail,takeover,quality-review。

## 字段、操作与验收

- 当前客户、接待模式、原话和操作记录在同一面板。
- 编辑回复要核对禁词；改阶段需要依据；人工标签可补录。
- 演示来信读取已发布的抽取词、卡点、风控及推进规则，并生成可回放的新轮次。

## 本页实施指令

基于 design-system.md、layout.html 与本站点地图实现「改写下一条回复，跳转销售阶段，修正标签，标记会话轮次」。核对首屏字段、主要操作结果及返回链接。

变更摘要：实现对话干预及关联业务入口。
