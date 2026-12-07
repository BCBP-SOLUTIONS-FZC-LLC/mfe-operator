import { describe, expect, it, rs } from '@rstest/core'
import { MAX_EMPTY_PAGE_REQUESTS, listMembersPage } from '../../src/application/queries/listMembers'
import type { TenantAdminPort } from '../../src/domain/repositories/ports'

const signal = new AbortController().signal
const port = (pages: { items: { userId: string; roles: string[] }[]; nextCursor?: string }[] | ((cursor?: string) => unknown)) => {
  let i = 0
  return { listMembers: rs.fn(async (_t: string, cursor?: string) => (typeof pages === 'function' ? pages(cursor) : pages[Math.min(i++, pages.length - 1)])) } as unknown as TenantAdminPort & { listMembers: ReturnType<typeof rs.fn> }
}
const m = { userId: 'u1', roles: [] as string[] }

describe('listMembersPage', () => {
  it('returns a page that has members as is, with its cursor', async () => {
    const admin = port([{ items: [m], nextCursor: 'c' }])
    expect(await listMembersPage(admin, 't', undefined, signal)).toEqual({ items: [m], nextCursor: 'c' })
    expect(admin.listMembers).toHaveBeenCalledTimes(1)
  })

  it('follows the cursor through empty pages until one has members', async () => {
    const admin = port([{ items: [], nextCursor: 'a' }, { items: [], nextCursor: 'b' }, { items: [m] }])
    expect(await listMembersPage(admin, 't', undefined, signal)).toEqual({ items: [m] })
    expect(admin.listMembers.mock.calls.map((c: unknown[]) => c[1])).toEqual([undefined, 'a', 'b'])
  })

  it('stops when there is no cursor left: that is the only time there are no members', async () => {
    expect(await listMembersPage(port([{ items: [] }]), 't', 'x', signal)).toEqual({ items: [] })
  })

  it('stops after 20 requests and hands back the cursor so the screen can offer Load more', async () => {
    const admin = port((cursor) => ({ items: [], nextCursor: `${Number(cursor ?? 0) + 1}` }))
    const page = await listMembersPage(admin, 't', undefined, signal)
    expect(admin.listMembers).toHaveBeenCalledTimes(MAX_EMPTY_PAGE_REQUESTS)
    expect(page).toEqual({ items: [], nextCursor: '20' })
  })
})
