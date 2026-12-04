import { INTERVAL_RULES } from './intervalReport'
import type { WorkoutDashboardSummary } from './workoutSummary'

/** 가장 적은 부위의 세트가 근력 운동 전체 세트의 이 비율보다 작으면 균형 안내를 보여준다 */
export const BALANCE_THRESHOLD = 0.15

const UPPER = new Set(['CHEST', 'SHOULDER', 'BACK', 'ARM'])

/** 받침(마지막 글자 끝소리) 유무에 따라 '이/가' 중 하나를 붙인다 */
function withSubject(word: string): string {
  const code = word.charCodeAt(word.length - 1)
  const hasBatchim = code >= 0xac00 && code <= 0xd7a3 && (code - 0xac00) % 28 !== 0
  return `${word}${hasBatchim ? '이' : '가'}`
}

/**
 * 부위별 세트 수(규칙 기반, AI 아님)로 한 줄 균형 안내를 만든다. 안내할 게 없으면 null.
 * 변화 추이와 같은 기준을 쓴다: 먼저 하체 세트가 상체 세트의 INTERVAL_RULES.lowerToUpperPercent% 미만인지 보고,
 * 아니면 가장 적은 부위의 세트 비율을 본다. 막대(kg 볼륨)와 달리 문구는 세트 수 기준이다.
 * 유산소·기타는 근력 균형에서 뺀다. 이번 주에 기록된 근력 부위가 2개 미만이면 비교하지 않는다.
 */
export function getBalanceAdvice(muscleSets: WorkoutDashboardSummary['muscleSets'], threshold = BALANCE_THRESHOLD): string | null {
  const strength = muscleSets.filter((m) => m.group !== 'CARDIO' && m.group !== 'OTHER' && Number.isFinite(m.sets) && m.sets > 0)
  if (strength.length < 2) return null
  const upper = strength.filter((m) => UPPER.has(m.group)).reduce((s, m) => s + m.sets, 0)
  const lower = strength.find((m) => m.group === 'LEGS')?.sets ?? 0
  if (upper > 0 && lower * 100 < upper * INTERVAL_RULES.lowerToUpperPercent) {
    return `하체 세트가 적어요(상체 ${upper} · 하체 ${lower}세트). 다음 루틴에서 늘려보세요`
  }
  const total = strength.reduce((s, m) => s + m.sets, 0)
  const lowest = strength.reduce((a, b) => (b.sets < a.sets ? b : a))
  if (lowest.sets / total >= threshold) return null
  return `${withSubject(lowest.label)} 적어요(전체 ${total}세트 중 ${lowest.sets}세트). 다음 루틴에서 늘려보세요`
}
