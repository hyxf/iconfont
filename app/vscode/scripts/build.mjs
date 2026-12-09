import { build } from 'esbuild'
import fs from 'node:fs/promises'
import { styleDefinitions } from './common.mjs'

await build({
  entryPoints: ['src/adapters/extension.ts'],
  outfile: 'dist/extension.cjs',
  bundle: true,
  platform: 'node',
  format: 'cjs',
  target: 'node22',
  external: ['vscode'],
  sourcemap: true,
})

for (const entry of ['view', 'preview', 'search']) {
  await build({
    entryPoints: [`src/pages/${entry}.ts`],
    outfile: `dist/${entry}.js`,
    bundle: true,
    platform: 'browser',
    target: 'es2020',
    sourcemap: true,
  })
}

await fs.rm('dist/lucide/icons', { recursive: true, force: true })
await fs.cp('node_modules/lucide-static/icons', 'dist/lucide/icons', { recursive: true })
await fs.copyFile('node_modules/lucide-static/LICENSE', 'dist/lucide/LICENSE')

await fs.rm('dist/tabler', { recursive: true, force: true, maxRetries: 5, retryDelay: 100 })
for (const { directory: variant } of styleDefinitions.tabler.styles) {
  await fs.cp(`node_modules/@tabler/icons/icons/${variant}`, `dist/tabler/${variant}`, {
    recursive: true,
  })
}
await fs.copyFile('node_modules/@tabler/icons/LICENSE', 'dist/tabler/LICENSE')

await fs.rm('dist/phosphor', { recursive: true, force: true, maxRetries: 5, retryDelay: 100 })
for (const { directory: weight } of styleDefinitions.phosphor.styles) {
  const input = `node_modules/@phosphor-icons/core/assets/${weight}`
  const output = `dist/phosphor/${weight}`
  await fs.mkdir(output, { recursive: true })
  for (const file of await fs.readdir(input)) {
    if (weight === 'regular' && file.endsWith('.svg')) {
      await fs.copyFile(`${input}/${file}`, `${output}/${file}`)
    } else if (file.endsWith(`-${weight}.svg`)) {
      await fs.copyFile(`${input}/${file}`, `${output}/${file.slice(0, -weight.length - 5)}.svg`)
    }
  }
}
await fs.copyFile('node_modules/@phosphor-icons/core/LICENSE', 'dist/phosphor/LICENSE')
