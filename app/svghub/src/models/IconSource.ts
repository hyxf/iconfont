/** The display and file operations required by the shared icon UI. */
export interface IconItem {
  id: string
  name: string
  favorited: boolean
  sourceLabel: string
  sourceName?: string
  styleLabel?: string
  groupId?: string
  previewUrl?: string
  readPreview: () => Promise<string>
  readOriginal: () => Promise<string>
}
