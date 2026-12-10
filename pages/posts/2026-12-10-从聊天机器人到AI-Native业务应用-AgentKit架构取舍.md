---
title: 从聊天机器人到 AI Native 业务应用：AgentKit 的架构取舍
lang: zh
excerpt: 从 Listing AI 协作工作台出发，拆解 AgentKit 如何划分平台与业务边界，怎样复用 Agent、Skill、Tool 和 Copilot，以及为什么选择模块化单体而不是动态插件平台。
tags:
  - AI Native
  - AgentKit
  - 软件架构
  - AI Agent
  - 工程实践
---

# 从聊天机器人到 AI Native 业务应用：AgentKit 的架构取舍

最近在做 AgentKit 的 Listing AI 协作工作台。起初看起来像一个前端需求：参考 MagicListing 的 Listing 结果编辑页面，保留右侧 AI 聊天，让运营人员可以边看文案边让 AI 修改。

但真正往下拆，问题很快就不只是页面布局了。

用户点一下标题旁边的「AI 优化」，系统应该怎么知道他只想改标题？AI 返回内容后，应该直接覆盖草稿，还是让用户确认？商品资料在生成过程中发生变化怎么办？Amazon 和 Walmart 的字段不一样，平台规则应该放在哪？以后再做 Meeting、Analytics，是不是又要复制一套聊天和 Agent 运行机制？

这些问题最终指向同一个主题：**AgentKit 到底是一个带聊天功能的业务系统，还是一个能持续承载 AI Native 业务应用的底座？**

我倾向于后者。但这不意味着要把所有东西都做成插件、工作流或通用引擎。下面记录这次设计中的取舍。

## 一、聊天框不是 AI Native 的分界线

先看两种做法。

传统业务应用里，AI 往往只是一个独立功能：

```mermaid
flowchart TD
    U[用户点击生成] --> P[固定 Prompt]
    P --> M[调用模型]
    M --> R[返回文案]
    R --> E[用户手动编辑和保存]
```

这类功能有价值，但业务流程还是由固定按钮和代码预先决定。模型只是其中一个步骤。

Listing AI 协作希望做到的是：

```mermaid
flowchart TD
    U[用户提出目标] --> C[读取当前商品和草稿上下文]
    C --> A[Agent 理解任务]
    A --> S[加载写作 Skill]
    A --> T[调用 Listing Tools]
    T --> V[Java 校验]
    V --> D{是否需要用户确认}
    D -->|需要| H[展示候选或 INPUT 表单]
    D -->|不需要| W[写入允许的空字段]
    H --> W
    W --> UI[页面展示真实业务结果]
```

区别不在于第二张图里多了几个方框，而在于 AI 参与的是一个真实业务对象的操作过程。

例如运营人员说：

> 标题太平了，突出实木材质，但不要改尺寸和颜色。

Agent 需要知道当前处理的是哪条 Material、使用哪个平台、当前标题是什么、商品事实从哪里来。它还要把修改范围控制在 Title，生成后调用确定性校验，最后把修改结果放到候选区。

这时 AI 才不是一个外挂聊天框，而是业务工作流的一部分。

不过，AI Native 也不等于把所有操作交给模型。权限、字符长度、修订号、字段合法性和数据持久化仍然应该由程序负责。

## 二、先把平台和业务分开

AgentKit 已有 Agent、Model、Skill、MCP、Session、Run、SSE 和 INPUT HITL。Listing 不应该再实现一遍这些东西。

我把职责分成三层：

| 层次 | 负责什么 |
|---|---|
| AgentKit 平台 | 模型、Agent、Skill、MCP、Session、Run、权限、工具执行、人工交互 |
| Listing 业务模块 | Material 引用、Listing 草稿、平台规则、内容校验、候选、编辑器 |
| Listing Agent | 理解用户目标，组织 Skill 和 Tool，完成生成、优化和审查 |

依赖关系应该是单向的：

```mermaid
flowchart TB
    P[AgentKit Platform]
    P --> C[共享 Copilot / Runtime / Tool Registry]
    C --> L[Listing Module]
    C --> M[Meeting Module]
    L --> LD[Listing 数据、规则、页面]
    M --> MD[Meeting 数据、规则、页面]
```

平台不应该知道什么是 Listing Title，也不应该知道会议行动项的截止日期。它只需要知道业务模块编码、当前业务资源引用、可信执行身份和可用工具。

反过来，Listing 和 Meeting 可以使用平台能力，但不能直接修改平台内部状态机。

这个边界看起来简单，却能避免很多后续麻烦。比如 Listing 需要一个商品事实检查器，就应该放在 Listing 模块，而不是在 AgentKit 核心里新增一个 `AIContentValidator`，再让 Meeting 也往里面塞自己的校验逻辑。

## 三、Agent、Skill、Tool 不要互相抢工作

这三个概念经常被混在一起。

我的划分是：

- **Agent**：理解目标、决定下一步做什么。
- **Skill**：告诉 Agent 这个业务领域应该怎么做。
- **Tool**：提供受控的业务操作入口。
- **Java Service**：执行最终业务规则和数据写入。

以 Listing 为例：

| 工作 | 由谁负责 |
|---|---|
| 理解“突出实木材质” | Agent |
| 如何写好家具类 Listing | Listing Skill |
| 读取当前草稿 | Listing Tool |
| 计算字符数 | Java Validator |
| 检查用户是否有权修改 | Java Service |
| 保存候选并检查 revision | Listing Service |
| 是否应用修改 | 用户 |

如果让 Skill 自己计算长度，模型可能算错；如果让 Tool 直接写 DAO，业务校验和权限就容易被绕过；如果把所有规则都写在 Agent Instructions 里，后续维护会越来越困难。

专业知识归 Skill，确定性规则归代码，业务操作通过 Service 执行。三者各做各的事。

## 四、字段级 AI 优化，不需要第二套接口

这是这次交互设计里一个很具体的取舍。

我原本可以为标题、五点描述、商品描述分别设计 AI 优化接口。但这样很快会出现两条链路：一条是聊天，一条是字段 AI 请求。

用户从聊天发起优化和从字段按钮发起优化，结果却可能走不同的模型配置、上下文、权限和保存逻辑。

我更倾向于让字段按钮成为聊天快捷入口：

```mermaid
sequenceDiagram
    participant U as 运营人员
    participant E as Listing 编辑区
    participant C as Copilot
    participant A as Listing Agent
    participant T as Listing Tool
    U->>E: 点击 Title 的 AI 优化
    E->>C: 预填修改提示
    Note over C: 用户可以编辑，不自动发送
    U->>C: 点击发送
    C->>A: 现有 Session / Run
    A->>T: 提交 Title 修改候选
    T-->>A: 返回候选和校验结果
    A-->>C: 简要说明结果
    C-->>E: 刷新候选数据
    U->>E: 查看差异并应用
```

例如预填：

```text
/优化 Title：突出实木材质和核心差异点。
只修改 Title；保留品牌、颜色、尺寸等商品事实，其他字段保持不变。
```

点击只填入输入框，不自动发送。用户可以调整要求，再用现有 Composer 发送。

但这里不能只靠 Prompt 限制模型。后端必须校验本次 Run 允许修改的字段范围，Tool 的 `fieldScope` 不能超出这个范围。否则模型只要多返回一个字段，就可能修改用户没要求修改的内容。

所以我不想增加独立 AI 优化接口，但会在现有会话/业务上下文契约中补上必要的范围保护。具体放在哪一层，要以当前 Run 受理和 Tool 执行代码为准，不能把 Listing 的字段名塞进通用 Agent DTO。

## 五、为什么不做动态插件市场

谈到解耦，很多人会自然想到插件化。

但插件化也有不同层次：

| 层次 | 能力 | AgentKit 选择 |
|---|---|---|
| 代码级接入 | 第一方业务模块通过契约注册 | 采用 |
| 配置级启停 | 不删除代码，关闭模块入口和新操作 | 按真实需求补齐 |
| 运行时动态加载 | 不重启加载任意 Java 和前端代码 | 暂不做 |

AgentKit 当前是单企业、单实例、模块化单体，业务模块由平台方开发和维护，随系统统一构建和部署。

在这个前提下，动态 ClassLoader、Module Federation、远程 JavaScript、iframe 沙箱并不会马上带来实际收益，反而会增加安全、版本兼容、资源清理和卸载治理成本。

真正需要的是：新增 Listing 以外的业务模块时，不用修改 Agent Runtime、Session/Run 状态机、SSE 和 Tool Registry 的核心逻辑。

这已经足够有价值。

## 六、现有扩展点已经解决了不少问题

AgentKit 当前代码里已经有一些值得保留的扩展点：

| 扩展点 | 作用 |
|---|---|
| `BusinessContextResolver` | 业务模块解析当前 Run 的上下文 |
| `BusinessContextResolverRegistry` | 按模块编码找到对应解析器 |
| `AgentToolContributor` | 业务模块贡献自己的 Tool |
| `AgentToolRegistry` | 平台统一注册和执行 Tool |
| `AgentToolExecutionContext` | 传递可信的 Owner、Run 和业务上下文 |
| `BusinessWorkspaceLayout` | 共享业务页面与 Copilot 布局 |

这些不是为了设计模式而设计的接口。它们解决的是平台和业务模块之间真实存在的依赖问题。

新增模块时，只要提供自己的 Resolver、Tool 和页面，就可以使用平台已有的执行机制。

但还不能说已经实现了完整热插拔。当前模块仍然是编译时集成，前端路由也在构建时注册；配置级启停和系统资源生命周期还需要补齐。

## 七、内置 Agent 不能依赖管理员账号

这次还发现一个容易忽略的问题。

AgentKit 已有 `AgentOwnershipType.SYSTEM`，但 Listing Bootstrap 目前仍通过当前登录员工创建 Agent 和 Skill，再发布为 WORKSPACE 共享资源。

这在早期验证时能工作，但长期看并不适合作为平台内置能力。

假设第一个管理员离职、账号被禁用，或者系统需要升级 Listing Skill，谁才是这些资源的真正 Owner？

平台内置 Agent 应由系统维护，使用稳定的业务标识，例如：

```text
moduleCode = listing
agentCode  = listing-ai-copilot
```

业务页面通过 code 找 Agent，而不是按名称或列表顺序选一个。

同时要有正式的创建、升级、停用和归档机制。新 Skill 发布后更新 Agent 的最新发布版本，但历史 Run 仍然固定使用原来的 AgentVersion 和 SkillVersion。

这部分不能只改数据库 Owner 字段，必须一起检查现有 Agent/Skill 的编辑权限、发布服务、快照和初始化逻辑。

## 八、第二个业务模块才是架构复用性的试金石

只有 Listing 一个业务模块，很难证明抽象设计是合理的。

所以我建议用 Meeting 作为第二个验证对象。

两者的业务差异足够大：

| 对比 | Listing | Meeting |
|---|---|---|
| 核心对象 | Listing 草稿 | 会议行动项 |
| AI 工作 | 商品文案创作与优化 | 纪要提取和承诺追踪 |
| 主要校验 | 平台字段、长度、商品事实 | 负责人、截止时间、任务归属 |
| 人工交互 | 补充商品资料 | 确认责任人和验收标准 |
| 结果处理 | 候选、应用、草稿修订 | 任务创建或更新 |

如果 Meeting 能复用 Agent、Skill、Tool、Session、Run、Copilot 和 HITL，而不用复制 Listing 的业务实现，也不用修改 Runtime 核心，那么平台的扩展能力才真正得到验证。

这不代表现在就要把 Meeting 全部开发出来。先做一个垂直切片，看看现有公共契约够不够用，再决定是否抽象。

## 九、最后保留几条工程约束

这次设计最后收敛到几条简单的规则：

1. 商品事实只有一个来源，Listing 直接读取 Material 快照。
2. 业务模块拥有自己的数据、规则、页面和 Service。
3. AI 通过 Agent 组织任务，Skill 提供专业知识，Tool 调用业务能力。
4. 确定性规则和权限由 Java 负责，模型不能自我授权。
5. AI 修改已有内容先产生候选，用户确认后应用。
6. 平台只抽象稳定的公共机制，不抽象相似的业务字段。
7. 第一方业务模块随系统构建部署，暂不做任意动态代码加载。
8. 用第二个真实业务模块验证复用性，不靠架构图证明自己解耦。

我不希望 AgentKit 最终变成一个可以安装很多业务插件的聊天平台。它更应该是一套能持续开发 Listing、Meeting、Analytics 等 AI Native 业务应用的工程底座。

这两种方向看起来都能扩展，但前者会把大量精力花在插件生命周期和动态加载上，后者则把重点放在业务价值、公共契约和长期维护上。

对 AgentKit 当前阶段，我选择后者：模块化单体、第一方业务扩展、统一 Runtime、清晰的业务边界。

这套方案不追求架构看起来多先进，而是希望下一个业务模块进来时，开发人员能复用已有能力，而不是再造一遍。
