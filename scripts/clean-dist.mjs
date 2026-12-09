import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const repositoryRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

fs.rmSync(path.join(repositoryRoot, 'dist'), { recursive: true, force: true })

for (const workspaceRoot of ['app', 'packages']) {
  const workspacePath = path.join(repositoryRoot, workspaceRoot)
  for (const entry of fs.readdirSync(workspacePath, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue
    fs.rmSync(path.join(workspacePath, entry.name, 'dist'), {
      recursive: true,
      force: true,
    })
  }
}
