// A form's values kept in session storage just before a step-up redirect, and restored after it (LLD §9.2, §10).
// The SDK namespaces the key by realm and clears it on sign-out or user change. Nothing else is stored.
import { storage } from '@bcbp-solutions-fzc-llc/frontend-sdk/storage'
import { APP_ID } from '../shared/constants/app'

export interface Draft<V> {
  readonly values: V
  readonly baseVersion?: number
}

const area = () => storage(APP_ID, { area: 'session' })
export const draftKey = (screen: string, id: string): string => `draft:${screen}:${id}`

export const saveDraft = <V,>(key: string, draft: Draft<V>): void => area().set(key, draft)
export const readDraft = <V,>(key: string): Draft<V> | undefined => area().get<Draft<V>>(key)
export const removeDraft = (key: string): void => area().remove(key)
