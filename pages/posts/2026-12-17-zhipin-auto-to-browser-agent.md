---
title: 从 zhipin-auto 到 Browser Agent：浏览器自动化该选哪条技术路线？
lang: zh
excerpt: 从 zhipin-auto 的 Chrome 扩展实现出发，对比 Claude Code、Playwright MCP、Playwright SDK 与 CLI + Skills。结合真实代码问题和 Huhu 的架构取舍，讨论浏览器自动化的技术边界、产品形态与长期学习方向。
tags:
  - 浏览器自动化
  - Chrome Extension
  - Playwright
  - MCP
  - AI Agent
  - Huhu
---

# 从 zhipin-auto 到 Browser Agent：浏览器自动化该选哪条技术路线？

最近围绕 Huhu，我连续研究了两个问题：

1. 现有的 \`zhipin-auto\` Chrome 插件，与 Claude Code + Playwright MCP 控制浏览器相比，哪种技术更先进？如果把视野从 BOSS 直聘扩大到各种网站，哪种方案更值得长期学习？
2. Huhu 能不能继续保留 Chrome 插件的产品形态，只把底层浏览器控制替换成 Playwright SDK？如果能做，是否值得现在重构？

这两个问题看起来都在讨论浏览器自动化，实际上关注点并不一样。第一个问题讨论技术能力和发展方向，第二个问题讨论产品交付、运行环境和工程成本。

先说结论：

**Chrome Extension、Playwright 和 AI Agent 不是简单的替代关系。** Chrome Extension 擅长提供贴近用户当前浏览器的产品体验；Playwright 擅长提供成熟、可测试的浏览器自动化能力；AI Agent 擅长理解任务、分析页面内容和处理不完全确定的流程。

真正值得研究的方向不是把其中一个工具包装成万能方案，而是理解它们各自解决什么问题，再根据产品场景组合。

---

## 一、先看两个方案分别是什么

### 1. zhipin-auto：面向单一业务的 Chrome RPA

\`zhipin-auto\` 是一套针对 BOSS 直聘页面开发的浏览器扩展。它不是通用浏览器自动化框架，而是把招聘业务流程、页面读取、规则筛选和任务执行组织在一起。

项目的主要技术组成如下：

| 技术 | 主要职责 |
| --- | --- |
| Chrome Extension Manifest V3 | 插件运行框架与权限声明 |
| Service Worker | 后台任务调度 |
| Content Script | 页面交互、悬浮窗和页面数据读取 |
| Chrome Scripting API | 向页面注入脚本 |
| Chrome Debugger API | 与浏览器调试协议交互 |
| Chrome DevTools Protocol（CDP） | 浏览器底层控制协议 |
| DOM API | 读取候选人卡片和详情 |
| JavaScript 规则匹配 | 按公司、技能等条件筛选 |
| Chrome Storage | 保存配置、日志、统计和去重数据 |

它的执行过程可以概括为：

\`\`\`mermaid
flowchart TD
    A["HR 配置筛选条件"] --> B["插件主面板"]
    B --> C["后台任务调度"]
    C --> D["读取候选人列表"]
    D --> E{"是否符合初步条件"}
    E -->|否| F["跳过"]
    E -->|是| G["读取详情并二次匹配"]
    G --> H{"是否符合条件"}
    H -->|否| F
    H -->|是| I["进入待处理队列"]
    I --> J["预览或执行"]
    J --> K["记录状态与日志"]
    F --> C
    K --> C
\`\`\`

它的优势是流程明确、执行成本低、产品形态直接。HR 安装插件后，在熟悉的招聘页面中完成配置和查看，不需要理解 Agent、MCP 或命令行。

但它的决策能力主要来自开发者预先写好的规则。比如配置 Java、Spring Boot、Redis，程序会按照字符串匹配逻辑判断候选人信息是否命中。它不会天然理解候选人是否真的做过 Java 生产项目，也不会自动理解“没有 Java 项目经验”这样的否定语义。

### 2. Claude Code + Playwright MCP：让 Agent 使用浏览器工具

这套方案的重点不是换了一种鼠标点击方式，而是把浏览器能力开放给 AI Agent。

\`\`\`mermaid
flowchart TD
    A["用户自然语言任务"] --> B["Claude Code"]
    B --> C["模型理解与任务规划"]
    C --> D["MCP 工具调用"]
    D --> E["Playwright MCP Server"]
    E --> F["Playwright"]
    F --> G["浏览器与网页"]
    G --> H["页面快照和执行结果"]
    H --> B
    B --> I{"任务是否完成"}
    I -->|否| C
    I -->|是| J["整理结果"]
    I -->|需要确认| K["人工确认"]
    K --> C
\`\`\`

这里有几个概念需要分开：

| 组件 | 负责什么 |
| --- | --- |
| Claude 模型 | 理解目标、分析信息、规划下一步 |
| Claude Code | 管理任务上下文、工具调用和执行过程 |
| MCP | 约定模型与外部工具之间的通信方式 |
| Playwright MCP | 将浏览器能力包装成 Agent 可调用的工具 |
| Playwright | 实际执行浏览器操作 |

例如，在一个公司授权使用的招聘管理系统中，用户可以要求：

> 查看这批候选人的工作经历，整理他们参与过的 Java 后端项目，标记缺少证据的地方，最后生成一份供 HR 复核的清单。

Agent 可以读取页面、理解工作经历、提取项目证据、标注信息不足之处，再组织成结构化结果。这里的价值是根据任务目标和页面上下文动态决定下一步，而不是每一种页面情况都要提前写死在流程里。

---

## 二、谁的浏览器控制技术更高级？

不能只看产品名字，需要拆到浏览器控制层。

### 1. 两者在 Chromium 底层存在技术重叠

\`zhipin-auto\` 使用 Chrome Debugger API 与 CDP 交互；Playwright 的 Chromium 实现也会使用 CDP 等浏览器通信机制。

以鼠标输入为例，两个实现都可能最终落到 Chromium 的输入事件接口。也就是说，不能因为 Playwright 是一个成熟框架，就认为它在所有底层动作上都比 Chrome 扩展先进一个层级。

可以把关系简化为：

\`\`\`mermaid
flowchart TD
    subgraph A["Chrome Extension"]
        A1["业务规则"]
        A2["Chrome API"]
        A3["Debugger API"]
        A1 --> A2 --> A3
    end
    subgraph B["Playwright"]
        B1["测试或自动化代码"]
        B2["Playwright API"]
        B3["Chromium 适配层"]
        B1 --> B2 --> B3
    end
    A3 --> C["CDP 等浏览器通信能力"]
    B3 --> C
    C --> D["Chromium 浏览器"]
    D --> E["网页"]
\`\`\`

共享部分底层协议，不代表两者的运行环境、权限、生命周期和执行语义完全一样。它只说明不能仅凭“使用了哪种输入接口”判断技术高低。

### 2. Playwright 的优势在工程抽象

Playwright 的价值主要体现在它把大量重复的浏览器自动化工作封装成了稳定 API。

| 能力 | 手写 Chrome API / DOM | Playwright |
| --- | --- | --- |
| 元素定位 | 自己编写 DOM 查询 | Locator |
| 元素等待 | 自己处理轮询和超时 | 自动等待与显式等待 |
| 元素可操作性 | 自行判断 | Actionability 检查 |
| iframe | 手动管理 Frame | FrameLocator |
| 多标签页 | 使用 Tabs API 管理 | BrowserContext / Page |
| 断言 | 自行开发 | 可重试断言 |
| 执行回放 | 自行记录 | Trace Viewer |
| 自动化测试 | 需要自行搭建 | Playwright Test |
| 多浏览器 | 主要面向 Chrome | Chromium、Firefox、WebKit |

例如，传统代码可能使用固定等待：

\`\`\`javascript
await sleep(3000);
document.querySelector('.save-btn').click();
\`\`\`

这种方式假设三秒后按钮一定可用。但异步页面有时两秒就完成，有时需要十几秒。

Playwright 可以围绕元素状态执行操作，并通过断言检查页面反馈：

\`\`\`typescript
const saveButton = page.getByRole('button', {
  name: '保存草稿',
});

await saveButton.click();

await expect(
  page.getByText('草稿保存成功'),
).toBeVisible();
\`\`\`

它减少了重复编写等待、定位和断言代码的工作，也让自动化流程更容易调试和回归。

**因此，Playwright 更成熟的地方是浏览器自动化工程体系，而不是它天然拥有更“真人”的点击方式。**

---

## 三、AI 控制浏览器，不等于浏览器操作更像真人

讨论浏览器自动化时，经常会把“技术先进”“不容易被识别”和“能够绕过风控”混为一谈。这几个概念并不等价。

### 1. 需要区分三个问题

| 问题 | 实际含义 |
| --- | --- |
| 浏览器操作是否执行成功 | 浏览器是否完成了点击、输入、导航等动作 |
| 网站是否识别出自动化 | 网站是否判断当前访问或操作具有自动化特征 |
| 平台是否允许该行为 | 当前账号、数据访问和业务操作是否符合平台规则 |

没有出现验证码，不代表网站没有识别自动化；识别出自动化，也不必然意味着行为违规。公司授权的自动化测试可以被明确识别为自动化，但仍然是合规的测试行为。

### 2. 网站的风险判断不只看鼠标

公开的反自动化产品说明表明，网站可以综合浏览器环境、请求与会话、交互行为、账号和业务记录等信息进行风险判断。

\`\`\`mermaid
flowchart TD
    A["访问网站"] --> B["浏览器与客户端环境"]
    A --> C["请求与会话信息"]
    A --> D["页面交互行为"]
    A --> E["账号与业务记录"]
    B --> F["综合风险判断"]
    C --> F
    D --> F
    E --> F
    F --> G{"处理结果"}
    G --> H["正常访问"]
    G --> I["附加验证"]
    G --> J["限制功能或人工审核"]
    G --> K["暂停或终止服务"]
\`\`\`

这只是对公开机制的概括，不代表某个招聘平台的内部风控架构。

Cloudflare、Google reCAPTCHA、AWS WAF 等公开资料都说明，自动化识别并不是简单判断鼠标是否移动、点击间隔是否随机。网站还可以结合请求、会话和业务上下文进行风险评估。

所以，**不能根据 Chrome Extension、Playwright、MCP 或 AI 这些工具名称，得出哪个更不容易被平台识别的结论。** 目前没有可靠的跨站实测数据支持这种排名，也不应该把技术选型建立在规避平台检测上。

对于第三方网站，尤其是招聘、社交、电商等涉及用户数据和对外沟通的系统，应先确认平台授权范围。使用浏览器自动化工具不会自动获得数据访问或业务操作权限。

---

## 四、源码审查：zhipin-auto 的问题不只是浏览器操作

这次比较并没有停留在技术概念。我重新检查了 \`zhipin-auto\` 的任务流程和规则匹配代码，并用虚构候选人数据做了离线验证。

这些问题很重要，因为它们说明：**浏览器自动化系统的可靠性，往往取决于业务状态和结果确认，而不只是点击能力。**

### 1. 关键词匹配不等于理解简历

原项目使用字符串包含关系进行技能匹配，逻辑类似：

\`\`\`javascript
if (skillText.includes(w.toLowerCase())) {
  skillHit = true;
  hitWords.push(w);
}
\`\`\`

这类实现简单、成本低，但会产生语义误判。

| 筛选条件 | 虚构候选人信息 | 可能结果 |
| --- | --- | --- |
| Java | 熟悉 JavaScript | 误命中 |
| Java | 没有 Java 生产项目经验 | 误命中 |
| 某公司工作经历 | 曾参与该公司的客户项目 | 可能误命中 |
| Java、Redis | 只具备 Java，缺少 Redis | 取决于 AND 规则定义 |

这里需要明确 AND 的业务含义。原逻辑中，公司维度和技能维度同时满足，并不一定代表每个技能关键词都必须全部命中。如果 HR 将 AND 理解成“Java 和 Redis 都必须具备”，程序的实际行为就可能与预期不一致。

AI 在这里有实际价值：辅助理解上下文、识别否定语义、提取工作经历证据。但模型结果仍然应该提供依据，并由 HR 复核，而不是把模型判断直接当成事实。

### 2. 点击成功，不代表业务成功

原项目有一类逻辑：浏览器点击动作返回成功后，立即增加成功计数并记录“打招呼成功”。

问题在于，点击只是客户端动作。后面仍可能发生网络异常、权限不足、请求失败或业务状态未更新。

更合理的状态应该区分：

\`\`\`mermaid
flowchart TD
    A["准备执行"] --> B["发起操作"]
    B --> C{"是否获得业务结果"}
    C -->|明确成功| D["记录已确认成功"]
    C -->|明确失败| E["记录失败"]
    C -->|无法确认| F["标记结果未知"]
    F --> G["人工核对"]
    G --> D
    G --> E
\`\`\`

如果没有业务回执，就不应该把“点击命令执行完成”写成“业务操作成功”。

这个问题换成 Playwright MCP 也不会自动消失。AI 调用了点击工具，工具返回没有报错，并不代表对方系统已经完成了业务处理。

### 3. 试运行污染正式运行数据

离线模拟还发现，原项目在区分试运行和正式执行之前，就可能把候选人写入持久化去重记录。

结果是：

1. HR 开启试运行。
2. 候选人匹配成功并被高亮。
3. 候选人 ID 已经进入去重记录。
4. HR 关闭试运行，再次执行。
5. 候选人因为已经存在于去重记录中而被跳过。

试运行本来只是检查筛选条件，却影响了正式运行。

试运行和正式执行应该有明确的数据边界。预览结果可以展示和复核，但不应该未经设计就改变正式执行的去重状态。

### 4. 试运行数量限制可能失效

当目标数量设置为 1 时，如果试运行不会增加正式成功次数，而主循环又使用成功次数作为退出条件，就可能继续处理超过目标数量的候选人。

这说明任务循环需要区分：

- 已扫描数量
- 匹配数量
- 已尝试数量
- 已确认成功数量
- 失败数量
- 结果未知数量

不能用一个“成功数”承担所有流程控制职责。

### 5. 换框架也解决不了业务状态问题

| 问题 | Playwright 能否直接解决 | AI 能否直接解决 |
| --- | --- | --- |
| 元素定位不稳定 | 能改善 | 可以辅助分析 |
| 异步页面等待 | 能改善 | 通常不需要 AI |
| Java 与 JavaScript 误匹配 | 不能 | 可以辅助语义判断 |
| 否定语义误判 | 不能 | 可以改善 |
| 试运行污染正式数据 | 不能 | 不能 |
| 重复操作 | 需要业务设计 | 需要业务设计 |
| 业务成功状态确认 | 提供断言工具 | 仍需要可信业务证据 |
| 平台授权 | 不能 | 不能 |

这也是我不建议把“换成 Playwright”当作 Huhu 架构升级目标的原因。

---

## 五、跨网站场景：什么时候该用哪种技术？

把视野从 BOSS 直聘扩大到招聘、电商、ERP、SaaS 等网站后，选型需要看任务是否固定、是否高频、是否有 API，以及用户需要什么样的产品体验。

### 场景一：HR 日常招聘助手

**更适合 Chrome Extension + 明确规则 + AI 辅助分析。**

HR 每天都在招聘网站工作，最自然的体验是在当前页面打开插件，查看岗位上下文、候选人匹配依据和待复核信息。

一个合理的流程是：

1. HR 设置岗位要求。
2. 插件展示明确的筛选条件。
3. 程序检查确定性条件。
4. AI 辅助提取项目经历和相关证据。
5. 对无法确认的信息进行标记。
6. HR 自主决定后续沟通。

如果让 HR 每天打开 Claude Code，在终端输入任务，再等待模型操作浏览器，未必比插件更好用。

产品入口和底层自动化框架是两个独立的设计问题。

### 场景二：跨境电商 Listing 多平台检查

假设运营希望检查一批家具商品在 Amazon、Walmart、Home Depot 等平台的标题、材质、尺寸和描述是否一致。

如果使用传统插件，需要分别适配每个平台的页面结构和字段展示方式。

AI Agent + Playwright 可以在授权范围内读取不同页面，把不同表达形式的字段整理成统一结构，并辅助发现语义差异。

例如：

| 平台 | 页面字段 | 展示内容 |
| --- | --- | --- |
| Amazon | Material | Solid Wood |
| Walmart | Construction | Engineered Wood |
| Home Depot | Frame Material | Solid Wood |

AI 可以辅助发现描述不一致，但不能仅凭文字差异就断定商品事实错误，还需要回到产品资料或可信数据源核对。

如果任务是每天处理上万条 Listing，我会优先考虑平台官方 API、企业已有数据和批量处理程序。AI 更适合语义分析和异常解释，程序更适合稳定的数据处理。

### 场景三：NetSuite、ERP 等企业后台

假设财务需要每周检查采购订单、入库记录和发票记录，找出数量与金额不一致的订单。

优先级应该是：

1. 有授权 API，优先使用 API。
2. 没有 API，但有授权的网页操作入口，可以评估 Playwright。
3. 把数据整理成统一结构。
4. 使用确定性程序完成金额、数量和状态核对。
5. AI 辅助解释异常原因。
6. 财务人员复核后再决定后续动作。

\`\`\`mermaid
flowchart TD
    A["财务提出核对任务"] --> B["Agent 理解目标"]
    B --> C{"是否有可用 API"}
    C -->|有| D["调用授权 API"]
    C -->|没有| E["Playwright 操作授权后台"]
    D --> F["统一数据结构"]
    E --> F
    F --> G["程序执行确定性核对"]
    G --> H["AI 分析异常原因"]
    H --> I["生成差异报告"]
    I --> J["财务人员复核"]
\`\`\`

这个组合比“所有事情都交给模型点击”更可靠。

### 场景四：AgentKit 自动化开发与验收

这是 Playwright 对日常研发最直接的价值之一。

开发者可以让 Claude Code 读取实施计划和原型，完成代码修改，再让 Playwright 执行可重复的 E2E 验收。

例如：

- 打开 Listing 工作台。
- 选择测试商品。
- 生成 Listing。
- 检查必填字段和中文对照。
- 验证平台规则。
- 应用部分候选内容。
- 刷新页面，检查数据是否一致。
- 发现问题后修复，并把问题沉淀成回归测试。

\`\`\`mermaid
flowchart TD
    A["读取实施计划与原型"] --> B["Claude Code 开发"]
    B --> C["启动测试环境"]
    C --> D["Playwright 执行验收"]
    D --> E["检查页面和业务结果"]
    E --> F{"是否通过"}
    F -->|否| G["分析截图和执行轨迹"]
    G --> H["修复代码"]
    H --> D
    F -->|是| I["保存测试用例与验收报告"]
\`\`\`

这类任务有明确的测试环境和预期结果，适合 Playwright。AI 负责开发和分析，测试脚本负责稳定复现和判断。

### 场景五：多个陌生网站的临时任务

如果需要在几个授权的供应商门户中临时查看产品资料、下载说明书、整理尺寸并标记缺失字段，为每个网站开发一套插件可能不划算。

Claude Code + Playwright MCP 可以先理解页面，再根据当前任务探索操作路径。某条流程如果后续会高频重复，再把它固化为经过测试的脚本或业务工具。

这类“低频、跨站、流程不完全固定”的任务，是 MCP + Agent 比固定插件流程更容易体现价值的地方。

---

## 六、不要只盯着 Playwright MCP：SDK、MCP、CLI + Skills 各有位置

如果准备长期学习，我建议先掌握 Playwright SDK，再理解 MCP 和 CLI。它们解决的问题并不相同。

| 维度 | Playwright SDK | Playwright MCP | Playwright CLI + Skills |
| --- | --- | --- | --- |
| 操作主体 | 程序代码 | AI Agent 通过工具操作 | Agent 或脚本 |
| 调用方式 | 编程 API | MCP 工具协议 | 命令行 |
| 是否必须使用模型 | 否 | 通常是 | 否 |
| 固定流程 | 很适合 | 可以完成，但有额外调用成本 | 适合 |
| 探索未知页面 | 需要编写代码 | 很适合 | 适合 |
| 自动化测试 | 很适合 | 可辅助探索和生成 | 适合 |
| 企业系统集成 | 很适合 | 适合 Agent 调用 | 适合工具化 |
| Token 成本 | 不使用模型时没有 | 取决于快照和调用轮次 | 通常可以较低 |

Playwright SDK 是浏览器自动化的基础能力。理解 Browser、Context、Page、Locator、Frame、等待、断言和 Trace 之后，再学习 MCP，就容易看清 MCP 只是在 Agent 与浏览器能力之间增加了一层标准化工具接口。

CLI + Skills 则更适合编码 Agent 等场景：通过命令和技能说明按需使用工具，减少不必要的上下文。具体选型仍要结合任务是否需要持续浏览器状态、页面探索和多轮交互。

我的学习顺序是：

1. Playwright SDK：先掌握浏览器自动化本身。
2. CDP：理解 Chrome 内部通信和浏览器控制边界。
3. Chrome Extension：理解扩展权限、Content Script 和 Service Worker。
4. Playwright MCP：理解如何把浏览器能力提供给 Agent。
5. CLI + Skills：理解如何以更轻量的方式向编码 Agent 提供工具能力。

---

## 七、回到 Huhu：插件形态能否保留，底层换成 Playwright？

技术上可以组合，但标准 Playwright SDK 不能直接当作 Chrome Extension Service Worker 中的普通依赖使用。

Huhu 当前是一个轻量 Chrome 插件，核心代码规模约 1,230 行。主要由 Popup、Overlay、Background、Content、规则匹配、任务状态和页面读取等模块构成。项目已经使用 Playwright 做独立测试，但没有把它放进用户安装包作为运行时依赖。

这里有三种实现路线。

### 方案 A：Chrome 插件 + 本地 Playwright 服务

\`\`\`mermaid
flowchart TD
    subgraph EXT["Huhu Chrome Extension"]
        A["主面板"]
        B["悬浮窗"]
        C["任务管理"]
        D["业务规则与状态"]
    end
    subgraph LOCAL["本地程序"]
        E["Native Messaging Host"]
        F["Node.js Runtime"]
        G["Playwright SDK"]
    end
    subgraph BROWSER["浏览器"]
        H["用户选择的浏览器会话"]
        I["业务页面"]
    end
    A --> C
    B --> C
    C <--> D
    C <-->|"Native Messaging"| E
    E --> F
    F --> G
    G --> H
    H --> I
\`\`\`

插件继续负责配置、任务状态、日志和 UI；本地程序负责浏览器会话管理和 Playwright 操作。

**优点：**

- 使用官方 Playwright SDK。
- 元素定位、自动等待、页面管理和测试能力成熟。
- 后续可以扩展到多个授权业务系统。
- 本地程序可以管理较复杂的长任务。
- 更容易与 Agent、MCP 和 Skills 结合。

**缺点：**

- HR 不再只安装一个插件。
- 需要开发本地安装包、升级和卸载流程。
- 需要处理 Native Messaging 注册、版本兼容和通信中断。
- 还要设计本地程序与用户当前浏览器会话之间的连接方式。
- 企业电脑可能存在软件安装权限限制。

Chrome Native Messaging 解决的是扩展与本地应用之间的通信问题，并不自动解决本地应用如何连接用户当前标签页的问题。浏览器连接方式还需要单独设计和验证。

**评价：技术可行性高，但对当前 Huhu 的产品交付增加了明显成本。** 如果未来 Huhu 要发展为企业级桌面自动化产品，这条路线值得重新评估。

### 方案 B：插件内部使用 Playwright-CRX

社区项目 [playwright-crx](https://github.com/ruifigueira/playwright-crx) 尝试在 Chrome Extension 环境中提供 Playwright 风格的能力，通过 Chrome Debugger API 实现浏览器通信。

\`\`\`mermaid
flowchart TD
    A["Popup 主面板"] --> C["Background"]
    B["Overlay 悬浮窗"] --> C
    C --> D["任务与业务状态"]
    C --> E["页面适配"]
    E --> F["Playwright-CRX"]
    F --> G["Chrome Debugger API"]
    G --> H["当前标签页"]
    H --> I["页面结果"]
    I --> E
\`\`\`

**优点：**

- 可以保留 Chrome 插件产品形态。
- 不需要额外部署 Node.js 本地服务。
- 可以复用部分 Playwright 风格的定位和等待 API。
- 用户安装流程相对简单。

**缺点：**

- 依赖社区维护的适配层，不等同于官方 Node.js SDK 的完整能力。
- 需要持续关注 Chrome、Playwright 内部实现和扩展 API 的兼容性。
- 依赖 Chrome Debugger API，会改变插件权限设计。
- 如果上游停止维护，可能需要自行维护适配代码。
- 不一定能减少多少业务逻辑。

Huhu 当前试运行包只声明 \`activeTab\`、\`scripting\` 和 \`storage\` 等权限，并且有测试检查权限清单。接入 Debugger API 会改变现有权限边界，需要重新评估产品影响。

**评价：值得做独立技术预研，但不建议现在就作为生产环境核心依赖。**

### 方案 C：保留原生 Chrome API，吸收 Playwright 的工程设计

这是当前更适合 Huhu 的方案。

\`\`\`mermaid
flowchart TD
    subgraph UI["产品交互"]
        A["Popup"]
        B["Overlay"]
    end
    subgraph CORE["业务逻辑"]
        C["任务控制"]
        D["规则匹配"]
        E["状态与存储"]
        F["结果核对"]
    end
    subgraph PAGE["页面适配"]
        G["业务页面适配器"]
        H["页面状态等待"]
        I["DOM 读取与展示"]
    end
    subgraph QA["开发与验收"]
        J["Playwright SDK"]
        K["本地模拟页面"]
        L["自动化回归"]
    end
    A --> C
    B --> C
    C --> D
    C <--> E
    C --> G
    G --> H
    G --> I
    G --> F
    J --> K
    J --> L
    L -.-> A
    L -.-> G
\`\`\`

不急着换浏览器控制框架，而是先处理当前代码真正存在的问题：

- 将页面读取、详情读取和等待逻辑拆清楚。
- 页面等待支持超时和取消。
- 页面刷新或重新渲染后，重新核对业务对象身份。
- 试运行与正式运行数据隔离。
- 区分已匹配、已尝试、已确认成功、失败和结果未知。
- 建立可重复执行的 Playwright E2E 回归测试。

当前项目只有一个主要业务页面适配实现，暂时没有必要为了“可扩展”就创建一整套 BrowserEngineFactory、AbstractBrowserDriver、BrowserStrategyManager。抽象应该由实际重复出现的需求推动，而不是提前堆出来。

---

## 八、Huhu 最值得优先解决的不是浏览器框架，而是业务契约

在审查 Huhu 当前代码时，还有一个比替换 Playwright 更值得优先处理的问题：预览和后续复核之间的身份关联。

预览阶段为了不把候选人的原始标识传到后台，会生成临时编号。这个设计有隐私方面的考虑，但预览和复核必须对这个编号的含义有一致约定。

否则就会出现这种情况：

- 页面原始对象使用标识 A。
- 预览结果生成临时标识 R7。
- 后台记录的是 R7。
- 复核时却拿 A 去查找 R7。
- 两边无法关联，最终候选人被跳过。

这不是 Playwright 的 Locator 能自动修复的问题。Locator 负责重新定位元素，不负责证明新定位到的元素仍然是之前那个人。

我会明确以下规则：

1. 临时编号只在本轮预览范围内有效。
2. 页面负责维护临时编号与当前对象的对应关系。
3. 页面刷新、岗位切换或对应关系丢失时，当前预览失效。
4. 后台只保存完成任务所需的最少信息。
5. 需要跨任务判断历史状态时，使用获准的业务记录重新核对。
6. 无法确认对象身份或操作结果时，停止并交给用户核对。

这类业务契约比更换元素定位 API 更重要。

---

## 九、三种方案的综合评价

以下评分是结合 Huhu 当前“单站点、轻量插件、面向普通 HR 用户”的目标给出的工程判断，不是性能测试，也不代表平台风控识别率。

| 评价维度 | 原生 Chrome API | Playwright-CRX | 本地 Playwright SDK |
| --- | ---: | ---: | ---: |
| 保留插件形态 | 10 | 10 | 9 |
| 用户安装便利性 | 10 | 9 | 5 |
| 浏览器操作抽象 | 6 | 8 | 10 |
| 页面异步处理 | 7 | 8 | 10 |
| 多平台扩展潜力 | 6 | 8 | 9 |
| 现有代码复用 | 10 | 7 | 6 |
| 依赖可控性 | 10 | 5 | 8 |
| 调试复杂度 | 9 | 6 | 6 |
| 部署维护便利性 | 10 | 7 | 4 |
| Agent 集成潜力 | 6 | 7 | 10 |
| 当前 Huhu 适配度 | **10** | **7** | **5** |
| 长期通用技术价值 | 8 | 7 | **10** |

从表格可以看出，没有一个方案在所有维度上都占优。

如果目标是让 HR 继续使用轻量插件，原生扩展更合适；如果目标是构建通用浏览器自动化运行时，官方 Playwright SDK 更值得投入；如果希望只在扩展内使用 Playwright 风格 API，可以研究 Playwright-CRX，但必须把第三方依赖和权限成本算进去。

---

## 十、最终决策：产品路线和个人学习路线分开

我对 Huhu 当前产品的建议，与对长期技术学习的建议并不相同。

### Huhu 当前应该怎么做

| 事项 | 决策 |
| --- | --- |
| 保留 Chrome 插件形态 | 确定 |
| 保留主面板和悬浮窗 | 确定 |
| 当前浏览器操作 | 保留原生 Chrome API |
| 完善预览与复核身份关联 | 必须 |
| 完善业务回执与未知状态处理 | 必须 |
| 整理页面等待、取消和异常处理 | 建议 |
| 使用 Playwright 建立 E2E 验收 | 建议 |
| Playwright-CRX 独立技术验证 | 可以做 |
| 立即全面接入 Playwright-CRX | 暂缓 |
| 立即增加本地 Node.js 服务 | 暂缓 |
| 把 Claude Code 作为 HR 的运行依赖 | 不建议 |
| 引入多智能体系统 | 当前没有必要 |

### 什么情况下值得正式重构？

当以下条件逐渐出现时，再重新评估：

- Huhu 已经需要支持多个获得授权的业务系统。
- 不同页面适配器重复实现大量浏览器操作代码。
- 多窗口、异步加载和页面状态恢复已经成为主要维护成本。
- 用户能够接受安装本地配套程序。
- 浏览器自动化能力需要复用于 Huhu 以外的产品。
- 对照实验表明 Playwright 明显降低了维护成本，同时没有破坏产品体验和权限边界。

### 长期学习应该怎么安排

结合全栈开发背景和向 AI 工程、FDE 方向发展的目标，我建议把学习重点放在 Browser Agent，而不是只研究某个浏览器插件。

| 学习方向 | 建议投入 | 目标 |
| --- | ---: | --- |
| Playwright SDK + TypeScript | 30% | 掌握浏览器自动化工程 |
| AI Agent 与工具调用 | 25% | 掌握规划、执行、反馈和人工介入 |
| CDP 与浏览器原理 | 15% | 理解浏览器内部机制 |
| Chrome Extension | 15% | 掌握浏览器产品开发 |
| MCP、CLI、Skills | 10% | 掌握 Agent 工具集成 |
| 自动化安全与权限治理 | 5% | 建立企业应用边界 |

可以分成四个实践阶段：

**阶段一：浏览器自动化基础**

学习 DOM、Accessibility Tree、Browser、Context、Page、Locator、FrameLocator、自动等待、断言、文件上传下载、多标签页和 Trace Viewer。

实践项目：为 AgentKit Listing 工作台建立完整的 E2E 验收体系。

**阶段二：浏览器内部机制**

学习 Manifest V3、Service Worker 生命周期、Content Script、JavaScript 执行上下文、CDP、浏览器权限模型和页面生命周期。

实践项目：完善 Huhu 的插件架构和业务状态管理。

**阶段三：AI Browser Agent**

学习 Playwright MCP、CLI、Skills、Tool Calling、页面上下文管理、任务失败恢复、HITL 和提示词注入防护。

实践项目：构建一个能够辅助验收 AgentKit 功能的浏览器 Agent。

**阶段四：企业级 Agent 工程**

继续研究 API 优先、浏览器自动化补充、任务幂等、执行结果验证、长任务暂停与恢复、操作审计、模型成本控制和浏览器环境隔离。

实践项目：把浏览器能力作为 AgentKit 可复用的工具，而不是绑定在某一个业务插件中。

---

## 十一、结语：不要为了技术升级，牺牲产品体验

回到最初的问题：\`zhipin-auto\` 和 Claude Code + Playwright MCP，哪种技术更高级？

如果比较固定业务流程的执行效率、运行成本和产品体验，专用 Chrome 插件有自己的优势；如果比较跨网站适配、浏览器自动化工程能力和 AI 任务执行，Playwright + Agent 更有发展空间。

但它们不是二选一。

我更愿意把这件事拆成三个层次：

- **产品层：** Chrome Extension 解决用户从哪里使用、如何配置和查看结果。
- **自动化层：** Playwright 或 Chrome 原生 API 负责浏览器操作。
- **智能层：** AI Agent 理解任务、分析页面内容、组织步骤，并在必要时请求人工确认。

对于 Huhu，当前阶段继续保留 Chrome 插件形态，先修复业务状态、身份关联和结果确认问题，再用 Playwright 做自动化验收，是投入产出比更合理的选择。

对于长期技术发展，Playwright SDK、CDP 和 Browser Agent 值得持续深入学习。未来如果多个业务都需要浏览器自动化，再把这部分能力沉淀为 AgentKit 的通用工具。

**真正有价值的架构，不是把最新的技术全部装进去，而是让每种技术出现在它最能解决问题的位置。**

---

## 参考资料

- [zhipin-auto 源码仓库](https://github.com/neilyoli/zhipin-auto)
- [Huhu 源码仓库](https://github.com/neilyoli/huhu)
- [Playwright 官方文档](https://playwright.dev/docs/intro)
- [Playwright Locator](https://playwright.dev/docs/locators)
- [Playwright Actionability](https://playwright.dev/docs/actionability)
- [Playwright Test Assertions](https://playwright.dev/docs/test-assertions)
- [Playwright MCP](https://github.com/microsoft/playwright-mcp)
- [Chrome Extensions Manifest V3](https://developer.chrome.com/docs/extensions/develop/migrate/what-is-mv3)
- [Chrome Native Messaging](https://developer.chrome.com/docs/extensions/develop/concepts/native-messaging)
- [Chrome Debugger API](https://developer.chrome.com/docs/extensions/reference/api/debugger)
- [Cloudflare Bot Detection Engines](https://developers.cloudflare.com/bots/concepts/bot-detection-engines/)
- [Google reCAPTCHA v3](https://developers.google.com/recaptcha/docs/v3)
- [AWS WAF Bot Control](https://docs.aws.amazon.com/waf/latest/developerguide/waf-bot-control.html)
- [BOSS 直聘用户协议](https://about.zhipin.com/agreement?id=registerprotocol)

> 说明：文中涉及的源码问题来自对指定仓库版本的代码审查和虚构数据离线模拟；Playwright 的能力判断参考官方文档。本文没有进行第三方网站风控绕过测试，也不对任何平台的内部检测策略作推断。技术选型不代表获得第三方平台的数据访问或自动化操作授权。
