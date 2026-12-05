const RESERVED_SLUGS = new Set([
  'api',
  'w',
  'browse',
  'projects',
  'knowledge',
  'teams',
  'profile',
  'settings',
  'dashboard',
  'templates',
  'timesheet',
  'week',
  'your-work',
  'completed',
  'drafts',
  'archive',
  'search',
  'login',
  'signup',
])

export function deriveWorkspaceSlug(name: string): string {
  const cleaned = name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 44)
  if (cleaned.length < 2) return ''
  return RESERVED_SLUGS.has(cleaned) ? `${cleaned}-ws` : cleaned
}

export function stripWorkspacePrefix(pathname: string): { path: string; slug: string } {
  const clean = pathname.length > 1 && pathname.endsWith('/') ? pathname.slice(0, -1) : pathname || '/'
  const match = clean.match(/^\/w\/([^/]+)(\/.*)?$/i)
  if (!match?.[1]) return { path: clean, slug: '' }
  const rest = match[2] || '/'
  return {
    slug: decodeURIComponent(match[1]).toLowerCase(),
    path: rest.length > 1 && rest.endsWith('/') ? rest.slice(0, -1) : rest,
  }
}

export function withWorkspaceSlug(path: string, workspaceSlug?: string | null): string {
  const normalized = path.startsWith('/') ? path : '/' + path
  if (!workspaceSlug) return normalized
  if (/^\/w\/[^/]+(\/|$)/i.test(normalized)) return normalized
  return '/w/' + encodeURIComponent(workspaceSlug) + (normalized === '/' ? '' : normalized)
}

export function workspaceOrigin(workspace?: { publicUrl?: string | null }): string {
  return workspace?.publicUrl?.trim().replace(/\/+$/, '') || location.origin
}

export function workspaceShareUrl(
  workspace: { slug?: string | null; publicUrl?: string | null } | undefined,
  relativePath: string,
): string {
  const base = workspaceOrigin(workspace)
  return new URL(withWorkspaceSlug(relativePath, workspace?.slug), base).href
}

export function inviteShareUrl(
  workspace: { publicUrl?: string | null } | undefined,
  invitePath: string,
): string {
  return new URL(invitePath, workspaceOrigin(workspace)).href
}
