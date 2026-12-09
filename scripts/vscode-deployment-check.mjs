import { readFileSync } from 'node:fs'

const [file, tag] = process.argv.slice(2)
const parseVersion = value => {
  const match = /^v(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.exec(value ?? '')
  return match?.slice(1).map(BigInt)
}
const current = parseVersion(tag)
if (!file || !current) throw new Error('Expected a releases JSON file and a stable version tag')
const pages = JSON.parse(readFileSync(file, 'utf8'))
if (!Array.isArray(pages) || pages.some(page => !Array.isArray(page))) {
  throw new Error('Invalid GitHub releases response')
}
const newer = pages.flat().some(release => {
  if (release.draft || release.prerelease) return false
  const version = parseVersion(release.tag_name)
  if (!version) return false
  for (let i = 0; i < 3; i++) {
    if (version[i] !== current[i]) return version[i] > current[i]
  }
  return false
})
console.log(`deploy=${!newer}`)
