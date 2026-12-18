// O1: the global department catalogue (LLD §8.5). List with retired included, create, rename, retire, restore.
// System departments are protected. There is no delete: the service always answers 405, so retire instead.
// One guarded mutation carries every command, so a step-up redirect can bring the right dialog back.
import { useHasPermission, useRouteTemplate, useT } from '@bcbp-solutions-fzc-llc/frontend-sdk/react'
import { useState } from 'react'
import type { Department } from '../../domain/entities/department'
import type { OperatorAction } from '../../domain/events/operator-events'
import { planDepartmentCreate, planDepartmentRename, planDepartmentRestore, planDepartmentRetire } from '../../domain/rules/operator-rules'
import { APP_ID } from '../../shared/constants/app'
import { draftKey, readDraft } from '../../shared/draft'
import ConfirmDialog from '../components/ConfirmDialog'
import ConflictDialog from '../components/ConflictDialog'
import DataTable, { type Column } from '../components/DataTable'
import ProblemPanel from '../components/ProblemPanel'
import { useDepartmentCache, useDepartments } from '../features/useDepartments'
import { useServices } from '../features/services'
import { useGuardedMutation } from '../features/useGuardedMutation'
import { btnOutline, btnPrimary, input, pageSubtitle, pageTitle } from '../theme/styles'

export type DeptCommand =
  | { readonly kind: 'create'; readonly code: string; readonly name: string }
  | { readonly kind: 'rename'; readonly id: string; readonly name: string }
  | { readonly kind: 'retire'; readonly id: string }
  | { readonly kind: 'restore'; readonly id: string }

const ACTION: Record<DeptCommand['kind'], OperatorAction> = { create: 'create_department', rename: 'rename_department', retire: 'retire_department', restore: 'restore_department' }
/** Refusals that mean the row on screen is out of date: reload it. */
const RELOAD_ON = new Set(['errors.fieldImmutable', 'errors.systemNameImmutable', 'errors.systemDepartment'])
const KEY = draftKey('departments', 'edit')

export default function DepartmentsPage() {
  useRouteTemplate('/operator/departments')
  // A command kept across a step-up redirect, read once here; the guarded mutation removes it once mounted.
  const [restored] = useState(() => readDraft<DeptCommand>(KEY))
  return <DepartmentsView restored={restored?.values} />
}

function DepartmentsView({ restored }: { restored: DeptCommand | undefined }) {
  const t = useT(APP_ID)
  const { catalog, problems } = useServices()
  const canManage = useHasPermission('manage', 'platform')
  const [activeOnly, setActiveOnly] = useState(false)
  const list = useDepartments(activeOnly)
  const cache = useDepartmentCache()
  const [dialog, setDialog] = useState<DeptCommand | undefined>(restored)
  const [conflict, setConflict] = useState<{ cmd: DeptCommand; current: readonly Department[] } | undefined>()
  const [notice, setNotice] = useState<'saved' | 'unknown' | undefined>()
  const [rereadError, setRereadError] = useState<unknown>()
  const departments = list.data ?? []
  const find = (id: string) => departments.find((d) => d.id === id)
  const target = dialog && dialog.kind !== 'create' ? find(dialog.id) : undefined

  const reread = async () => {
    setRereadError(undefined)
    try {
      return await cache.reread()
    } catch (error) {
      setRereadError(error)
      return undefined
    }
  }

  const guard = useGuardedMutation<DeptCommand, Department>({
    action: (cmd) => ACTION[cmd.kind],
    draftKey: KEY,
    ...(target ? { baseVersion: target.recordVersion } : {}),
    currentDraft: () => dialog,
    run: (cmd) => {
      if (cmd.kind === 'create') {
        const plan = planDepartmentCreate(cmd)
        return plan.ok ? catalog.createDepartment(plan.request) : Promise.reject(new Error(plan.failure))
      }
      const dept = find(cmd.id)
      if (!dept) return Promise.reject(new Error('department-not-loaded'))
      const plan = cmd.kind === 'rename' ? planDepartmentRename(dept, cmd.name) : cmd.kind === 'retire' ? planDepartmentRetire(dept) : planDepartmentRestore(dept)
      if (!plan.ok) return Promise.reject(new Error(plan.failure))
      const { record_version: version, ...patch } = plan.request as { record_version: number; name?: string; is_active?: boolean }
      return catalog.updateDepartment(dept.id, { ...(patch.name !== undefined ? { name: patch.name } : {}), ...(patch.is_active !== undefined ? { isActive: patch.is_active } : {}) }, version)
    },
    onSuccess: (dept) => {
      cache.apply(dept)
      setDialog(undefined)
      setNotice('saved')
    },
    onConflict: () => {
      const cmd = dialog
      void reread().then((current) => cmd && current && setConflict({ cmd, current }))
    },
    onUnknown: () => {
      setDialog(undefined)
      setNotice('unknown')
      void reread()
    },
    onFailed: (error) => {
      const key = problems.messageKey(error)
      if (key && RELOAD_ON.has(key)) void reread()
    },
  })

  const open = (cmd: DeptCommand) => {
    guard.reset()
    setNotice(undefined)
    setDialog(cmd)
  }
  const close = () => {
    setDialog(undefined)
    guard.reset()
  }

  const plan = (() => {
    if (!dialog) return undefined
    if (dialog.kind === 'create') return planDepartmentCreate(dialog)
    if (!target) return { ok: false as const, failure: 'department-not-loaded' }
    return dialog.kind === 'rename' ? planDepartmentRename(target, dialog.name) : dialog.kind === 'retire' ? planDepartmentRetire(target) : planDepartmentRestore(target)
  })()
  const submitting = guard.state.status === 'pending'
  const failed = guard.state.status === 'failed' ? guard.state.error : undefined
  const duplicate = failed !== undefined && problems.messageKey(failed) === 'errors.duplicateCode'

  const stateText = (d: Department) => t(d.isActive ? 'departments.state.active' : 'departments.state.retired')
  const columns: Column<Department>[] = [
    { key: 'name', header: t('departments.col.name'), render: (d) => d.name },
    { key: 'code', header: t('departments.col.code'), render: (d) => <code>{d.code}</code> },
    { key: 'system', header: t('departments.col.system'), render: (d) => t(d.isSystem ? 'departments.system.yes' : 'departments.system.no') },
    { key: 'state', header: t('departments.col.state'), render: stateText },
    {
      key: 'actions',
      header: t('departments.col.actions'),
      render: (d) =>
        d.isSystem || !canManage ? null : (
          <span className="flex gap-2">
            <button type="button" className={btnOutline} onClick={() => open({ kind: 'rename', id: d.id, name: d.name })}>
              {t('departments.rename', { name: d.name })}
            </button>
            {d.isActive ? (
              <button type="button" className={btnOutline} onClick={() => open({ kind: 'retire', id: d.id })}>
                {t('departments.retire', { name: d.name })}
              </button>
            ) : (
              <button type="button" className={btnOutline} onClick={() => open({ kind: 'restore', id: d.id })}>
                {t('departments.restore', { name: d.name })}
              </button>
            )}
          </span>
        ),
    },
  ]

  const conflictRows = (() => {
    if (!conflict || conflict.cmd.kind === 'create') return []
    const cmd = conflict.cmd
    const current = conflict.current.find((d) => d.id === cmd.id)
    if (!current) return []
    if (cmd.kind === 'rename') return [{ key: 'name', label: t('departments.col.name'), yours: cmd.name, current: current.name }]
    return [{ key: 'state', label: t('departments.col.state'), yours: t(cmd.kind === 'retire' ? 'departments.state.retired' : 'departments.state.active'), current: stateText(current) }]
  })()

  return (
    <section>
      <div className="mb-6">
        <h1 className={pageTitle}>{t('page.departments.title')}</h1>
        <p className={pageSubtitle}>{t('departments.note')}</p>
      </div>
      {!canManage && <p role="status">{t('departments.readOnly')}</p>}
      {guard.offline && <p role="status">{t('common.offline')}</p>}
      <div className="flex flex-wrap items-center gap-4">
        <label className="flex items-center gap-2">
          <input type="checkbox" className="checkbox" checked={activeOnly} onChange={(e) => setActiveOnly(e.target.checked)} />
          {t('departments.activeOnly')}
        </label>
        {canManage && (
          <button type="button" className={btnPrimary} disabled={guard.offline} onClick={() => open({ kind: 'create', code: '', name: '' })}>
            {t('departments.create')}
          </button>
        )}
      </div>

      <div className="mt-4" aria-busy={list.isPending}>
        {list.isPending && <p role="status">{t('common.loading')}</p>}
        {list.isError && <ProblemPanel error={list.error} onRetry={() => void list.refetch()} />}
        {list.data && <DataTable caption={t('page.departments.title')} columns={columns} rows={departments} rowKey={(d) => d.id} empty={t('departments.empty')} />}
        {rereadError !== undefined && <ProblemPanel error={rereadError} onRetry={() => void reread()} />}
      </div>

      <div aria-live="polite" className="mt-3">
        {notice === 'saved' && <p role="status">{t('departments.saved')}</p>}
        {notice === 'unknown' && <p role="alert">{t('outcome.unknown')} {t('departments.checkList')}</p>}
        {guard.state.status === 'stepup' && <p role="status">{t('stepUp.redirecting')}</p>}
      </div>

      <ConfirmDialog
        open={dialog?.kind === 'create'}
        title={t('departments.create')}
        confirmLabel={t('departments.create')}
        confirmDisabled={!plan?.ok}
        busy={submitting}
        onCancel={close}
        onConfirm={() => dialog && void guard.submit(dialog)}
      >
        {dialog?.kind === 'create' && (
          <form className="flex flex-col gap-3" onSubmit={(e) => e.preventDefault()}>
            <div className="flex flex-col">
              <label className="flex flex-col">
                {t('departments.col.code')}
                <input className={input} value={dialog.code} aria-invalid={duplicate} aria-describedby={duplicate ? 'dept-code-error' : undefined} onChange={(e) => setDialog({ ...dialog, code: e.target.value })} />
              </label>
              {duplicate && (
                <span id="dept-code-error" role="alert" className="text-status-error">
                  {t('errors.duplicateCode')}
                </span>
              )}
            </div>
            <label className="flex flex-col">
              {t('departments.col.name')}
              <input className={input} value={dialog.name} onChange={(e) => setDialog({ ...dialog, name: e.target.value })} />
            </label>
            {failed !== undefined && !duplicate && <ProblemPanel error={failed} />}
          </form>
        )}
      </ConfirmDialog>

      <ConfirmDialog
        open={dialog?.kind === 'rename'}
        title={t('departments.renameTitle')}
        confirmLabel={t('departments.renameConfirm')}
        confirmDisabled={!plan?.ok}
        busy={submitting}
        onCancel={close}
        onConfirm={() => dialog && void guard.submit(dialog)}
      >
        {dialog?.kind === 'rename' && (
          <form className="flex flex-col gap-3" onSubmit={(e) => e.preventDefault()}>
            <label className="flex flex-col">
              {t('departments.col.name')}
              <input className={input} value={dialog.name} onChange={(e) => setDialog({ ...dialog, name: e.target.value })} />
            </label>
            {failed !== undefined && <ProblemPanel error={failed} />}
          </form>
        )}
      </ConfirmDialog>

      <ConfirmDialog
        open={dialog?.kind === 'retire' || dialog?.kind === 'restore'}
        title={t(dialog?.kind === 'restore' ? 'departments.restoreTitle' : 'departments.retireTitle', { name: target?.name ?? '' })}
        confirmLabel={t(dialog?.kind === 'restore' ? 'departments.restoreConfirm' : 'departments.retireConfirm')}
        confirmDisabled={!plan?.ok}
        busy={submitting}
        onCancel={close}
        onConfirm={() => dialog && void guard.submit(dialog)}
      >
        <p>{t(dialog?.kind === 'restore' ? 'departments.restoreText' : 'departments.retireText')}</p>
        {failed !== undefined && <ProblemPanel error={failed} />}
      </ConfirmDialog>

      <ConflictDialog
        open={conflict !== undefined}
        rows={conflictRows}
        onKeep={() => {
          setConflict(undefined)
          guard.reset()
        }}
        onDiscard={() => {
          setConflict(undefined)
          close()
        }}
      />
    </section>
  )
}
