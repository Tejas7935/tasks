import type { Account } from '../../types/workspace'
import { api } from '../http/client'

export type AuthStatus = {
  hasWorkspace: boolean
  workspaceName: string | null
  hasOwner: boolean
}

export type PublicBranding = {
  name: string | null
  slug: string | null
  publicUrl: string | null
  brandColor: string
  logoUrl: string | null
}

export type InvitationInfo = {
  email: string
  workspaceName: string
  expiresAt: string
}

export const getAuthStatus = () => api<AuthStatus>('/auth/status')
export const getPublicBranding = () => api<PublicBranding>('/auth/branding')
export const getInvitationInfo = (token: string) =>
  api<InvitationInfo>('/auth/invitation?token=' + encodeURIComponent(token))
export const getSession = () => api<Account>('/auth/session')
export const createWorkspace = (fields: {
  name: string
  slug?: string
  brandColor?: string
  timezone: string
  projectName?: string
  projectKey?: string
  projectColor?: string
}) => api<{ id: string; name: string; slug?: string | null; brandColor?: string; projectId: string; projectKey: string }>('/auth/workspace', 'POST', fields)
export const authenticate = (mode: 'accept' | 'login' | 'register', fields: object) =>
  api<Account>('/auth/' + mode, 'POST', fields)
export const signOut = () => api('/auth/logout', 'POST')
