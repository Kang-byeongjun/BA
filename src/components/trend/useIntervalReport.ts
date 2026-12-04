import { useEffect, useMemo, useState } from 'react'
import { useApp } from '../../context/AppContext'
import { buildIntervalReport } from '../../lib/intervalReport'
import { intervalKey, rememberTodos, todosOf } from '../../lib/todoChecks'
import type { TodoRecords } from '../../lib/todoProgress'
import { loadWorkoutHistory } from '../../lib/workoutHistory'

/** 앱 데이터로 만든 구간 분석과, 할 일을 확인할 기록. 리포트의 "이번 주"·"변화 추이"가 함께 쓴다 */
export function useIntervalReport() {
  const { meals, nutritionTarget, inBodyHistory, workouts, workoutProfile, profile } = useApp()
  const [now] = useState(() => Date.now())
  const records = useMemo<TodoRecords>(() => ({ meals, workouts, workoutHistory: loadWorkoutHistory() }), [meals, workouts])
  const report = useMemo(
    () =>
      buildIntervalReport({
        goal: workoutProfile?.goal,
        dietGoal: profile?.goal,
        inBodyHistory,
        target: nutritionTarget,
        profile,
        ...records,
      }),
    [workoutProfile?.goal, profile, inBodyHistory, nutritionTarget, records],
  )

  // 최근 구간의 할 일을 확인 방법까지 저장해 둔다(다음 측정 뒤 점검에 쓴다)
  const latest = report.intervals[0]
  useEffect(() => {
    if (latest) rememberTodos(intervalKey(latest.period), todosOf(latest))
  }, [latest])

  return { report, records, nutritionTarget, now }
}
