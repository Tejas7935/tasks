import { api } from '../http/client';

export type Template = { id: string; name: string; kind: 'ISSUE' | 'PROJECT' | 'TASK' | 'LIST'; description: string }
export type ImportPreview = { columns: string[]; rows: string[][]; mapping: Record<string, number> }
export type ImportResult = { created: number; valid: number; errors: { row: number; message: string }[] }

export const getTemplates = () => api<Template[]>('/templates')
export const saveTemplate = (kind: 'ISSUE' | 'PROJECT', sourceId: string, name: string) => api('/templates', 'POST', { kind, sourceId, name })
export const deleteTemplate = (id: string) => api('/templates/' + id, 'DELETE')
export const instantiateTemplate = (id: string, fields: object) => api<{ taskId?: string; projectId?: string }>('/templates/' + id + '/use', 'POST', fields)
export const previewImport = (file: FormData) => api<ImportPreview>('/imports/preview', 'POST', file)
export const executeImport = (fields: object) => api<ImportResult>('/imports/execute', 'POST', fields)
