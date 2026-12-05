import { Plus, UserPlus, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { type Person, type ProjectRoleDef } from '../../types/workspace'
import { Avatar } from '../common/Avatar'
import { SelectField } from '../ui/SelectField'

export type MemberDraft = {
  user: Person
  role: 'EDITOR' | 'VIEWER'
  roleId?: string | null
  roleDef?: Pick<ProjectRoleDef, 'id' | 'key' | 'name' | 'color' | 'permissions'> | null
}

export function MemberRolePicker({
  members,
  allUsers,
  projectRoles = [],
  currentUserId,
  canEdit = true,
  onAdd,
  onRoleChange,
  onRemove,
  onInviteEmail,
}: {
  members: MemberDraft[]
  allUsers: Person[]
  projectRoles?: ProjectRoleDef[]
  currentUserId: string
  canEdit?: boolean
  onAdd: (user: Person, roleIdOrLegacy: string) => void
  onRoleChange: (userId: string, roleIdOrLegacy: string) => void
  onRemove: (userId: string) => void
  onInviteEmail?: (email: string) => void
}) {
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState(false)
  const searchRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const onPointer = (event: MouseEvent) => {
      if (!searchRef.current?.contains(event.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', onPointer)
    return () => document.removeEventListener('mousedown', onPointer)
  }, [open])

  const owners = allUsers.filter(u => u.role === 'OWNER')
  const selectedIds = new Set([...owners.map(u => u.id), ...members.map(m => m.user.id)])
  const term = query.trim().toLowerCase()
  const candidates = allUsers
    .filter(u => !selectedIds.has(u.id))
    .filter(u => !term || u.name.toLowerCase().includes(term) || u.email.toLowerCase().includes(term))

  const looksLikeEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(query.trim())

  const useRoleDefs = projectRoles.length > 0
  const roleOptions = useRoleDefs
    ? projectRoles.map(r => ({ value: r.id, label: r.name, color: r.color }))
    : [
        { value: 'EDITOR', label: 'Developer' },
        { value: 'VIEWER', label: 'Viewer' },
      ]
  const defaultAddRole = useRoleDefs
    ? (projectRoles.find(r => r.key === 'EDITOR')?.id ?? projectRoles[0]!.id)
    : 'EDITOR'

  function resolveMemberValue(member: MemberDraft) {
    if (!useRoleDefs) return member.role
    if (member.roleId) return member.roleId
    return projectRoles.find(r => r.key === member.role)?.id ?? projectRoles[0]!.id
  }

  function resolveMemberLabel(member: MemberDraft) {
    if (member.roleDef?.name) return member.roleDef.name
    if (useRoleDefs && member.roleId) {
      return projectRoles.find(r => r.id === member.roleId)?.name ?? member.role
    }
    return member.role === 'EDITOR' ? 'Developer' : 'Viewer'
  }

  return (
    <div className="member-picker">
      <div className="member-list">
        {owners.map(owner => (
          <div className="member-row" key={owner.id}>
            <Avatar name={owner.name} size={28} />
            <div className="grow" style={{ minWidth: 0 }}>
              <strong style={{ fontSize: 12.5 }}>
                {owner.name}{owner.id === currentUserId ? ' (You)' : ''}
              </strong>
              <small>{owner.email}</small>
            </div>
            <span className="pill">Owner</span>
          </div>
        ))}

        {members.map(member => (
          <div className="member-row" key={member.user.id}>
            <Avatar name={member.user.name} size={28} />
            <div className="grow" style={{ minWidth: 0 }}>
              <strong style={{ fontSize: 12.5 }}>
                {member.user.name}{member.user.id === currentUserId ? ' (You)' : ''}
              </strong>
              <small>{member.user.email}</small>
            </div>
            {canEdit && member.user.id !== currentUserId ? (
              <div className="actions nowrap" style={{ gap: 6 }}>
                <SelectField
                  ariaLabel={'Role for ' + member.user.name}
                  value={resolveMemberValue(member)}
                  variant="inline"
                  align="end"
                  options={roleOptions}
                  onChange={next => onRoleChange(member.user.id, next)}
                />
                <button
                  type="button"
                  className="icon ghost"
                  style={{ width: 26, minWidth: 26, height: 26, minHeight: 26 }}
                  aria-label={'Remove ' + member.user.name}
                  onClick={() => onRemove(member.user.id)}
                >
                  <X size={14} />
                </button>
              </div>
            ) : (
              <span className="pill">{resolveMemberLabel(member)}</span>
            )}
          </div>
        ))}
      </div>

      {canEdit && (
        <div className="member-search-box" ref={searchRef}>
          <Plus size={15} />
          <input
            type="text"
            value={query}
            placeholder="Add members by name or email…"
            aria-label="Add members by name or email"
            onFocus={() => setOpen(true)}
            onChange={event => {
              setQuery(event.target.value)
              setOpen(true)
            }}
            onKeyDown={event => {
              if (event.key === 'Escape') setOpen(false)
            }}
          />
          {open && (
            <div className="member-dropdown" role="listbox" aria-label="Workspace teammates">
              {candidates.map(user => (
                <button
                  key={user.id}
                  type="button"
                  className="popover-option"
                  onMouseDown={event => event.preventDefault()}
                  onClick={() => {
                    onAdd(user, defaultAddRole)
                    setQuery('')
                    setOpen(false)
                  }}
                >
                  <Avatar name={user.name} size={22} />
                  <div className="grow" style={{ textAlign: 'left', minWidth: 0 }}>
                    <div style={{ fontSize: 12.5, fontWeight: 600 }}>{user.name}</div>
                    <small>{user.email}</small>
                  </div>
                </button>
              ))}
              {candidates.length === 0 && (
                <div style={{ padding: '6px 8px', fontSize: 12, color: 'var(--ink-2)' }}>
                  {allUsers.length <= 1
                    ? 'No other teammates in this workspace yet.'
                    : term
                      ? 'No matching teammates found.'
                      : 'Everyone in the workspace is already added.'}
                </div>
              )}
              {onInviteEmail && looksLikeEmail && !allUsers.some(u => u.email.toLowerCase() === term) && (
                <button
                  type="button"
                  className="popover-option active"
                  onMouseDown={event => event.preventDefault()}
                  onClick={() => {
                    onInviteEmail(query.trim())
                    setQuery('')
                    setOpen(false)
                  }}
                >
                  <UserPlus size={14} />
                  <span>Invite “{query.trim()}” to workspace</span>
                </button>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  )
}
