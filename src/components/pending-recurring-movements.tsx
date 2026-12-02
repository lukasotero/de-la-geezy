import { liveQuery } from 'dexie'
import { CalendarClock } from 'lucide-react'
import { useEffect, useId, useRef, useState, type FormEvent } from 'react'
import { toast } from 'sonner'
import { db, financeService } from '@/data'
import { todayLocal } from '@/domain/date'
import { formatMoney } from '@/domain/money'
import type { Account, RecurringOccurrence, RecurringRule } from '@/models'
import { DatePickerField, FormSelect } from './form-controls'
import { Button } from './ui/button'
import { Card } from './ui/card'
import { Input } from './ui/input'
import { Label } from './ui/label'

type Action = (action: () => Promise<unknown>, message: string) => Promise<boolean>
type RecurringData = { rules: RecurringRule[]; pending: RecurringOccurrence[] }
const kindLabels = { expense: 'Gasto', income: 'Ingreso' }
const dateLabel = (date: string) => date.slice(0, 10).split('-').reverse().join('/')
const fieldValue = (data: FormData, key: string) => String(data.get(key) ?? '').trim()

export function useRecurringMovements(onRefresh: () => Promise<void>) {
  const [data, setData] = useState<RecurringData>()
  const [loadError, setLoadError] = useState('')
  const [busy, setBusy] = useState(false)
  const pendingAction = useRef(false)
  const today = todayLocal()

  useEffect(() => {
    let subscribed = true
    const reportError = () => {
      if (subscribed) setLoadError('No pudimos cargar los movimientos frecuentes.')
    }
    const subscription = liveQuery(async () => {
      const [rules, pending] = await Promise.all([
        db.recurringRules.orderBy('nextDate').toArray(),
        db.recurringOccurrences.where('status').equals('pending').sortBy('scheduledDate'),
      ])
      return { rules, pending }
    }).subscribe({
      next(snapshot) {
        setData(snapshot)
        setLoadError('')
        if (snapshot.rules.some(rule => rule.active && rule.nextDate <= today && (!rule.endDate || rule.nextDate <= rule.endDate))) {
          void financeService.reconcileRecurring(today).catch(reportError)
        }
      },
      error: reportError,
    })
    return () => {
      subscribed = false
      subscription.unsubscribe()
    }
  }, [today])

  const run: Action = async (action, message) => {
    if (pendingAction.current) return false
    pendingAction.current = true
    setBusy(true)
    try {
      await action()
      try {
        await onRefresh()
      } catch {
        toast.error('El cambio se guardó. Volvé a abrir la pantalla para actualizar los datos.')
        return true
      }
      toast.success(message)
      return true
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'No pudimos guardar el cambio.')
      return false
    } finally {
      pendingAction.current = false
      setBusy(false)
    }
  }

  const rules = data?.rules ?? []
  const rulesById = new Map(rules.map(rule => [rule.id, rule]))
  const pending = (data?.pending ?? []).flatMap(occurrence => {
    const details = occurrence.details ?? rulesById.get(occurrence.ruleId)
    return details ? [{ occurrence, details }] : []
  })
  return { rules, pending, data, loadError, busy, run, today }
}

export function PendingMovement({ occurrence, details, accounts, busy, run, today }: {
  occurrence: RecurringOccurrence
  details: NonNullable<RecurringOccurrence['details']>
  accounts: Account[]
  busy: boolean
  run: Action
  today: string
}) {
  const id = useId()
  const [editingDate, setEditingDate] = useState(false)
  const eligibleAccounts = accounts.filter(account => account.active && account.currency === details.currency)
  const suggestedAccount = eligibleAccounts.find(account => account.id === details.suggestedAccountId)
  const upcoming = occurrence.scheduledDate > today
  const confirm = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    void run(() => financeService.resolveOccurrence(occurrence.id, 'confirm', {
      amount: fieldValue(data, 'amount'), accountId: fieldValue(data, `${id}-account`),
    }), 'Movimiento confirmado.')
  }
  const reschedule = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const date = fieldValue(new FormData(event.currentTarget), `${id}-scheduled-date`)
    void run(() => financeService.rescheduleOccurrence(occurrence.id, date), 'Movimiento reprogramado.').then(saved => {
      if (saved) setEditingDate(false)
    })
  }

  return <Card className="grid gap-3 p-4">
    <div className="flex flex-wrap items-start justify-between gap-2">
      <div><h3 className="font-semibold">{details.description}</h3><p className="text-sm text-muted">{kindLabels[details.kind]} · {dateLabel(occurrence.scheduledDate)}{upcoming ? ' · Reprogramado' : ''}</p></div>
      <strong className="text-sm tabular-nums">{formatMoney(occurrence.expectedAmountMinor, details.currency, 'es-AR', 2)}</strong>
    </div>
    {editingDate ? <form className="flex flex-wrap items-end gap-2" onSubmit={reschedule}>
      <DatePickerField label="Nueva fecha" name={`${id}-scheduled-date`} defaultValue={occurrence.scheduledDate} required />
      <Button type="submit" disabled={busy}>Guardar fecha</Button>
      <Button type="button" variant="outline" disabled={busy} onClick={() => setEditingDate(false)}>Cancelar</Button>
    </form> : <>
      {!upcoming && <form aria-label={`Confirmar ${details.description}`} className="grid gap-2 tablet:grid-cols-[1fr_1fr_auto] tablet:items-end" onSubmit={confirm}>
        <div className="grid gap-1.5">
          <Label htmlFor={`${id}-amount`}>Importe real ({details.currency})</Label>
          <Input id={`${id}-amount`} name="amount" type="number" min="0.01" step="0.01" required defaultValue={occurrence.expectedAmountMinor > 0 ? occurrence.expectedAmountMinor / 100 : undefined} />
        </div>
        <FormSelect label="Cuenta" name={`${id}-account`} defaultValue={suggestedAccount?.id} required
          options={eligibleAccounts.map(account => ({ value: account.id, label: account.name }))} />
        <Button type="submit" disabled={busy || !eligibleAccounts.length}>Confirmar</Button>
        {!eligibleAccounts.length && <p className="text-sm text-muted tablet:col-span-full">Necesitás una cuenta activa en {details.currency} para confirmar.</p>}
      </form>}
      <div className="flex flex-wrap gap-2">
        <Button type="button" size="sm" className="min-h-11 min-w-11" variant="outline" disabled={busy} onClick={() => setEditingDate(true)}>Reprogramar</Button>
        <Button type="button" size="sm" className="min-h-11 min-w-11" variant="ghost" disabled={busy} onClick={() => void run(() => financeService.resolveOccurrence(occurrence.id, 'skip'), 'Movimiento omitido.')}>Omitir</Button>
      </div>
    </>}
  </Card>
}

export function DashboardPendingMovements({ accounts, onRefresh, onManage }: {
  accounts: Account[]
  onRefresh: () => Promise<void>
  onManage: () => void
}) {
  const { data, pending, loadError, busy, run, today } = useRecurringMovements(onRefresh)
  const due = pending.filter(({ occurrence }) => occurrence.scheduledDate <= today)

  return <section aria-labelledby="dashboard-recurring-pending" className="mt-4 grid gap-3">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h2 id="dashboard-recurring-pending" className="flex items-center gap-2 text-lg font-semibold">
        <CalendarClock size={19} aria-hidden="true" />Movimientos frecuentes pendientes
      </h2>
      <Button type="button" variant="outline" size="sm" className="min-h-11" onClick={onManage}>Ver configuraciones</Button>
    </div>
    {loadError ? <p role="alert" className="rounded-xl border border-line p-4 text-sm text-muted">{loadError}</p> : due.length ? <div className="grid gap-3 min-[1400px]:grid-cols-2">
      {due.map(({ occurrence, details }) => <PendingMovement key={occurrence.id} occurrence={occurrence} details={details} accounts={accounts} busy={busy} run={run} today={today} />)}
    </div> : <p role="status" className="rounded-xl border border-line p-4 text-sm text-muted">
      {data ? 'No hay movimientos frecuentes pendientes.' : 'Buscando movimientos frecuentes pendientes…'}
    </p>}
  </section>
}
