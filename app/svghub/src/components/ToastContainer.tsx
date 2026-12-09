import { CheckCircle, Info, X, XCircle } from 'lucide-react'
import { useToastState } from '../stores/useAppStore'

export default function ToastContainer() {
  const { toasts, removeToast } = useToastState()

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-5 left-1/2 z-9999 flex w-full max-w-sm -translate-x-1/2 flex-col gap-2 px-4 sm:bottom-8"
    >
      {toasts.map(toast => (
        <div
          key={toast.id}
          className={`flex items-center gap-3 rounded-xl border border-line bg-surface px-4 py-3 text-ink shadow-[0_4px_16px_rgba(0,0,0,.08)] ${
            toast.type === 'success'
              ? 'border-l-2 border-l-green-600'
              : toast.type === 'error'
                ? 'border-l-2 border-l-red-600'
                : 'border-l-2 border-l-accent'
          }`}
        >
          {toast.type === 'success' && (
            <CheckCircle size={16} className="shrink-0 text-green-700" />
          )}
          {toast.type === 'error' && <XCircle size={16} className="shrink-0 text-red-700" />}
          {toast.type === 'info' && <Info size={16} className="shrink-0 text-accent" />}
          <span className="flex-1 text-[13px] text-ink-secondary">{toast.message}</span>
          <button
            type="button"
            onClick={() => removeToast(toast.id)}
            aria-label="关闭通知"
            className="rounded-md p-1 text-ink-muted transition-colors hover:bg-canvas hover:text-ink"
          >
            <X size={14} />
          </button>
        </div>
      ))}
    </div>
  )
}
