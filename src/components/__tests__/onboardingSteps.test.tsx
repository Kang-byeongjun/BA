// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { AppProvider } from '../../context/AppContext'
import OnboardingFlow from '../onboarding/OnboardingFlow'
import { ONBOARDING_STEPS, stepLabel } from '../onboarding/steps'

beforeEach(() => localStorage.clear())
afterEach(cleanup)

const next = () => fireEvent.click(screen.getByRole('button', { name: '다음' }))

describe('온보딩 단계 표시', () => {
  it('단계 수는 4개, 표시는 "n / 4"', () => {
    expect(ONBOARDING_STEPS).toHaveLength(4)
    expect(ONBOARDING_STEPS.map(stepLabel)).toEqual(['1 / 4', '2 / 4', '3 / 4', '4 / 4'])
  })

  it('"아직 안 재봤어요"(간편 모드)로 골라도 1 / 4 → 2 / 4 → 3 / 4 → 4 / 4로 이어진다', () => {
    render(
      <AppProvider>
        <OnboardingFlow />
      </AppProvider>,
    )
    expect(screen.getByText('1 / 4')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: /체지방 감량/ }))
    next()

    expect(screen.getByText('2 / 4')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: '아직 안 재봤어요' }))
    fireEvent.click(screen.getByRole('button', { name: '남성' }))
    const [age, height, weight] = screen.getAllByRole('spinbutton')
    fireEvent.change(age!, { target: { value: '30' } })
    fireEvent.change(height!, { target: { value: '175' } })
    fireEvent.change(weight!, { target: { value: '80' } })
    next()

    expect(screen.getByText('3 / 4')).toBeTruthy()
    next()

    expect(screen.getByText('4 / 4')).toBeTruthy()
    expect(screen.getByRole('button', { name: '시작하기' })).toBeTruthy()
  })
})
