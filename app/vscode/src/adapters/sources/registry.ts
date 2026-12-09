import * as vscode from 'vscode'
import path from 'node:path'
import crypto from 'node:crypto'
import { datasetIdentity, resolveDirectory } from '../data.js'
import type { IconSource } from '../../core/types.js'
import { SvgHubSource } from './svghub-source.js'
import { LucideSource } from './lucide-source.js'
import { TablerSource } from './tabler-source.js'
import { PhosphorSource } from './phosphor-source.js'
import styleDefinitions from '../../core/style-definitions.json' with { type: 'json' }

export interface SourceRegistration {
  viewId: string
  favoritesKey: string
  favoritesContext: string
  styleKey?: string
  collections: boolean
  reuse?: boolean
  directory(context: vscode.ExtensionContext): string
  identity(directory: string): string
  create(context: vscode.ExtensionContext, directory: string): IconSource
  resourceRoots(context: vscode.ExtensionContext, directory: string): vscode.Uri[]
  pageSize(): number
}

export const sources: SourceRegistration[] = [
  {
    viewId: 'svghub.icons',
    favoritesKey: 'onlyFavorites',
    favoritesContext: 'svghub.onlyFavorites',
    collections: true,
    directory: () =>
      resolveDirectory(
        vscode.workspace.getConfiguration('svghub').get('dataDirectory', '~/.svghub')
      ),
    identity: directory =>
      crypto.createHash('sha256').update(datasetIdentity(directory)).digest('hex'),
    create: (_context, directory) => new SvgHubSource(directory),
    resourceRoots: (context, directory) => [
      context.extensionUri,
      vscode.Uri.file(path.join(directory, 'svg')),
    ],
    pageSize: () =>
      Math.max(10, Math.min(200, vscode.workspace.getConfiguration('svghub').get('pageSize', 50))),
  },
  {
    viewId: 'svghub.lucide',
    favoritesKey: 'lucide.onlyFavorites',
    favoritesContext: 'svghub.lucideOnlyFavorites',
    styleKey: styleDefinitions.lucide.styleKey,
    collections: false,
    reuse: true,
    directory: context => context.extensionUri.fsPath,
    identity: () => 'lucide',
    create: context => new LucideSource(context),
    resourceRoots: context => [context.extensionUri],
    pageSize: () => 50,
  },
  {
    viewId: 'svghub.tabler',
    favoritesKey: 'tabler.onlyFavorites',
    favoritesContext: 'svghub.tablerOnlyFavorites',
    styleKey: styleDefinitions.tabler.styleKey,
    collections: false,
    reuse: true,
    directory: context => context.extensionUri.fsPath,
    identity: () => 'tabler',
    create: context => new TablerSource(context),
    resourceRoots: context => [context.extensionUri],
    pageSize: () => 50,
  },
  {
    viewId: 'svghub.phosphor',
    favoritesKey: 'phosphor.onlyFavorites',
    favoritesContext: 'svghub.phosphorOnlyFavorites',
    styleKey: styleDefinitions.phosphor.styleKey,
    collections: false,
    reuse: true,
    directory: context => context.extensionUri.fsPath,
    identity: () => 'phosphor',
    create: context => new PhosphorSource(context),
    resourceRoots: context => [context.extensionUri],
    pageSize: () => 50,
  },
]
