import type { IssueType } from './tasks'
import type { Person, Project, Status, TeamSummary } from './workspace'

export type KnowledgeBaseSummary = {
  id: string
  name: string
  key: string
  description: string
  color: string
  position: number
  archivedAt: string | null
  projects: { project: Pick<Project, 'id' | 'key' | 'name' | 'color'> }[]
  teams?: { team: Pick<TeamSummary, 'id' | 'name' | 'key' | 'color'> }[]
  _count?: { articles: number }
}

export type ArticleSummary = {
  id: string
  knowledgeBaseId: string
  knowledgeBase?: Pick<KnowledgeBaseSummary, 'id' | 'key' | 'name' | 'color'>
  parentId: string | null
  articleNumber: number
  articleKey: string
  title: string
  tags: string[]
  draft: boolean
  version: number
  updatedAt: string
  author: Person
  lastEditor: Person
  _count: { children: number; comments: number; files: number; linkedTasks: number }
}

export type ArticleRevision = {
  id: string
  articleId: string
  version: number
  title: string
  body: string
  createdAt: string
  editor: Person
}

export type ArticleComment = {
  id: string
  articleId: string
  body: string
  mentions: string[]
  createdAt: string
  editedAt: string | null
  author: Person
}

export type ArticleFile = {
  id: string
  fileName: string
  mimeType: string
  size: number
  createdAt: string
  uploader: Person
}

export type ArticleLinkedTask = {
  task: {
    id: string
    issueKey: string
    issueType: IssueType
    title: string
    status: Pick<Status, 'id' | 'name' | 'color' | 'isComplete'>
    project: Pick<Project, 'id' | 'key' | 'name' | 'color'>
  }
}

export type ArticleDetail = {
  id: string
  knowledgeBaseId: string
  knowledgeBase: KnowledgeBaseSummary
  parentId: string | null
  parent: { id: string; articleKey: string; title: string } | null
  children: { id: string; articleKey: string; title: string; draft: boolean; updatedAt: string }[]
  articleNumber: number
  articleKey: string
  title: string
  body: string
  tags: string[]
  draft: boolean
  version: number
  archivedAt: string | null
  createdAt: string
  updatedAt: string
  author: Person
  lastEditor: Person
  revisions: ArticleRevision[]
  comments: ArticleComment[]
  files: ArticleFile[]
  linkedTasks: ArticleLinkedTask[]
}

export type ArticleTemplate = {
  id: 'blank' | 'meeting' | 'prd' | 'decision' | 'runbook'
  name: string
  description: string
  defaultTitle: string
  tags: string[]
  body: string
}

export const ARTICLE_TEMPLATES: ArticleTemplate[] = [
  {
    id: 'blank',
    name: 'Blank article',
    description: 'Start fresh with an empty canvas.',
    defaultTitle: '',
    tags: [],
    body: '',
  },
  {
    id: 'meeting',
    name: 'Meeting notes',
    description: 'Capture agenda, attendees, discussion notes, and action items.',
    defaultTitle: 'Weekly Sync — Meeting Notes',
    tags: ['meeting-notes'],
    body: [
      '## Attendees',
      '- ',
      '',
      '## Agenda',
      '1. ',
      '',
      '## Key Decisions',
      '- ',
      '',
      '## Action Items',
      '- [ ] Owner: ',
    ].join('\n'),
  },
  {
    id: 'prd',
    name: 'Product Requirements (PRD)',
    description: 'Define problem statement, user stories, scope, and rollout metrics.',
    defaultTitle: 'Feature PRD — ',
    tags: ['prd', 'spec'],
    body: [
      '## Background & Problem',
      'What problem are we solving and why now?',
      '',
      '## Goals & Success Metrics',
      '- ',
      '',
      '## Proposed Solution & Scope',
      '- In scope:',
      '- Out of scope:',
      '',
      '## Open Questions',
      '- ',
    ].join('\n'),
  },
  {
    id: 'decision',
    name: 'Decision / RFC',
    description: 'Document options considered, trade-offs, and final technical decision.',
    defaultTitle: 'RFC: ',
    tags: ['decision', 'rfc'],
    body: [
      '## Context',
      'Describe the technical or product decision to be made.',
      '',
      '## Options Considered',
      '1. **Option A** — Pros / Cons',
      '2. **Option B** — Pros / Cons',
      '',
      '## Decision & Outcome',
      'Selected approach and follow-up tasks.',
    ].join('\n'),
  },
  {
    id: 'runbook',
    name: 'Runbook & Troubleshooting',
    description: 'Operational checklist, alerts, diagnostic commands, and escalation steps.',
    defaultTitle: 'Runbook: ',
    tags: ['runbook', 'ops'],
    body: [
      '## Service Overview',
      '',
      '## Common Alerts & Symptoms',
      '- ',
      '',
      '## Diagnosis & Mitigation Steps',
      '1. Check logs and health endpoint',
      '2. Verify database connectivity',
      '',
      '## Escalation Contacts',
      '- ',
    ].join('\n'),
  },
]
