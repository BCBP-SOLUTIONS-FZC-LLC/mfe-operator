import { describe, expect, it } from '@rstest/core'
import en from '../../src/infrastructure/configuration/locales/en.json'

describe('message catalogue', () => {
  it('has no empty strings', () => {
    for (const [key, value] of Object.entries(en)) expect(value, key).not.toBe('')
  })
})

import { loadCatalog } from '../../src/infrastructure/configuration/messages'

describe('loadCatalog', () => {
  it('serves English for en and en-GB', async () => {
    expect(await loadCatalog('en')).toBe(en)
    expect(await loadCatalog('en-GB')).toBe(en)
  })
  it('serves nothing for other locales, so t() falls back to English', async () => {
    expect(await loadCatalog('fr')).toEqual({})
  })
})
