import fs from 'node:fs/promises'
import path from 'node:path'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'

const appRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const require = createRequire(import.meta.url)
const definitions = JSON.parse(
  await fs.readFile(path.join(appRoot, 'src/data/iconLibraries.json'), 'utf8')
)
const outputRoot = path.join(appRoot, 'public/icon-libraries')

async function findPackageRoot(packageName) {
  let entry
  try {
    entry = require.resolve(packageName)
  } catch (error) {
    if (error.code !== 'MODULE_NOT_FOUND') throw error
    entry = require.resolve(`${packageName}/package.json`)
  }
  let current = path.dirname(entry)
  while (true) {
    const manifestPath = path.join(current, 'package.json')
    try {
      const manifest = JSON.parse(await fs.readFile(manifestPath, 'utf8'))
      if (manifest.name === packageName) return current
    } catch {
      // Keep walking through package subdirectories.
    }
    const parent = path.dirname(current)
    if (parent === current) throw new Error(`无法定位依赖包：${packageName}`)
    current = parent
  }
}

async function copyStyle(sourceRoot, libraryId, style) {
  const sourceDirectory = path.join(sourceRoot, style.sourceDirectory)
  const outputDirectory = path.join(outputRoot, libraryId, style.id)
  await fs.mkdir(outputDirectory, { recursive: true })
  const files = (await fs.readdir(sourceDirectory)).filter(file => file.endsWith('.svg'))
  const icons = []

  for (const file of files) {
    const sourceName = file.slice(0, -4)
    if (style.filenameSuffix && !sourceName.endsWith(style.filenameSuffix)) continue
    const name = style.filenameSuffix
      ? sourceName.slice(0, -style.filenameSuffix.length)
      : sourceName
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(name)) continue
    await fs.copyFile(path.join(sourceDirectory, file), path.join(outputDirectory, `${name}.svg`))
    icons.push(name)
  }

  return { id: style.id, label: style.label, icons: icons.sort() }
}

await fs.rm(outputRoot, { recursive: true, force: true })
await fs.mkdir(outputRoot, { recursive: true })

const catalog = []
for (const [libraryId, definition] of Object.entries(definitions)) {
  const sourceRoot = await findPackageRoot(definition.packageName)
  const manifest = JSON.parse(await fs.readFile(path.join(sourceRoot, 'package.json'), 'utf8'))
  const styles = []
  for (const style of definition.styles) {
    styles.push(await copyStyle(sourceRoot, libraryId, style))
  }
  await fs.copyFile(path.join(sourceRoot, 'LICENSE'), path.join(outputRoot, libraryId, 'LICENSE'))
  catalog.push({
    id: libraryId,
    name: definition.name,
    version: manifest.version,
    defaultStyle: definition.defaultStyle,
    license: definition.license,
    styles,
  })
}

await fs.writeFile(path.join(outputRoot, 'catalog.json'), JSON.stringify(catalog))
