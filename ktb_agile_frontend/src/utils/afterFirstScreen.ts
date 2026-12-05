/**
 * load 뒤 기다리는 시간입니다.
 * 실측 LCP(최대 약 1.3초)보다 충분히 늦게 실행해, 첫 화면 작업과 겹치지 않게 합니다.
 */
export const AFTER_FIRST_SCREEN_DELAY_MS = 2000

/**
 * 사용자가 직접 한 행동만 신호로 씁니다.
 * scroll은 스크롤 위치 복원처럼 코드가 만든 스크롤에도 발생하므로 쓰지 않습니다.
 */
const INTERACTION_EVENTS = ['pointerdown', 'keydown', 'wheel'] as const

/**
 * 첫 화면에 필요 없는 작업(분석 도구, 화면 녹화 등)을 첫 화면 뒤로 미룹니다.
 * 첫 상호작용 또는 load 뒤 2초 중 먼저 오는 시점에 callback을 한 번만 실행합니다.
 * 상호작용으로 시작했다면 그 이벤트를 넘기고, 시간으로 시작했다면 넘기지 않습니다.
 * 돌려받은 함수를 부르면 아직 실행 전인 예약을 취소합니다.
 */
export function runAfterFirstScreen(callback: (event?: Event) => void) {
  let timer: ReturnType<typeof setTimeout> | undefined

  function cancel() {
    clearTimeout(timer)
    window.removeEventListener('load', startTimer)
    for (const type of INTERACTION_EVENTS) {
      window.removeEventListener(type, handleInteraction, true)
    }
  }

  function run(event?: Event) {
    cancel()
    callback(event)
  }

  function handleInteraction(event: Event) {
    run(event)
  }

  function startTimer() {
    timer = setTimeout(run, AFTER_FIRST_SCREEN_DELAY_MS)
  }

  for (const type of INTERACTION_EVENTS) {
    window.addEventListener(type, handleInteraction, {
      capture: true,
      passive: true,
    })
  }
  if (document.readyState === 'complete') startTimer()
  else window.addEventListener('load', startTimer, { once: true })

  return cancel
}
