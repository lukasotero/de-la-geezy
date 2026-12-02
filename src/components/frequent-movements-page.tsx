import { useId, useState, type FormEvent } from 'react'
import { CalendarClock, Pencil, Pause, Play, Plus } from 'lucide-react'
import { toast } from 'sonner'
import { financeService } from '@/data'
import { categorySelectOptions } from '@/domain/category-tree'
import { todayLocal } from '@/domain/date'
import { formatMoney, toMinorUnits } from '@/domain/money'
import type { Account, Category, RecurringRule } from '@/models'
import { recurringRuleSchema } from '@/models/schemas'
import type { SearchableOption } from './category-select'
import { DatePickerField, FormSelect } from './form-controls'
import { PendingMovement, useRecurringMovements } from './pending-recurring-movements'
import { recurrenceOptions } from './recurring-fields'
import { Button } from './ui/button'
import { Card } from './ui/card'
import { Input } from './ui/input'
import { Label } from './ui/label'

type Props = { accounts: Account[]; categories: Category[]; onRefresh: () => Promise<void> }
type RuleInput = Omit<RecurringRule, 'id' | 'createdAt' | 'updatedAt'>
const kindLabels = { expense: 'Gasto', income: 'Ingreso' }
const filterOptions = [
  { value: 'all', label: 'Todos' },
  { value: 'expense', label: 'Gastos' },
  { value: 'income', label: 'Ingresos' },
]
const frequencies = [...recurrenceOptions, { value: 'custom', label: 'Personalizada' }]
const dateLabel = (date: string) => date.slice(0, 10).split('-').reverse().join('/')
const fieldValue = (data: FormData, key: string) => String(data.get(key) ?? '').trim()

function readRuleInput(data: FormData, kind: RecurringRule['kind'], activeAccounts: Account[], rule?: RecurringRule): RuleInput | undefined {
  const suggestedAccountId = fieldValue(data, 'account') || undefined
  const categoryId = fieldValue(data, 'category')
  const currency = activeAccounts.find(account => account.id === suggestedAccountId)?.currency ?? rule?.currency
  const frequency = recurringRuleSchema.shape.frequency.safeParse(fieldValue(data, 'frequency'))
  if (!currency || !frequency.success) return

  return {
    kind, currency, suggestedAccountId, frequency: frequency.data,
    description: fieldValue(data, 'description'),
    amountMinor: toMinorUnits(fieldValue(data, 'amount')),
    categoryId: categoryId === 'uncategorized' ? undefined : categoryId || undefined,
    nextDate: fieldValue(data, 'nextDate'), endDate: fieldValue(data, 'endDate') || undefined,
    interval: rule?.frequency === frequency.data ? rule.interval : undefined, active: rule?.active ?? true, autoGenerate: false,
  }
}

function ruleEditorOptions(accounts: Account[], activeAccounts: Account[], categories: Category[], kind: RecurringRule['kind'], rule?: RecurringRule) {
  const accountOptions = activeAccounts.map(account => ({ value: account.id, label: `${account.name} (${account.currency})` }))
  const savedAccount = accounts.find(account => account.id === rule?.suggestedAccountId)
  if (rule?.suggestedAccountId && !accountOptions.some(option => option.value === rule.suggestedAccountId)) {
    accountOptions.push({ value: rule.suggestedAccountId, label: savedAccount ? `${savedAccount.name} (inactiva)` : 'Cuenta no disponible' })
  }
  const categoryOptions = categorySelectOptions(categories.filter(category => !category.archived && category.kind === kind))
  const savedCategory = categories.find(category => category.id === rule?.categoryId)
  const activeCategoryOptions: SearchableOption[] = categoryOptions
  if (rule?.categoryId && !categoryOptions.some(option => option.value === rule.categoryId)) {
    activeCategoryOptions.push({ value: rule.categoryId, label: savedCategory ? `${savedCategory.name} (archivada)` : 'Categoría no disponible' })
  }
  return { accountOptions, activeCategoryOptions }
}

function RuleEditor({ rule, accounts, categories, busy, onSave, onCancel }: {
  rule?: RecurringRule
  accounts: Account[]
  categories: Category[]
  busy: boolean
  onSave: (input: RuleInput) => void
  onCancel: () => void
}) {
  const id = useId()
  const [kind, setKind] = useState(rule?.kind ?? 'expense')
  const activeAccounts = accounts.filter(account => account.active)
  const { accountOptions, activeCategoryOptions } = ruleEditorOptions(accounts, activeAccounts, categories, kind, rule)
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    let input: RuleInput | undefined
    try {
      input = readRuleInput(new FormData(event.currentTarget), kind, activeAccounts, rule)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Ingresá un importe válido.')
      return
    }
    if (input) onSave(input)
  }
  return <form className="grid gap-3 tablet:grid-cols-2" onSubmit={submit} aria-label={rule ? 'Editar configuración' : 'Programar movimiento'}>
    {!rule && <div className="grid gap-1.5">
      <Label htmlFor={`${id}-kind`}>Tipo</Label>
      <select id={`${id}-kind`} className="min-h-11 rounded-md border border-line bg-raised px-3 text-sm" value={kind} onChange={event => setKind(event.target.value === 'income' ? 'income' : 'expense')}>
        <option value="expense">Gasto</option>
        <option value="income">Ingreso</option>
      </select>
    </div>}
    <div className="grid gap-1.5"><Label htmlFor={`${id}-description`}>Concepto</Label><Input id={`${id}-description`} name="description" required defaultValue={rule?.description} /></div>
    <div className="grid gap-1.5"><Label htmlFor={`${id}-amount`}>Importe</Label><Input id={`${id}-amount`} name="amount" type="number" min="0.01" step="0.01" required defaultValue={rule ? rule.amountMinor / 100 : undefined} /></div>
    <FormSelect label="Cuenta y moneda" name="account" defaultValue={rule?.suggestedAccountId ?? (!rule ? activeAccounts[0]?.id : undefined)} required={!rule} options={accountOptions} />
    <FormSelect key={kind} label="Categoría" name="category" searchable defaultValue={rule?.categoryId ?? 'uncategorized'} options={[{ value: 'uncategorized', label: 'Sin categoría' }, ...activeCategoryOptions]} />
    <FormSelect label="Frecuencia" name="frequency" defaultValue={rule?.frequency ?? 'monthly'} required options={rule?.frequency === 'custom' ? frequencies : recurrenceOptions} />
    <DatePickerField label="Próxima fecha" name="nextDate" defaultValue={rule?.nextDate ?? todayLocal()} required />
    <DatePickerField label="Fecha de finalización (opcional)" name="endDate" defaultValue={rule?.endDate} />
    <div className="flex flex-wrap gap-2 tablet:col-span-2">
      <Button type="submit" disabled={busy || (!rule && !activeAccounts.length)}>Guardar programación</Button>
      <Button type="button" variant="outline" onClick={onCancel} disabled={busy}>Cancelar</Button>
    </div>
  </form>
}

export function FrequentMovementsPage({ accounts, categories, onRefresh }: Props) {
  const [filter, setFilter] = useState('all')
  const [editing, setEditing] = useState<string | null>(null)
  const { rules, pending, data, loadError, busy, run, today } = useRecurringMovements(onRefresh)

  const visibleRules = rules.filter(rule => filter === 'all' || rule.kind === filter)
  const visiblePending = pending.filter(({ details }) => filter === 'all' || details.kind === filter)
  const save = (input: RuleInput, id?: string) => {
    void run(() => financeService.saveRecurringRule(input, id), 'Programación guardada.').then(saved => {
      if (saved) setEditing(null)
    })
  }

  return <div className="grid gap-6">
    <header className="flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="text-[clamp(30px,7vw,52px)] leading-[1.02] tracking-[-0.055em]">Movimientos frecuentes</h1>
        <p className="mt-2 text-sm text-muted">Administrá tus gastos e ingresos programados y confirmá los vencimientos.</p>
      </div>
      <Button type="button" variant="outline" disabled={busy} onClick={() => setEditing('new')}><Plus aria-hidden="true" />Programar movimiento</Button>
    </header>
    {editing === 'new' && <Card className="gap-3 p-4">
      <h2 className="text-base font-semibold">Programar movimiento</h2>
      <RuleEditor accounts={accounts} categories={categories} busy={busy} onSave={input => save(input)} onCancel={() => setEditing(null)} />
    </Card>}
    <div className="flex flex-wrap gap-2" role="group" aria-label="Filtrar movimientos frecuentes">
      {filterOptions.map(option => <Button key={option.value} type="button" size="sm" className="min-h-11 min-w-11" variant={filter === option.value ? 'secondary' : 'outline'} aria-pressed={filter === option.value} onClick={() => setFilter(option.value)}>{option.label}</Button>)}
    </div>
    {loadError ? <p role="alert">{loadError}</p> : !data ? <p role="status" className="text-sm text-muted">Cargando movimientos frecuentes…</p> : <div className="grid items-start gap-6 desktop:grid-cols-2">
      <section className="grid gap-3" aria-labelledby="frequent-pending">
        <h2 id="frequent-pending" className="flex items-center gap-2 text-lg font-semibold"><CalendarClock size={19} aria-hidden="true" />Pendientes</h2>
        {!visiblePending.length && <p className="rounded-xl border border-line p-4 text-sm text-muted">No hay movimientos pendientes.</p>}
        {visiblePending.map(({ occurrence, details }) => <PendingMovement key={occurrence.id} occurrence={occurrence} details={details} accounts={accounts} busy={busy} run={run} today={today} />)}
      </section>
      <section className="grid gap-3" aria-labelledby="frequent-rules">
        <h2 id="frequent-rules" className="text-lg font-semibold">Configuraciones</h2>
        {!visibleRules.length && <p className="rounded-xl border border-line p-4 text-sm text-muted">No hay movimientos frecuentes para este filtro.</p>}
        {visibleRules.map(rule => {
          const ended = Boolean(rule.endDate && rule.nextDate > rule.endDate)
          const account = accounts.find(item => item.id === rule.suggestedAccountId)
          const category = categories.find(item => item.id === rule.categoryId)
          const frequency = frequencies.find(option => option.value === rule.frequency)?.label
          return <Card key={rule.id} className="gap-3 p-4">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div><h3 className="font-semibold">{rule.description}</h3><p className="text-sm text-muted">{kindLabels[rule.kind]} · {ended ? 'Finalizado' : rule.active ? 'Activo' : 'Pausado'}</p></div>
              <strong className="text-sm tabular-nums">{formatMoney(rule.amountMinor, rule.currency, 'es-AR', 2)}</strong>
            </div>
            {editing === rule.id ? <RuleEditor rule={rule} accounts={accounts} categories={categories} busy={busy} onSave={input => save(input, rule.id)} onCancel={() => setEditing(null)} /> : <>
              <dl className="grid grid-cols-2 gap-2 text-sm">
                <div><dt className="text-muted">Cuenta</dt><dd>{account?.name ?? 'Sin cuenta'}{account && !account.active ? ' (inactiva)' : ''}</dd></div>
                <div><dt className="text-muted">Categoría</dt><dd>{category?.name ?? 'Sin categoría'}</dd></div>
                <div><dt className="text-muted">Frecuencia</dt><dd>{frequency}{(rule.interval ?? 1) > 1 ? ` (intervalo de ${rule.interval})` : ''}</dd></div>
                <div><dt className="text-muted">Próxima fecha</dt><dd>{ended ? 'Sin próxima fecha' : dateLabel(rule.nextDate)}</dd></div>
                {rule.endDate && <div><dt className="text-muted">Finalización</dt><dd>{dateLabel(rule.endDate)}</dd></div>}
              </dl>
              <div className="flex flex-wrap gap-2">
                <Button type="button" size="sm" className="min-h-11 min-w-11" variant="outline" disabled={busy} onClick={() => setEditing(rule.id)}><Pencil aria-hidden="true" />Editar</Button>
                {!ended && <Button type="button" size="sm" className="min-h-11 min-w-11" variant="ghost" disabled={busy} onClick={() => void run(() => financeService.setRecurringRuleActive(rule.id, !rule.active), rule.active ? 'Programación pausada.' : 'Programación reactivada.')}>
                  {rule.active ? <Pause aria-hidden="true" /> : <Play aria-hidden="true" />}
                  {rule.active ? 'Pausar' : 'Reactivar'}
                </Button>}
              </div>
            </>}
          </Card>
        })}
      </section>
    </div>}
  </div>
}
