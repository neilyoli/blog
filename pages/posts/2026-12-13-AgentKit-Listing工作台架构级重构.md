---
title: 从拥挤的 Listing 工作台到可复用 AI 工作区：AgentKit 的架构审查记录
lang: zh
excerpt: 一次 Listing 页面重构为什么会变成架构问题？结合 AgentKit 的 M0/M0.5 审查，记录 Copilot 去重、平台与业务边界、双语编辑、数据所有权，以及如何组织 Claude Code 完成真正可验收的重构。
tags:
  - AgentKit
  - AI Native
  - 软件架构
  - Claude Code
  - 工程实践
---

# 从拥挤的 Listing 工作台到可复用 AI 工作区：AgentKit 的架构审查记录

最初只是觉得 Listing 工作台太挤。

页面左边编辑文案，中间放质量检查，右边是 AI 对话。每一块看起来都有用，但真正编辑 Listing 的区域被压得很窄。接下来还要加图文文案和双语对照，如果继续往页面里塞卡片，运营人员只会看到越来越多的面板。

我一开始也把它当成一次 UI 调整。后来把 Listing、Material 两个业务模块和 Agent Runtime 的代码放在一起看，发现更值得处理的不是间距，而是重复的会话编排和不够清楚的工作区边界。

这篇文章记录这次审查形成的判断、取舍和后续实施方法。先说明状态：**PR #85 已合并，完成的是架构方法、重构方案和执行规范的沉淀；Listing 工作台的 M1–M4 代码重构尚未完成。** 下面会把已经核实的现状和计划中的改造分开说。

相关方案：[AgentKit PR #85](https://github.com/neilyoli/agentkit/pull/85)。

## 一、页面拥挤，背后是工作方式没有分清

原来的页面采用固定三栏：

- 左边：Listing 字段编辑。
- 中间：质量检查、候选和其他业务信息。
- 右边：AI Agent 对话。

问题在于，这些区域并不是同一层级的信息。

文案编辑是用户的主要工作；质量检查是对当前内容的辅助判断；候选是 Agent 生成的业务结果；对话则是用户和 Agent 的协作过程。把它们都做成常驻面板，结果就是每个区域都在争夺空间。

我更倾向于把页面重新组织成：

1. 主工作区负责编辑 Listing 内容。
2. 质量检查和历史记录按需展开，不长期占用编辑宽度。
3. AI 协作侧栏负责对话、执行过程和业务结果。
4. 图文内容作为 Listing 的一种内容工作模式，而不是在普通表单下面再堆一组图片卡片。

页面结构可以概括为：

```mermaid
flowchart TB
    A["Listing 工作台"] --> B["主工作区"]
    A --> C["AI 协作侧栏"]
    B --> D["文案编辑"]
    B --> E["图文内容"]
    B --> F["质量检查 / 修订记录"]
    C --> G["Agent 对话"]
    C --> H["Run 执行过程"]
    C --> I["Listing 业务结果"]
```

这里有个重要区别：不是把页面改成五个固定 Tab，而是让主工作区根据当前工作内容切换，辅助信息按需出现。AI 侧栏也不应该再做成另一套业务系统。

## 二、先看代码：AgentKit 已经有 Runtime，不需要再造一个

AgentKit 已经有统一的 Agent 平台能力：

- Agent、Skill 和 Tool 管理。
- Session、Message 和 Run。
- 执行事件、SSE、取消与恢复。
- MCP 工具调用。
- INPUT HITL 和授权交互。
- 业务上下文解析与 Run 快照。
- Agent 发布、权限和 SYSTEM 资源供应。

Listing 和 Material 都已经接入这些能力。

所以，Listing 不应该再拥有自己的 ListingSession、ListingRun、ListingChat 或第二套 SSE。否则同一套会话生命周期、执行状态、授权和恢复逻辑就会被复制两遍。

我把系统职责分成三层：

```mermaid
flowchart TB
    subgraph P["Agent 平台"]
      A["Agent / Skill / Tool"]
      S["Session / Message"]
      R["Run / Event / HITL"]
      C["业务上下文解析与快照"]
    end
    subgraph W["通用 Copilot 工作区"]
      W1["Agent 选择与会话编排"]
      W2["对话时间线"]
      W3["执行过程展示"]
      W4["业务结果展示入口"]
    end
    subgraph B["业务模块"]
      L["Listing：Draft / Candidate / Quality"]
      M["Material：货品 / Snapshot / Suggestion"]
      MT["Meeting：未来业务模块"]
    end
    P --> W
    W --> L
    W --> M
    W --> MT
```

平台负责执行事实，工作区负责通用交互，业务模块负责自己的数据和结果。

这三个边界不能混在一起。比如，平台不应该知道 Amazon 的标题字段；Listing 也不应该自己实现 Run 的取消和 SSE 续接。

## 三、真正值得删的是重复编排，而不是多几个组件

这次审查最明确的发现，来自两个真实业务面板：

- `ListingCopilotPanel.tsx`
- `MaterialCopilotPanel.tsx`

M0 只读审查对照了两份完整实现，确认其中有 **401 行代码逐字相同**。重复内容主要集中在：

- Agent 目录加载。
- Agent 可用性处理。
- 业务 Session 解析与恢复。
- Agent 切换保护。
- 忙碌状态和部分生命周期处理。

这不是两个组件“看起来有点像”，而是同一套会话编排在两个业务模块里复制了一份。

这里适合抽公共能力，因为已经有两个真实消费者。方案冻结了一个最小 Hook：`useBusinessCopilotSession`。

它只负责真正共通的事情：

- 加载可用 Agent。
- 解析和恢复业务 Session。
- 处理 Agent 切换保护。
- 维护忙碌状态。
- 管理会话编排生命周期。

Listing 自己的 `fieldScope`、`businessIntent`、发送前保存、Candidate 应用仍然留在 Listing。Material 自己的 `operation`、`fieldCodes`、Suggestion 和资料保存也仍然留在 Material。

换句话说，**共享会话机制，不共享业务语义。**

### 两个不能漏掉的切换问题

审查还发现了两个具体缺陷：

1. 未发送输入保护依赖 Composer 的 ref，但 Composer 只在会话 ready 状态挂载。处于 loading 或 error 时，未发送内容可能被误判为空。
2. Listing 的预填意图清理没有覆盖全部 Agent 切换路径，旧 Agent 的 fieldScope 可能被带到新 Agent。

这两个问题会和共享 Hook 一起修复，并增加回归测试。它们不是视觉细节，而是会导致用户输入丢失或业务意图串用的状态管理问题。

### 为什么不把后端相似类也一起合并？

Listing 和 Material 后端都有 ToolSupport、Resolver Intent、ToolsConfig、Core Agent Policy 等相似结构。

但两边的写入语义、权限和业务约束并不相同。当前只有两个业务消费者，尚不足以证明这些后端类有稳定的公共契约。

所以这次不强行把它们抽到平台。**代码结构相似，不代表业务职责相同。**

## 四、对话、执行和结果，不应该变成三套系统

之前考虑过把 AI 侧栏做成「对话 / 执行 / 结果」三个 Tab。进一步审查后，我不再坚持这个设计。

它们是三种信息，不一定需要三张固定页面：

- 对话是主时间线。
- Run、Step、ToolCall 和 HITL 作为时间线中的可展开执行卡片。
- Listing Candidate 等业务结果由 Listing 自己提供结果组件。

不过，M0.5 最终冻结的 V1 方案是：**业务结果先放在 Copilot 侧栏的独立结果区域，不强行插入 MessageTimeline。**

原因很实际。当前消息时间线有自己的分页、向上加载和滚动位置约束。把业务候选塞进消息列表，会让消息加载和业务结果展示互相影响。

同时，平台不需要为“对话、执行、结果”创建三张表。现有 Session、Message、Run 和 Event 已经承担了平台职责；Listing Candidate 仍然由 Listing 管理。

## 五、双语对照的目的不是翻译，而是让运营看懂并核对文案

双语对照最初的想法，是参考 MagicListing 的左右编辑体验。但它不应该被做成一个独立的翻译 Tab。

我希望运营在检查英文 Listing 时，不必反复切换页面，就能理解文案表达了什么，并对照商品资料检查关键事实。

这里必须区分三种内容：

| 内容 | 用途 | 是否可编辑 |
|---|---|---|
| 商品事实 | 来自生成时冻结的 Material Snapshot | 否 |
| 用户参考 | 运营提供的参考资料（如果实际存在） | 按原业务权限处理 |
| 目标语言 Listing | 真正用于平台发布的正式文案 | 是 |
| 中文派生释义 | 帮助运营理解目标语言表达 | 否 |

M0.5 发现当前 Listing Draft 没有中文参考字段。因此 V1 不增加中文 Draft 字段，不建翻译表，也不增加专门的 `/translate` API。

最终冻结的交互是：

- 左侧展示只读商品事实和真实存在的只读参考内容。
- 右侧编辑目标语言 Listing。
- 用户需要时，可以查看 AI 生成的中文派生释义。
- 派生释义明确标记为 AI 生成，只读、不持久化。

最重要的是：**翻译不能证明事实。**

例如英文文案写着“40-hour battery life”，把它翻译成“续航 40 小时”，只能帮助运营理解这句话，不能证明商品真的有 40 小时续航。事实核对必须回到 Material Snapshot 中的商品资料和真实字段来源。

没有可靠字段映射，就不能显示“验证通过”。

这也意味着 V1 不承诺人工修改中文释义后保存、维护翻译历史或自动追踪译文修订。这些需求需要独立的数据模型决策，不能先在 UI 上做出承诺。

## 六、数据所有权比统一组件更重要

这次审查还把几个容易混淆的对象重新分清了：

| 对象 | 所属模块 | 职责 |
|---|---|---|
| Session / Message | Agent 平台 | 持续对话 |
| Run / Event / Tool | Agent 平台 | 一次执行及其事件 |
| Listing Draft | Listing | 正式编辑内容 |
| Listing Candidate | Listing | 等待人工决策的候选 |
| GenerationRecord | Listing | 生成结果和来源追溯 |
| Material AI Suggestion | Material | 货品资料建议 |
| Material Snapshot | 当前实体/DAO 由 Listing 承载 | 冻结的商品事实 |

这里有几个看起来不够“漂亮”，但必须尊重的现状。

第一，当前没有可恢复的独立 Listing Version 实体。版本相关能力主要是 Draft revision 乐观锁、只读 change_log 和 Candidate.baseRevision。不能在文档里把它描述成已经支持完整版本恢复。

第二，Material Snapshot 的内容来自 Material 主数据，但当前实体和 DAO 由 Listing 模块承载。这是现有协作契约，本次不因为概念归属就强行搬迁。

第三，`listing_generation_record.result_payload.draftSnapshot` 是幂等重放所依赖的事实来源。不能为了缩小 JSON 或减少代码而把它裁掉。

这些约束说明，重构不是把所有相似对象合并成一张通用表。数据应该由真正拥有它的业务模块管理。

## 七、图文内容不要提前做成低代码编辑器

未来 Listing 还会有图片和图文文案。我的想法是让它成为 Listing 的独立内容工作模式，每个模块包含图片引用、主标题、辅助文案、图片说明和顺序等实际需要的信息。

但要先确认现有能力：

- Material 图片能否被 Listing 安全引用。
- FileService 的权限和预览能力是什么。
- Listing Draft 是否已经有合适的扩展结构。
- 图片是否需要平台规格和合规元数据。
- 当前 Agent Runtime 是否真的支持多模态输入。

不能因为页面上有图片，就假设图片理解、图片生成和文字替换都已经可用。

本次设计不引入通用低代码 Schema Engine，也不创建万能 JSON 内容引擎。只有真实业务需要、且现有模型无法表达时，才考虑增加 Listing 专属结构和迁移。

## 八、Java 和 Spring Boot：先用好已有能力

这次重构不需要再引入一套 Agent 框架，也不需要微服务、事件总线或工作流引擎。

后端优先复用现有 Spring Bean、业务 Service、事务、Validation、MyBatis-Plus 和 Sa-Token。Java 21 的 record、sealed interface、switch expression 等语法可以用，但前提是能让代码更清楚。

我尤其不希望出现下面这种变化：

```text
一个 Listing Service
    ↓
为了抽象创建五个接口
    ↓
每个接口再创建一个 Impl
    ↓
再增加 Factory、Manager、Helper
    ↓
最后代码更多，调用链更难读
```

抽象应该减少重复和稳定边界，而不是增加类的数量。

删除 50% 以上代码是一种重构授权，不是 KPI。401 行重复编排是有证据的删除入口；其他代码也要逐项看调用方、数据和测试。不能为了数字删除幂等、事务、历史兼容和业务审计。

## 九、Claude Code 怎么组织，才能真正把重构做完

这次没有采用“把一大段提示词交给模型，然后让它自己改”的方式。

更稳妥的流程是：

```mermaid
flowchart TD
    A["读取规则、架构文档和源码"] --> B["只读并行调查"]
    B --> C["主 Agent 汇总并冻结架构"]
    C --> D["按边界分配实施任务"]
    D --> E["主 Agent 集成"]
    E --> F["/simplify"]
    F --> G["独立架构 / 安全 / UI 审查"]
    G --> H["修复问题并重新验证"]
    H --> I["完整验收和创建 PR"]
```

具体分工：

- 主 Agent 负责架构、共享契约、Git 集成和最终验收。
- Explore Subagents 并行调查 Runtime、Listing、Material、前端和文档。
- 实施 Agent 按文件边界工作。
- Worktree 用于隔离互不重叠的任务，不让多个 Agent 同时修改公共类型。
- 独立 Reviewer 只读审查，不直接修改实施代码。
- Verifier 负责执行测试，不负责给自己写的代码背书。

代码完成后还要执行 `/simplify`，检查死代码、重复状态、无效抽象和不必要 API。

最后必须真实运行页面，查看 1440、1280、1024、768 和 390 像素视口截图。DOM 断言和构建成功不能代替视觉验收。

## 十、这次真正沉淀下来的方法

PR #85 合并后，仓库里不只是多了一个 Listing 计划，还沉淀了一份跨项目可用的[架构级重构工作方法](https://github.com/neilyoli/agentkit/blob/main/docs/engineering/architecture-refactoring-playbook.md)。

我把它归纳成几条：

1. 先读项目规则和架构文档，再沿真实调用链看代码。
2. 文档、源码、数据库迁移和测试结果要交叉核对。
3. 先建立复用、扩展、删除和新增清单，不要边写边决定架构。
4. 平台管理执行事实，业务模块管理业务事实。
5. 只抽真实共性，不因为类名或目录结构相似就强行合并。
6. 允许大规模删除，但每项删除都要有引用、迁移和测试依据。
7. 实施 Agent 不自评，独立审查 Agent 不改代码。
8. 最终以真实业务验收和独立复审作为交付标准。

这套方法以后不只适用于 Listing。会议闭环、产品资料、其他 AI Native 业务，都可以先按这套流程判断哪些能力应该复用，哪些应该留在业务模块。

## 结语：不要把 AI 平台做成业务代码的收纳箱

这次审查让我更确定一件事：一个可复用的 AI 平台，不是把所有业务逻辑都抽象进核心模块，也不是每个业务都复制一套 Agent。

平台负责稳定的执行机制，Copilot 工作区负责通用交互，业务模块负责自己的数据和规则。只有真正被两个业务验证过的共性，才值得进入公共层。

目前 PR #85 已经把方法、边界和实施计划合并到 AgentKit。下一步是按 M1–M4 完成代码重构，再用真实 Listing 和 Material 场景验证它是否真的更简单、更容易维护。

**架构方案写得再完整，也不等于系统已经变好。最终还是要看代码是否少了重复、边界是否更清楚、运营能不能顺利完成工作。**
