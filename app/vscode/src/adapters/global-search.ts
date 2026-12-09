import * as vscode from 'vscode'
import crypto from 'node:crypto'
import { searchAll } from '../core/global-search.js'
import type { IconSource } from '../core/types.js'
import { sources } from './sources/registry.js'

interface SearchView {
  getSource(): Promise<IconSource>
  openSearchPreview(id: string): Promise<void>
  notifyFavorite(id: string, favorite: boolean): void
}
interface Registration {
  id: string
  name: string
  view: SearchView
}

export class GlobalSearch implements vscode.Disposable {
  private panel?: vscode.WebviewPanel
  private request = 0
  constructor(
    private readonly context: vscode.ExtensionContext,
    private readonly registrations: Registration[]
  ) {}
  sourceChanged() {
    void this.panel?.webview.postMessage({ type: 'sourceChanged' })
  }
  dispose() {
    this.request++
    this.panel?.dispose()
    this.panel = undefined
  }
  open() {
    if (this.panel) {
      this.panel.reveal()
      return
    }
    const roots = sources.flatMap(source => {
      try {
        return source.resourceRoots(this.context, source.directory(this.context))
      } catch {
        return [this.context.extensionUri]
      }
    })
    const panel = vscode.window.createWebviewPanel(
      'svghub.search',
      'Search SVG Hub',
      vscode.ViewColumn.Active,
      {
        enableScripts: true,
        retainContextWhenHidden: true,
        localResourceRoots: roots,
      }
    )
    this.panel = panel
    panel.onDidDispose(() => {
      if (this.panel === panel) {
        this.panel = undefined
        this.request++
      }
    })
    panel.webview.onDidReceiveMessage(message => void this.handle(panel, message))
    const nonce = crypto.randomBytes(16).toString('base64')
    const webview = panel.webview
    const script = webview.asWebviewUri(
      vscode.Uri.joinPath(this.context.extensionUri, 'dist', 'search.js')
    )
    const style = webview.asWebviewUri(
      vscode.Uri.joinPath(this.context.extensionUri, 'media', 'view.css')
    )
    webview.html = `<!DOCTYPE html><html><head><meta charset="UTF-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src ${webview.cspSource}; style-src ${webview.cspSource}; script-src 'nonce-${nonce}';"><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="${style}"></head><body><main><div id="app"></div></main><script nonce="${nonce}" src="${script}"></script></body></html>`
  }
  private async handle(panel: vscode.WebviewPanel, input: unknown) {
    if (!input || typeof input !== 'object' || this.panel !== panel) return
    const message = input as Record<string, unknown>
    if (message.type === 'search') {
      panel.webview.options = {
        enableScripts: true,
        localResourceRoots: sources.flatMap(source => {
          try {
            return source.resourceRoots(this.context, source.directory(this.context))
          } catch {
            return [this.context.extensionUri]
          }
        }),
      }
      if (typeof message.request !== 'number' || !Number.isSafeInteger(message.request)) return
      const request = ++this.request
      const keyword = typeof message.keyword === 'string' ? message.keyword.slice(0, 200) : ''
      const page =
        typeof message.page === 'number' && Number.isSafeInteger(message.page) && message.page > 0
          ? message.page
          : 1
      const pageSize = Math.max(
        10,
        Math.min(200, vscode.workspace.getConfiguration('svghub').get('pageSize', 50))
      )
      const result = await searchAll(
        this.registrations.map(item => ({
          id: item.id,
          name: item.name,
          getSource: () => item.view.getSource(),
        })),
        keyword,
        page,
        pageSize
      )
      if (this.panel !== panel || request !== this.request) return
      const items = await Promise.all(
        result.items.map(async item => {
          try {
            const registration = this.registrations.find(source => source.id === item.sourceId)!
            const source = await registration.view.getSource()
            const path = await source.getPreviewPath(item.id)
            return { ...item, image: panel.webview.asWebviewUri(vscode.Uri.file(path)).toString() }
          } catch {
            return { ...item, image: null }
          }
        })
      )
      if (this.panel === panel && request === this.request)
        void panel.webview.postMessage({
          type: 'results',
          request: message.request,
          ...result,
          items,
        })
      return
    }
    if (typeof message.sourceId !== 'string' || typeof message.id !== 'string') return
    const registration = this.registrations.find(source => source.id === message.sourceId)
    if (!registration) return
    try {
      const source = await registration.view.getSource()
      if (message.type === 'open') await registration.view.openSearchPreview(message.id)
      else if (message.type === 'copy' || message.type === 'copyName') {
        await vscode.env.clipboard.writeText(
          message.type === 'copy'
            ? await source.getOriginalSvg(message.id)
            : await source.getIconName(message.id)
        )
        void panel.webview.postMessage({
          type: 'action',
          sourceId: message.sourceId,
          id: message.id,
          action: message.type,
          ok: true,
        })
      } else if (message.type === 'favorite' && typeof message.favorite === 'boolean') {
        await source.setIconFavorite(message.id, message.favorite)
        // A search started before the write may contain the previous favorite state.
        this.request++
        registration.view.notifyFavorite(message.id, message.favorite)
        void panel.webview.postMessage({
          type: 'action',
          sourceId: message.sourceId,
          id: message.id,
          action: 'favorite',
          favorite: message.favorite,
          ok: true,
        })
      }
    } catch (error) {
      void panel.webview.postMessage({
        type: 'action',
        sourceId: message.sourceId,
        id: message.id,
        action: message.type,
        ok: false,
        error: error instanceof Error ? error.message : String(error),
      })
    }
  }
}
