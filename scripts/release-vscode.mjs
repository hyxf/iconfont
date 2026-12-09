import { execFileSync } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('..', import.meta.url))
const manifestPath = new URL('../app/vscode/package.json', import.meta.url)
const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim()

try {
  const args = process.argv.slice(2)
  if (args.length > 1 || (args.length && args[0] !== '--retry')) {
    throw new Error('用法：pnpm vscode:release [--retry]')
  }
  if (git('status', '--porcelain')) {
    throw new Error('请先提交工作区中的所有更改，再发布扩展。')
  }
  const branch = git('branch', '--show-current')
  if (!branch) throw new Error('请先切换到要发布的分支。')

  const manifest = readFileSync(manifestPath, 'utf8')
  const currentVersion = JSON.parse(manifest).version
  const match = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.exec(currentVersion)
  if (
    !match ||
    !Number.isSafeInteger(Number(match[3])) ||
    Number(match[3]) >= Number.MAX_SAFE_INTEGER
  ) {
    throw new Error('扩展版本必须是有效的稳定版本号，例如 1.0.1。')
  }

  const version =
    args[0] === '--retry' ? currentVersion : `${match[1]}.${match[2]}.${Number(match[3]) + 1}`
  const tag = `vscode-v${version}`
  if (args[0] === '--retry') {
    if (git('rev-parse', `refs/tags/${tag}^{commit}`) !== git('rev-parse', 'HEAD')) {
      throw new Error(`标签 ${tag} 不指向当前提交，无法重试。`)
    }
  } else {
    if (git('tag', '--list', tag) || git('ls-remote', '--tags', 'origin', `refs/tags/${tag}`)) {
      throw new Error(`标签 ${tag} 已存在，请先检查已有发布。`)
    }
    const updated = manifest.replace(
      /("version"\s*:\s*")[^"]+("\s*[,}])/,
      (_match, prefix, suffix) => `${prefix}${version}${suffix}`
    )
    if (updated === manifest || JSON.parse(updated).version !== version) {
      throw new Error('无法更新扩展版本。')
    }
    writeFileSync(manifestPath, updated)
    git('add', '--', 'app/vscode/package.json')
    git('commit', '-m', `chore(vscode): release ${version}`)
    git('tag', tag)
  }

  execFileSync(
    'git',
    ['push', '--atomic', 'origin', `HEAD:refs/heads/${branch}`, `refs/tags/${tag}`],
    {
      cwd: root,
      stdio: 'inherit',
    }
  )
  console.log(`已发布 ${tag}，GitHub Actions 将构建扩展。`)
} catch (error) {
  console.error(`发布失败：${error.message}`)
  process.exitCode = 1
}
