---
title: 从 Agent 平台到 AI 应用底座：AgentKit 为什么需要业务工作区
lang: zh
excerpt: AgentKit 已经有 Agent、Runtime、Skills 和 MCP，为什么还要做业务工作区？这篇文章回顾从“配置智能体、发起任务”到“页面与 AI 一起完成业务”的架构调整。
tags:
  - AgentKit
  - AI Native
  - 软件架构
  - 工程实践
---

# 从 Agent 平台到 AI 应用底座：AgentKit 为什么需要业务工作区

最初做 AgentKit，目标很明确：让用户能配置 Agent，给它绑定模型、Skill 和 MCP 工具，再通过对话发起任务。任务在后台执行，页面能看到消息、工具状态和最终结果。

这条路已经走通了不少。AgentKit 有 Agent 管理、Model Center、Skill Center、MCP Connector、AgentScope Runtime，也有 Session、Run、SSE 和 INPUT HITL。

但当我把它放到真实业务里看，发现一个问题：**能让 Agent 完成任务，不等于已经有了一套好用的业务应用。**

拿 Listing 来说，运营人员每天要做的是选商品、看产品资料、选平台和站点、编辑标题和五点描述、检查关键词，再保存结果。聊天窗口可以帮忙生成内容，却不能代替这些业务操作。

这也是这次架构讨论的起点。

本文记录的是一次架构方向调整。目标架构已经整理进 AgentKit 的 [PR #72](https://github.com/neilyoli/agentkit/pull/72)，但业务工作区和 Listing 模块还没有开始实施。下面会把当前代码已经具备的能力和后续计划建设的部分分开说。

## 一、原来的 AgentKit 是什么架构

原来的 AgentKit 更接近一个通用 Agent 平台。

管理员在工作台配置 Agent：选择模型、编写指令、绑定 Skill 和工具。员工打开会话，输入任务。后端创建 Run，交给 AgentScope 执行，再通过 SSE 把消息和工具状态推回前端。

大致链路是：

![当前 Agent 平台与目标 AI 应用底座对比](/diagrams/agentkit-ai-native/01-platform-to-business-app.svg)

[查看图 1 的 Mermaid 源文件](/diagrams/agentkit-ai-native/01-platform-to-business-app.mmd)

这套结构解决了几个基础问题：

- Agent 怎么配置、发布和固定版本。
- 模型、Skill、MCP 工具怎么装配。
- 一次任务怎么受理、执行、取消和收敛。
- 页面刷新或 SSE 断开后，怎么恢复任务状态。
- 缺少授权或任务信息时，怎么等待用户处理后继续。

这些能力是业务应用的底座，没必要推倒重来。

真正缺的是业务这一层：商品、草稿、任务、报告这些数据由谁管理？用户手动修改的内容怎么保存？AI 生成的内容怎样进入页面？如果 AI 和用户同时修改，谁覆盖谁？

之前的 Listing 场景主要用 Agent、Skill、MCP 和 INPUT 表单验证了一条任务链路。它证明了 Agent 能在资料不足时向用户收集信息，再恢复原 Run；但它还不是一个完整的 Listing 工作台。

## 二、最初想做的“对话 + 配置预览”，适合解决什么问题

前面讨论过一种交互：左边是对话区，用户描述想要的 Agent；右边实时显示配置预览，逐步形成指令、模型、Skill 和 MCP 绑定。

这个设计本身没有问题，它适合 **Agent Studio 里的对话式配置**。

例如，管理员说：

> 创建一个 Listing 助手，能读取商品资料，生成 Amazon US 的标题和五点描述，生成后还要检查字符限制。

右侧可以实时预览：

- Agent 名称和职责。
- 系统指令。
- 模型选择。
- Skill 绑定。
- 可用工具。
- 发布前的配置检查。

这是一种“通过对话编辑配置”的交互。

但它不适合直接拿来当 Listing 业务页面。运营人员进入 Listing 后，主要工作不是配置 Agent，而是选商品、编辑内容、看质量结果。把整个业务页面做成动态表单或配置预览，最后会让页面围着 Agent 配置转，业务反而成了附属品。

所以需要把两个场景分开：

| 场景 | 主要对象 | 合适的交互 |
|---|---|---|
| Agent Studio | Agent 配置 | 对话创建 + 配置预览 |
| Listing 工作区 | 商品和 Listing 草稿 | 正常业务页面 + Copilot |

两者可以共用 AgentKit 的底层能力，但不是同一个页面。

## 三、最后调整成什么架构

新的方向是：AgentKit 提供统一 AI 能力，业务模块负责完整业务应用。

业务模块不是动态插件。它由平台方开发，前端 React 组件和后端 Spring Bean 都随 AgentKit 一起构建、部署。

目标页面大致是这样：

![业务工作区三栏布局](/diagrams/agentkit-ai-native/02-business-workspace.svg)

[查看图 2 的 Mermaid 源文件](/diagrams/agentkit-ai-native/02-business-workspace.mmd)

中间是正常的业务内容区。以 Listing 为例，可以放商品选择、平台站点、内容编辑器、关键词分析和质量检查。右侧 Copilot 负责理解用户指令、发起 Agent Run、展示工具进度和处理需要补充的信息。

用户既可以手动编辑，也可以说：

> 第二条卖点没有突出快充，帮我重新写一下，其他内容不要改。

AI 处理完后，第二条卖点的候选结果出现在编辑器里。用户可以检查并应用，而不是从聊天记录里复制一段文字。

这才是业务页面和 AI 协作的关系。

## 四、为什么选择第一方业务模块，而不是动态插件

讨论中也考虑过可插拔组件：业务方提供前端组件，平台动态加载，后端注册对应扩展。

后来把范围收窄了：**这些业务模块只由 AgentKit 平台方开发和维护，新增功能接受统一发布。**

既然没有第三方上传代码的需求，就没必要提前建设：

- Module Federation。
- iframe 沙箱。
- 远程 JavaScript 加载。
- 动态 Java 类加载。
- 通用页面 Schema 和页面渲染引擎。

这些机制解决的是运行时扩展和隔离问题。当前真正需要的是代码层面的模块边界。

后端继续使用现有两个 Maven 模块：agentkit-base 和 agentkit-admin。Listing 作为 agentkit-admin/module/business/listing 下的业务模块。前端使用普通 React 路由和组件注册。

这就是模块化单体：模块在代码和职责上分开，部署时仍然是一个应用。

它有代价。Listing 的严重故障仍可能影响同一 Spring Boot 进程里的其他模块，所有模块也共享数据库连接池和执行资源。但以当前单企业、单实例的部署方式，这个代价可以接受。先把模块边界做好，比现在拆成多个微服务更实际。

## 五、平台和业务模块的边界

| 平台负责 | Listing 自己负责 |
|---|---|
| Agent、Session、Run | Product、SKU、ListingDraft |
| AgentScope Runtime | Listing 页面和编辑器 |
| Model Center | 商品资料和草稿管理 |
| Skill Center | Listing 专业规则 |
| MCP Connector | Listing Agent Tools |
| INPUT HITL、SSE | 质量检查和生成记录 |
| 登录、身份和通用权限 | Listing 业务权限和数据校验 |

这里有一条需要坚持：**Agent Tool 和人工页面都调用同一个 Listing Service。**

页面不能自己写一套规则，Agent Tool 再写一套。否则用户手动修改和 AI 修改会出现不同的校验结果。

## 六、为什么不把业务数据塞进 Agent 配置

Agent 配置描述的是智能体怎么工作：使用哪个模型、哪些 Skill、允许调用哪些工具。

Listing 草稿描述的是业务结果：哪个 SKU、哪个站点、标题是什么、五点描述是什么。

这两类数据的生命周期不同。

一个 Agent 可能服务很多商品、很多草稿。如果把商品资料和生成结果塞进 Agent 的 JSON 配置，配置会逐渐变成业务数据库，后面很难维护。

所以新架构把它们分开：

~~~text
Agent
  ├── Instructions
  ├── Model
  ├── Skills
  └── Tool Bindings

Listing
  ├── Product
  ├── ProductSku
  ├── ProductSnapshot
  ├── ListingDraft
  └── ListingGenerationRecord
~~~

AgentKit 负责运行 Agent，Listing 负责保存业务结果。

## 七、这次调整到底改变了什么

| 对比项 | 原来的平台思路 | 调整后的目标 |
|---|---|---|
| 用户入口 | Agent 工作台、聊天任务 | 业务工作区 + Copilot |
| 页面主体 | 对话和任务结果 | 业务页面 |
| AI 的位置 | 用户发起任务的主要入口 | 参与业务流程的助手 |
| 业务数据 | 主要依赖外部工具或任务结果 | 业务模块自己管理 |
| 业务操作 | 以工具调用为主 | 页面 API 和 Agent Tool 共用 Service |
| 扩展方式 | 配置 Agent、Skill、MCP | 第一方业务模块 + 共享 AI 底座 |
| 部署 | 单体统一部署 | 仍然单体统一部署 |

这不是要把原来的 Agent 平台换掉，而是在它上面增加业务应用层。

## 八、现在做到哪一步了

这次讨论形成的目标架构和实施计划已经写入 AgentKit，并通过 [PR #72](https://github.com/neilyoli/agentkit/pull/72) 合并。

文档明确了：

- 平台与业务模块的职责边界。
- 业务工作区和 Copilot 的布局。
- Session、Run 与业务对象的关系。
- 业务上下文和 Tool 执行身份。
- Listing 从零开发的实施顺序。
- 用第二个真实业务模块验证复用能力。

但需要说明：PR #72 是文档变更，不代表 Listing 工作区已经上线。当前 AgentKit 仍然是已有的通用 Agent 平台，独立 Listing 模块属于后续计划。

我希望最后形成的产品是这样的：运营人员进入 Listing，就能像使用普通业务系统一样选商品、编辑内容和检查质量；需要 AI 时，在右侧直接提出要求。开发人员增加 Meeting 或 Analytics 时，不需要再写一套聊天、Session、Run 和模型调用。

**AgentKit 的底层能力继续保持通用，业务页面则允许各自长成合适的样子。** 这是这次架构调整最重要的取舍。

---

系列文章：
- [让 Agent 安全地操作业务数据：从 Session、Run 到业务上下文](/posts/2026-12-07-02-agent-business-context-and-data-safety)
- [开发可复用的 AI Native 业务模块：从 Listing 开始，别急着造平台](/posts/2026-12-07-03-building-reusable-ai-native-modules)

---

*本文记录 AgentKit 在 2026-12-07 的架构讨论与目标设计。图中的右侧结构是计划建设的目标，不代表当前代码已经实现。*
