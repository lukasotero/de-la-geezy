import { addDays, addMonths, addYears, format, isAfter, parseISO, setDate } from 'date-fns'
import type { RecurrenceFrequency } from '@/models/entities'
import type { RecurringOccurrence, RecurringRule } from './types'

function lastDayOfMonth(date: Date): number {
  return new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate()
}

export function nextRecurringDate(date: string, frequency: RecurrenceFrequency, anchorDay = Number(date.slice(8, 10)), interval = 1): string {
  const current = parseISO(date)
  if (frequency === 'weekly') return format(addDays(current, 7 * interval), 'yyyy-MM-dd')
  const candidate = frequency === 'yearly'
    ? addYears(current, interval)
    : addMonths(current, frequency === 'quarterly' ? 3 * interval : interval)
  return format(setDate(candidate, Math.min(anchorDay, lastDayOfMonth(candidate))), 'yyyy-MM-dd')
}

export interface ReconcileResult {
  occurrences: RecurringOccurrence[]
  nextDate: string
}

/** Genera vencimientos hasta hoy. El ID estable ruleId:fecha garantiza idempotencia. */
export function reconcileRecurringRule(
  rule: RecurringRule,
  existing: RecurringOccurrence[],
  today: string,
): ReconcileResult {
  if (!rule.active) return { occurrences: [], nextDate: rule.nextDate }
  const end = rule.endDate ? parseISO(rule.endDate) : undefined
  const todayDate = parseISO(today)
  const existingIds = new Set(existing.map((occurrence) => occurrence.id))
  const occurrences: RecurringOccurrence[] = []
  let cursor = parseISO(rule.nextDate)
  while (!isAfter(cursor, todayDate) && (!end || !isAfter(cursor, end))) {
    const scheduledDate = format(cursor, 'yyyy-MM-dd')
    const id = `${rule.id}:${scheduledDate}`
    if (!existingIds.has(id)) {
      occurrences.push({
        id,
        ruleId: rule.id,
        scheduledDate,
        amount: rule.amount,
        currency: rule.currency,
        status: 'pending',
      })
      existingIds.add(id)
    }
    cursor = parseISO(nextRecurringDate(scheduledDate, rule.frequency, Number(rule.nextDate.slice(8, 10))))
  }
  return { occurrences, nextDate: format(cursor, 'yyyy-MM-dd') }
}
