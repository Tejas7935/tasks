import { useQuery } from '@tanstack/react-query'
import { Empty, Feedback } from '../../components/common/Feedback'
import { useAction } from '../../hooks/useAction'
import { getNotifications, markNotificationsRead } from '../../services/planning/planning.api'
import { type Workspace } from '../../types/workspace'
import { when } from '../../utils/format'

export function NotificationsPanel({ data, openTask }: { data: Workspace; openTask: (id: string) => void }) {
  const query = useQuery({ queryKey: ['notifications'], queryFn: getNotifications, refetchInterval: 30000 })
  const action = useAction()
  return <div className="stack">
    <div className="row"><span>{query.data?.unread ?? 0} unread</span><button disabled={!query.data?.unread} onClick={() => void action.run(() => markNotificationsRead(), 'Marked all as read.')}>Mark all as read</button></div>
    <Feedback value={action.feedback || query.error?.message} />
    {query.isPending && <p>Loading notifications…</p>}
    {query.data?.items.length === 0 && <Empty>No notifications yet.</Empty>}
    {query.data?.items.map(item => <button className={'notification item' + (item.readAt ? '' : ' unread')} key={item.id} onClick={async () => {
      if (!item.readAt) await action.run(() => markNotificationsRead(item.id))
      openTask(item.taskId)
    }}><span>{item.message}</span><small>{when(item.createdAt, data.actor.timezone)}</small></button>)}
  </div>
}
