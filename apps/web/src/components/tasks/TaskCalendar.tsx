import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useState } from 'react';
import { type Task } from '../../types/tasks';
import { readableDate } from '../../utils/format';

export function TaskCalendar({ tasks, open, today }: { tasks: Task[]; open: (id: string) => void; today: string }) {
  const [month, setMonth] = useState(today.slice(0, 7))
  const start = new Date(month + '-01T00:00:00Z')
  const leading = (start.getUTCDay() + 6) % 7
  const days = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + 1, 0)).getUTCDate()
  function move(by: number) { setMonth(new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + by, 1)).toISOString().slice(0, 7)) }
  return <div className="card calendar">
    <div className="row calendar-heading"><h2>{readableDate(month + '-01', { month: 'long', year: 'numeric' })}</h2>
      <div className="actions"><button className="icon" onClick={() => move(-1)} aria-label="Previous month"><ChevronLeft size={18} /></button><button onClick={() => setMonth(today.slice(0, 7))}>Today</button><button className="icon" onClick={() => move(1)} aria-label="Next month"><ChevronRight size={18} /></button></div>
    </div>
    <div className="calendar-scroll" tabIndex={0} aria-label="Calendar" role="region"><div className="calendar-grid">
      {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map(day => <div className="calendar-label" key={day}>{day}</div>)}
      {Array.from({ length: Math.ceil((days + leading) / 7) * 7 }, (_, index) => {
        const day = index - leading + 1
        const date = month + '-' + String(day).padStart(2, '0')
        if (day < 1 || day > days) return <div key={index} className="calendar-day blank" />
        return <div className="calendar-day" key={date}><span className={date === today ? 'today' : ''}>{day}</span>
          {tasks.filter(task => task.dueDate === date || task.startDate === date).map(task => <button title={`${task.issueKey} · ${task.title}`} key={task.id} onClick={() => open(task.issueKey)} style={{ borderLeftColor: task.status.color }}>{task.issueKey} {task.title}</button>)}
        </div>
      })}
    </div></div>
  </div>
}
