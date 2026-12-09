import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { extensionRoot as root, runtimeFiles, trimManifest, withStyleMenus } from './common.mjs'

const stage = await fs.mkdtemp(path.join(os.tmpdir(), 'svghub-vsix-'))
const run = (command, args, cwd) => {
  const result = spawnSync(command, args, {
    cwd,
    stdio: 'inherit',
    shell: process.platform === 'win32' && command === 'pnpm',
  })
  if (result.error || result.status !== 0)
    throw result.error || new Error(`${command} failed with ${result.status}`)
}
try {
  run('pnpm', ['build'], root)
  for (const file of [
    ...runtimeFiles.map(file => `dist/${file}`),
    'media/activity.svg',
    'media/icon.png',
    'media/view.css',
    'media/preview.css',
    'README.md',
  ]) {
    await fs.mkdir(path.dirname(path.join(stage, file)), { recursive: true })
    await fs.copyFile(path.join(root, file), path.join(stage, file))
  }
  await fs.cp(path.join(root, 'dist/lucide'), path.join(stage, 'dist/lucide'), { recursive: true })
  for (const source of ['tabler', 'phosphor'])
    await fs.cp(path.join(root, `dist/${source}`), path.join(stage, `dist/${source}`), {
      recursive: true,
    })
  const manifest = withStyleMenus(
    JSON.parse(await fs.readFile(path.join(root, 'package.json'), 'utf8'))
  )
  await fs.writeFile(
    path.join(stage, 'package.json'),
    JSON.stringify(trimManifest(manifest), null, 2)
  )
  const output = path.join(root, 'dist', 'svghub.vsix')
  run(
    process.execPath,
    [
      path.join(root, 'node_modules/@vscode/vsce/vsce'),
      'package',
      '--allow-missing-repository',
      '--skip-license',
      '--out',
      output,
    ],
    stage
  )
  console.log(`VSIX: ${output}`)
} finally {
  await fs.rm(stage, { recursive: true, force: true })
}
