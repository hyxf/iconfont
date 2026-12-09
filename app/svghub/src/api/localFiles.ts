import { writeFile } from '@tauri-apps/plugin-fs'
import { invoke } from '@tauri-apps/api/core'
import { save } from '@tauri-apps/plugin-dialog'
import { writeText } from '@tauri-apps/plugin-clipboard-manager'
import { getDataDirectory } from './index'

const svgPathPattern = /^svg\/\d+\/\d+\/(?:origin|show)\.svg$/

export async function readSvg(relativePath: string): Promise<string> {
  if (!svgPathPattern.test(relativePath)) throw new Error('无效的 SVG 路径')
  await getDataDirectory()
  return invoke<string>('read_svg', { relativePath })
}

export async function copySvgText(content: string): Promise<void> {
  await writeText(content)
}

export async function saveBlob(blob: Blob, suggestedName: string): Promise<boolean> {
  const safeName = [...suggestedName]
    .map(character => (character.charCodeAt(0) < 32 ? '-' : character))
    .join('')
    .replace(/[\\/:*?"<>|]/g, '-')
    .trim()
  const extension = safeName.toLowerCase().endsWith('.png') ? 'png' : 'svg'
  const target = await save({
    defaultPath: safeName || `icon.${extension}`,
    filters: [{ name: extension.toUpperCase(), extensions: [extension] }],
  })
  if (!target) return false
  await writeFile(target, new Uint8Array(await blob.arrayBuffer()))
  return true
}
