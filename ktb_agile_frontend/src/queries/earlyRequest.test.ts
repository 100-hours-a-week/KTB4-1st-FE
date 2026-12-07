import { afterEach, expect, it, vi } from 'vitest'
import {
  clearEarlyRequests,
  startEarlyRequest,
  takeEarlyRequestOr,
} from './earlyRequest'

afterEach(() => {
  clearEarlyRequests()
  vi.useRealTimers()
})

it('같은 키로 먼저 보낸 요청이 있으면 새로 요청하지 않고 그 결과를 쓴다', async () => {
  startEarlyRequest(['a', 1], () => Promise.resolve('먼저 받은 값'))
  const request = vi.fn(() => Promise.resolve('새로 받은 값'))

  await expect(takeEarlyRequestOr(['a', 1], request)).resolves.toBe(
    '먼저 받은 값',
  )
  expect(request).not.toHaveBeenCalled()
})

it('같은 키로 다시 시작해도 요청은 한 번만 보낸다', () => {
  const request = vi.fn(() => Promise.resolve('값'))
  startEarlyRequest(['a'], request)
  startEarlyRequest(['a'], request)

  expect(request).toHaveBeenCalledTimes(1)
})

it('키가 다르면 먼저 보낸 요청을 쓰지 않고 새로 요청한다', async () => {
  startEarlyRequest(['a', 1], () => Promise.resolve('그룹 1'))

  await expect(
    takeEarlyRequestOr(['a', 2], () => Promise.resolve('그룹 2')),
  ).resolves.toBe('그룹 2')
})

it('한 번 이어받으면 지워서 두 번째부터는 새로 요청한다', async () => {
  startEarlyRequest(['a'], () => Promise.resolve('먼저 받은 값'))
  await takeEarlyRequestOr(['a'], () => Promise.resolve('새로 받은 값'))

  await expect(
    takeEarlyRequestOr(['a'], () => Promise.resolve('새로 받은 값')),
  ).resolves.toBe('새로 받은 값')
})

it('먼저 보낸 요청이 실패하면 새로 요청한다', async () => {
  startEarlyRequest(['a'], () => Promise.reject(new Error('실패')))

  await expect(
    takeEarlyRequestOr(['a'], () => Promise.resolve('새로 받은 값')),
  ).resolves.toBe('새로 받은 값')
})

it('시작한 지 오래된 요청은 쓰지 않고 새로 요청한다', async () => {
  vi.useFakeTimers()
  startEarlyRequest(['a'], () => Promise.resolve('오래된 값'))
  vi.advanceTimersByTime(10_001)

  await expect(
    takeEarlyRequestOr(['a'], () => Promise.resolve('새로 받은 값')),
  ).resolves.toBe('새로 받은 값')
})
