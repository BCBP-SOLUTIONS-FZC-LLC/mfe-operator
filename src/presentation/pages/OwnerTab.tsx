// O4: promote an active member to owner of an ownerless workspace (LLD §8.4). No names exist, so a member is
// a user ID and roles. The operator types the tenant's slug to confirm. O-7 is idempotent, so "Try again"
// after a result we could not confirm is safe.
import { useHasPermission, useRouteTemplate, useT } from '@bcbp-solutions-fzc-llc/frontend-sdk/react'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import type { Member } from '../../domain/entities/tenant'
import { planOwnerReassign } from '../../domain/rules/operator-rules'
import { APP_ID } from '../../shared/constants/app'
import { draftKey, readDraft } from '../../shared/draft'
import ConfirmDialog from '../components/ConfirmDialog'
import DataTable, { type Column } from '../components/DataTable'
import ProblemPanel from '../components/ProblemPanel'
import ShortId from '../components/ShortId'
import { codeLabel } from '../components/codeLabel'
import { useServices } from '../features/services'
import { useGuardedMutation } from '../features/useGuardedMutation'
import { useInvalidateAfterReassign, useMembers } from '../features/useMembers'
import type { TenantContext } from './TenantPage'
import { btnOutline, card, input } from '../theme/styles'

type Choice = { userId: string }

export default function OwnerTab(props: TenantContext) {
  useRouteTemplate('/operator/tenants/:tenantId/owner')
  // A choice kept across a step-up redirect, read once here; the guarded mutation removes it once mounted.
  const [restored] = useState(() => readDraft<Choice>(draftKey('owner', props.tenantId)))
  return <OwnerView {...props} restored={restored?.values} />
}

function OwnerView({ tenantId, tenant, restored }: TenantContext & { restored: Choice | undefined }) {
  const t = useT(APP_ID)
  const { admin, problems } = useServices()
  const canManage = useHasPermission('manage', 'platform')
  const members = useMembers(tenantId)
  const invalidate = useInvalidateAfterReassign(tenantId)
  const [filter, setFilter] = useState('')
  const [selected, setSelected] = useState<string | undefined>(restored?.userId)
  const [confirming, setConfirming] = useState(restored !== undefined)
  const [typed, setTyped] = useState('')
  const [notice, setNotice] = useState<'sent' | 'unknown' | undefined>()

  const loaded: readonly Member[] = members.data?.pages.flatMap((p) => p.items) ?? []
  const hasMore = members.hasNextPage
  const plan = planOwnerReassign({ tenant, members: loaded, userId: selected })
  const ownerless = !!tenant?.ownerlessSince
  const writable = canManage && !!tenant && ownerless

  const guard = useGuardedMutation<Choice, void>({
    action: 'reassign_owner',
    draftKey: draftKey('owner', tenantId),
    currentDraft: () => (selected ? { userId: selected } : undefined),
    run: (choice) => {
      const p = planOwnerReassign({ tenant, members: loaded, userId: choice.userId })
      return p.ok ? admin.reassignOwner(p.request.tenantId, p.request.userId) : Promise.reject(new Error(p.failure))
    },
    onSuccess: () => {
      setConfirming(false)
      setTyped('')
      setNotice('sent')
      invalidate()
    },
    onUnknown: () => {
      setConfirming(false)
      setNotice('unknown')
      invalidate()
    },
  })

  const choose = (userId: string) => {
    guard.reset()
    setNotice(undefined)
    setTyped('')
    setSelected(userId)
    if (guard.stepUpNeeded) void guard.submit({ userId })
    else setConfirming(true)
  }
  const cancel = () => {
    setConfirming(false)
    setTyped('')
    guard.reset()
  }

  const needle = filter.trim().toLowerCase()
  const shown = needle ? loaded.filter((m) => m.userId.toLowerCase().includes(needle)) : loaded
  const columns: Column<Member>[] = [
    { key: 'id', header: t('owner.col.user'), render: (m) => <ShortId id={m.userId} /> },
    { key: 'roles', header: t('owner.col.roles'), render: (m) => m.roles.map((r) => codeLabel(t, 'role', r)).join(', ') },
    {
      key: 'action',
      header: t('owner.col.action'),
      render: (m) => (
        <button type="button" className={btnOutline} disabled={!writable || guard.offline} onClick={() => choose(m.userId)}>
          {t('owner.choose', { id: m.userId.slice(0, 8) })}
        </button>
      ),
    },
  ]

  if (members.isError) {
    return (
      <>
        <ProblemPanel error={members.error} onRetry={() => void members.refetch()} />
        {problems.messageKey(members.error) === 'errors.tenantNotFound' && (
          <Link className="link mt-2 inline-block" to="/operator/tenants">
            {t('tenant.backToDirectory')}
          </Link>
        )}
      </>
    )
  }

  return (
    <div className={`${card} p-4`}>
      {tenant && !ownerless && (
        <div role="status" className="alert alert-info mb-3">
          {t('owner.hasOwner')}
        </div>
      )}
      {!canManage && <p role="status">{t('owner.readOnly')}</p>}
      {guard.offline && <p role="status">{t('common.offline')}</p>}

      <label className="flex max-w-md flex-col">
        {t('owner.filter')}
        <input className={input} value={filter} onChange={(e) => setFilter(e.target.value)} />
      </label>
      <p className="mt-1 text-sm">{t('owner.filterNote')}</p>

      <div className="mt-4" aria-busy={members.isPending}>
        {members.isPending && <p role="status">{t('common.loading')}</p>}
        {members.data && (
          <DataTable
            caption={t('owner.caption')}
            columns={columns}
            rows={shown}
            rowKey={(m) => m.userId}
            empty={t(loaded.length === 0 && !hasMore ? 'owner.noMembers' : needle ? 'owner.noMatch' : 'owner.noneYet')}
          />
        )}
        {hasMore && (
          <button type="button" className={`${btnOutline} mt-3`} disabled={members.isFetchingNextPage} onClick={() => void members.fetchNextPage()}>
            {t('common.loadMore')}
          </button>
        )}
      </div>

      <div aria-live="polite" className="mt-3">
        {notice === 'sent' && <p role="status">{t('owner.sent')}</p>}
        {notice === 'unknown' && (
          <div role="alert" className="alert alert-warning">
            <span>{t('outcome.unknown')}</span>
            <span>{t('owner.retrySafe')}</span>
            {selected && (
              <button type="button" className={btnOutline} disabled={!writable || guard.offline} onClick={() => choose(selected)}>
                {t('common.retry')}
              </button>
            )}
          </div>
        )}
        {guard.state.status === 'stepup' && <p role="status">{t('stepUp.redirecting')}</p>}
      </div>

      <ConfirmDialog
        open={confirming}
        title={t('owner.confirm.title')}
        confirmLabel={t('owner.confirm.action')}
        confirmDisabled={!plan.ok || !tenant || typed !== tenant.slug}
        busy={guard.state.status === 'pending'}
        onCancel={cancel}
        onConfirm={() => selected && void guard.submit({ userId: selected })}
      >
        <p>{t('owner.confirm.tenant', { name: tenant?.name ?? '', slug: tenant?.slug ?? '' })}</p>
        <p className="mt-2">
          {t('owner.confirm.user')}: <code className="break-all">{selected}</code>
        </p>
        <p className="mt-2">{t('flags.confirm.audit')}</p>
        <label className="mt-3 flex flex-col">
          {t('owner.confirm.type', { slug: tenant?.slug ?? '' })}
          <input className={input} value={typed} autoComplete="off" onChange={(e) => setTyped(e.target.value)} />
        </label>
        {!plan.ok && plan.failure === 'already-owner' && <p role="alert">{t('owner.alreadyOwner')}</p>}
        {guard.state.status === 'failed' && <ProblemPanel error={guard.state.error} />}
      </ConfirmDialog>
    </div>
  )
}
