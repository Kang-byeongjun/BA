import type { IntervalAnalysis, PatternId } from './intervalReport'
import { loadFromStorage, saveToStorage } from './storage'
import { isTodoRule, type TodoRule } from './todoProgress'

/**
 * todoChecks — "다음 측정까지 할 일"의 저장. 구간(시작~끝 측정일)을 키로
 * 할 일 문장, 확인 방법(rule), 직접 체크 상태를 남긴다.
 * 다음 측정 뒤의 "지난 할 일 점검"은 여기 남은 것(그때 보여준 할 일)을 먼저 쓴다.
 */

// storage.ts가 접두사(ai-diet-app:)를 붙인다
export const TODO_CHECKS_KEY = 'todoChecks'

export interface TodoItem {
  id: PatternId
  text: string
  rule: TodoRule
}
export interface TodoCheck extends TodoItem {
  checked: boolean
}
export type TodoChecks = Record<string, TodoCheck[]>

const pad2 = (n: number) => String(n).padStart(2, '0')
const dateKey = (timestamp: number) => {
  const d = new Date(timestamp)
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`
}
/**
 * 구간의 저장 키(시작~끝 측정일). 끝 날짜만 쓰면 측정 기록이 바뀌었을 때(시연 데이터를 다른 날 다시 채우는 등)
 * 끝 날짜가 같은 다른 구간의 할 일을 잘못 꺼내 쓴다. 그래서 시작일까지 넣는다.
 */
export const intervalKey = (period: { from: number; to: number }): string => `${dateKey(period.from)}~${dateKey(period.to)}`

/** 구간 분석이 고른 할 일(식단 1 + 운동 1까지) */
export const todosOf = (interval: IntervalAnalysis): TodoItem[] =>
  interval.feedback.map(({ pattern }) => ({ id: pattern.id, text: pattern.todo.text, rule: pattern.todo.rule }))

export function loadTodoChecks(): TodoChecks {
  const raw = loadFromStorage<unknown>(TODO_CHECKS_KEY, {})
  return raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as TodoChecks) : {}
}

export function checkedIds(key: string): Set<PatternId> {
  const list = loadTodoChecks()[key]
  return new Set(Array.isArray(list) ? list.filter((t) => t?.checked === true).map((t) => t.id) : [])
}

/** 그 구간에 저장해 둔 할 일. 없거나 확인 방법이 없는(예전 형식) 기록이면 null */
export function storedTodos(key: string): TodoItem[] | null {
  const list = loadTodoChecks()[key]
  if (!Array.isArray(list) || list.length === 0) return null
  const valid = list.every((t) => typeof t?.id === 'string' && typeof t.text === 'string' && isTodoRule(t.rule))
  return valid ? list.map(({ id, text, rule }) => ({ id, text, rule })) : null
}

/** 지금 보이는 할 일 전체를 체크 상태와 함께 저장한다(다른 구간의 기록은 그대로) */
export function saveTodoChecks(key: string, todos: TodoItem[], checked: Set<PatternId>): void {
  saveToStorage<TodoChecks>(TODO_CHECKS_KEY, {
    ...loadTodoChecks(),
    [key]: todos.map(({ id, text, rule }) => ({ id, text, rule, checked: checked.has(id) })),
  })
}

/** 최근 구간의 할 일을 보여줄 때 확인 방법까지 남겨 둔다. 체크 상태는 유지한다 */
export function rememberTodos(key: string, todos: TodoItem[]): void {
  if (todos.length === 0) return
  if (JSON.stringify(storedTodos(key)) === JSON.stringify(todos.map(({ id, text, rule }) => ({ id, text, rule })))) return
  saveTodoChecks(key, todos, checkedIds(key))
}
