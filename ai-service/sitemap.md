# 页面地图

首页 index.html 汇集全部入口，layout.html 用于验证共用主框架。一级菜单可展开访问所有二级页面。


## 对话监控中心

| 页面 | 文件 | 功能 | 主要入口 | 主要出口 |
| --- | --- | --- | --- | --- |
| 实时对话大盘 | [dashboard.html](dashboard.html) | 按优先级排列并筛选会话，选择客户核对信号与当前决策 | [index](index.html) | [conversation-detail](conversation-detail.html)、[customer-profile](customer-profile.html)、[conversation-intervention](conversation-intervention.html) |
| 单条对话详情 | [conversation-detail.html](conversation-detail.html) | 逐轮查看聊天、意图、置信度、候选回复和状态时间线 | [dashboard](dashboard.html)、[customer-profile](customer-profile.html) | [dashboard](dashboard.html)、[conversation-intervention](conversation-intervention.html)、[customer-profile](customer-profile.html)、[playbook-edit](playbook-edit.html) |
| 对话干预 | [conversation-intervention.html](conversation-intervention.html) | 改写下一条回复，跳转销售阶段，修正标签，标记会话轮次 | [dashboard](dashboard.html)、[conversation-detail](conversation-detail.html) | [conversation-detail](conversation-detail.html)、[takeover](takeover.html)、[quality-review](quality-review.html) |

## 客户画像中心

| 页面 | 文件 | 功能 | 主要入口 | 主要出口 |
| --- | --- | --- | --- | --- |
| 客户档案 | [customers.html](customers.html) | 搜索在跟客户并查看渠道、分层、主要顾虑 | [index](index.html) | [customer-profile](customer-profile.html)、[conversation-detail](conversation-detail.html) |
| 客户分层 | [customer-segments.html](customer-segments.html) | 选择意向分与阶段交叉人群，批量生成跟进待办 | [customers](customers.html) | [customer-profile](customer-profile.html)、[sales-worktable](sales-worktable.html) |
| 画像抽取规则 | [extraction-rules.html](extraction-rules.html) | 配置标签提示词和输出值，以测试原话核对抽取，发布新版本 | [customers](customers.html) | [customers](customers.html)、[customer-profile](customer-profile.html) |
| 客户画像卡 | [customer-profile.html](customer-profile.html) | 查看四类标签、趋势、历次摘要和成交缺口，补充标签 | [customers](customers.html)、[conversation-detail](conversation-detail.html) | [conversation-detail](conversation-detail.html)、[customers](customers.html) |

## 知识与话术中心

| 页面 | 文件 | 功能 | 主要入口 | 主要出口 |
| --- | --- | --- | --- | --- |
| 知识库 | [knowledge-base.html](knowledge-base.html) | 分别维护事实和示例，查看来源与启停状态 | [index](index.html)、[quality-review](quality-review.html) | [conversation-detail](conversation-detail.html)、[playbook-matrix](playbook-matrix.html) |
| 三维话术矩阵 | [playbook-matrix.html](playbook-matrix.html) | 按阶段过滤二维矩阵，查看每格使用量和推进率 | [index](index.html)、[playbook-ranking](playbook-ranking.html) | [playbook-edit](playbook-edit.html)、[ab-tests](ab-tests.html) |
| 卡点管理 | [sticking-point.html](sticking-point.html) | 维护关键词、语义、分级与三级策略树，对照历史命中 | [index](index.html)、[block-analysis](block-analysis.html) | [block-analysis](block-analysis.html)、[playbook-matrix](playbook-matrix.html) |
| 话术 A/B 实验 | [ab-tests.html](ab-tests.html) | 配置同场景二到三组话术及流量分配，比较推进率，选用版本 | [playbook-edit](playbook-edit.html)、[playbook-matrix](playbook-matrix.html) | [playbook-edit](playbook-edit.html)、[playbook-matrix](playbook-matrix.html) |
| 话术编辑 | [playbook-edit.html](playbook-edit.html) | 修改指定话术，启停发布，创建对照实验 | [playbook-matrix](playbook-matrix.html)、[playbook-ranking](playbook-ranking.html) | [playbook-matrix](playbook-matrix.html)、[ab-tests](ab-tests.html) |

## 策略配置中心

| 页面 | 文件 | 功能 | 主要入口 | 主要出口 |
| --- | --- | --- | --- | --- |
| 销售阶段状态机 | [sales-stages.html](sales-stages.html) | 拖动调整阶段顺序，保存进入条件、必填槽位、退出条件与允许话术 | [index](index.html) | [progression-rules](progression-rules.html) |
| 推进策略 | [progression-rules.html](progression-rules.html) | 选择触发字段和条件，匹配客户执行推进或创建待办 | [sales-stages](sales-stages.html) | [sales-worktable](sales-worktable.html)、[dashboard](dashboard.html) |
| 风控边界 | [risk-policy.html](risk-policy.html) | 配置拦截承诺、经营信息、投诉退款等规则，测试文本 | [index](index.html) | [conversation-intervention](conversation-intervention.html)、[sales-worktable](sales-worktable.html) |
| 人设与风格 | [persona.html](persona.html) | 设置语气、常用语、禁词、消息拆分和延迟，预览回复 | [index](index.html) | [risk-policy](risk-policy.html) |

## 人机协同工作台

| 页面 | 文件 | 功能 | 主要入口 | 主要出口 |
| --- | --- | --- | --- | --- |
| 销售待办 | [sales-worktable.html](sales-worktable.html) | 按三类任务查看顾虑和推荐话术，一键审发、修改或接管 | [dashboard](dashboard.html)、[customer-segments](customer-segments.html) | [takeover](takeover.html)、[conversation-detail](conversation-detail.html) |
| 接管工作台 | [takeover.html](takeover.html) | 输入人工回复，检索知识与相似成交案例，填写摘要交回 AI | [sales-worktable](sales-worktable.html)、[conversation-detail](conversation-detail.html) | [handoffs](handoffs.html)、[customer-profile](customer-profile.html) |
| 交接与回流 | [handoffs.html](handoffs.html) | 查看接管与交回、人工原话，指定轮次送质检 | [takeover](takeover.html) | [quality-review](quality-review.html)、[conversation-detail](conversation-detail.html) |

## 数据分析与归因中心

| 页面 | 文件 | 功能 | 主要入口 | 主要出口 |
| --- | --- | --- | --- | --- |
| 转化漏斗 | [funnel-analysis.html](funnel-analysis.html) | 按同批样本统计六层人数、转化、流失与停留，下钻客户 | [index](index.html) | [conversation-detail](conversation-detail.html)、[attribution](attribution.html) |
| 卡点分析 | [block-analysis.html](block-analysis.html) | 按频次与化解率定位四象限，进入卡点策略 | [index](index.html) | [sticking-point](sticking-point.html) |
| 话术效果排行 | [playbook-ranking.html](playbook-ranking.html) | 排序比较使用量、推进率及正向情绪，编辑低效话术 | [index](index.html) | [playbook-edit](playbook-edit.html) |
| 人机对照 | [ai-vs-human.html](ai-vs-human.html) | 以相同阶段和画像筛选两组客户，对照预约金转化 | [index](index.html) | [conversation-detail](conversation-detail.html) |
| 质量抽检 | [quality-review.html](quality-review.html) | 每日抽样并标注原因，好案例入示例库，坏案例生成优化任务 | [handoffs](handoffs.html)、[conversation-detail](conversation-detail.html) | [knowledge-base](knowledge-base.html)、[playbook-edit](playbook-edit.html)、[conversation-detail](conversation-detail.html) |
| 归因回溯 | [attribution.html](attribution.html) | 对成交、流失客户复盘转折点、话术及画像证据 | [index](index.html)、[funnel-analysis](funnel-analysis.html) | [conversation-detail](conversation-detail.html)、[customer-profile](customer-profile.html) |
