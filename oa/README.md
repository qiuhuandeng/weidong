# OA 系统原型

用 Chrome 打开 [oa.html](oa.html) 即可运行。复制或交付时保留整个 `oa/` 目录。项目使用原生 HTML、CSS 与经典 JavaScript 脚本，无需安装依赖、执行构建或启动服务。资源全部采用项目内相对路径。

## 入口与数据

首页使用 `#/dashboard`，业务页沿用 OA 的哈希路由。可以直接打开 [人才库](oa.html#/recruitment/talentPool)、[员工档案](oa.html#/staff/staffProfiles)、[排班组](oa.html#/attendance/scheduling) 或 [工资单](oa.html#/salary/payStub)。

从 [编制管理](oa.html#/recruitment/establishmentManagement) 可以按岗位增减人数，在“查看”中查阅调整情况。[员工档案](oa.html#/staff/staffProfiles) 的“查看”进入档案详情，“员工档案字段配置”进入人员信息字段。发薪必填设置会影响工资单的“发薪资料”列。

[排班组配置](oa.html#/attendance/scheduling?tab=排班组) 关联考勤组后，可按月排班和查看明细。[异常考勤统计](oa.html#/attendance/attendanceStatistics) 中的自动发送规则只在本机保存。手动发送生成本地记录，不会向员工发送消息。

[计薪规则](oa.html#/salary/salaryRule) 可分项配置，[薪酬方案](oa.html#/salary/salaryAccount?tab=薪酬方案) 可选择适用人员与工资条项目。[个税](oa.html#/salary/individualTax) 分开管理个税、专项附加扣除和报税主体。批量算税演示使用同月个税记录，规则配置用于交互演示，不能作为实际计薪或申报依据。

示例人员和业务数据在本地生成。更改保存在当前浏览器的 `localStorage`，键名前缀为 `weid.oa.v1.`。不同浏览器、文件路径和访问地址之间的数据可能各自独立。请使用虚构信息演示，避免录入真实的人员、账户和薪资信息。密码字段不落盘，简历等附件只记录文件名。导入导出使用 UTF-8 CSV，导入时可先下载对应页面的模板。

钉钉、BI、业务系统同步、消息、审批、权限及发薪均仅在原型内演示。薪酬、绩效和个税数据用于展示页面与操作流程。

## 目录与维护位置

| 文件 | 职责 |
| --- | --- |
| `oa.html`、`css/app.css` | 页面外框、导航、首页、颜色和尺寸变量 |
| `js/app.js` | 菜单分组、哈希路由、按需加载、本地存储入口 |
| `css/ui.css`、`js/ui.js` | 查询控件、页签、表单、弹窗、抽屉、人员与部门选择器 |
| `js/list.js` | 列表配置、分组表头、分页、批量操作、CSV 导入、数据增量保存 |
| `pages/recruit.js` | 招聘需求、候选人、日程、报表、编制 |
| `pages/people.js` | 员工档案与入职、调动、离职 |
| `pages/attendance.js`、`pages/leave.js` | 考勤、排班、打卡、假期类型与余额 |
| `pages/pay.js`、`pages/pay-forms.js` | 计薪、社保、个税、核算、薪资异动审批，后者仅在编辑计薪规则或薪酬方案时加载 |
| `pages/sheets.js`、`pages/performance.js` | 工资与绩效单、核对、发放、数据源、薪酬包及报表 |
| `pages/system.js` | 统一账户、岗位、部门、企业、菜单、角色与字段 |

首页仅加载入口样式和导航脚本。进入业务页时再并行加载公共控件、列表和所需模块，同一路径在当前文档内复用。各模块只注册渲染函数，进入对应路由时才初始化页面数据。

## 新增与调整页面

1. 在 `js/app.js` 的 `groups` 中配置页面名称、路径和所属模块。分组下的页面默认使用该组的业务文件。独立详情和编辑页登记到 `children`，通过 `navigate(名称, 参数)` 打开，不会重复出现在菜单和权限树。
2. 在对应业务文件中使用 `register(页面名称, () => 配置对象)`。自定义页面参照 `handlers.考勤规则`。普通列表主要配置 `filters`、`cols`、`rows`、`tools`、`ops` 与 `actions`。
3. 字段按空格分隔，也可传数组。通过 `!姓名` 标识必填，`部门:@部门` 打开单选，`人员:@+人员` 打开多选，`日期:quick` 提供快捷日期区间，`状态:~启用|禁用` 使用单选组。选项集在 `js/ui.js` 的 `choices` 中统一维护。
4. 简单表单使用 `edit()`，复杂页面用 `dialog()`，确认操作用 `confirm()`。每层表单独立，提交回调返回 `false` 可保留当前层。调用 `c.save()` 或 `c.update()` 后刷新列表。多个视图操作同一批数据时使用相同的 `store` 和稳定行标识。
5. 同一数据集内切换条件可用 `tabs`。不同数据集或独立表单使用 `views()`，参见排班组和个税。按月保存的个人排班使用月份和人员组成的标识，保留旧记录的读取逻辑。
6. 调整后检查页面直达、搜索重置、数据保存、二级弹窗取消与返回。仅修改 OA 目录即可。
