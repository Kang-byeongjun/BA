import { useState } from 'react'
import type { PatternId } from '../../lib/intervalReport'
import { checkedIds, saveTodoChecks, type TodoItem } from '../../lib/todoChecks'
import { progressSince, STATUS_LABELS, type TodoRecords } from '../../lib/todoProgress'
import TodoStatusIcon from './TodoStatusIcon'

interface Props {
  /** 구간 끝 날짜 키. 바뀌면 부모가 key를 바꿔 새로 그린다 */
  storageKey: string
  /** 최대 2개(식단 1 + 운동 1) */
  todos: TodoItem[]
  records: TodoRecords
  /** 마지막 측정 시각 */
  measuredAt: number
  now: number
}

// "다음 측정까지 이것만" 할 일 카드. 기록으로 잴 수 있는 할 일은 자동 확인, 나머지만 직접 체크한다.
export default function TrendTodoCard({ storageKey, todos, records, measuredAt, now }: Props) {
  const [checked, setChecked] = useState(() => checkedIds(storageKey))

  const toggle = (id: PatternId) => {
    const next = new Set(checked)
    if (!next.delete(id)) next.add(id)
    setChecked(next)
    saveTodoChecks(storageKey, todos, next)
  }

  return (
    <section data-testid="trend-todo-card" className="rounded-2xl bg-primary p-4 text-white shadow-lg shadow-primary/25">
      <h3 className="text-base font-bold">다음 측정까지 이것만</h3>
      <ul className="mt-2 space-y-1">
        {todos.map((t) => {
          if (t.rule.type === 'manual') {
            return (
              <li key={t.id}>
                <label className="flex cursor-pointer items-center gap-3 py-1.5">
                  <input type="checkbox" checked={checked.has(t.id)} onChange={() => toggle(t.id)} className="h-5 w-5 shrink-0 accent-white" />
                  <span className={`min-w-0 text-sm font-medium ${checked.has(t.id) ? 'text-white/60 line-through' : ''}`}>{t.text}</span>
                </label>
              </li>
            )
          }
          const { status } = progressSince(t.rule, records, measuredAt, now)
          return (
            <li key={t.id} className="flex items-center gap-3 py-1.5">
              <TodoStatusIcon status={status} />
              <span className="min-w-0 flex-1 text-sm font-medium">{t.text}</span>
              <span className="shrink-0 text-xs text-white/70">{STATUS_LABELS[status]}</span>
            </li>
          )
        })}
      </ul>
    </section>
  )
}
