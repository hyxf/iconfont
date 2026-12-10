import * as vscode from 'vscode'
import { activateUpdateFeature } from '@hyxf/vs-update'
import crypto from 'node:crypto'
import path from 'node:path'
import { FilterQueue } from '../core/filterQueue.js'
import type { FilterAction, ViewRequest, ViewResponse } from '../core/models.js'
import type { IconSource } from '../core/types.js'
import { sources, type SourceRegistration } from './sources/registry.js'
import styleDefinitions from '../core/style-definitions.json' with { type: 'json' }
import { GlobalSearch } from './global-search.js'

const styleCommands = Object.entries(styleDefinitions).flatMap(([sourceId, definition]) => [
  { sourceId, styleId: '', commandSuffix: 'All' },
  ...definition.styles.map(style => ({
    sourceId,
    styleId: style.id,
    commandSuffix: style.commandSuffix,
  })),
])

export function activate(context: vscode.ExtensionContext) {
  activateUpdateFeature(context, {
    metadataUrl: 'https://hyxf.github.io/iconfont/update/stable.json',
    repository: 'hyxf/iconfont',
    assetName: 'svghub',
    displayName: 'SVG Hub',
    command: 'svghub.checkForUpdates',
    configurationSection: 'svghub.update',
    statePrefix: 'svghub.update',
  })
  const providers = new Map(sources.map(source => [source.viewId, new IconsView(context, source)]))
  const provider = providers.get('svghub.icons')!
  const search = new GlobalSearch(
    context,
    [...providers].map(([viewId, view]) => ({
      id: viewId.slice('svghub.'.length) === 'icons' ? 'svghub' : viewId.slice('svghub.'.length),
      name: (
        {
          'svghub.icons': 'SVG Hub',
          'svghub.lucide': 'Lucide',
          'svghub.tabler': 'Tabler Icons',
          'svghub.phosphor': 'Phosphor Icons',
        } as Record<string, string>
      )[viewId]!,
      view,
    }))
  )
  for (const view of providers.values()) view.onFavoriteChanged = () => search.sourceChanged()
  const bundled = ['lucide', 'tabler', 'phosphor'].map(id => ({
    id,
    view: providers.get(`svghub.${id}`)!,
  }))
  context.subscriptions.push(
    search,
    vscode.commands.registerCommand('svghub.globalSearch', () => search.open()),
    ...[...providers]
      .reverse()
      .flatMap(([id, view]) => [view, vscode.window.registerWebviewViewProvider(id, view)]),
    vscode.commands.registerCommand('svghub.modeIcons', () => provider.setFilter('icons')),
    vscode.commands.registerCommand('svghub.modeCollections', () =>
      provider.setFilter('collections')
    ),
    vscode.commands.registerCommand('svghub.favoritesAll', () => provider.setFilter('all')),
    vscode.commands.registerCommand('svghub.favoritesOnly', () => provider.setFilter('only')),
    vscode.commands.registerCommand('svghub.toggleFavoritesFromAll', () =>
      provider.setFilter('toggleFavorites')
    ),
    vscode.commands.registerCommand('svghub.toggleFavoritesFromFavorites', () =>
      provider.setFilter('toggleFavorites')
    ),
    ...bundled.flatMap(({ id, view }) => {
      return [
        vscode.commands.registerCommand(`svghub.${id}ToggleFavoritesFromAll`, () =>
          view.setFilter('toggleFavorites')
        ),
        vscode.commands.registerCommand(`svghub.${id}ToggleFavoritesFromFavorites`, () =>
          view.setFilter('toggleFavorites')
        ),
      ]
    }),
    ...styleCommands.flatMap(({ sourceId, styleId, commandSuffix }) => {
      const setStyle = () => providers.get(`svghub.${sourceId}`)?.setStyle(styleId)
      const command = `svghub.${sourceId}Style${commandSuffix}`
      return [
        vscode.commands.registerCommand(command, setStyle),
        vscode.commands.registerCommand(`${command}Selected`, setStyle),
      ]
    }),
    vscode.commands.registerCommand('svghub.refresh', () => provider.refresh()),
    vscode.commands.registerCommand('svghub.settings', () =>
      vscode.commands.executeCommand('workbench.action.openSettings', '@ext:svghub.svghub-vscode')
    ),
    vscode.workspace.onDidChangeConfiguration(event => {
      if (event.affectsConfiguration('svghub')) provider.refresh()
    })
  )
}

class IconsView {
  onFavoriteChanged?: () => void
  private readonly pendingFavorites = new Map<string, boolean>()
  private readonly context: vscode.ExtensionContext
  private readonly output: vscode.OutputChannel
  private generation = 0
  private view?: vscode.WebviewView
  private data?: IconSource
  private directory = ''
  private datasetKey = ''
  private viewSession = ''
  private pageReady = false
  private readonly panels = new Map<
    string,
    {
      panel: vscode.WebviewPanel
      name: string
      file: string
      readOriginal: () => Promise<string>
      generation: number
    }
  >()
  private readonly filterQueue = new FilterQueue(
    (action, id) =>
      this.view?.webview.postMessage({ type: 'filter', action, id }) ?? Promise.resolve(false)
  )
  constructor(
    context: vscode.ExtensionContext,
    private readonly registration: SourceRegistration
  ) {
    this.context = context
    this.output = vscode.window.createOutputChannel('SVG Hub')
    this.generation = 0
  }
  dispose() {
    this.generation++
    this.viewSession = ''
    for (const { panel } of this.panels.values()) panel.dispose()
    this.data?.dispose?.()
    this.output.dispose()
  }
  async getSource() {
    if (!this.data) await this.refresh()
    if (!this.data) throw new Error('Unable to open source')
    return this.data
  }
  async openSearchPreview(id: string) {
    const source = await this.getSource()
    const generation = this.generation
    const [name, file, reader] = await Promise.all([
      source.getIconName(id),
      source.getPreviewPath(id),
      source.getOriginalReader(id),
    ])
    if (generation === this.generation) this.openPreview(id, name, file, this.directory, reader)
  }
  notifyFavorite(id: string, favorite: boolean) {
    if (!this.view || !this.view.visible || !this.viewSession || !this.pageReady) {
      this.pendingFavorites.set(id, favorite)
      return
    }
    void this.view?.webview.postMessage({ type: 'favoriteChanged', kind: 'icon', id, favorite })
    void this.view?.webview.postMessage({ type: 'reloadIcons', favoriteId: id, favorite })
  }
  private flushPendingFavorites() {
    if (!this.view || !this.view.visible || !this.viewSession || !this.pageReady) return
    for (const [favoriteId, favorite] of this.pendingFavorites) {
      void this.view.webview.postMessage({ type: 'reloadIcons', favoriteId, favorite })
    }
    this.pendingFavorites.clear()
  }
  setFilter(action: FilterAction) {
    this.filterQueue.push(action)
  }
  async setStyle(style: string) {
    const data = this.data
    const styles = data?.styles
    if (!styles || (style !== '' && !styles.some(item => item.id === style))) return
    await vscode.commands.executeCommand('setContext', `svghub.${data.id}Style`, style)
    if (this.registration.styleKey) {
      try {
        await this.context.globalState.update(this.registration.styleKey, style)
      } catch (error) {
        this.report(error)
        void vscode.window.showErrorMessage('Failed to save icon style')
      }
    }
    await this.view?.webview.postMessage({ type: 'setStyle', style })
  }
  resolveWebviewView(view: vscode.WebviewView) {
    this.view = view
    this.filterQueue.suspend()
    view.onDidChangeVisibility(() => {
      if (!view.visible) this.filterQueue.suspend()
      else this.flushPendingFavorites()
    })
    view.onDidDispose(() => {
      if (this.view === view) {
        this.view = undefined
        this.viewSession = ''
        this.filterQueue.suspend()
      }
    })
    view.webview.options = { enableScripts: true, localResourceRoots: [this.context.extensionUri] }
    view.webview.onDidReceiveMessage(
      message => void this.handle(message),
      null,
      this.context.subscriptions
    )
    void this.refresh()
  }
  async refresh() {
    const generation = ++this.generation
    this.viewSession = ''
    this.pageReady = false
    this.filterQueue.suspend()
    try {
      const directory = this.registration.directory(this.context)
      if (!this.registration.reuse || !this.data || directory !== this.directory) {
        this.data?.dispose?.()
        this.data = undefined
        this.data = this.registration.create(this.context, directory)
      }
      this.directory = directory
      this.datasetKey = this.registration.identity(this.directory)
      if (this.data.styles) {
        const savedStyle = this.registration.styleKey
          ? this.context.globalState.get<string>(this.registration.styleKey, '')
          : ''
        const selectedStyle = this.data.styles.some(style => style.id === savedStyle)
          ? savedStyle
          : ''
        await vscode.commands.executeCommand(
          'setContext',
          `svghub.${this.data.id}Style`,
          selectedStyle
        )
      }
      if (!this.view || generation !== this.generation) return
      const webview = this.view.webview
      webview.options = {
        enableScripts: true,
        localResourceRoots: this.registration.resourceRoots(this.context, this.directory),
      }
      this.viewSession = crypto.randomUUID()
      webview.html = this.html(webview)
    } catch (error) {
      const data = this.data
      this.data = undefined
      try {
        data?.dispose?.()
      } catch (closeError) {
        this.report(closeError)
      }
      this.report(error)
      if (this.view && generation === this.generation)
        this.view.webview.html = this.html(
          this.view.webview,
          error instanceof Error ? error.message : String(error)
        )
    }
  }
  html(webview: vscode.Webview, error = '') {
    const nonce = crypto.randomBytes(16).toString('base64')
    const script = webview.asWebviewUri(
      vscode.Uri.joinPath(this.context.extensionUri, 'dist', 'view.js')
    )
    const style = webview.asWebviewUri(
      vscode.Uri.joinPath(this.context.extensionUri, 'media', 'view.css')
    )
    const safeError = error.replace(
      /[&<>"']/g,
      c =>
        (
          ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }) as Record<
            string,
            string
          >
        )[c]!
    )
    const favorites =
      this.context.globalState.get<boolean>(this.registration.favoritesKey, false) === true
    const mode =
      this.registration.collections && this.context.globalState.get('browseMode') === 'collections'
        ? 'collections'
        : 'icons'
    const sourceStyles = this.data?.styles ?? []
    const savedStyle = this.registration.styleKey
      ? this.context.globalState.get<string>(this.registration.styleKey, '')
      : ''
    const selectedStyle = sourceStyles.some(item => item.id === savedStyle) ? savedStyle : ''
    const styleOptions = JSON.stringify(sourceStyles).replace(
      /[&<>"']/g,
      char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]!
    )
    return `<!DOCTYPE html><html><head><meta charset="UTF-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src ${webview.cspSource}; style-src ${webview.cspSource}; script-src 'nonce-${nonce}';"><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="${style}"></head><body><main>${error ? `<section class="error-state" role="alert"><h1>Unable to open data</h1><p class="error-detail">${safeError}</p><p class="error-hint">Open settings or refresh from the title bar.</p></section>` : `<div id="app" data-favorites="${favorites}" data-mode="${mode}" data-styles="${styleOptions}" data-style="${selectedStyle}" data-directory="${this.datasetKey}" data-session="${this.viewSession}"></div>`}</main><script nonce="${nonce}" src="${script}"></script></body></html>`
  }
  report(error: unknown) {
    this.output.appendLine(error instanceof Error ? error.stack || error.message : String(error))
  }
  private openPreview(
    id: string,
    name: string,
    file: string,
    directory: string,
    readOriginal: () => Promise<string>
  ) {
    const key = `${directory}:${id}`
    let entry = this.panels.get(key)
    if (entry) {
      entry.panel.title = name
      entry.name = name
      entry.readOriginal = readOriginal
      entry.panel.reveal()
      if (entry.file === file && entry.generation === this.generation) return
      entry.file = file
      entry.generation = this.generation
    } else {
      const panel = vscode.window.createWebviewPanel(
        'svghub.preview',
        name,
        vscode.ViewColumn.Active,
        {
          enableScripts: true,
          localResourceRoots: this.registration.resourceRoots(this.context, directory),
        }
      )
      entry = { panel, name, file, readOriginal, generation: this.generation }
      this.panels.set(key, entry)
      panel.onDidDispose(() => this.panels.delete(key))
      const preview = entry
      panel.webview.onDidReceiveMessage(async message => {
        if (message?.type === 'save') {
          try {
            const workspace = vscode.workspace.workspaceFolders?.[0]
            const svg = await preview.readOriginal()
            const baseName = path.basename(preview.name).replace(/[\\/:*?"<>|]/g, '_') || 'icon'
            const target = await vscode.window.showSaveDialog({
              defaultUri: vscode.Uri.joinPath(
                workspace?.uri ?? vscode.Uri.file(path.dirname(preview.file)),
                `${baseName}.svg`
              ),
              filters: { SVG: ['svg'] },
            })
            if (!target) {
              void panel.webview.postMessage({ type: 'saveCancelled' })
              return
            }
            await vscode.workspace.fs.writeFile(target, Buffer.from(svg, 'utf8'))
            void panel.webview.postMessage({ type: 'saved' })
            void vscode.window.showInformationMessage(`Saved SVG to ${target.fsPath}`)
          } catch (error) {
            this.report(error)
            void panel.webview.postMessage({ type: 'saveError' })
            void vscode.window.showErrorMessage('Failed to save SVG. Please try again.')
          }
          return
        }
        if (message?.type !== 'copy') return
        try {
          await vscode.env.clipboard.writeText(await preview.readOriginal())
          void panel.webview.postMessage({ type: 'copied' })
        } catch (error) {
          this.report(error)
          void panel.webview.postMessage({ type: 'copyError' })
          void vscode.window.showErrorMessage('Failed to copy SVG. Please try again.')
        }
      })
    }
    const webview = entry.panel.webview
    const nonce = crypto.randomBytes(16).toString('base64')
    const imageUri = webview.asWebviewUri(vscode.Uri.file(file)).toString()
    const image = `${imageUri}${imageUri.includes('?') ? '&' : '?'}v=${this.generation}`
    const script = webview.asWebviewUri(
      vscode.Uri.joinPath(this.context.extensionUri, 'dist', 'preview.js')
    )
    const style = webview.asWebviewUri(
      vscode.Uri.joinPath(this.context.extensionUri, 'media', 'preview.css')
    )
    webview.html = [
      `<!DOCTYPE html><html>`,
      `<head><meta charset="UTF-8">`,
      `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src ${webview.cspSource}; style-src ${webview.cspSource}; script-src 'nonce-${nonce}';">`,
      `<meta name="viewport" content="width=device-width, initial-scale=1">`,
      `<link rel="stylesheet" href="${style}">`,
      `</head><body>`,
      `<main>`,
      `<div class="preview">`,
      `<div class="viewport"><img id="image" src="${image}" alt="Icon preview"></div>`,
      `<div class="preview-actions" role="group" aria-label="Icon actions"><button id="save" type="button" title="Save SVG" aria-label="Save SVG"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2Z"/><path d="M17 21v-8H7v8M7 3v5h8"/></svg></button><button id="copy" type="button" title="Copy SVG" aria-label="Copy SVG"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="8" y="8" width="11" height="11" rx="2"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/></svg></button>`,
      `<button id="reset-view" type="button" title="Reset zoom" aria-label="Reset zoom"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/></svg>`,
      `</button></div><div class="toolbar"><div class="zoom-controls" aria-label="Preview zoom"><button id="zoom-out" aria-label="Zoom out preview" title="Zoom out">−</button>`,
      `<button id="zoom-reset" aria-label="Reset preview zoom" title="Reset zoom">100%</button>`,
      `<button id="zoom-in" aria-label="Zoom in preview" title="Zoom in">+</button>`,
      `</div></div></div></main>`,
      `<script nonce="${nonce}" src="${script}"></script>`,
      `</body></html>`,
    ].join('')
  }
  async handle(input: unknown) {
    if (!input || typeof input !== 'object') return
    const message = input as ViewRequest
    if (!this.viewSession || message.session !== this.viewSession) return
    if (message.type === 'ready') {
      this.pageReady = true
      this.filterQueue.resume()
      this.flushPendingFavorites()
      return
    }
    if (message.type === 'filterAck' && typeof message.id === 'string') {
      this.filterQueue.acknowledge(message.id)
      return
    }
    if (message.type === 'settings') return void vscode.commands.executeCommand('svghub.settings')
    if (message.type === 'refresh') return void this.refresh()
    if (
      message.type === 'saveBrowseMode' &&
      (message.mode === 'icons' || message.mode === 'collections')
    ) {
      try {
        await this.context.globalState.update('browseMode', message.mode)
      } catch (error) {
        this.report(error)
        void vscode.window.showErrorMessage('Failed to save browse mode')
      }
      return
    }
    if (message.type === 'saveFavoritesFilter' && typeof message.favorites === 'boolean') {
      try {
        await this.context.globalState.update(this.registration.favoritesKey, message.favorites)
      } catch (error) {
        this.report(error)
        void vscode.window.showErrorMessage('Failed to save favorites filter')
      }
      return
    }
    if (message.type === 'saveStyle' && message.style === '' && this.registration.styleKey) {
      try {
        await this.context.globalState.update(this.registration.styleKey, '')
      } catch (error) {
        this.report(error)
        void vscode.window.showErrorMessage('Failed to save icon style')
      }
      return
    }
    const data = this.data
    const generation = this.generation
    if (!data || !this.view) return
    const send = (value: ViewResponse) => {
      if (generation === this.generation) void this.view?.webview.postMessage(value)
    }
    try {
      if (message.type === 'list') {
        if (this.registration.collections) {
          void vscode.commands.executeCommand('setContext', 'svghub.mode', message.mode)
          void vscode.commands.executeCommand(
            'setContext',
            'svghub.inCollection',
            Boolean(message.collection)
          )
        }
        void vscode.commands.executeCommand(
          'setContext',
          this.registration.favoritesContext,
          message.favorites === true
        )
        const query = {
          keyword: typeof message.q === 'string' ? message.q.slice(0, 200) : '',
          page: Number.isSafeInteger(message.page) && message.page > 0 ? message.page : 1,
          pageSize: this.registration.pageSize(),
          favoritesOnly: message.favorites === true,
          style:
            typeof message.style === 'string' &&
            data.styles?.some(style => style.id === message.style)
              ? message.style
              : '',
        }
        if (data.styles)
          void vscode.commands.executeCommand('setContext', `svghub.${data.id}Style`, query.style)
        if (message.mode === 'collections' && data.collections) {
          const result = await data.collections.listCollections(query)
          const items = result.items.map(item => ({
            id: item.id,
            sourceId: item.id,
            name: item.name,
            isFavorite: item.favorite,
            iconsCount: item.iconsCount,
          }))
          send({
            type: 'list',
            request: message.request,
            items,
            total: result.total,
            pageSize: query.pageSize,
          })
        } else {
          const result =
            message.collection && data.collections
              ? await data.collections.listIcons(String(message.collection), query)
              : await data.listIcons(query)
          const items = await Promise.all(
            result.items.map(async item => {
              try {
                const file = await data.getPreviewPath(item.id)
                return {
                  id: item.id,
                  name: item.name,
                  isFavorite: item.favorite,
                  image: this.view!.webview.asWebviewUri(vscode.Uri.file(file)).toString(),
                }
              } catch {
                return { id: item.id, name: item.name, isFavorite: item.favorite, image: null }
              }
            })
          )
          send({
            type: 'list',
            request: message.request,
            items,
            total: result.total,
            pageSize: query.pageSize,
          })
        }
      } else if (
        message.type === 'favorite' &&
        (typeof message.id === 'string' || typeof message.id === 'number') &&
        typeof message.favorite === 'boolean'
      ) {
        if (message.kind === 'collection' && data.collections)
          await data.collections.setCollectionFavorite(String(message.id), message.favorite)
        else if (message.kind === 'icon')
          await data.setIconFavorite(String(message.id), message.favorite)
        else throw new Error('Unsupported collection')
        if (message.kind === 'icon') this.onFavoriteChanged?.()
        send({
          type: 'favoriteChanged',
          kind: message.kind,
          id: message.id,
          favorite: message.favorite,
        })
      } else if (
        message.type === 'open' &&
        (typeof message.id === 'string' || typeof message.id === 'number')
      ) {
        const id = String(message.id)
        const [name, file, readOriginal] = await Promise.all([
          data.getIconName(id),
          data.getPreviewPath(id),
          data.getOriginalReader(id),
        ])
        if (generation !== this.generation) return
        this.openPreview(id, name, file, this.directory, readOriginal)
      } else if (
        (message.type === 'copy' || message.type === 'copyName') &&
        (typeof message.id === 'string' || typeof message.id === 'number')
      ) {
        const id = String(message.id)
        const content =
          message.type === 'copyName' ? await data.getIconName(id) : await data.getOriginalSvg(id)
        if (generation !== this.generation) return
        await vscode.env.clipboard.writeText(content)
        send({ type: message.type === 'copyName' ? 'copiedName' : 'copied', id: message.id })
      }
    } catch (error) {
      this.report(error)
      send({
        type: 'error',
        message: error instanceof Error ? error.message : String(error),
        request: message.type === 'list' ? message.request : undefined,
        kind:
          message.type === 'favorite'
            ? message.kind
            : message.type === 'copy' || message.type === 'copyName'
              ? message.type
              : undefined,
        id:
          message.type === 'favorite' || message.type === 'copy' || message.type === 'copyName'
            ? message.id
            : undefined,
      })
    }
  }
}
