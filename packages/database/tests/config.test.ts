import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { test } from 'node:test'

const configUrl = new URL('../src/config.ts', import.meta.url).href
const tsxUrl = import.meta.resolve('tsx')

function readSvgHome(cwd: string, initCwd?: string, svgHome = 'relative-data') {
  const env = { ...process.env, SVG_HOME: svgHome }
  if (initCwd === undefined) delete env.INIT_CWD
  else env.INIT_CWD = initCwd
  return execFileSync(
    process.execPath,
    [
      '--import',
      tsxUrl,
      '--input-type=module',
      '-e',
      `import { config } from ${JSON.stringify(configUrl)}; console.log(config.svgHome)`,
    ],
    { cwd, env, encoding: 'utf8' }
  ).trim()
}

test('uses the current directory directly and rejects ambiguous relative paths', t => {
  const directory = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'svghub-config-')))
  t.after(() => fs.rmSync(directory, { recursive: true, force: true }))
  const workspace = path.join(directory, 'app', 'spider')
  fs.mkdirSync(workspace, { recursive: true })
  assert.equal(readSvgHome(directory), path.join(directory, 'relative-data'))
  assert.equal(readSvgHome(directory, directory), path.join(directory, 'relative-data'))
  assert.throws(() => readSvgHome(workspace, directory), /Command failed/)
  assert.throws(() => readSvgHome(directory, path.join(directory, 'missing')), /Command failed/)
  assert.throws(() => readSvgHome(directory, 'relative-init'), /Command failed/)
  assert.equal(readSvgHome(workspace, path.join(directory, 'missing'), directory), directory)
})

test('recognizes a symbolic link to the current directory', t => {
  const directory = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'svghub-config-link-')))
  t.after(() => fs.rmSync(directory, { recursive: true, force: true }))
  const actual = path.join(directory, 'actual')
  const link = path.join(directory, 'link')
  fs.mkdirSync(actual)
  fs.symlinkSync(actual, link, process.platform === 'win32' ? 'junction' : 'dir')
  assert.equal(readSvgHome(actual, link), path.join(actual, 'relative-data'))
})
