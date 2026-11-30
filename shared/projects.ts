export interface ProjectFocusArea {
  title: string
  description: string
  icon: string
}

export interface ProjectItem {
  name: string
  subtitle: string
  desc: string
  details?: string[]
  focusAreas?: ProjectFocusArea[]
  icon: string
  tech: string[]
  status: string
  featured?: boolean
  link?: string
  repo?: string
}

export const selectedProjects: ProjectItem[] = [
  {
    name: 'AgentKit',
    subtitle: 'Agent Engineering for Java',
    featured: true,
    status: '持续探索 · 私有项目',
    desc: '面向 Java 生态的 Agent 工程平台，重点处理 Agent 执行、会话与任务状态、Tools / Skills 扩展，以及运行过程中的权限和治理。',
    details: [
      '项目从 ReAct Agent 起步，随后转向 AgentScope Harness。技术重点也从模型调用和推理流程，扩展到 Agent 的执行生命周期、任务状态、工具调用和权限控制。',
      '当前主要解决单个 Agent 的可靠执行：运行过程可追踪，任务状态有明确管理，工具调用有权限边界。多 Agent 协作建立在这些基础能力之上。',
      'AgentKit 仍在持续开发，架构会根据业务项目中的实际使用情况调整。',
    ],
    focusAreas: [
      {
        title: 'Runtime',
        description: '执行流程与生命周期',
        icon: 'i-carbon-flow',
      },
      {
        title: 'Extensions',
        description: 'Tools 与 Skills 扩展',
        icon: 'i-carbon-application-web',
      },
      {
        title: 'Governance',
        description: '任务、状态与运行治理',
        icon: 'i-carbon-security',
      },
    ],
    icon: 'i-carbon-bot',
    tech: [
      'i-logos-java',
      'i-logos-spring-icon',
      'i-logos-react',
      'i-logos-typescript-icon',
    ],
  },
  {
    name: 'MagicListing',
    subtitle: 'AI Listing for Cross-border Commerce',
    status: '持续迭代 · 私有项目',
    desc: '面向跨境电商运营的 AI Listing 创作产品。结合产品资料、平台规则和品牌要求生成商品内容，并对内容质量与平台规范进行校验。',
    icon: 'i-carbon-shopping-bag',
    tech: [
      'i-logos-java',
      'i-logos-spring-icon',
      'i-logos-vue',
      'i-logos-typescript-icon',
    ],
  },
  {
    name: 'Meeting Agent',
    subtitle: 'Meeting Notes to Action Tracking',
    status: '持续迭代 · 公开插件',
    desc: '面向企业会议后的任务落实。从会议纪要中提取行动项、负责人、截止日期和验收标准，同步到飞书多维表格，并在后续会议中追踪进展和任务承接情况。',
    icon: 'i-carbon-calendar-check',
    link: 'https://github.com/neilyoli/agenteam/tree/main/agenteam-server/agenteam-plugin-meeting',
    repo: 'neilyoli/agenteam',
    tech: [
      'i-logos-java',
      'i-logos-spring-icon',
      'i-logos-mysql',
    ],
  },
]
