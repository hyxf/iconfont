import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const moduleDirectory = path.dirname(fileURLToPath(import.meta.url))
const standaloneRoot = [moduleDirectory, path.dirname(moduleDirectory)].find(directory =>
  fs.existsSync(path.join(directory, 'svghub-release.json'))
)
const databaseRoot = standaloneRoot ?? path.resolve(moduleDirectory, '..')
const migrationsDirectory = standaloneRoot
  ? path.join(standaloneRoot, 'db/migrations')
  : path.join(
      databaseRoot,
      path.basename(moduleDirectory) === 'dist' ? 'dist/db/migrations' : 'src/db/migrations'
    )

function commandLineDataDirectory() {
  const args = process.argv.slice(2)
  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index]
    if (arg === '--data-dir' || arg === '--data') {
      const value = args[index + 1]?.trim()
      if (!value || value.startsWith('--')) {
        throw new Error(`${arg} requires a directory path`)
      }
      return value
    }
    if (arg.startsWith('--data-dir=') || arg.startsWith('--data=')) {
      const value = arg.slice(arg.indexOf('=') + 1).trim()
      if (!value) throw new Error(`${arg.slice(0, arg.indexOf('='))} requires a directory path`)
      return value
    }
  }
  return undefined
}

export function resolveCallerPath(value: string) {
  let expanded = value
  if (value === '~') expanded = os.homedir()
  else if (value.startsWith(`~${path.sep}`)) expanded = path.join(os.homedir(), value.slice(2))
  const cwd = process.cwd()
  const initialCwd = process.env.INIT_CWD
  if (!path.isAbsolute(expanded) && initialCwd) {
    let sameDirectory = false
    if (path.isAbsolute(initialCwd)) {
      try {
        const initialPath = fs.realpathSync(initialCwd)
        const currentPath = fs.realpathSync(cwd)
        if (fs.statSync(initialPath).isDirectory()) {
          sameDirectory =
            process.platform === 'win32'
              ? initialPath.toLowerCase() === currentPath.toLowerCase()
              : initialPath === currentPath
        }
      } catch {
        // A missing or inaccessible initial directory cannot establish a safe base.
      }
    }
    if (!sameDirectory) {
      throw new Error(
        '相对路径的调用目录不明确：包管理器启动目录与当前目录不同或无法访问，请使用绝对路径'
      )
    }
  }
  return path.resolve(cwd, expanded)
}

function resolveSvgHome() {
  if (cliDataDirectory) return resolveCallerPath(cliDataDirectory)
  if (configuredSvgHome) return resolveCallerPath(configuredSvgHome)
  return path.join(os.homedir(), '.svghub')
}

const cliDataDirectory = commandLineDataDirectory()
const configuredSvgHome = process.env.SVG_HOME?.trim()
const svgHome = resolveSvgHome()

export const config = {
  svgHome,
  database: path.join(svgHome, 'icon.db'),
  migrationsFolder: migrationsDirectory,
}
