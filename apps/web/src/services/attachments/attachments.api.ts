import type { FileEntry } from '../../types/discussion'
import { api, url } from '../http/client'

export function downloadUrl(taskId: string, id: string, preview = false) {
  return url(`/tasks/${taskId}/files/${id}/download`, preview ? { preview: 'true' } : undefined)
}

export function signedUpload(destination: string, file: File, mimeType: string, progress: (percent: number) => void) {
  return new Promise<void>((resolve, reject) => {
    const req = new XMLHttpRequest()
    req.open('PUT', destination)
    req.timeout = 120000
    req.setRequestHeader('Content-Type', mimeType)
    req.upload.onprogress = event => { if (event.lengthComputable) progress(Math.round(event.loaded / event.total * 100)) }
    req.onload = () => req.status >= 200 && req.status < 300 ? resolve() : reject(new Error('Upload failed. Try this file again.'))
    req.onerror = req.ontimeout = () => reject(new Error('The upload did not finish. Check your connection and retry.'))
    req.send(file)
  })
}

export async function upload(taskId: string, file: File, progress: (percent: number) => void, commentId?: string) {
  const path = '/tasks/' + taskId + '/files'
  const mimeType = file.type || 'application/octet-stream'
  const reserve = await api<{ id: string; url: string }>(path, 'POST', { commentId, fileName: file.name, mimeType, size: file.size })
  await signedUpload(reserve.url, file, mimeType, progress)
  await api(path + '/' + reserve.id + '/finalize', 'POST')
  return { id: reserve.id, fileName: file.name, mimeType }
}

export const listAttachments = (taskId: string) => api<FileEntry[]>('/tasks/' + taskId + '/files')
export const deleteAttachment = (taskId: string, id: string) => api('/tasks/' + taskId + '/files/' + id, 'DELETE')
