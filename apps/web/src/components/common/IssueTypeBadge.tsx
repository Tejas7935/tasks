import { Bookmark, Bug, CheckSquare, GitBranch, Zap } from 'lucide-react'
import { issueTypeColors, issueTypeLabels } from '../../constants/task'
import { type IssueType } from '../../types/tasks'

export function IssueTypeIcon({ type, size = 14 }: { type: IssueType; size?: number }) {
  const color = issueTypeColors[type]
  if (type === 'EPIC') return <Zap size={size} color={color} fill={color} fillOpacity={0.16} />
  if (type === 'STORY') return <Bookmark size={size} color={color} fill={color} fillOpacity={0.16} />
  if (type === 'BUG') return <Bug size={size} color={color} />
  if (type === 'SUBTASK') return <GitBranch size={size} color={color} />
  return <CheckSquare size={size} color={color} />
}

export function IssueTypeBadge({ type, showLabel = true }: { type: IssueType; showLabel?: boolean }) {
  const color = issueTypeColors[type]
  return (
    <span
      className="issue-type-badge"
      style={{ '--issue-color': color } as React.CSSProperties}
      title={issueTypeLabels[type]}
    >
      <IssueTypeIcon type={type} size={12} />
      {showLabel && <span>{issueTypeLabels[type]}</span>}
    </span>
  )
}
