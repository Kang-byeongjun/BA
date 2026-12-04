import { describe, expect, it } from 'vitest'
import { getBalanceAdvice } from '../workoutBalance'
import { estimateDayMinutes } from '../workoutEstimate'

const ms = (group: 'CHEST' | 'SHOULDER' | 'BACK' | 'LEGS' | 'ARM' | 'CARDIO', label: string, sets: number) => ({ group, label, sets })

describe('getBalanceAdvice — 세트 수 기준(변화 추이와 같음)', () => {
  it('하체 세트가 상체 세트의 60% 미만이면 하체 안내(변화 추이의 하체 부족과 같은 규칙)', () => {
    expect(getBalanceAdvice([ms('CHEST', '가슴', 8), ms('SHOULDER', '어깨', 3), ms('BACK', '등', 8), ms('LEGS', '하체', 9)])).toBe(
      '하체 세트가 적어요(상체 19 · 하체 9세트). 다음 루틴에서 늘려보세요',
    )
  })

  it('하체가 충분하면 가장 적은 부위가 전체 세트의 15% 미만일 때 안내(받침에 따라 이/가)', () => {
    expect(getBalanceAdvice([ms('CHEST', '가슴', 10), ms('LEGS', '하체', 12), ms('ARM', '팔', 2)])).toBe(
      '팔이 적어요(전체 24세트 중 2세트). 다음 루틴에서 늘려보세요',
    )
  })

  it('균형이 잡혔거나 비교할 부위가 모자라면 null', () => {
    expect(getBalanceAdvice([ms('CHEST', '가슴', 8), ms('LEGS', '하체', 7)])).toBeNull()
    expect(getBalanceAdvice([ms('CHEST', '가슴', 8)])).toBeNull()
    expect(getBalanceAdvice([])).toBeNull()
  })

  it('유산소는 근력 균형 계산에서 뺀다', () => {
    expect(getBalanceAdvice([ms('CHEST', '가슴', 9), ms('LEGS', '하체', 8), ms('CARDIO', '유산소', 1)])).toBeNull()
  })
})

describe('estimateDayMinutes', () => {
  const rx = { setsMin: 3, setsMax: 3, repsMin: 8, repsMax: 12, rirMin: 2, rirMax: 2, restMin: 80, restMax: 80 }
  it('종목이 없으면 0, 있으면 5분 단위', () => {
    expect(estimateDayMinutes([])).toBe(0)
    // 3세트 × (40+80)초 = 6분 → 5분 단위 반올림 5
    expect(estimateDayMinutes([{ prescription: rx }])).toBe(5)
    // 5종목 = 30분
    expect(estimateDayMinutes(Array(5).fill({ prescription: rx }))).toBe(30)
  })
  it('유산소(처방 없음)는 10분으로 센다', () => {
    expect(estimateDayMinutes([{ prescription: null }])).toBe(10)
  })
})
