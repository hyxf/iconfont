export type { RawDbCollection, RawDbIcon, SvgGroup, TabType } from '@svghub/shared/contracts'
import type { RawDbIcon } from '@svghub/shared/contracts'

export interface SvgItem extends Omit<RawDbIcon, 'id'> {
  id: string
  groupId: string
  groupName?: string
  favorited: boolean
}
