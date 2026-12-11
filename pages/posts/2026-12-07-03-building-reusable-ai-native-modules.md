---
title: 开发可复用的 AI Native 业务模块：从 Listing 开始，别急着造平台
lang: zh
excerpt: 新增 AI 业务功能时，哪些应该复用，哪些需要自己开发，哪些暂时不要抽象？以 AgentKit 的 Listing 方案为例，整理一套从能力盘点到第二个业务模块验证的开发方法。
tags:
  - AgentKit
  - AI Native
  - Java
  - React
  - 工程实践
---

# 开发可复用的 AI Native 业务模块：从 Listing 开始，别急着造平台

做 AI 应用时，很容易走向两个极端。

一种是每个业务都单独做一套：自己的聊天窗口、模型调用、工具注册、任务状态和人工交互。功能能跑，但同样的问题在不同项目里重复出现。

另一种是先搭一个很大的通用框架：业务插件、动态页面、扩展注册中心、工作流引擎、事件总线……第一个业务还没开始，就先要维护一套平台。

AgentKit 这次的架构讨论，正好是在这两种做法之间找边界。

最终方向是：**平台只抽象跨业务稳定存在的能力，业务模块自己负责业务页面、数据和规则。**

本文以 Listing 为例，整理这次讨论形成的开发方法。Listing 会在 AgentKit 仓库内从零开发，不依赖其他项目的业务代码。当前写入仓库的是目标架构和实施计划，尚未开始 Listing 代码实施。

## 一、先盘点，再决定新建什么

新增功能时，第一反应不应该是创建一个新的 Service 或工具类。

AgentKit 已经有一批可复用能力：

| 已有能力 | Listing 中的用途 |
|---|---|
| Agent Studio | 配置 Listing Copilot |
| AgentScope Runtime | 执行 Agent |
| AgentSession / AgentRun | 管理对话和执行 |
| AgentToolRegistry | 注册 Listing Tools |
| Skill Center | 管理 Listing 专业 Skill |
| MCP Connector | 访问外部产品资料 |
| Model Center | 统一模型配置 |
| INPUT HITL | 缺少信息时让用户补充 |
| SSE / useConversation | 展示执行过程和恢复对话 |
| FileService | 商品图片和附件 |
| 登录、角色、数据范围 | 用户身份和权限基础 |

但“仓库里有这个类”不代表“当前场景可以直接用”。

比如：

- AgentkitRequestUtil 依赖 HTTP 请求上下文，后台 Agent 不能把 ThreadLocal 当作身份来源。
- 操作日志 AOP 主要记录 Controller 请求，不等于后台 Tool 的业务审计。
- 进程心跳不等于 Run 执行状态。
- 文件 Key 不代表当前员工有权读取文件。

所以能力盘点至少要看四件事：实现入口、实际调用链、配置和运行条件、当前场景的权限与事务边界。

AgentKit 已经有一份[可复用能力资产清单](https://github.com/neilyoli/agentkit/blob/main/docs/architecture/reusable-capabilities.md)。新增功能前先查清单，再查源码，不要只凭类名判断。

## 二、复用、扩展、新增，按顺序做决定

我建议把开发前的判断固定成下面这个顺序：

![新增业务模块时的复用判断流程](/diagrams/agentkit-ai-native/05-reuse-boundaries.svg)

[查看图 5 的 Mermaid 源文件](/diagrams/agentkit-ai-native/05-reuse-boundaries.mmd)

具体分四种情况：

| 判断 | 处理方式 | 例子 |
|---|---|---|
| 现有能力满足 | 直接复用 | Listing 使用现有 Session、Run、SSE |
| 主要能力满足，只缺一小部分 | 扩展现有实现 | AgentTool 增加可信执行上下文 |
| 现有实现有缺陷 | 先记录问题，单独评审 | 某个权限入口依赖 HTTP ThreadLocal |
| 确认没有合适能力 | 新开发 | ListingDraft、ListingValidator |

这里最重要的是：发现旧代码有问题，不代表可以借新功能的名义顺手重写。

例如，Listing 接入时发现 AgentTool 缺少业务上下文，应该先明确接口改造范围，核对所有现有工具和特殊执行分支，再决定兼容迁移方式。不能顺手把整个 Tool Registry 重写一遍。

## 三、哪些应该成为平台公共能力

真正值得抽象的，是不同业务模块都会遇到、并且行为稳定的问题。

这次讨论中，平台侧需要补齐的内容主要有：

- Agent 与业务模块的归属关系。
- Session 与业务对象的关联。
- Run 级业务上下文快照。
- Tool 执行时的可信身份和上下文。
- Agent 与 Tool 的模块归属检查。

这些机制在 Listing 和未来 Meeting 中都可能用到。

相反，商品标题、会议任务、关键词覆盖率和客服工单状态，都属于具体业务，不能放进 Agent 核心。

![平台能力与业务模块的复用边界](/diagrams/agentkit-ai-native/06-platform-and-business-boundaries.svg)

[查看图 6 的 Mermaid 源文件](/diagrams/agentkit-ai-native/06-platform-and-business-boundaries.mmd)

我更倾向于先让第一个业务模块完成闭环，再用第二个真实业务模块验证。两个模块确实有相同的规则和生命周期，再抽成公共方法。

**字段长得像，不代表职责相同；目录结构相似，也不代表应该共用一个 Service。**

## 四、Listing 自己应该开发什么

Listing 是第一个业务模块，但它不应该成为 AgentKit 核心的一部分。

第一版围绕几个业务对象设计就够了：

~~~text
Product
  └── ProductSku
        ├── ListingDraft (Amazon US)
        ├── ListingDraft (Amazon UK)
        └── ListingDraft (Amazon DE)

ProductSnapshot
ListingGenerationRecord
~~~

其中：

- Product 保存产品基础资料。
- ProductSku 保存 SKU 和变体信息。
- ProductSnapshot 固定某次生成使用的产品资料。
- ListingDraft 保存某个 SKU 在某个站点下的内容。
- ListingGenerationRecord 记录 AI 生成、修改和质量检查结果。

同一个 SKU 可以有多个站点的 Listing。Amazon US 的英文标题不能直接写回商品主资料。

第一阶段只实现 Amazon US 的完整流程，数据结构区分平台、站点和语言，但不同时开发 Amazon、Walmart、eBay 和 Shopify 的全部规则。

页面由 Listing 自己开发：

- 商品搜索和选择。
- 产品图片、规格和卖点。
- 平台、站点和语言。
- Title、Bullet Points、Description、Search Terms 编辑。
- 关键词分析。
- 质量检查。
- 生成记录。

这是一套正常业务页面，不需要 JSON Schema 页面引擎。

## 五、Agent、Skill、Tool 和 Java Service 各做什么

这几个概念经常被放在一起讨论，但它们的职责并不相同。

| 组成 | 在 Listing 中负责什么 |
|---|---|
| Agent | 理解用户意图，决定调用哪些能力 |
| Skill | 提供 Listing 写作知识和执行步骤 |
| Tool | 把模型请求转换为受控的业务调用 |
| ListingService | 执行业务规则、保存数据 |
| Java Validator | 检查字符长度、必填字段等确定性规则 |
| MCP | 访问外部系统或外部资料 |

举个例子，用户说：

> 根据商品资料生成 Amazon US Listing，突出快充和可调节角度。

Agent 负责理解任务并组织流程，Skill 提供写作方法。需要读取内部商品资料时，Tool 直接调用 ListingService；需要访问外部 ERP 或商品系统时，再通过现有 MCP Connector。

生成标题和五点描述由 AgentScope 完成。字符数、必填项和关键词覆盖率由 Java 代码检查。最终结果由 ListingService 保存。

不要在 Tool 内部再调用一遍 LLM，否则会形成两层模型调用，增加成本和失败处理复杂度。

也不要把内部 Java Service 改造成 MCP。MCP 是连接外部工具和服务的协议，不是内部方法调用的统一包装。

## 六、为什么不需要再建一套业务 Runtime

如果按“每个业务一个 Runtime”的思路，最后可能会变成：

~~~text
ListingRuntime
  ├── ListingSession
  ├── ListingRun
  ├── ListingToolRegistry
  └── ListingEventBus

MeetingRuntime
  ├── MeetingSession
  ├── MeetingRun
  ├── MeetingToolRegistry
  └── MeetingEventBus
~~~

这看起来边界清楚，实际却把同一套任务生命周期复制了多份。

AgentKit 已经有 AgentScope Runtime、Session、Run、Tool Registry 和 SSE。Listing 与 Meeting 的差异主要在业务数据和工具，不在模型执行循环。

所以这些重复能力不应该再建。

同样，当前也不需要：

- 动态业务插件加载。
- Module Federation。
- iframe 沙箱。
- 通用业务页面渲染器。
- 独立业务事件总线。
- 通用工作流引擎。
- CRDT 实时协同编辑。
- 微服务拆分。

这不是说这些技术没有价值，而是当前需求没有证明它们值得维护。

## 七、怎么判断一个抽象是否真的值得做

我会用下面几个问题检查：

1. 至少两个真实业务模块是否遇到了同一种问题？
2. 它们的生命周期和失败处理是否一致？
3. 抽象后能不能减少调用方的重复逻辑？
4. 会不会让业务模块反过来依赖更多平台内部细节？
5. 如果不抽象，是否真的会出现维护问题？

如果只是为了让两个模块目录长得一样，就不要抽。

例如，Listing 的 ListingValidator 和 Meeting 的 MeetingTaskValidator 都叫 Validator，但它们的规则、输入和结果完全不同。没有必要为了名字相同，就设计一个万能 BusinessValidator。

真正可能共用的是参数校验框架、异常处理、审计入口等稳定基础设施，而不是具体业务规则。

## 八、开发顺序：先让业务能用，再接入 AI

我建议新业务模块按下面的顺序推进：

![AI Native 业务模块开发顺序](/diagrams/agentkit-ai-native/07-ai-native-module-delivery.svg)

[查看图 7 的 Mermaid 源文件](/diagrams/agentkit-ai-native/07-ai-native-module-delivery.mmd)

### 第一步：明确业务对象和手动操作路径

先回答用户需要完成什么工作，业务数据由谁保存，哪些状态允许修改。

Listing 先确定 Product、SKU、ListingDraft 和生成记录。

### 第二步：盘点平台现有能力

查 Agent、Session、Run、权限、FileService、SSE、HITL 和前端组件。能复用的先复用，缺少的接口列清楚。

### 第三步：先完成普通业务页面

不使用 AI，用户也能选商品、编辑 Listing、执行确定性检查和保存。

这一步很重要。AI 不可用时，业务不能完全停摆。

### 第四步：接入 Copilot

绑定 Listing Agent 和业务 Session，让 Copilot 能识别当前草稿。业务上下文由服务端解析并固定在 Run 中。

### 第五步：开发业务 Tools 和 Skills

只把真正需要 AI 理解、生成和分析的能力暴露给 Agent。普通查询、保存按钮继续走业务 API。

### 第六步：验证数据一致性和权限

检查并发修改、Tool 重试、资源归属、SSE 断线和页面刷新。不能只看一次生成成功就结束。

### 第七步：用第二个真实业务模块验证

未来有实际 Meeting 需求时，再接入同一套 Copilot、Session、Run 和 Tool 机制。

如果 Meeting 需要复制 Listing 的聊天状态机，或者要在 Agent 核心里加入会议专属逻辑，就说明当前边界还需要调整。

## 九、这套方法最后能带来什么

最终不是让所有业务页面都长成同一个样子，而是让它们共用稳定的底层能力。

| 对象 | 是否复用 | 原因 |
|---|---|---|
| AppShell、Copilot | 复用 | 通用应用和 AI 交互 |
| Agent、Session、Run | 复用 | 通用任务生命周期 |
| AgentScope Runtime | 复用 | 统一模型与工具执行 |
| Skills、MCP、Model Center | 复用 | 通用 AI 能力管理 |
| Listing 页面和数据 | 独立开发 | 商品业务有自己的模型和交互 |
| Meeting 页面和数据 | 独立开发 | 会议业务有自己的模型和交互 |
| 业务 Service 和 Validator | 各自维护 | 规则不应该被平台强行统一 |

以后新增一个 AI Native 功能，开发人员可以把精力放在业务页面、业务数据、业务规则和 Agent 能力上，而不是重新解决模型调用、聊天状态、Run 恢复和人工交互。

这就是我希望 AgentKit 最后形成的开发方式。

## 结尾：复用的是底座，不是业务本身

这次架构讨论里，最有价值的决定不是增加了多少接口，而是明确了哪些事情不做。

不做第二套 Runtime，不做动态页面引擎，不把内部 Service MCP 化，也不因为第一个业务模块需要某个能力，就把它直接抽象成所有业务都必须使用的框架。

Listing 先把自己的业务做完整。平台只补齐它和 AI 执行之间真正缺少的契约。等第二个真实业务模块接入，再决定哪些实现值得进一步公共化。

这样形成的 AgentKit 才是一套可复用的 AI 应用底座，而不是一个需要业务团队先学会使用的通用框架。

---

参考：
- [AgentKit 统一 AI 业务应用架构](https://github.com/neilyoli/agentkit/blob/main/docs/architecture/ai-business-application-platform.md)
- [统一业务工作区与 Listing 实施计划](https://github.com/neilyoli/agentkit/blob/main/docs/plans/planned/2026-12-07-ai-business-workspace-and-listing.md)
- [AgentKit PR #72：架构与实施计划文档](https://github.com/neilyoli/agentkit/pull/72)

---

系列文章：
- [从 Agent 平台到 AI 应用底座：AgentKit 为什么需要业务工作区](/posts/2026-12-07-01-agentkit-platform-to-ai-app-base)
- [让 Agent 安全地操作业务数据：从 Session、Run 到业务上下文](/posts/2026-12-07-02-agent-business-context-and-data-safety)

---

*本文记录 AgentKit 在 2026-12-07 形成的业务模块开发方法。架构方案和实施计划已经入库，具体功能仍需按计划开发和验收。*
