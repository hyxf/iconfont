import { create } from 'zustand'
import { useShallow } from 'zustand/react/shallow'

export interface ToastMessage {
  id: string
  message: string
  type: 'success' | 'error' | 'info'
}

export interface AppState {
  toasts: ToastMessage[]
  addToast: (msg: string, type?: ToastMessage['type']) => void
  removeToast: (id: string) => void
}

export const useAppStore = create<AppState>((set, get) => ({
  toasts: [],

  addToast: (message, type = 'info') => {
    const id = Math.random().toString(36).substring(2, 9)
    set(s => ({ toasts: [...s.toasts, { id, message, type }] }))
    setTimeout(() => get().removeToast(id), 3000)
  },

  removeToast: id => set(s => ({ toasts: s.toasts.filter(t => t.id !== id) })),
}))

export const useToastState = () =>
  useAppStore(useShallow(s => ({ toasts: s.toasts, removeToast: s.removeToast })))
