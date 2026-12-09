import { LosslessNumber, parse, stringify } from 'lossless-json'
import fs from 'node:fs'
import path from 'node:path'
import type { Id, JsonObject } from './types.js'

export function object(value: unknown): JsonObject | null {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as JsonObject)
    : null
}
export function dataOf(payload: JsonObject): JsonObject | null {
  return object(payload.data)
}
export function integer(value: unknown): value is Id {
  return typeof value === 'bigint' || (typeof value === 'number' && Number.isSafeInteger(value))
}
export function smallInteger(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value)
}
function parseNumber(value: string): number | bigint | LosslessNumber {
  if (/^-?(?:0|[1-9]\d*)$/.test(value)) {
    const big = BigInt(value)
    return big >= BigInt(Number.MIN_SAFE_INTEGER) && big <= BigInt(Number.MAX_SAFE_INTEGER)
      ? Number(big)
      : big
  }
  return new LosslessNumber(value)
}
export function parseJsonText(value: string): unknown {
  return parse(value, undefined, {
    parseNumber,
    onDuplicateKey: ({ newValue }) => newValue,
  })
}
export function message(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}
export function sorted(values: Iterable<Id>): Id[] {
  return [...values].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0))
}
export function exists(file: string): boolean {
  return fs.existsSync(file)
}
export function log(level: 'INFO' | 'WARNING' | 'ERROR', text: string): void {
  console.error(`${new Date().toTimeString().slice(0, 8)} ${level} ${text}`)
}
export function saveJson(file: string, payload: unknown): void {
  fs.mkdirSync(path.dirname(file), { recursive: true })
  const temporary = path.join(
    path.dirname(file),
    `.${path.basename(file)}.${process.pid}.${Date.now()}.${Math.random().toString(16).slice(2)}.tmp`
  )
  try {
    fs.writeFileSync(temporary, `${stringify(payload, undefined, 2)}\n`, {
      encoding: 'utf8',
      flag: 'wx',
    })
    fs.renameSync(temporary, file)
  } finally {
    if (exists(temporary)) fs.unlinkSync(temporary)
  }
}
export function parseJson(file: string): unknown {
  return parseJsonText(fs.readFileSync(file, 'utf8'))
}
export function readJson(file: string): JsonObject {
  const payload = object(parseJson(file))
  if (payload?.code !== 200) throw new Error(`Invalid Iconfont response in ${file}`)
  return payload
}
