import { checkedIds, intervalKey, storedTodos, todosOf } from '../../lib/todoChecks'
import { intervalResultLine, reviewPeriod, type TodoReviewItem } from '../../lib/todoProgress'
import { buildFeedbackView, recordNotice } from '../../lib/trendView'
import TodoReviewCard from './TodoReviewCard'
import TrendFeedbackCard from './TrendFeedbackCard'
import { TrendEvidence, TrendHistory } from './TrendFolds'
import TrendResultCard from './TrendResultCard'
import TrendTodoCard from './TrendTodoCard'
import { useIntervalReport } from './useIntervalReport'

// 리포트 "변화 추이": 지난 할 일 점검 → 결과 → 피드백(식단·운동) → 할 일 → 접힌 근거·지난 결과.
// 숫자와 문장은 모두 코드가 만든다(AI 호출 없음).
export default function TrendReport() {
  const { report, records, nutritionTarget, now } = useIntervalReport()

  const [latest, ...past] = report.intervals
  if (!latest) {
    return (
      <p className="rounded-2xl border border-slate-100 bg-white px-4 py-6 text-center text-sm text-slate-500">
        인바디를 2주 간격으로 두 번 재면 분석해 드려요
      </p>
    )
  }

  const views = latest.feedback.map((f) => buildFeedbackView(latest, f, nutritionTarget))
  const notice = recordNotice(latest)
  const noticeLine = notice && <p className="px-1 text-sm text-slate-500">{notice}</p>
  const todos = todosOf(latest)
  const key = intervalKey(latest.period)

  // 구간마다, 바로 앞 구간의 할 일(그때 저장한 것, 없으면 다시 계산)을 그 구간의 기록으로 점검한다
  const reviews = report.intervals.map((interval, i): TodoReviewItem[] => {
    const before = report.intervals[i + 1]
    if (!before) return []
    const beforeKey = intervalKey(before.period)
    const checked = checkedIds(beforeKey)
    return (storedTodos(beforeKey) ?? todosOf(before)).map((t) => ({
      id: t.id,
      text: t.text,
      result: reviewPeriod(t.rule, records, interval.period.from, interval.period.to, checked.has(t.id)),
    }))
  })
  const review = reviews[0]!

  return (
    <div className="space-y-3">
      {review.length > 0 && <TodoReviewCard items={review} resultLine={intervalResultLine(latest, past[0]!, report.goal)} />}
      <TrendResultCard series={report.series} latest={latest} previous={past[0]} />
      {/* 식단 기록이 모자라면 식단 카드 자리(맨 위)에, 운동 기록이 모자라면 운동 카드 자리(맨 아래)에 한 줄 */}
      {!latest.diet.sufficient && noticeLine}
      {views.map((v) => (
        <TrendFeedbackCard key={v.id} view={v} />
      ))}
      {latest.diet.sufficient && noticeLine}
      {todos.length > 0 && <TrendTodoCard key={key} storageKey={key} todos={todos} records={records} measuredAt={latest.period.to} now={now} />}
      <TrendEvidence latest={latest} />
      <TrendHistory intervals={past} reviews={reviews.slice(1)} target={nutritionTarget} />
    </div>
  )
}
