import { Check, Minus, X } from 'lucide-react'
import { STATUS_LABELS, type TodoStatus } from '../../lib/todoProgress'

const STYLE: Record<TodoStatus, string> = {
  kept: 'bg-emerald-600 text-white',
  progress: 'border-2 border-primary bg-white',
  half: 'bg-amber-500 text-white',
  missed: 'bg-slate-300 text-white',
  unknown: 'bg-slate-200 text-slate-500',
}

/** 할 일 상태 아이콘: 지킴=초록 체크, 진행 중=와인색 테두리, 못 지킴·확인 불가=회색 */
export default function TodoStatusIcon({ status }: { status: TodoStatus }) {
  const Icon = status === 'kept' ? Check : status === 'missed' ? X : status === 'progress' ? null : Minus
  return (
    <span role="img" aria-label={STATUS_LABELS[status]} data-status={status} className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full ${STYLE[status]}`}>
      {Icon && <Icon size={12} strokeWidth={3} />}
    </span>
  )
}
