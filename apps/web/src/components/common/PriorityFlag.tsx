import { Flag } from 'lucide-react'
import { type Priority } from '../../types/tasks'
import { titleCase } from '../../utils/format'

export function PriorityFlag({ priority }: { priority: Priority }) {
  return (
    <span className={'priority-pill ' + priority.toLowerCase()}>
      <Flag size={11} />
      {titleCase(priority)}
    </span>
  )
}
