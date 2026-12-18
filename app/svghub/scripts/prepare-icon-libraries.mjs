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

async function findPackageRoot(packageName, packageEntry) {
  let entry
  if (packageEntry) {
    entry = require.resolve(`${packageName}/${packageEntry}`)
  } else try {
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
  async function svgFiles(directory) {
    const entries = await fs.readdir(directory, { withFileTypes: true })
    const files = await Promise.all(entries.map(async entry => {
      const file = path.join(directory, entry.name)
      return entry.isDirectory() && style.recursive ? svgFiles(file) : entry.isFile() && entry.name.endsWith('.svg') ? [file] : []
    }))
    return files.flat()
  }
  const files = await svgFiles(sourceDirectory)
  const icons = []
  const seen = new Set()
  const excludedNames = style.excludeMetadataTag
    ? new Set(JSON.parse(await fs.readFile(path.join(sourceRoot, 'meta.json'), 'utf8'))
        .filter(icon => icon.tags?.includes(style.excludeMetadataTag))
        .map(icon => icon.name))
    : new Set()

  for (const file of files) {
    const sourceName = path.basename(file, '.svg')
    if (excludedNames.has(sourceName)) continue
    if (style.filenameSuffix && !sourceName.endsWith(style.filenameSuffix)) continue
    if (style.excludeSuffixes?.some(suffix => sourceName.endsWith(suffix))) continue
    let name = style.filenameSuffix
      ? sourceName.slice(0, -style.filenameSuffix.length)
      : sourceName
    if (style.normalizeUnderscores) {
      const directory = path.relative(sourceDirectory, path.dirname(file))
      name = [directory, name].filter(Boolean).join('-').replaceAll(path.sep, '-').replaceAll('_', '-').toLowerCase()
    }
    if (style.normalizeCarbon) {
      const directory = path.relative(sourceDirectory, path.dirname(file))
      name = [directory, name].filter(Boolean).join('-').replaceAll(path.sep, '-').toLowerCase().replaceAll('--', '-')
    }
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(name)) continue
    if (seen.has(name)) throw new Error(`重复图标名称：${libraryId}/${style.id}/${name}`)
    seen.add(name)
    await fs.copyFile(file, path.join(outputDirectory, `${name}.svg`))
    icons.push(name)
  }

  return { id: style.id, label: style.label, icons: icons.sort() }
}

await fs.rm(outputRoot, { recursive: true, force: true })
await fs.mkdir(outputRoot, { recursive: true })

const catalog = []
for (const [libraryId, definition] of Object.entries(definitions)) {
  const sourceRoot = await findPackageRoot(definition.packageName, definition.packageEntry)
  const version = JSON.parse(await fs.readFile(path.join(sourceRoot, 'package.json'), 'utf8')).version
  const styles = []
  for (const style of definition.styles) {
    styles.push(await copyStyle(sourceRoot, libraryId, style))
  }
  const licensePath = definition.localLicense
    ? path.join(appRoot, definition.localLicense)
    : path.join(sourceRoot, definition.licenseFile ?? 'LICENSE')
  await fs.copyFile(licensePath, path.join(outputRoot, libraryId, 'LICENSE'))
  catalog.push({
    id: libraryId,
    name: definition.name,
    repository: definition.repository,
    attribution: definition.attribution,
    version,
    defaultStyle: definition.defaultStyle,
    license: definition.license,
    styles,
  })
}

await fs.writeFile(path.join(outputRoot, 'catalog.json'), JSON.stringify(catalog))
