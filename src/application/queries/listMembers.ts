import type { Cursor, Page } from '../../domain/entities/common'
import type { Member } from '../../domain/entities/tenant'
import type { TenantAdminPort } from '../../domain/repositories/ports'

/** The most requests one "page" may make while the service keeps answering empty pages with a cursor (LLD §8.4). */
export const MAX_EMPTY_PAGE_REQUESTS = 20

/**
 * O-10 can answer a short or empty page and still carry `next_cursor` (suspended members are skipped after the
 * page is cut). So one page for the screen keeps following the cursor while the answer is empty, up to 20
 * requests. If it stops there with a cursor left, the cursor is returned so the screen offers "Load more" and
 * never claims there are no active members.
 */
export async function listMembersPage(admin: TenantAdminPort, tenantId: string, cursor: Cursor | undefined, signal: AbortSignal): Promise<Page<Member>> {
  let next = cursor
  for (let requests = 1; ; requests += 1) {
    const page = await admin.listMembers(tenantId, next, signal)
    if (page.items.length > 0 || !page.nextCursor || requests >= MAX_EMPTY_PAGE_REQUESTS) return page
    next = page.nextCursor
  }
}
