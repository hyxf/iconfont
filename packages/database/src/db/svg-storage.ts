import fs from 'node:fs/promises'
import path from 'node:path'
import { config } from '../config.js'

export function getSvgDirectory(dbPath = config.database) {
  return path.join(path.dirname(path.resolve(dbPath)), 'svg')
}

export async function readSvg(svgPath: string, dbPath = config.database) {
  return fs.readFile(path.join(path.dirname(getSvgDirectory(dbPath)), svgPath), 'utf8')
}
