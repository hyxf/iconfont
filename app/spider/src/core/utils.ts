import type { Id } from './types.js'

export function errorKey(stage: string, id: Id | string): string {
  return `${stage}\0${typeof id}:${id}`
}
export function sleep(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms))
}
