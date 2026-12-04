import { reviewTitle, STATUS_LABELS, type TodoReviewItem, type TodoStatus } from '../../lib/todoProgress'

const BADGE: Record<TodoStatus, string> = {
  kept: 'bg-emerald-50 text-emerald-700',
  progress: 'bg-primary-soft text-primary-dark',
  half: 'bg-amber-50 text-amber-800',
  missed: 'bg-slate-100 text-slate-600',
  unknown: 'bg-slate-100 text-slate-500',
}

interface Props {
  items: TodoReviewItem[]
  /** 이번 구간 결과 한 줄 */
  resultLine: string
}

// 변화 추이 맨 위: 바로 앞 구간의 할 일을 최근 구간 기록으로 점검한 결과
export default function TodoReviewCard({ items, resultLine }: Props) {
  return (
    <section data-testid="todo-review-card" className="rounded-2xl border border-slate-100 bg-white p-4">
      <p className="text-[11px] font-semibold text-slate-500">지난 할 일 점검</p>
      <h3 className="mt-1 text-[15px] font-bold leading-snug text-slate-900">{reviewTitle(items)}</h3>
      <ul className="mt-3 space-y-2.5">
        {items.map((item) => (
          <li key={item.id} data-testid="todo-review">
            <div className="flex items-center justify-between gap-2">
              <p className="min-w-0 text-sm font-medium text-slate-800">{item.text}</p>
              <span className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-bold ${BADGE[item.result.status]}`}>{STATUS_LABELS[item.result.status]}</span>
            </div>
            <p className="mt-0.5 text-xs text-slate-500">{item.result.detail}</p>
          </li>
        ))}
      </ul>
      <p className="mt-3 border-t border-slate-100 pt-3 text-xs text-slate-600">{resultLine}</p>
    </section>
  )
}
