import { useState } from 'react'
import { calendarDays } from '../../lib/inbodyCompare'
import type { PatternId } from '../../lib/intervalReport'
import { formatPointDates } from '../../lib/inBodyTrendChart'
import { checkedIds, intervalKey, saveTodoChecks, todosOf, type TodoItem } from '../../lib/todoChecks'
import { progressSince, STATUS_LABELS, type TodoRecords } from '../../lib/todoProgress'
import TodoStatusIcon from './TodoStatusIcon'
import { useIntervalReport } from './useIntervalReport'

// 리포트 "이번 주"의 "다음 측정까지 할 일". 할 일이 없으면 아무것도 그리지 않는다.
export default function WeekTodoCard() {
  const { report, records, now } = useIntervalReport()
  const latest = report.intervals[0]
  const todos = latest ? todosOf(latest) : []
  if (!latest || todos.length === 0) return null
  const key = intervalKey(latest.period)
  return <WeekTodoList key={key} storageKey={key} todos={todos} records={records} measuredAt={latest.period.to} now={now} />
}

interface Props {
  storageKey: string
  todos: TodoItem[]
  records: TodoRecords
  /** 마지막 측정 시각 */
  measuredAt: number
  now: number
}

export function WeekTodoList({ storageKey, todos, records, measuredAt, now }: Props) {
  const [checked, setChecked] = useState(() => checkedIds(storageKey))
  const toggle = (id: PatternId) => {
    const next = new Set(checked)
    if (!next.delete(id)) next.add(id)
    setChecked(next)
    saveTodoChecks(storageKey, todos, next)
  }
  const since = calendarDays(measuredAt, now)

  return (
    <section data-testid="week-todo-card" className="rounded-2xl border border-slate-100 bg-white p-4">
      <div className="flex items-baseline justify-between gap-2">
        <h3 className="text-sm font-bold text-slate-900">다음 측정까지 할 일</h3>
        <span className="shrink-0 text-xs text-slate-500">
          {formatPointDates([measuredAt])[0]} 측정 · {since > 0 ? `${since}일째` : '오늘'}
        </span>
      </div>
      <ul className="mt-3 space-y-3">
        {todos.map((t) => {
          const manual = t.rule.type === 'manual'
          const r = progressSince(t.rule, records, measuredAt, now, checked.has(t.id))
          return (
            <li key={t.id} data-testid="week-todo">
              <div className="flex items-center gap-2.5">
                {manual ? (
                  <input type="checkbox" aria-label={t.text} checked={checked.has(t.id)} onChange={() => toggle(t.id)} className="h-5 w-5 shrink-0 accent-primary" />
                ) : (
                  <TodoStatusIcon status={r.status} />
                )}
                <p className="min-w-0 flex-1 text-sm font-medium text-slate-800">{t.text}</p>
                <span className={`shrink-0 text-xs font-semibold ${r.status === 'kept' ? 'text-emerald-700' : r.status === 'progress' ? 'text-primary' : 'text-slate-400'}`}>
                  {manual ? (checked.has(t.id) ? STATUS_LABELS.kept : '직접 체크') : STATUS_LABELS[r.status]}
                </span>
              </div>
              {!manual && r.status === 'progress' && (
                <div className="ml-[30px] mt-1.5">
                  <div
                    role="progressbar"
                    aria-label={`${t.text} 진행률`}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuenow={Math.round((r.ratio ?? 0) * 100)}
                    className="h-1 overflow-hidden rounded-full bg-primary-soft"
                  >
                    <div className="h-full rounded-full bg-primary" style={{ width: `${Math.round((r.ratio ?? 0) * 100)}%` }} />
                  </div>
                </div>
              )}
              {!manual && (r.status === 'progress' || r.status === 'unknown') && <p className="ml-[30px] mt-1 text-xs text-slate-500">{r.detail}</p>}
            </li>
          )
        })}
      </ul>
      <p className="mt-3 text-[11px] text-slate-400">식단·운동 기록으로 자동 확인해요</p>
    </section>
  )
}
