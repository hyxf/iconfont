import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import { parseUpdateManifest } from '../node_modules/@hyxf/vs-update/dist/updateService.js'

const manifest = JSON.parse(readFileSync('package.json', 'utf8'))

test('release metadata matches the updater contract and VSIX checksum', () => {
  const directory = mkdtempSync(path.join(os.tmpdir(), 'svghub-update-test-'))
  try {
    const file = path.join(directory, `svghub-${manifest.version}.vsix`)
    writeFileSync(file, 'test VSIX')
    const body = execFileSync(
      process.execPath,
      ['../../scripts/vscode-update-manifest.mjs', file],
      {
        env: { ...process.env, TAG: `v${manifest.version}`, REPOSITORY: 'hyxf/iconfont' },
        encoding: 'utf8',
      }
    )
    const update = parseUpdateManifest(body, { repository: 'hyxf/iconfont', assetName: 'svghub' })
    assert.equal(update.latestVersion, manifest.version)
    assert.equal(update.compatibility.vscode, manifest.engines.vscode)
    assert.equal(update.download.sha256, createHash('sha256').update('test VSIX').digest('hex'))
  } finally {
    rmSync(directory, { recursive: true, force: true })
  }
})

test('only the newest stable release can deploy update metadata', () => {
  const directory = mkdtempSync(path.join(os.tmpdir(), 'svghub-releases-test-'))
  try {
    const file = path.join(directory, 'releases.json')
    writeFileSync(
      file,
      JSON.stringify([
        [{ tag_name: 'v1.9.0', draft: false, prerelease: false }],
        [
          { tag_name: 'v1.10.0', draft: false, prerelease: false },
          { tag_name: 'v99.0.0', draft: true, prerelease: false },
          { tag_name: 'svghub-v99.0.0', draft: false, prerelease: false },
        ],
      ])
    )
    const check = tag =>
      execFileSync(process.execPath, ['../../scripts/vscode-deployment-check.mjs', file, tag], {
        encoding: 'utf8',
      }).trim()
    assert.equal(check('v1.9.0'), 'deploy=false')
    assert.equal(check('v1.10.0'), 'deploy=true')
  } finally {
    rmSync(directory, { recursive: true, force: true })
  }
})
