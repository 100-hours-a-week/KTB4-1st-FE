'use client'

import { useEffect } from 'react'

const CLARITY_PROJECT_ID = 'yp87wogmb1'
const CLARITY_SCRIPT_ID = 'microsoft-clarity'

/**
 * load 뒤 Clarity를 넣기까지 기다리는 시간입니다.
 * 실측 LCP(최대 약 1.05초)보다 충분히 늦게 넣어, 첫 화면 요청과 외부 연결이 겹치지 않게 합니다.
 */
export const CLARITY_DELAY_MS = 2000

/**
 * 사용자가 직접 한 행동만 신호로 씁니다.
 * scroll은 스크롤 위치 복원처럼 코드가 만든 스크롤에도 발생하므로 쓰지 않습니다.
 */
const INTERACTION_EVENTS = ['pointerdown', 'keydown', 'wheel'] as const

type ClarityQueue = ((...args: unknown[]) => void) & { q?: IArguments[] }

declare global {
  interface Window {
    clarity?: ClarityQueue
  }
}

/**
 * Clarity 기본 코드와 같은 대기열 함수를 만듭니다.
 * 스크립트가 오기 전에 호출한 내용은 쌓아 두었다가, 스크립트가 로드되면 세션에 붙습니다.
 */
function ensureClarityQueue(): ClarityQueue {
  if (!window.clarity) {
    const queue: ClarityQueue = function () {
      // eslint-disable-next-line prefer-rest-params
      ;(queue.q = queue.q ?? []).push(arguments)
    }
    window.clarity = queue
  }
  return window.clarity
}

/** 링크 주소의 숫자 id를 묶어, 물품마다 다른 값이 생기지 않게 합니다. */
function normalizePath(href: string) {
  try {
    return new URL(href, window.location.href).pathname.replace(
      /\/\d+(?=\/|$)/g,
      '/:id',
    )
  } catch {
    return 'link'
  }
}

/**
 * 첫 행동을 짧은 이름으로 바꿉니다. 입력값이나 화면 글자는 남기지 않습니다.
 * 예: click:/pages/items/:id, click:button:알림, key
 */
export function describeFirstAction(event: Event) {
  if (event.type === 'keydown') return 'key'
  if (event.type === 'wheel') return 'wheel'

  const target = event.target instanceof Element ? event.target : null
  const element = target?.closest<HTMLElement>(
    'a[href], button, [role="button"], input, textarea, select, label',
  )
  if (!element) return 'click'
  if (element instanceof HTMLAnchorElement) {
    return `click:${normalizePath(element.href)}`
  }
  const label = element.getAttribute('aria-label')
  const tag = element.tagName.toLowerCase()
  return label ? `click:${tag}:${label}` : `click:${tag}`
}

function insertClarityScript() {
  if (document.getElementById(CLARITY_SCRIPT_ID)) return
  const script = document.createElement('script')
  script.id = CLARITY_SCRIPT_ID
  script.async = true
  script.src = `https://www.clarity.ms/tag/${CLARITY_PROJECT_ID}`
  document.head.appendChild(script)
}

/**
 * Microsoft Clarity를 첫 화면이 그려진 뒤에 넣습니다.
 * 첫 상호작용 또는 load 뒤 2초 중 먼저 오는 시점에 한 번만 넣고,
 * 상호작용으로 시작했다면 그 행동을 first_action 태그로 남깁니다.
 */
export default function DeferredClarity() {
  useEffect(() => {
    if (document.getElementById(CLARITY_SCRIPT_ID)) return

    const clarity = ensureClarityQueue()
    let timer: ReturnType<typeof setTimeout> | undefined

    function cleanup() {
      clearTimeout(timer)
      window.removeEventListener('load', startTimer)
      for (const type of INTERACTION_EVENTS) {
        window.removeEventListener(type, handleInteraction, true)
      }
    }

    function start() {
      cleanup()
      insertClarityScript()
    }

    function handleInteraction(event: Event) {
      clarity('set', 'first_action', describeFirstAction(event))
      clarity('set', 'first_action_ms', String(Math.round(performance.now())))
      start()
    }

    function startTimer() {
      timer = setTimeout(start, CLARITY_DELAY_MS)
    }

    for (const type of INTERACTION_EVENTS) {
      window.addEventListener(type, handleInteraction, {
        capture: true,
        passive: true,
      })
    }
    if (document.readyState === 'complete') startTimer()
    else window.addEventListener('load', startTimer, { once: true })

    return cleanup
  }, [])

  return null
}
