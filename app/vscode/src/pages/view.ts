import type {
  BrowseMode,
  BrowseState,
  ViewCollection,
  ViewIcon,
  ViewId,
  ViewMessage,
  ViewRequest,
  ViewResponse,
} from '../core/models.js'

declare function acquireVsCodeApi(): {
  postMessage(message: ViewRequest): void
  getState(): unknown
  setState(state: unknown): void
}
const vscode = acquireVsCodeApi()
const app = document.getElementById('app')
if (app) {
  const session = app.dataset.session ?? ''
  let styles: { id: string; label: string }[] = []
  try {
    const value = JSON.parse(app.dataset.styles ?? '[]')
    if (Array.isArray(value))
      styles = value.filter(
        (style): style is { id: string; label: string } =>
          style && typeof style.id === 'string' && typeof style.label === 'string'
      )
  } catch {
    styles = []
  }
  function send(message: ViewMessage) {
    vscode.postMessage({ ...message, session })
  }
  const saved = vscode.getState() as
    | (Partial<BrowseState> & {
        directoryKey?: string
        collectionQuery?: string
        lastActionId?: string
        query?: string
      })
    | undefined
  const directoryKey = app.dataset.directory
  const sameDirectory =
    typeof directoryKey === 'string' &&
    (saved?.directoryKey === directoryKey ||
      (directoryKey === 'lucide' && saved?.directoryKey === undefined))
  const savedStyle =
    sameDirectory && typeof saved?.style === 'string' ? saved.style : (app.dataset.style ?? '')
  const style = styles.some(item => item.id === savedStyle) ? savedStyle : ''
  const state: BrowseState = {
    mode:
      sameDirectory && (saved?.mode === 'icons' || saved?.mode === 'collections')
        ? saved.mode
        : app.dataset.mode === 'collections'
          ? 'collections'
          : 'icons',
    collection:
      sameDirectory &&
      ((typeof saved?.collection === 'number' && saved.collection > 0) ||
        (typeof saved?.collection === 'string' && saved.collection.length > 0))
        ? saved.collection
        : null,
    q: sameDirectory ? (saved?.q ?? saved?.query ?? '') : '',
    style,
    favorites:
      typeof saved?.favorites === 'boolean' ? saved.favorites : app.dataset.favorites === 'true',
    page:
      sameDirectory &&
      typeof saved?.page === 'number' &&
      Number.isSafeInteger(saved.page) &&
      saved.page > 0
        ? saved.page
        : 1,
    request: 0,
  }
  app.innerHTML = `<div class="toolbar"><input id="search" type="search" placeholder="Search by name" aria-label="Search by name"></div><div id="breadcrumb"></div><div id="status" role="status"></div><button id="retry" hidden>Retry</button><div id="list" class="grid"></div><div class="pages"><button id="prev">Previous</button><span id="page"></span><button id="next">Next</button></div>`
  const $ = (id: string) => document.getElementById(id)! as HTMLInputElement
  let collectionQuery =
    sameDirectory && typeof saved?.collectionQuery === 'string' ? saved.collectionQuery : ''
  let lastActionId = typeof saved?.lastActionId === 'string' ? saved.lastActionId : undefined
  $('search').value = state.q
  function saveState() {
    vscode.setState({ ...state, directoryKey, collectionQuery, lastActionId })
  }
  const favoriteButtons = new Map<
    string,
    {
      button: HTMLButtonElement
      item: { name: string; isFavorite: number | boolean }
      card: HTMLElement
      id: ViewId
    }
  >()
  const copyButtons = new Map<
    ViewId,
    { button: HTMLButtonElement; name: string; timer?: ReturnType<typeof setTimeout> }
  >()
  const nameCopyButtons = new Map<
    ViewId,
    { button: HTMLButtonElement; name: string; timer?: ReturnType<typeof setTimeout> }
  >()
  let renderedPage = ''
  let requestedPage = ''
  let refreshRequest = 0
  function load(preserveCards = false) {
    requestedPage = JSON.stringify([
      state.mode,
      state.collection,
      state.q,
      state.favorites,
      state.style,
      state.page,
    ])
    preserveCards = preserveCards && renderedPage === requestedPage
    $('retry').hidden = true
    if (!preserveCards) {
      $('status').textContent = 'Loading…'
      $('list').replaceChildren()
      favoriteButtons.clear()
      copyButtons.clear()
      nameCopyButtons.clear()
      $('prev').disabled = true
      $('next').disabled = true
    }
    state.request++
    refreshRequest = preserveCards ? state.request : 0
    saveState()
    send({ type: 'list', ...state })
  }
  let timer: ReturnType<typeof setTimeout>
  $('retry').addEventListener('click', () => load())
  $('search').addEventListener('input', event => {
    clearTimeout(timer)
    state.q = (event.target as HTMLInputElement).value
    state.page = 1
    saveState()
    timer = setTimeout(() => {
      load()
    }, 200)
  })
  function changeMode(mode: BrowseMode) {
    if (state.collection && mode === 'collections') {
      clearTimeout(timer)
      state.q = collectionQuery
      $('search').value = collectionQuery
    }
    state.mode = mode
    send({ type: 'saveBrowseMode', mode })
    state.collection = null
    state.page = 1
    load()
  }
  $('prev').addEventListener('click', () => {
    if (state.page > 1) {
      state.page--
      load()
    }
  })
  $('next').addEventListener('click', () => {
    state.page++
    load()
  })
  window.addEventListener('message', event => {
    const message = event.data as ViewResponse
    if (message.type === 'reloadIcons') {
      if (state.mode === 'icons') {
        if (
          state.favorites &&
          state.style &&
          message.favorite &&
          message.favoriteId?.includes('--') &&
          !message.favoriteId.startsWith(`${state.style}--`)
        ) {
          state.style = ''
          state.page = 1
          send({ type: 'saveStyle', style: '' })
        }
        load(true)
      }
      return
    }
    if (message.type === 'setStyle') {
      state.style = styles.some(style => style.id === message.style) ? message.style : ''
      state.page = 1
      load()
      return
    }
    if (message.type === 'filter') {
      if (message.id && message.id === lastActionId) {
        send({ type: 'filterAck', id: message.id })
        return
      }
      if (
        message.action === 'all' ||
        message.action === 'only' ||
        message.action === 'toggleFavorites'
      ) {
        const wasFavorites = state.favorites
        state.favorites =
          message.action === 'toggleFavorites' ? !state.favorites : message.action === 'only'
        if (!wasFavorites && state.favorites && state.style) {
          state.style = ''
          send({ type: 'saveStyle', style: '' })
        }
        send({ type: 'saveFavoritesFilter', favorites: state.favorites })
        state.page = 1
        load()
      } else if (message.action === 'icons' || message.action === 'collections') {
        if (message.action !== state.mode || state.collection) changeMode(message.action)
      }
      if (message.id) {
        lastActionId = message.id
        saveState()
        send({ type: 'filterAck', id: message.id })
      }
      return
    }
    if (message.type === 'copied' || message.type === 'copiedName') {
      const isName = message.type === 'copiedName'
      const buttons = isName ? nameCopyButtons : copyButtons
      const entry = buttons.get(message.id)
      if (entry) {
        entry.button.disabled = false
        entry.button.className = `icon-action ${isName ? 'name-copy-action' : 'copy-action'} is-copied`
        entry.button.title = 'Copied'
        entry.button.setAttribute(
          'aria-label',
          `Copied ${isName ? 'name' : 'SVG for'} ${entry.name}`
        )
        entry.button.innerHTML =
          '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12 4 4L19 6"/></svg>'
        clearTimeout(entry.timer)
        entry.timer = setTimeout(() => {
          if (buttons.get(message.id) === entry) updateCopy(entry.button, entry.name, isName)
        }, 800)
      }
      return
    }
    if (message.type === 'favoriteChanged') {
      const entry = favoriteButtons.get(`${message.kind}:${message.id}`)
      if (entry) {
        entry.button.disabled = false
        entry.item.isFavorite = message.favorite
        updateFavorite(entry.button, entry.item)
        if (state.favorites && !message.favorite) {
          entry.card.remove()
          favoriteButtons.delete(`${message.kind}:${message.id}`)
          if (message.kind === 'icon') {
            copyButtons.delete(message.id)
            nameCopyButtons.delete(message.id)
          }
          load(true)
        }
      }
      return
    }
    if (message.type === 'error') {
      const entry = favoriteButtons.get(`${message.kind}:${message.id}`)
      if (entry) entry.button.disabled = false
      if (message.kind === 'copy' && message.id !== undefined) {
        const copy = copyButtons.get(message.id)
        if (copy) copy.button.disabled = false
      }
      if (message.kind === 'copyName' && message.id !== undefined) {
        const copy = nameCopyButtons.get(message.id)
        if (copy) copy.button.disabled = false
      }
      if (!message.request || message.request === state.request) {
        $('status').textContent = message.message
        if (message.request === state.request) {
          $('retry').hidden = false
          $('prev').disabled = state.page <= 1
        }
      }
      return
    }
    if (message.type !== 'list' || message.request !== state.request) return
    const lastPage = Math.max(1, Math.ceil(message.total / message.pageSize))
    if (state.page > lastPage) {
      state.page = lastPage
      return load()
    }
    renderedPage = requestedPage
    const preserving = message.request === refreshRequest
    if (!preserving) {
      $('list').replaceChildren()
      favoriteButtons.clear()
      copyButtons.clear()
      nameCopyButtons.clear()
    } else {
      const kind = state.mode === 'collections' ? 'collection' : 'icon'
      const expected = new Set(
        message.items.map(
          item => `${kind}:${kind === 'collection' ? (item as ViewCollection).sourceId : item.id}`
        )
      )
      for (const [key, entry] of favoriteButtons) {
        if (expected.has(key)) continue
        entry.card.remove()
        favoriteButtons.delete(key)
        if (kind === 'icon') {
          copyButtons.delete(entry.id)
          nameCopyButtons.delete(entry.id)
        }
      }
    }
    $('breadcrumb').replaceChildren()
    $('list').className = state.mode === 'collections' ? 'collection-list' : 'grid'
    if (state.collection) {
      const back = document.createElement('button')
      back.textContent = '← Back to collections'
      back.onclick = () => {
        clearTimeout(timer)
        state.collection = null
        state.mode = 'collections'
        state.q = collectionQuery
        $('search').value = collectionQuery
        state.page = 1
        load()
      }
      $('breadcrumb').append(back)
    }
    for (const [index, item] of message.items.entries()) {
      const existingId = state.mode === 'collections' ? (item as ViewCollection).sourceId : item.id
      const existing = favoriteButtons.get(
        `${state.mode === 'collections' ? 'collection' : 'icon'}:${existingId}`
      )
      if (existing) {
        const atPosition = $('list').children[index]
        if (atPosition !== existing.card) $('list').insertBefore(existing.card, atPosition ?? null)
        continue
      }
      const card = document.createElement('div')
      card.className = state.mode === 'collections' ? 'collection-row' : 'card'
      if (state.mode === 'collections') {
        const collection = item as ViewCollection
        const open = document.createElement('button')
        open.className = 'collection-open'
        const symbol = document.createElement('span')
        symbol.className = 'collection-symbol'
        symbol.setAttribute('aria-hidden', 'true')
        symbol.innerHTML =
          '<svg viewBox="0 0 24 24"><path d="M3.5 6.5h6l2 2h9v9.5a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z"/><path d="M8 13h8M8 16h5"/></svg>'
        const details = document.createElement('span')
        details.className = 'collection-details'
        const name = document.createElement('span')
        name.className = 'collection-name'
        name.textContent = item.name
        name.title = item.name
        const count = document.createElement('span')
        count.className = 'collection-count'
        count.textContent = `${collection.iconsCount} ${collection.iconsCount === 1 ? 'icon' : 'icons'}`
        details.append(name, count)
        open.append(symbol, details)
        open.onclick = () => {
          clearTimeout(timer)
          collectionQuery = state.q
          state.collection = collection.sourceId
          state.mode = 'icons'
          state.q = ''
          $('search').value = ''
          state.page = 1
          load()
        }
        card.append(open)
      } else {
        const icon = item as ViewIcon
        const preview = document.createElement('button')
        preview.type = 'button'
        preview.className = 'preview'
        preview.setAttribute('aria-label', `Preview ${item.name}`)
        preview.onclick = () => send({ type: 'open', id: item.id })
        if (icon.image) {
          const image = document.createElement('img')
          image.src = icon.image
          image.alt = ''
          preview.append(image)
        } else {
          const missing = document.createElement('div')
          missing.textContent = 'No preview'
          preview.append(missing)
        }
        card.append(preview)
        const nameRow = document.createElement('div')
        nameRow.className = 'icon-name-row'
        const name = document.createElement('span')
        name.className = 'name'
        name.textContent = item.name
        name.title = item.name
        const nameCopy = document.createElement('button')
        updateCopy(nameCopy, item.name, true)
        nameCopyButtons.set(item.id, { button: nameCopy, name: item.name })
        nameCopy.onclick = () => {
          const entry = nameCopyButtons.get(item.id)
          if (entry) clearTimeout(entry.timer)
          updateCopy(nameCopy, item.name, true)
          nameCopy.disabled = true
          send({ type: 'copyName', id: item.id })
        }
        nameRow.append(name, nameCopy)
        card.append(nameRow)
        const copy = document.createElement('button')
        updateCopy(copy, item.name)
        copyButtons.set(item.id, { button: copy, name: item.name })
        copy.onclick = () => {
          const entry = copyButtons.get(item.id)
          if (entry) clearTimeout(entry.timer)
          updateCopy(copy, item.name)
          copy.disabled = true
          send({ type: 'copy', id: item.id })
        }
        card.append(copy)
      }
      const favorite = document.createElement('button')
      updateFavorite(favorite, item)
      favorite.innerHTML =
        '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m12 3 2.8 5.7 6.3.9-4.5 4.4 1.1 6.2-5.7-3-5.7 3 1.1-6.2L2.9 9.6l6.3-.9z"/></svg>'
      const isCollection = state.mode === 'collections'
      const kind = isCollection ? 'collection' : 'icon'
      const id = isCollection ? (item as ViewCollection).sourceId : item.id
      favoriteButtons.set(`${kind}:${id}`, { button: favorite, item, card, id })
      favorite.onclick = () => {
        favorite.disabled = true
        send({
          type: 'favorite',
          kind,
          id,
          favorite: !item.isFavorite,
        })
      }
      card.append(favorite)
      if (preserving) $('list').insertBefore(card, $('list').children[index] ?? null)
      else $('list').append(card)
    }
    const label = state.collection
      ? 'Collection icons'
      : state.mode === 'collections'
        ? 'Collections'
        : 'Icons'
    const count = message.total ? `${message.total.toLocaleString()} items` : 'No results found'
    const styleLabel = styles.find(style => style.id === state.style)?.label
    $('status').textContent =
      `${label}${styleLabel ? ` · ${styleLabel}` : ''}${state.favorites ? ' · Favorites only' : ''} · ${count}`
    $('page').textContent = `Page ${state.page} of ${lastPage}`
    $('prev').disabled = state.page <= 1
    $('next').disabled = state.page * message.pageSize >= message.total
  })
  function updateCopy(button: HTMLButtonElement, name: string, isName = false) {
    button.className = `icon-action ${isName ? 'name-copy-action' : 'copy-action'}`
    button.title = isName ? 'Copy name' : 'Copy SVG'
    button.setAttribute('aria-label', isName ? `Copy name ${name}` : `Copy SVG for ${name}`)
    button.innerHTML =
      '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="8" y="8" width="11" height="11" rx="2"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/></svg>'
  }
  function updateFavorite(
    button: HTMLButtonElement,
    item: { name: string; isFavorite: number | boolean }
  ) {
    button.className = `icon-action favorite-action${item.isFavorite ? ' is-favorite' : ''}`
    button.title = item.isFavorite ? 'Remove from favorites' : 'Add to favorites'
    button.setAttribute('aria-label', `${button.title} ${item.name}`)
    button.setAttribute('aria-pressed', item.isFavorite ? 'true' : 'false')
  }
  send({ type: 'ready' })
  load()
}
