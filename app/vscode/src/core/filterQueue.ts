import { randomUUID } from 'node:crypto'
import type { FilterAction } from './models.js'

type QueuedFilter = { id: string; action: FilterAction; sent: boolean }

export class FilterQueue {
  private actions: QueuedFilter[] = []
  private ready = false
  private running = false
  private version = 0
  private retryTimer: ReturnType<typeof setTimeout> | undefined

  constructor(private readonly send: (action: FilterAction, id: string) => Thenable<boolean>) {}

  push(action: FilterAction) {
    this.actions.push({ id: randomUUID(), action, sent: false })
    void this.flush()
  }

  acknowledge(id: string) {
    if (this.actions[0]?.id !== id) return
    clearTimeout(this.retryTimer)
    this.actions.shift()
    void this.flush()
  }

  suspend() {
    this.ready = false
    clearTimeout(this.retryTimer)
  }

  resume() {
    this.ready = true
    this.version++
    clearTimeout(this.retryTimer)
    if (this.actions[0]) this.actions[0].sent = false
    void this.flush()
  }

  private async flush() {
    if (this.running) return
    this.running = true
    try {
      while (this.ready && this.actions.length) {
        const item = this.actions[0]!
        if (item.sent) break
        const version = this.version
        let sent = false
        try {
          sent = await this.send(item.action, item.id)
        } catch {
          // Retry when the webview is ready again.
        }
        if (this.actions[0] !== item) continue
        if (version !== this.version) continue
        if (sent) {
          item.sent = true
          this.retryTimer = setTimeout(() => {
            if (this.actions[0] !== item) return
            item.sent = false
            void this.flush()
          }, 1000)
        } else this.ready = false
      }
    } finally {
      this.running = false
    }
  }
}
