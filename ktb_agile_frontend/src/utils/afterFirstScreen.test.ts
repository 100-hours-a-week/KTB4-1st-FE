import { fireEvent } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import {
  AFTER_FIRST_SCREEN_DELAY_MS,
  runAfterFirstScreen,
} from './afterFirstScreen'

let cancel: (() => void) | undefined

beforeEach(() => {
  vi.useFakeTimers()
})

afterEach(() => {
  cancel?.()
  cancel = undefined
  vi.useRealTimers()
  vi.restoreAllMocks()
})

it('상호작용이 없으면 load 뒤 2초가 지나야 실행하고, 이벤트는 넘기지 않는다', () => {
  const callback = vi.fn()
  cancel = runAfterFirstScreen(callback)

  vi.advanceTimersByTime(AFTER_FIRST_SCREEN_DELAY_MS - 1)
  expect(callback).not.toHaveBeenCalled()

  vi.advanceTimersByTime(1)
  expect(callback).toHaveBeenCalledTimes(1)
  expect(callback).toHaveBeenCalledWith(undefined)
})

it('페이지가 아직 로드 중이면 load 이벤트부터 2초를 센다', () => {
  const readyState = vi
    .spyOn(document, 'readyState', 'get')
    .mockReturnValue('loading')
  const callback = vi.fn()
  cancel = runAfterFirstScreen(callback)

  vi.advanceTimersByTime(AFTER_FIRST_SCREEN_DELAY_MS * 2)
  expect(callback).not.toHaveBeenCalled()

  readyState.mockReturnValue('complete')
  window.dispatchEvent(new Event('load'))
  vi.advanceTimersByTime(AFTER_FIRST_SCREEN_DELAY_MS)
  expect(callback).toHaveBeenCalledTimes(1)
})

it('2초 전에 첫 상호작용이 있으면 바로 한 번만 실행하고 그 이벤트를 넘긴다', () => {
  const callback = vi.fn()
  cancel = runAfterFirstScreen(callback)

  fireEvent.keyDown(window)
  fireEvent.pointerDown(document.body)
  vi.advanceTimersByTime(AFTER_FIRST_SCREEN_DELAY_MS * 2)

  expect(callback).toHaveBeenCalledTimes(1)
  expect(callback.mock.calls[0][0]).toBeInstanceOf(Event)
  expect(callback.mock.calls[0][0].type).toBe('keydown')
})

it('스크롤은 첫 상호작용으로 보지 않는다', () => {
  const callback = vi.fn()
  cancel = runAfterFirstScreen(callback)

  fireEvent.scroll(window)

  expect(callback).not.toHaveBeenCalled()
})

it('취소하면 시간이 지나거나 상호작용이 있어도 실행하지 않는다', () => {
  const callback = vi.fn()
  runAfterFirstScreen(callback)()

  vi.advanceTimersByTime(AFTER_FIRST_SCREEN_DELAY_MS * 2)
  fireEvent.pointerDown(document.body)

  expect(callback).not.toHaveBeenCalled()
})
