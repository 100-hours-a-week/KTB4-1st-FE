import { act, cleanup, fireEvent, render } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import DeferredClarity, {
  CLARITY_DELAY_MS,
  describeFirstAction,
} from './DeferredClarity'

const clarityScript = () => document.getElementById('microsoft-clarity')
const queuedCalls = () => (window.clarity?.q ?? []).map((args) => [...args])

beforeEach(() => {
  vi.useFakeTimers()
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
  clarityScript()?.remove()
  delete window.clarity
  document.body.innerHTML = ''
})

it('상호작용이 없으면 load 뒤 2초가 지나야 Clarity를 넣는다', () => {
  render(<DeferredClarity />)

  act(() => vi.advanceTimersByTime(CLARITY_DELAY_MS - 1))
  expect(clarityScript()).toBeNull()

  act(() => vi.advanceTimersByTime(1))
  expect(clarityScript()?.getAttribute('src')).toBe(
    'https://www.clarity.ms/tag/yp87wogmb1',
  )
  // 시간으로 시작했으면 첫 행동 태그는 남기지 않습니다.
  expect(queuedCalls()).toEqual([])
})

it('페이지가 아직 로드 중이면 load 이벤트부터 2초를 센다', () => {
  const readyState = vi
    .spyOn(document, 'readyState', 'get')
    .mockReturnValue('loading')
  render(<DeferredClarity />)

  act(() => vi.advanceTimersByTime(CLARITY_DELAY_MS * 2))
  expect(clarityScript()).toBeNull()

  readyState.mockReturnValue('complete')
  act(() => {
    window.dispatchEvent(new Event('load'))
  })
  act(() => vi.advanceTimersByTime(CLARITY_DELAY_MS))
  expect(clarityScript()).not.toBeNull()
})

it('2초 전에 첫 상호작용이 있으면 바로 넣고 그 행동을 태그로 남긴다', () => {
  render(<DeferredClarity />)
  const card = document.createElement('a')
  card.href = '/pages/items/123?groupId=1'
  card.innerHTML = '<span>물품 카드</span>'
  document.body.appendChild(card)

  fireEvent.pointerDown(card.querySelector('span')!)

  expect(clarityScript()).not.toBeNull()
  const calls = queuedCalls()
  expect(calls[0]).toEqual(['set', 'first_action', 'click:/pages/items/:id'])
  expect(calls[1]?.slice(0, 2)).toEqual(['set', 'first_action_ms'])
})

it('Clarity는 한 번만 넣고, 넣은 뒤에는 행동을 더 기록하지 않는다', () => {
  render(<DeferredClarity />)

  fireEvent.keyDown(window)
  fireEvent.pointerDown(document.body)
  act(() => vi.advanceTimersByTime(CLARITY_DELAY_MS * 2))

  expect(document.querySelectorAll('#microsoft-clarity')).toHaveLength(1)
  expect(queuedCalls().filter(([, key]) => key === 'first_action')).toEqual([
    ['set', 'first_action', 'key'],
  ])
})

it('스크롤은 첫 상호작용으로 보지 않는다', () => {
  render(<DeferredClarity />)

  fireEvent.scroll(window)

  expect(clarityScript()).toBeNull()
})

it('넣기 전에 화면에서 빠지면 Clarity를 넣지 않는다', () => {
  const { unmount } = render(<DeferredClarity />)

  unmount()
  act(() => vi.advanceTimersByTime(CLARITY_DELAY_MS * 2))
  fireEvent.pointerDown(document.body)

  expect(clarityScript()).toBeNull()
})

it('첫 행동 이름에는 입력값이나 화면 글자를 넣지 않는다', () => {
  document.body.innerHTML = `
    <button aria-label="알림"><svg></svg></button>
    <input value="비밀 메시지" />
    <p>본문 글자</p>
  `
  const at = (selector: string, type = 'pointerdown') => {
    const event = new Event(type)
    Object.defineProperty(event, 'target', {
      value: document.querySelector(selector),
    })
    return describeFirstAction(event)
  }

  expect(at('svg')).toBe('click:button:알림')
  expect(at('input')).toBe('click:input')
  expect(at('p')).toBe('click')
  expect(describeFirstAction(new Event('wheel'))).toBe('wheel')
})
