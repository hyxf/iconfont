import * as vscode from 'vscode'
import { BundledSvgSource } from './bundled-svg-source.js'
import styleDefinitions from '../../core/style-definitions.json' with { type: 'json' }

export class TablerSource extends BundledSvgSource {
  constructor(context: vscode.ExtensionContext) {
    super(context, 'tabler', 'Tabler Icons', styleDefinitions.tabler.styles)
  }
}
