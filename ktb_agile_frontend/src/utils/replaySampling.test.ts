import { afterEach, expect, it, vi } from 'vitest'
import { REPLAY_SESSION_SAMPLE_RATE, isReplaySampled } from './replaySampling'

afterEach(() => {
  window.sessionStorage.clear()
  vi.restoreAllMocks()
})

it('녹화 비율은 10%다', () => {
  expect(REPLAY_SESSION_SAMPLE_RATE).toBe(0.1)
})

it('뽑힌 숫자가 비율보다 작을 때만 녹화 대상으로 정한다', () => {
  expect(isReplaySampled(0.1, null, () => 0.05)).toBe(true)
  expect(isReplaySampled(0.1, null, () => 0.1)).toBe(false)
  expect(isReplaySampled(0.1, null, () => 0.9)).toBe(false)
})

it('한 번 정한 결과를 sessionStorage에 저장해 다시 뽑지 않는다', () => {
  const random = vi.fn(() => 0.05)

  expect(isReplaySampled(0.1, window.sessionStorage, random)).toBe(true)
  random.mockReturnValue(0.9)
  expect(isReplaySampled(0.1, window.sessionStorage, random)).toBe(true)

  expect(random).toHaveBeenCalledTimes(1)
})

it('뽑히지 않은 결과도 저장해 새로고침 뒤에도 Replay를 받지 않는다', () => {
  expect(isReplaySampled(0.1, window.sessionStorage, () => 0.9)).toBe(false)
  expect(isReplaySampled(0.1, window.sessionStorage, () => 0)).toBe(false)
})

it('인자를 넘기지 않으면 sessionStorage와 기본 비율을 쓴다', () => {
  vi.spyOn(Math, 'random').mockReturnValue(0.05)

  expect(isReplaySampled()).toBe(true)
  expect(window.sessionStorage.getItem('replaySampled')).toBe('1')
})

it('저장소를 읽거나 쓰지 못해도 에러 없이 이번 로드에서만 뽑는다', () => {
  const brokenStorage = {
    getItem: () => {
      throw new Error('blocked')
    },
    setItem: () => {
      throw new Error('blocked')
    },
  } as unknown as Storage

  expect(isReplaySampled(0.1, brokenStorage, () => 0.05)).toBe(true)
  expect(isReplaySampled(0.1, brokenStorage, () => 0.9)).toBe(false)
})
