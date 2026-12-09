// This remote's message namespace for the SDK's i18n (`useT(APP_ID)`). English is the only catalog;
// t() falls back to it, then to the key, for any other locale the shell negotiates.
import { registerNamespace } from '@bcbp-solutions-fzc-llc/frontend-sdk/i18n'
import { APP_ID } from '../../shared/constants/app'
import en from './locales/en.json'

/** The catalog for a negotiated locale: English only; any other locale falls back to it through t(). */
export async function loadCatalog(locale: string) {
  return locale.split('-')[0] === 'en' ? en : {}
}

/** Registers the catalog with the SDK runtime (once per runtime; tests start a fresh one each). */
export function registerMessages(): void {
  registerNamespace(APP_ID, loadCatalog)
}

registerMessages()
