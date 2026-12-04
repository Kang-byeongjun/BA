/**
 * 온보딩 단계 표시("1 / 4"). 목표 → 인바디 → 운동 프로필 → 영양 목표 확인.
 * 인바디를 "아직 안 재봤어요"(간편 모드)로 골라도 같은 화면에서 입력 칸만 줄어들 뿐 단계 수는 같다.
 */
export const ONBOARDING_STEPS = ['goal', 'inbody', 'workout', 'target'] as const

export type OnboardingStep = (typeof ONBOARDING_STEPS)[number]

export const stepLabel = (step: OnboardingStep): string => `${ONBOARDING_STEPS.indexOf(step) + 1} / ${ONBOARDING_STEPS.length}`
