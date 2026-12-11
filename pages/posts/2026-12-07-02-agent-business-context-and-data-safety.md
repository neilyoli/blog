---
title: 让 Agent 安全地操作业务数据：从 Session、Run 到业务上下文
lang: zh
excerpt: Agent 能调用工具，不代表它知道自己该修改哪条业务记录。本文从 Listing 草稿的并发修改场景出发，拆解 Session、Run、BusinessContextSnapshot、Tool 执行身份和业务 Service 的关系。
tags:
  - AgentKit
  - Agent Runtime
  - Java
  - 软件架构
  - 数据一致性
---

# 让 Agent 安全地操作业务数据：从 Session、Run 到业务上下文

假设一个运营人员打开 Listing 页面，选中 SKU-A，让 AI 优化标题和五点描述。

Agent 开始执行后，用户又切换到了 SKU-B。与此同时，用户手动改了 SKU-A 的第一条卖点。

这时有三个问题：

1. 正在执行的 Run 到底应该操作 SKU-A 还是 SKU-B？
2. AI 修改时，怎么知道当前用户是谁、有没有权限？
3. 用户已经改过的数据，AI 能不能直接覆盖？

这些问题和模型聪不聪明没有关系。它们属于业务系统的数据一致性和权限设计。

AgentKit 原本已经有 Session、Run、AgentScope Runtime、工具注册和执行事件。要让它参与真实业务，还需要把一次 AI 执行和具体业务对象明确关联起来。

本文以 Listing 为例，讨论这条链路应该怎么设计。这里的代码和接口是目标设计，不是当前已经交付的实现。

## 一、先把四种数据分开

容易混在一起的有四个对象：

| 对象 | 它回答的问题 | 例子 |
|---|---|---|
| Agent | 这个智能体能做什么 | Listing Copilot |
| Session | 用户正在和它连续讨论什么 | SKU-A 的 Listing 对话 |
| Run | 这一次具体执行什么任务 | 优化第二条卖点 |
| Business Record | 最终业务数据是什么 | ListingDraft revision 8 |

它们不能互相替代。

一份 ListingDraft 可能经历十几次对话和几十次 Run。聊天记录能说明用户说过什么、Agent 做过什么，但不能代替草稿本身。

同样，Run 成功也不等于业务操作一定成功。模型回答“已完成”，不能代替数据库里真实保存的记录。

## 二、Session 绑定业务对象，Run 固定本次版本

第一版可以采用一个简单约定：一份 ListingDraft 对应一个主要 Copilot Session。

例如：

~~~text
ListingDraft: draft-10001
    |
    +-- copilotSessionId
             |
             v
        AgentSession
             |
             +-- agentId
             +-- agentVersionId
             |
             v
          AgentRun
~~~

用户重新打开这份草稿时，恢复原来的 Session。切换到另一份草稿时，使用另一条 Session。

Session 只保存通用的业务关联信息，例如：

- businessModuleCode：listing。
- businessResourceType：listing_draft。
- businessResourceId：草稿 ID。

不需要新建 ListingSession 或 BusinessSession。普通聊天的业务关联字段为空，仍然走现有 Session 机制。

但只绑定 Session 还不够。草稿内容会变，所以每次 Run 受理时，都要固定本次执行使用的业务对象和版本。

![Run 业务上下文的受理与执行流程](/diagrams/agentkit-ai-native/03-run-business-context.svg)

[查看图 3 的 Mermaid 源文件](/diagrams/agentkit-ai-native/03-run-business-context.mmd)

Run 受理时，服务端从 Session 读取业务关联，再由对应业务模块解析资源权限、当前 revision 和必要的版本引用，最后保存一份 BusinessContextSnapshot。

前端不需要每次提交商品 ID、平台、站点和草稿 ID。只要 Session 已经绑定草稿，这些信息就能从服务端确定。

## 三、两种快照解决的是不同问题

AgentKit 已经有 AgentRuntimeConfigSnapshot，用来固定一次 Run 使用的 Agent 配置，例如模型、Skill、Tool 绑定和 MCP 工具。

这份快照不应该再塞入 Listing 的商品资料和草稿内容。

建议把两类信息分开：

| 快照 | 固定什么 | 解决什么问题 |
|---|---|---|
| AgentRuntimeConfigSnapshot | AgentVersion、模型、Skills、Tools、MCP 等 | 运行时配置变化后，旧 Run 仍按原配置执行 |
| BusinessContextSnapshot | 模块、资源 ID、revision、产品资料版本和必要参数 | 用户切换页面或业务数据变化后，旧 Run 仍操作原目标 |

一个示意结构：

~~~json
{
  "moduleCode": "listing",
  "resourceType": "listing_draft",
  "resourceId": "draft-10001",
  "schemaVersion": 1,
  "resourceRevision": 8,
  "payload": {
    "productSnapshotId": "product-snapshot-8",
    "marketplaceCode": "AMAZON_US",
    "locale": "en-US"
  }
}
~~~

快照只保存资源引用、版本和必要参数，不要把整张页面的 React State、完整图片内容或凭证复制进去。

商品资料也要有自己的版本。否则 Run 只记住了 Product ID，执行过程中外部资料发生变化，最后仍然无法确定模型实际读到的内容。

这里还有一个事务边界：Run 受理时的上下文解析只做本地数据库读取和权限检查，不在事务里调用模型、MCP 或外部 HTTP。网络请求和模型等待必须放在事务之外，不能把 Run 受理变成一个长事务。

## 四、Tool 不能只拿到模型传入的参数

当前 AgentTool 的基础入口是：

~~~java
AgentToolResult execute(Map<String, Object> arguments);
~~~

这个参数表达的是模型请求工具时提交的业务参数。它不应该同时承担用户身份、Run ID 和业务资源上下文。

例如，模型可以提交：

~~~json
{
  "field": "bulletPoints",
  "index": 1,
  "content": "Fast charging with an adjustable viewing angle"
}
~~~

但模型不能决定：

- 当前是谁发起的 Run。
- 当前 Run 属于哪个 Session。
- 当前用户的 employeeId。
- 当前允许修改哪份 ListingDraft。
- 本次工具调用的可信 ID。

这些信息应该由 Runtime 提供。

目标设计中增加一个不可变的 AgentToolExecutionContext，内容包括：

- Run ID、Session ID、Tool Call ID。
- 现有 AgentExecutionOwner。
- 本次 Run 的 BusinessContextSnapshot。

示意代码：

~~~java
public record AgentToolExecutionContext(
        String runId,
        String sessionId,
        String toolCallId,
        AgentExecutionOwner owner,
        BusinessContextSnapshot businessContext
) {
}
~~~

这是一个接口设计示例。真正改造时要先盘点现有 AgentTool 实现和 AgentScopeToolBridge 的特殊执行分支，再统一调整执行入口。不能只给 Listing 单独建一个 BusinessAgentTool，否则很快又会出现两套工具体系。

也不要把这些信息塞进 arguments：

~~~java
arguments.put("__ownerId", ownerId);
arguments.put("__businessContext", context);
~~~

模型参数和宿主提供的可信上下文应该是两条不同的数据通道。

## 五、Agent Tool 和页面必须调用同一个业务 Service

这条规则看起来普通，却是整个架构能不能长期维护的关键。

![人工操作与 AI 操作共用业务 Service](/diagrams/agentkit-ai-native/04-shared-business-service.svg)

[查看图 4 的 Mermaid 源文件](/diagrams/agentkit-ai-native/04-shared-business-service.mmd)

人工操作：

~~~text
Listing UI
  -> Listing Controller
  -> ListingService
  -> Validator
  -> DAO
~~~

AI 操作：

~~~text
AgentScope Runtime
  -> AgentToolRegistry
  -> Listing Agent Tool
  -> ListingService
  -> Validator
  -> DAO
~~~

两条路径最终落到同一个 ListingService。

Agent Tool 不直接操作 DAO，也不重新实现一遍标题长度、字段校验和业务状态判断。

另一个需要注意的地方是身份。当前 HTTP 请求里的员工信息可能通过 ThreadLocal 获取，但后台 Run 没有天然的 HTTP 请求上下文。

因此，业务 Service 应该支持显式传入操作人。Controller 从当前登录上下文构造身份，Agent Tool 从 AgentToolExecutionContext 读取身份。不能在后台工具里调用依赖 HTTP ThreadLocal 的方法，再假设权限已经检查过。

Tool 绑定权限和业务数据权限也不是一回事：

- Agent 是否允许使用 listing 工具，是工具绑定层的检查。
- 当前员工是否有权修改 draft-10001，是业务资源权限检查。

两项都要做。模块编码只能说明工具属于哪个业务模块，不能代替员工的数据访问权限。

## 六、revision 解决 AI 和人工修改冲突

回到开头的场景。

当前 ListingDraft revision 是 8。AI 开始生成内容后，用户手动修改第一条卖点并保存，revision 变成 9。

如果 AI 还拿着 revision 8 的整份草稿直接 UPDATE，就可能把用户的修改覆盖掉。

所以草稿更新需要使用乐观锁：

~~~sql
UPDATE listing_draft
SET content = :content,
    revision = revision + 1
WHERE id = :draftId
  AND revision = :expectedRevision;
~~~

如果影响行数是 0，说明版本已经变化，服务端返回明确的版本冲突。

第一版不需要 CRDT，也不需要复杂的字段级合并。

我更建议 AI 生成结果先成为一份候选结果，记录它基于哪个 revision 生成。用户应用时再检查当前版本：

- 版本没变：可以应用。
- 版本已经变化：拒绝覆盖，重新读取并让用户决定是否重新生成或应用部分字段。

对于首次生成、草稿字段为空的情况，可以按明确的用户指令直接填入；但覆盖已有内容时，应该展示差异。

还有一个前端细节：用户编辑器里有未保存内容时，发送 AI 指令前先保存。保存失败就不要提交 Run。否则 AI 拿到的仍然是旧版本，后端再严密的 revision 检查也无法知道用户本来想让它参考什么。

## 七、Run 幂等和 Tool 幂等不是一回事

AgentKit 已经有 Run 级别的幂等机制，解决同一条用户消息因为网络重试被重复受理的问题。

但它不能自动防止业务 Tool 重复写入。

举个例子：

1. Agent 调用保存候选结果的 Tool。
2. ListingService 已经写入数据库。
3. 返回 Tool 结果前，进程或连接发生异常。
4. 执行恢复或重试后，同一个 Tool 操作再次到达。

如果业务 Service 没有幂等保护，就可能产生重复生成记录。

因此，有副作用的业务 Tool 还需要自己的 operationId。第一版可以用 Run ID 和 Tool Call ID 组合，并通过数据库唯一约束和结果读取保证重复请求返回原结果。

可以这样区分：

| 层级 | 负责解决什么问题 |
|---|---|
| Run 幂等 | 同一用户消息不被重复受理 |
| Tool 幂等 | 同一次工具操作不重复产生副作用 |
| 业务状态约束 | 不允许非法状态转换和旧版本覆盖 |

不要为了这个场景再建设一套通用分布式任务平台。

## 八、INPUT HITL 不是通用审批中心

AgentKit 已经有通用 INPUT HITL。

它适合处理：

> 当前商品资料缺少平台站点，请选择 Amazon US 或 Amazon UK。

用户提交后，原 Run 继续执行。

但它不等于业务审批。例如：

> Listing 已生成，是否发布到 Amazon？

这是一个有外部副作用的业务确认，需要单独定义操作范围、权限和确认状态。不能因为已经有 INPUT 表单，就认为通用审批已经完成。

第一版可以让 AI 生成和修改草稿，外部发布仍然由业务页面发起并明确确认。等确实需要用户通过对话发起发布，再设计对应的确认交互。

## 九、SSE 负责通知，业务 API 返回真实数据

业务页面不需要建立第二套 WebSocket。

第一版可以复用现有 Run SSE：

1. Listing Tool 保存候选结果。
2. AgentScope 发出工具完成事件。
3. 前端收到事件后，重新查询当前 ListingDraft 和生成记录。
4. 页面用服务端返回的数据更新编辑器。

SSE 是执行进度和状态通知，不是业务数据的第二个事实来源。

这也意味着不用把完整的 Listing 内容塞进 tool.completed 事件，更不需要为了一个页面刷新引入消息总线。

## 十、把整条链路串起来

用户选择 SKU-A，创建 ListingDraft，并打开对应 Copilot。AgentKit 创建业务 Session，Session 固定绑定 ListingDraft。

用户发送“生成 Amazon US Listing”后：

1. Run 受理时解析业务上下文。
2. 保存本次使用的草稿 revision 和 ProductSnapshot 引用。
3. AgentScope 按冻结的 Agent 配置执行。
4. Listing Tool 通过可信执行上下文取得操作人和业务对象。
5. ListingService 读取固定产品资料，完成必要校验。
6. AI 生成候选内容，业务服务保存生成记录。
7. SSE 通知页面，页面重新读取生成结果。
8. 用户检查差异并应用，服务端校验 expectedRevision。

整条链路中，Agent 负责理解和组织任务，Tool 负责把模型请求转换成受控的业务调用，Service 负责业务规则和数据写入。

## 结尾：Agent 能操作业务，关键是先知道它代表谁、操作什么

模型能调用工具，只是接入业务的第一步。

真正让 Agent 进入业务系统，还需要明确它代表哪个用户、正在操作哪条记录、使用哪一版数据，以及失败或重试时怎样避免重复写入。

AgentKit 这次的目标设计没有另建 Runtime，也没有把业务数据放进 Agent 配置。需要补的是 Session 与业务对象的关联、Run 级上下文快照，以及 Tool 执行时的可信身份。

这些约定先在 Listing 中验证。以后 Meeting 或 Analytics 接入时，可以复用同一套执行机制，但仍然由各自的业务 Service 管理自己的数据。

---

系列文章：
- [从 Agent 平台到 AI 应用底座：AgentKit 为什么需要业务工作区](/posts/2026-12-07-01-agentkit-platform-to-ai-app-base)
- [开发可复用的 AI Native 业务模块：从 Listing 开始，别急着造平台](/posts/2026-12-07-03-building-reusable-ai-native-modules)

---

*本文描述 AgentKit 目标架构中的执行契约。BusinessContextSnapshot 和 AgentToolExecutionContext 尚未实施，示例代码用于说明设计，不是当前可直接调用的 API。*
