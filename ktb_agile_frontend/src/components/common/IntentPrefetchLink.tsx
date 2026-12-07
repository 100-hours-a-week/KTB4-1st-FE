'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import type { ComponentProps } from 'react'

type IntentPrefetchLinkProps = Omit<
  ComponentProps<typeof Link>,
  'href' | 'prefetch'
> & {
  href: string
}

/**
 * 화면에 보이기만 해서는 이동할 페이지를 미리 받지 않고,
 * 누르려는 순간(손가락이 닿을 때, 마우스를 올릴 때, 키보드로 포커스할 때)에만 미리 받는 링크입니다.
 * 하단 메뉴처럼 첫 화면에 항상 보이는 링크가 페이지 데이터를 한꺼번에 미리 받아
 * 첫 화면 직후 메인 스레드를 쓰는 것을 막습니다.
 * 손가락이 닿고 떼기까지의 짧은 시간에 미리 받기를 시작해, 화면 전환이 크게 늦어지지 않게 합니다.
 */
export default function IntentPrefetchLink({
  href,
  onTouchStart,
  onMouseEnter,
  onFocus,
  ...props
}: IntentPrefetchLinkProps) {
  const router = useRouter()
  const prefetch = () => router.prefetch(href)

  return (
    <Link
      {...props}
      href={href}
      prefetch={false}
      onTouchStart={(event) => {
        prefetch()
        onTouchStart?.(event)
      }}
      onMouseEnter={(event) => {
        prefetch()
        onMouseEnter?.(event)
      }}
      onFocus={(event) => {
        prefetch()
        onFocus?.(event)
      }}
    />
  )
}
