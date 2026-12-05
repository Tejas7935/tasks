import { Archive, BookOpen, CalendarDays, CheckCircle2, ClipboardList, Clock, FileText, FolderKanban, LayoutDashboard, Settings, UserCircle, Users } from 'lucide-react'

export const navigation = [
  { id: 'mine', name: 'Your Work', Icon: FolderKanban },
  { id: 'week', name: 'This Week', Icon: CalendarDays },
  { id: 'knowledge', name: 'Knowledge', Icon: BookOpen },
  { id: 'teams', name: 'Teams', Icon: Users },
  { id: 'timesheet', name: 'Timesheet', Icon: Clock },
  { id: 'completed', name: 'Completed', Icon: CheckCircle2 },
  { id: 'drafts', name: 'Drafts', Icon: FileText },
  { id: 'archive', name: 'Archive', Icon: Archive },
  { id: 'dashboard', name: 'Dashboard', Icon: LayoutDashboard },
  { id: 'library', name: 'Templates & Import', Icon: ClipboardList },
  { id: 'settings', name: 'Workspace Settings', Icon: Settings },
  { id: 'profile', name: 'My Profile', Icon: UserCircle },
]
