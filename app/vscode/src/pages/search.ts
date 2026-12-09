export {}
declare function acquireVsCodeApi(): {
  postMessage(message: unknown): void
  getState(): unknown
  setState(state: unknown): void
}
const vscode = acquireVsCodeApi()
const app = document.getElementById('app')!
app.innerHTML =
  '<div class="toolbar"><input id="search" type="search" placeholder="Search all icon sources" aria-label="Search all icon sources"></div><div id="status" role="status"></div><button id="retry" hidden>Retry</button><div id="list" class="grid"></div><div class="pages"><button id="prev">Previous</button><span id="page"></span><button id="next">Next</button></div>'
const element = (id: string) => document.getElementById(id)!
const search = element('search') as HTMLInputElement
const prev = element('prev') as HTMLButtonElement
const next = element('next') as HTMLButtonElement
const retry = element('retry') as HTMLButtonElement
const state = vscode.getState() as { keyword?: unknown; page?: unknown } | undefined
search.value = typeof state?.keyword === 'string' ? state.keyword.slice(0, 200) : ''
let page =
  typeof state?.page === 'number' && Number.isSafeInteger(state.page) && state.page > 0
    ? state.page
    : 1
let request = 0
let loading = false
let timer: ReturnType<typeof setTimeout> | undefined
let composing = false
const buttons = new Map<string, { favorite: HTMLButtonElement; item: Item }>()
interface Item {
  id: string
  name: string
  sourceId: string
  sourceName: string
  favorite: boolean
  image: string | null
}
function key(item: Pick<Item, 'sourceId' | 'id'>) {
  return JSON.stringify([item.sourceId, item.id])
}
function load() {
  clearTimeout(timer)
  timer = undefined
  request++
  loading = true
  vscode.setState({ keyword: search.value, page })
  element('status').textContent = 'Searching…'
  element('list').replaceChildren()
  buttons.clear()
  prev.disabled = next.disabled = true
  retry.hidden = true
  vscode.postMessage({ type: 'search', keyword: search.value, page, request })
}
function scheduleSearch() {
  clearTimeout(timer)
  request++
  loading = true
  page = 1
  element('status').textContent = 'Waiting for input…'
  prev.disabled = next.disabled = true
  retry.hidden = true
  if (!composing) timer = setTimeout(load, 400)
}
search.addEventListener('compositionstart', () => {
  composing = true
  clearTimeout(timer)
})
search.addEventListener('compositionend', () => {
  composing = false
  scheduleSearch()
})
search.addEventListener('input', scheduleSearch)
prev.onclick = () => {
  if (page > 1) {
    page--
    load()
  }
}
next.onclick = () => {
  page++
  load()
}
retry.onclick = load
function action(item: Item, type: string, favorite?: boolean) {
  vscode.postMessage({ type, sourceId: item.sourceId, id: item.id, favorite })
}
function favoriteLabel(button: HTMLButtonElement, item: Item) {
  button.className = `icon-action favorite-action${item.favorite ? ' is-favorite' : ''}`
  button.title = item.favorite ? 'Remove from favorites' : 'Add to favorites'
  button.setAttribute('aria-label', `${button.title} ${item.name}`)
  button.setAttribute('aria-pressed', String(item.favorite))
  button.innerHTML =
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m12 3 2.8 5.7 6.3.9-4.5 4.4 1.1 6.2-5.7-3-5.7 3 1.1-6.2L2.9 9.6l6.3-.9z"/></svg>'
}
window.addEventListener('message', event => {
  const message = event.data
  if (message?.type === 'sourceChanged') {
    if (composing || timer !== undefined) return
    load()
    return
  }
  if (message?.type === 'action') {
    const entry = buttons.get(key(message))
    if (entry && message.action === 'favorite') {
      entry.favorite.disabled = false
      if (message.ok) entry.item.favorite = message.favorite === true
      favoriteLabel(entry.favorite, entry.item)
    }
    if (message.ok && message.action === 'favorite' && loading) {
      if (composing || timer !== undefined) return
      clearTimeout(timer)
      load()
      return
    }
    if (!message.ok)
      element('status').textContent = `Action failed: ${message.error || 'Unknown error'}`
    else if (message.action !== 'favorite') element('status').textContent = 'Copied'
    return
  }
  if (message?.type !== 'results' || message.request !== request) return
  loading = false
  page = message.page
  vscode.setState({ keyword: search.value, page })
  element('list').replaceChildren()
  buttons.clear()
  const failures = message.failures as string[]
  element('status').textContent =
    `${message.total.toLocaleString()} results${failures.length ? ` · Incomplete results: ${failures.join(', ')} unavailable` : ''}`
  retry.hidden = failures.length === 0
  const pages = Math.max(1, Math.ceil(message.total / message.pageSize))
  element('page').textContent = `Page ${page} of ${pages}`
  prev.disabled = page <= 1
  next.disabled = page >= pages
  for (const item of message.items as Item[]) {
    const card = document.createElement('div')
    card.className = 'card'
    const preview = document.createElement('button')
    preview.className = 'preview'
    preview.title = `Open ${item.name}`
    preview.setAttribute('aria-label', preview.title)
    if (item.image) {
      const image = document.createElement('img')
      image.src = item.image
      image.alt = ''
      preview.append(image)
    } else preview.textContent = 'No preview'
    preview.onclick = () => action(item, 'open')
    const name = document.createElement('span')
    name.className = 'name'
    name.textContent = item.name
    name.title = item.name
    const nameRow = document.createElement('div')
    nameRow.className = 'icon-name-row'
    const copy = document.createElement('button')
    copy.className = 'icon-action copy-action'
    copy.title = 'Copy SVG'
    copy.setAttribute('aria-label', `Copy SVG for ${item.name}`)
    copy.innerHTML =
      '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="8" y="8" width="11" height="11" rx="2"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/></svg>'
    copy.onclick = () => action(item, 'copy')
    const copyName = document.createElement('button')
    copyName.className = 'icon-action name-copy-action'
    copyName.title = 'Copy name'
    copyName.setAttribute('aria-label', `Copy name ${item.name}`)
    copyName.innerHTML =
      '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="8" y="8" width="11" height="11" rx="2"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/></svg>'
    copyName.onclick = () => action(item, 'copyName')
    nameRow.append(name, copyName)
    const source = document.createElement('span')
    source.className = 'search-source'
    source.title = item.sourceName
    const sourceMark = document.createElement('span')
    sourceMark.className = 'search-source-mark'
    sourceMark.setAttribute('aria-hidden', 'true')
    sourceMark.textContent = item.sourceName.charAt(0).toUpperCase()
    const sourceName = document.createElement('span')
    sourceName.className = 'search-source-name'
    sourceName.textContent = item.sourceName
    source.append(sourceMark, sourceName)
    const favorite = document.createElement('button')
    favoriteLabel(favorite, item)
    favorite.onclick = () => {
      favorite.disabled = true
      action(item, 'favorite', !item.favorite)
    }
    buttons.set(key(item), { favorite, item })
    card.append(preview, nameRow, source, copy, favorite)
    element('list').append(card)
  }
})
load()
