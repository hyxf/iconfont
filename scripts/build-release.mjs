import fs from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { build } from 'esbuild'

const repositoryRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const distributionDirectory = path.join(repositoryRoot, 'dist')
const migrationsDirectory = path.join(repositoryRoot, 'packages/database/dist/db/migrations')
const spiderDependencies = [
  'axios',
  'axios-cookiejar-support',
  'better-sqlite3',
  'commander',
  'drizzle-orm',
  'drizzle-orm/*',
  'lossless-json',
  'tough-cookie',
]
const nodeBundleDefaults = {
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node20',
}

function buildNodeBundle(entryPoint, outputFile, external = []) {
  return build({
    ...nodeBundleDefaults,
    entryPoints: [path.join(repositoryRoot, entryPoint)],
    outfile: path.join(distributionDirectory, outputFile),
    external,
  })
}

for (const requiredFile of [path.join(migrationsDirectory, 'meta/_journal.json')]) {
  try {
    await fs.access(requiredFile)
  } catch {
    throw new Error(`Required release input is missing: ${requiredFile}. Run pnpm build first.`)
  }
}

await fs.rm(distributionDirectory, { recursive: true, force: true })
await fs.mkdir(distributionDirectory, { recursive: true })

await buildNodeBundle('app/spider/src/cli.ts', 'spider/cli.js', spiderDependencies)
await buildNodeBundle('app/spider/src/commands/import-worker.ts', 'spider/import-worker.js')

await fs.cp(migrationsDirectory, path.join(distributionDirectory, 'db/migrations'), {
  recursive: true,
})
await fs.writeFile(
  path.join(distributionDirectory, 'svghub-release.json'),
  JSON.stringify({ format: 1 })
)
await fs.chmod(path.join(distributionDirectory, 'spider/cli.js'), 0o755)
await fs.chmod(path.join(repositoryRoot, 'bin/spider.js'), 0o755)
