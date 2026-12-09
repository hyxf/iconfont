import * as vscode from 'vscode'
import { BundledSvgSource } from './bundled-svg-source.js'
import styleDefinitions from '../../core/style-definitions.json' with { type: 'json' }

export class PhosphorSource extends BundledSvgSource {
  constructor(context: vscode.ExtensionContext) {
    super(context, 'phosphor', 'Phosphor Icons', styleDefinitions.phosphor.styles)
  }
}
