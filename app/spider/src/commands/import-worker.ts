import fs from 'node:fs/promises'
import path from 'node:path'
import { parentPort, workerData } from 'node:worker_threads'
import { originSvg, validSvg } from '../core/svg.js'

interface WorkerInput {
  inputDir: string
  svgHome: string
}

interface ImportTask {
  collectionId: number
  iconId: number
  fallbackName: string
}

type ImportResult =
  | { kind: 'imported'; iconId: number; name: string; originSvgPath: string; showSvgPath: string }
  | { kind: 'error'; iconId: number; reason: string; invalidSvg?: boolean }

const input = workerData as WorkerInput
const port = parentPort
if (!port) throw new Error('Import worker requires a parent message port')

async function importIcon(task: ImportTask): Promise<ImportResult> {
  let data: Record<string, unknown>
  try {
    const iconFile = path.join(input.inputDir, 'icons', `${task.iconId}.json`)
    const payload: unknown = JSON.parse(await fs.readFile(iconFile, 'utf8'))
    if (!payload || typeof payload !== 'object' || !('code' in payload) || payload.code !== 200) {
      throw new Error('invalid response code')
    }
    const payloadData = 'data' in payload ? payload.data : null
    if (!payloadData || typeof payloadData !== 'object' || Array.isArray(payloadData)) {
      throw new Error('invalid response data')
    }
    data = payloadData as Record<string, unknown>
  } catch (error) {
    return { kind: 'error', iconId: task.iconId, reason: `图标 JSON 不可用: ${String(error)}` }
  }
  if (data.id !== task.iconId) {
    return { kind: 'error', iconId: task.iconId, reason: '图标 ID 不匹配' }
  }
  const original = originSvg(data.origin_file, data.show_svg, data.width, data.height)
  if (!original) {
    return {
      kind: 'error',
      iconId: task.iconId,
      reason: 'origin_file 不是有效 SVG',
      invalidSvg: true,
    }
  }
  if (!validSvg(data.show_svg)) {
    return { kind: 'error', iconId: task.iconId, reason: 'show_svg 不是有效 SVG', invalidSvg: true }
  }
  try {
    const directory = path.join(
      input.svgHome,
      'svg',
      String(task.collectionId),
      String(task.iconId)
    )
    await fs.mkdir(directory, { recursive: true })
    await Promise.all([
      fs.writeFile(path.join(directory, 'origin.svg'), original, 'utf8'),
      fs.writeFile(path.join(directory, 'show.svg'), data.show_svg, 'utf8'),
    ])
    const relative = `svg/${task.collectionId}/${task.iconId}`
    return {
      kind: 'imported',
      iconId: task.iconId,
      name: typeof data.name === 'string' && data.name.trim() ? data.name : task.fallbackName,
      originSvgPath: `${relative}/origin.svg`,
      showSvgPath: `${relative}/show.svg`,
    }
  } catch (error) {
    return { kind: 'error', iconId: task.iconId, reason: String(error) }
  }
}

port.on('message', (task: ImportTask) => {
  void importIcon(task).then(result => port.postMessage(result))
})
