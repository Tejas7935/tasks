import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { avatarTone, initials } from '../../utils/format'

type AvatarRegistry = {
  byId: Map<string, string>
  byName: Map<string, string>
}

const AvatarRegistryContext = createContext<AvatarRegistry>({
  byId: new Map(),
  byName: new Map(),
})

export function AvatarProvider({
  users,
  children,
}: {
  users: { id: string; name: string; avatarUrl?: string | null }[]
  children: ReactNode
}) {
  const value = useMemo<AvatarRegistry>(() => {
    const byId = new Map<string, string>()
    const byName = new Map<string, string>()
    for (const user of users) {
      if (!user.avatarUrl) continue
      byId.set(user.id, user.avatarUrl)
      if (!byName.has(user.name)) byName.set(user.name, user.avatarUrl)
    }
    return { byId, byName }
  }, [users])

  return (
    <AvatarRegistryContext.Provider value={value}>
      {children}
    </AvatarRegistryContext.Provider>
  )
}

export function Avatar({
  name,
  src,
  userId,
  size = 26,
  title,
}: {
  name: string
  src?: string | null
  userId?: string
  size?: number
  title?: string
}) {
  const registry = useContext(AvatarRegistryContext)
  const resolvedSrc =
    src !== undefined
      ? src
      : (userId ? registry.byId.get(userId) : undefined) ?? registry.byName.get(name) ?? null
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    setFailed(false)
  }, [resolvedSrc])

  if (resolvedSrc && !failed) {
    return (
      <img
        className="avatar avatar-img"
        src={resolvedSrc}
        alt={name}
        title={title ?? name}
        width={size}
        height={size}
        style={{ width: size, height: size }}
        onError={() => setFailed(true)}
      />
    )
  }

  const tone = avatarTone(name)
  return (
    <span
      className="avatar"
      title={title ?? name}
      style={{
        width: size,
        height: size,
        fontSize: Math.max(9, Math.round(size * 0.37)),
        background: tone.bg,
        color: tone.fg,
      }}
    >
      {initials(name)}
    </span>
  )
}

export function AvatarStack({ names, max = 4 }: { names: string[]; max?: number }) {
  const shown = names.slice(0, max)
  const extra = names.length - shown.length
  return (
    <span className="avatar-stack">
      {shown.map((name, index) => (
        <Avatar key={name + '-' + index} name={name} size={26} />
      ))}
      {extra > 0 && (
        <span
          className="avatar"
          title={`${extra} more`}
          style={{ width: 26, height: 26, fontSize: 10, background: 'var(--surface)', color: 'var(--ink-2)' }}
        >
          +{extra}
        </span>
      )}
    </span>
  )
}
