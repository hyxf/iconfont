export type JsonObject = Record<string, unknown>
export type Id = number | bigint
export interface ErrorRecord {
  stage: string
  id: Id | string
  error: string
}
export interface RefreshState {
  collections: Set<Id>
  icons: Set<Id>
}
export type Command = 'run' | 'verify' | 'retry-errors' | 'import'
export type Stage = 'all' | 'listings' | 'collections' | 'icons'
export interface Options {
  command: Command
  output: string
  limit: number
  delay: number
  timeout: number
  retries: number
  workers: number
  stage: Stage
  refresh: boolean
  ignoreErrors: boolean
}
