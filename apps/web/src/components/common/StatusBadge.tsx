import { type Status } from '../../types/workspace'

export function StatusBadge({ status }: { status: Pick<Status, 'name' | 'color'> }) {
  return <span className="status-badge" style={{ '--status': status.color } as React.CSSProperties}><span className="dot" />{status.name}</span>
}
