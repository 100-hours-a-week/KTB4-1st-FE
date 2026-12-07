import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import type { ComponentProps } from 'react'
import { afterEach, expect, it, vi } from 'vitest'
import IntentPrefetchLink from './IntentPrefetchLink'

const router = vi.hoisted(() => ({ prefetch: vi.fn() }))
vi.mock('next/navigation', () => ({ useRouter: () => router }))

// Link에 넘긴 prefetch 값을 확인할 수 있게 a 태그로 바꿉니다.
vi.mock('next/link', () => ({
  default: ({
    href,
    prefetch,
    ...props
  }: ComponentProps<'a'> & { href: string; prefetch?: boolean }) => (
    <a href={href} data-prefetch={String(prefetch)} {...props} />
  ),
}))

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

it('화면에 보이기만 해서는 페이지를 미리 받지 않는다', () => {
  render(<IntentPrefetchLink href="/pages/groups">그룹</IntentPrefetchLink>)

  const link = screen.getByRole('link', { name: '그룹' })
  expect(link.getAttribute('data-prefetch')).toBe('false')
  expect(router.prefetch).not.toHaveBeenCalled()
})

it.each([
  ['손가락이 닿을 때', fireEvent.touchStart],
  ['마우스를 올릴 때', fireEvent.mouseEnter],
  ['키보드로 포커스할 때', fireEvent.focus],
])('%s 이동할 페이지를 미리 받는다', (_, fire) => {
  render(<IntentPrefetchLink href="/pages/my">MY</IntentPrefetchLink>)

  fire(screen.getByRole('link', { name: 'MY' }))

  expect(router.prefetch).toHaveBeenCalledWith('/pages/my')
})

it('넘겨받은 이벤트 처리도 그대로 실행한다', () => {
  const onTouchStart = vi.fn()
  const onMouseEnter = vi.fn()
  const onFocus = vi.fn()
  render(
    <IntentPrefetchLink
      href="/pages/chat"
      onTouchStart={onTouchStart}
      onMouseEnter={onMouseEnter}
      onFocus={onFocus}
    >
      채팅
    </IntentPrefetchLink>,
  )
  const link = screen.getByRole('link', { name: '채팅' })

  fireEvent.touchStart(link)
  fireEvent.mouseEnter(link)
  fireEvent.focus(link)

  expect(onTouchStart).toHaveBeenCalledTimes(1)
  expect(onMouseEnter).toHaveBeenCalledTimes(1)
  expect(onFocus).toHaveBeenCalledTimes(1)
})
