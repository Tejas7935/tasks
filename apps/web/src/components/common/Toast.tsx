import { CheckCircle2, Info, TriangleAlert, X } from 'lucide-react'
import { createContext, useCallback, useContext, useState, type ReactNode } from 'react'

type ToastTone = 'success' | 'error' | 'info'
type ToastItem = { id: number; message: string; tone: ToastTone }

const ToastContext = createContext<(message: string, tone?: ToastTone) => void>(() => {})

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([])

  const notify = useCallback((message: string, tone: ToastTone = 'info') => {
    if (!message) return
    const id = Date.now() + Math.random()
    setItems(prev => [...prev.slice(-3), { id, message, tone }])
    setTimeout(() => {
      setItems(prev => prev.filter(item => item.id !== id))
    }, 3600)
  }, [])

  return (
    <ToastContext.Provider value={notify}>
      {children}
      <div className="toast-viewport" aria-live="polite" aria-atomic="true">
        {items.map(item => (
          <div key={item.id} className={'toast-item ' + item.tone}>
            {item.tone === 'success' ? <CheckCircle2 size={15} /> : item.tone === 'error' ? <TriangleAlert size={15} /> : <Info size={15} />}
            <span>{item.message}</span>
            <button type="button" aria-label="Dismiss notification" onClick={() => setItems(prev => prev.filter(entry => entry.id !== item.id))}>
              <X size={13} />
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  )
}

export function useToast() {
  return useContext(ToastContext)
}
