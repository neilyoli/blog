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
    subtitle: 'Agent Engineering in Java',
    featured: true,
    status: '持续探索 · 私有项目',
    desc: '面向 Java 生态的 Agent 工程项目，主要关注 Agent 执行、会话与任务状态、Tools 和 Skills 扩展，以及运行过程中的管理。',
    details: [
      '最初是从 ReAct Agent 开始，想弄清楚 Agent 在 Java 项目里应该怎么运行。后来转向 AgentScope Harness，开始关注 Agent Runtime、任务生命周期和工具扩展。',
      '现在我更在意的是：执行过程能不能看清楚，任务状态能不能管住，工具能不能按权限使用。这些基础能力做好之后，再考虑多个 Agent 怎么配合。',
      '我的想法一直是：先让一个 Agent 可靠，再让多个 Agent 高效。项目还在继续做，有些设计已经用在项目里，有些还需要边做边验证。',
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
    subtitle: 'AI-powered Listing Creation',
    status: '持续迭代 · 私有项目',
    desc: '面向跨境电商运营的 Listing 创作产品。根据产品资料、平台规则和品牌风格生成 Listing 内容，再通过质量校验检查结果是否符合要求。',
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
    subtitle: 'From Meeting Notes to Follow-ups',
    status: '持续迭代 · 公开插件',
    desc: '从企业会议纪要中找出需要落实的事项，整理负责人、截止日期和验收标准，再同步到任务看板。后续可以确认负责人、更新进度，也能在新会议中检查之前的任务有没有被继续跟进。',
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
