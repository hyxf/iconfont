import { execFileSync } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('..', import.meta.url))
const files = {
  package: 'app/svghub/package.json',
  tauri: 'app/svghub/src-tauri/tauri.conf.json',
  cargo: 'app/svghub/src-tauri/Cargo.toml',
  lock: 'app/svghub/src-tauri/Cargo.lock',
}
const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim()
const read = path => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')

try {
  const args = process.argv.slice(2)
  if (args.length > 1 || (args.length && args[0] !== '--retry')) {
    throw new Error('用法：pnpm svghub:release [--retry]')
  }
  if (git('status', '--porcelain')) throw new Error('请先提交工作区中的所有更改，再发布桌面应用。')
  const branch = git('branch', '--show-current')
  if (!branch) throw new Error('请先切换到要发布的分支。')

  const contents = Object.fromEntries(Object.entries(files).map(([key, path]) => [key, read(path)]))
  const currentVersion = JSON.parse(contents.package).version
  const tauriVersion = JSON.parse(contents.tauri).version
  const cargoMatch = /(^\[package\][\s\S]*?^version\s*=\s*")([^"]+)(")/m.exec(contents.cargo)
  const lockMatch = /(^\[\[package\]\]\s*\nname = "svghub"\s*\nversion = ")([^"]+)(")/m.exec(
    contents.lock
  )
  if (
    tauriVersion !== currentVersion ||
    cargoMatch?.[2] !== currentVersion ||
    lockMatch?.[2] !== currentVersion
  ) {
    throw new Error('桌面应用的 package.json、Tauri、Cargo 和 Cargo.lock 版本必须一致。')
  }
  const match = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.exec(currentVersion)
  if (
    !match ||
    !Number.isSafeInteger(Number(match[3])) ||
    Number(match[3]) >= Number.MAX_SAFE_INTEGER
  ) {
    throw new Error('桌面应用版本必须是有效的稳定版本号，例如 1.0.1。')
  }

  const version =
    args[0] === '--retry' ? currentVersion : `${match[1]}.${match[2]}.${Number(match[3]) + 1}`
  const tag = `svghub-v${version}`
  if (args[0] === '--retry') {
    if (git('rev-parse', `refs/tags/${tag}^{commit}`) !== git('rev-parse', 'HEAD')) {
      throw new Error(`标签 ${tag} 不指向当前提交，无法重试。`)
    }
  } else {
    if (git('tag', '--list', tag) || git('ls-remote', '--tags', 'origin', `refs/tags/${tag}`)) {
      throw new Error(`标签 ${tag} 已存在，请先检查已有发布。`)
    }
    const updateJson = content =>
      content.replace(
        /("version"\s*:\s*")[^"]+("\s*[,}])/,
        (_match, prefix, suffix) => `${prefix}${version}${suffix}`
      )
    const updated = {
      package: updateJson(contents.package),
      tauri: updateJson(contents.tauri),
      cargo: contents.cargo.replace(cargoMatch[0], `${cargoMatch[1]}${version}${cargoMatch[3]}`),
      lock: contents.lock.replace(lockMatch[0], `${lockMatch[1]}${version}${lockMatch[3]}`),
    }
    if (
      JSON.parse(updated.package).version !== version ||
      JSON.parse(updated.tauri).version !== version
    ) {
      throw new Error('无法更新桌面应用版本。')
    }
    for (const [key, path] of Object.entries(files)) {
      writeFileSync(new URL(`../${path}`, import.meta.url), updated[key])
    }
    git('add', '--', ...Object.values(files))
    git('commit', '-m', `chore(svghub): release ${version}`)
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
  console.log(`已推送 ${tag}，GitHub Actions 将构建桌面应用。`)
} catch (error) {
  console.error(`发布失败：${error.message}`)
  process.exitCode = 1
}
