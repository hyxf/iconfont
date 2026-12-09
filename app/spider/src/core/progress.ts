import { log } from './json.js'

export class Progress {
  private current = 0
  private next = 0
  private readonly interval: number
  private readonly terminal = Boolean(process.stderr.isTTY)
  constructor(
    private readonly label: string,
    private readonly total: number
  ) {
    this.interval = Math.max(1, Math.floor(total / 100))
    if (this.terminal) this.render()
    else log('INFO', `${label} started: ${total} items`)
  }
  update(): void {
    this.current++
    if (this.terminal) this.render()
    else if (this.current >= this.next || this.current === this.total) {
      log('INFO', `${this.label} progress: ${this.current}/${this.total}`)
      this.next = this.current + this.interval
    }
  }
  finish(): void {
    if (this.terminal) process.stderr.write('\n')
  }
  private render(): void {
    const width = 20
    const done = this.total ? Math.min(width, Math.floor((this.current / this.total) * width)) : 0
    process.stderr.write(
      `\r${this.label}: [${'#'.repeat(done)}${' '.repeat(width - done)}] ${this.current}/${this.total}`
    )
  }
}
