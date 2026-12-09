import fs from 'node:fs'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { extensionRoot, runtimeFiles, trimManifest, withStyleMenus } from './common.mjs'

const developmentRoot = path.join(extensionRoot, 'dist', 'development')
const manifest = withStyleMenus(
  JSON.parse(fs.readFileSync(path.join(extensionRoot, 'package.json'), 'utf8'))
)

if (Number(process.versions.node.split('.')[0]) < 22) {
  throw new Error('VS Code extension development requires Node.js 22 or later')
}

function launch() {
  const isWindows = process.platform === 'win32'
  const executable = isWindows ? 'cmd.exe' : 'code'
  const args = isWindows
    ? ['/d', '/s', '/c', `"code.cmd --new-window "--extensionDevelopmentPath=${developmentRoot}""`]
    : ['--new-window', `--extensionDevelopmentPath=${developmentRoot}`]
  const result = spawnSync(executable, args, {
    cwd: extensionRoot,
    stdio: 'inherit',
    windowsVerbatimArguments: isWindows,
  })
  if (result.error) throw result.error
  if (result.status !== 0) throw new Error(`${executable} failed with exit code ${result.status}`)
}

fs.mkdirSync(path.join(developmentRoot, 'dist'), { recursive: true })
fs.cpSync(path.join(extensionRoot, 'media'), path.join(developmentRoot, 'media'), {
  recursive: true,
})
for (const file of runtimeFiles) {
  fs.copyFileSync(path.join(extensionRoot, 'dist', file), path.join(developmentRoot, 'dist', file))
}
for (const source of ['lucide', 'tabler', 'phosphor']) {
  fs.cpSync(
    path.join(extensionRoot, `dist/${source}`),
    path.join(developmentRoot, `dist/${source}`),
    { recursive: true }
  )
}
fs.writeFileSync(
  path.join(developmentRoot, 'package.json'),
  JSON.stringify(trimManifest(manifest), null, 2)
)

console.log('Launching the VS Code extension development window…')
launch()
