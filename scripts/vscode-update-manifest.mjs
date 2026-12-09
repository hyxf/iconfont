import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import path from 'node:path'

const manifest = JSON.parse(readFileSync(new URL('../app/vscode/package.json', import.meta.url)))
const { version, engines } = manifest
const repository = process.env.REPOSITORY
const tag = process.env.TAG
const file = process.argv[2]
const filename = `svghub-${version}.vsix`
if (
  repository !== 'hyxf/iconfont' ||
  tag !== `v${version}` ||
  !file ||
  path.basename(file) !== filename
) {
  throw new Error('Invalid repository, tag or VSIX file name')
}
const base = `https://github.com/${repository}/releases`
console.log(
  JSON.stringify(
    {
      schemaVersion: 1,
      channel: 'stable',
      latestVersion: version,
      minimumSupportedVersion: '0.0.0',
      publishedAt: new Date().toISOString(),
      releaseNotes: `${base}/tag/${tag}`,
      download: {
        url: `${base}/download/${tag}/${filename}`,
        fileName: filename,
        sha256: createHash('sha256').update(readFileSync(file)).digest('hex'),
      },
      compatibility: { vscode: engines.vscode },
    },
    null,
    2
  )
)
