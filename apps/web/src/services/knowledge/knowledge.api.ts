import type {
  ArticleDetail,
  ArticleSummary,
  KnowledgeBaseSummary,
} from '../../types/knowledge'
import { signedUpload } from '../attachments/attachments.api'
import { api, url } from '../http/client'

export const getKnowledgeBases = () => api<KnowledgeBaseSummary[]>('/knowledge/bases')
export const createKnowledgeBase = (fields: {
  name: string
  key?: string
  description?: string
  color?: string
  projectIds?: string[]
  teamIds?: string[]
}) => api<KnowledgeBaseSummary>('/knowledge/bases', 'POST', fields)
export const updateKnowledgeBase = (
  idOrKey: string,
  fields: {
    name?: string
    key?: string
    description?: string
    color?: string
    projectIds?: string[]
    teamIds?: string[]
    archived?: boolean
  },
) => api<KnowledgeBaseSummary>('/knowledge/bases/' + encodeURIComponent(idOrKey), 'PATCH', fields)

export const getKnowledgeBaseTree = (idOrKey: string) =>
  api<{ base: KnowledgeBaseSummary; articles: ArticleSummary[] }>('/knowledge/bases/' + encodeURIComponent(idOrKey))

export const queryArticles = (
  params: {
    knowledgeBaseId?: string
    projectId?: string
    teamId?: string
    q?: string
    tag?: string
    draft?: 'all' | 'drafts' | 'published'
    scope?: 'active' | 'archive'
    offset?: number
    limit?: number
  } = {},
) => api<{ items: ArticleSummary[]; total: number }>(url('/knowledge/articles', params).slice('/api/v1'.length))

export const getArticle = (idOrKey: string) =>
  api<ArticleDetail>('/knowledge/articles/' + encodeURIComponent(idOrKey))

export const createArticle = (fields: {
  knowledgeBaseId: string
  parentId?: string | null
  title: string
  body?: string
  tags?: string[]
  draft?: boolean
  linkedTaskIds?: string[]
}) => api<{ id: string; articleKey: string }>('/knowledge/articles', 'POST', fields)

export const updateArticle = (
  idOrKey: string,
  fields: {
    version: number
    title?: string
    body?: string
    parentId?: string | null
    tags?: string[]
    draft?: boolean
    linkedTaskIds?: string[]
  },
) => api<ArticleDetail>('/knowledge/articles/' + encodeURIComponent(idOrKey), 'PATCH', fields)

export const deleteArticleDraft = (idOrKey: string) =>
  api('/knowledge/articles/' + encodeURIComponent(idOrKey), 'DELETE')

export const archiveArticle = (idOrKey: string, archived: boolean) =>
  api('/knowledge/articles/' + encodeURIComponent(idOrKey) + '/archive', 'PUT', { archived })

export const restoreArticleRevision = (idOrKey: string, revisionId: string) =>
  api<ArticleDetail>(
    '/knowledge/articles/' + encodeURIComponent(idOrKey) + '/revisions/' + revisionId + '/restore',
    'POST',
  )

export const addArticleComment = (idOrKey: string, body: string, mentions: string[] = []) =>
  api('/knowledge/articles/' + encodeURIComponent(idOrKey) + '/comments', 'POST', { body, mentions })

export const editArticleComment = (idOrKey: string, commentId: string, body: string, mentions: string[] = []) =>
  api('/knowledge/articles/' + encodeURIComponent(idOrKey) + '/comments/' + commentId, 'PATCH', { body, mentions })

export const deleteArticleComment = (idOrKey: string, commentId: string) =>
  api('/knowledge/articles/' + encodeURIComponent(idOrKey) + '/comments/' + commentId, 'DELETE')

export const linkArticleTask = (articleIdOrKey: string, taskIdOrKey: string, linked: boolean) =>
  api(
    '/knowledge/articles/' + encodeURIComponent(articleIdOrKey) + '/tasks/' + encodeURIComponent(taskIdOrKey),
    linked ? 'PUT' : 'DELETE',
  )

export function articleFileUrl(articleIdOrKey: string, fileId: string, preview = false) {
  return url(
    `/knowledge/articles/${encodeURIComponent(articleIdOrKey)}/files/${fileId}/download`,
    preview ? { preview: 'true' } : undefined,
  )
}

export async function uploadArticleFile(articleIdOrKey: string, file: File, progress: (percent: number) => void) {
  const path = '/knowledge/articles/' + encodeURIComponent(articleIdOrKey) + '/files'
  const mimeType = file.type || 'application/octet-stream'
  const reserve = await api<{ id: string; url: string }>(path, 'POST', {
    fileName: file.name,
    mimeType,
    size: file.size,
  })
  await signedUpload(reserve.url, file, mimeType, progress)
  await api(path + '/' + reserve.id + '/finalize', 'POST')
  return { id: reserve.id, fileName: file.name, mimeType }
}

export const removeArticleFile = (articleIdOrKey: string, fileId: string) =>
  api('/knowledge/articles/' + encodeURIComponent(articleIdOrKey) + '/files/' + fileId, 'DELETE')
