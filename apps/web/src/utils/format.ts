export const titleCase = (value: string) => value.charAt(0).toUpperCase() + value.slice(1).toLowerCase()

export function readableDate(day: string, options: Intl.DateTimeFormatOptions = { month: 'short', day: 'numeric' }) {
  return new Intl.DateTimeFormat(undefined, { ...options, timeZone: 'UTC' }).format(new Date(day + 'T00:00:00Z'))
}

export function todayIn(timeZone: string) {
  const parts = new Intl.DateTimeFormat('en', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts()
  return ['year', 'month', 'day'].map(type => parts.find(part => part.type === type)!.value).join('-')
}

export function timeOfDayIn(timeZone: string): 'morning' | 'afternoon' | 'evening' {
  const hour = Number(new Intl.DateTimeFormat('en', { timeZone, hour: 'numeric', hour12: false }).format(new Date()))
  if (hour < 12) return 'morning'
  if (hour < 17) return 'afternoon'
  return 'evening'
}

export function formattedToday(timeZone: string) {
  return new Intl.DateTimeFormat(undefined, { timeZone, weekday: 'long', day: 'numeric', month: 'long' }).format(new Date())
}

export const when = (value: string, timeZone: string) =>
  new Intl.DateTimeFormat(undefined, { timeZone, dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value))

export function initials(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  if (!parts.length) return '?'
  if (parts.length === 1) return parts[0]!.slice(0, 2).toUpperCase()
  return (parts[0]![0]! + parts[parts.length - 1]![0]!).toUpperCase()
}

export function shortCode(name: string) {
  const words = name.trim().split(/[\s_-]+/).filter(Boolean)
  if (!words.length) return 'LST'
  if (words.length >= 2) return words.slice(0, 3).map(word => word[0]!.toUpperCase()).join('')
  return words[0]!.slice(0, 3).toUpperCase()
}

export function deriveProjectKey(name: string) {
  const words = name.trim().replace(/[^A-Za-z0-9\s]/g, '').split(/\s+/).filter(Boolean)
  if (!words.length) return ''
  const raw = words.length >= 2 ? words.map(w => w[0]).join('') : words[0]!.slice(0, 4)
  return raw.toUpperCase().replace(/^[^A-Z]/, 'P').slice(0, 6)
}

const AVATAR_TONES = [
  { bg: '#dee7ff', fg: '#1e40af' },
  { bg: '#f1f1ff', fg: '#5f5f97' },
  { bg: '#e5f5e8', fg: '#44601b' },
  { bg: '#ffefd5', fg: '#997146' },
  { bg: '#ffe4e0', fg: '#a21c27' },
  { bg: '#e0f2fe', fg: '#075985' },
]

export function avatarTone(seed: string) {
  let hash = 0
  for (let i = 0; i < seed.length; i++) hash = (hash * 31 + seed.charCodeAt(i)) | 0
  return AVATAR_TONES[Math.abs(hash) % AVATAR_TONES.length]!
}

export function formatDuration(minutes?: number | null) {
  if (!minutes || minutes <= 0) return '0m'
  const h = Math.floor(minutes / 60)
  const m = minutes % 60
  if (!h) return `${m}m`
  if (!m) return `${h}h`
  return `${h}h ${m}m`
}

export function addDaysIso(isoDate: string, delta: number) {
  const d = new Date(isoDate + 'T00:00:00Z')
  d.setUTCDate(d.getUTCDate() + delta)
  return d.toISOString().slice(0, 10)
}

export type BranchPrefix = 'feat' | 'fix' | 'task' | 'bugfix' | 'hotfix' | 'chore' | 'epic'

export function defaultBranchPrefix(issueType: string): BranchPrefix {
  switch (issueType) {
    case 'BUG':
      return 'fix'
    case 'STORY':
      return 'feat'
    case 'EPIC':
      return 'epic'
    default:
      return 'task'
  }
}

export function suggestGitBranch(
  issueType: string,
  issueKey: string,
  title: string,
  prefix?: BranchPrefix,
): string {
  const resolvedPrefix = prefix ?? defaultBranchPrefix(issueType)
  const slug = title
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48)
    .replace(/-+$/g, '')
  const key = issueKey.trim().toUpperCase()
  return slug ? `${resolvedPrefix}/${key}-${slug}` : `${resolvedPrefix}/${key}`
}
