/**
 * Sentry Replay(화면 녹화)를 받을 세션 비율입니다. 0.1이면 10%입니다.
 * 녹화 비율을 바꿀 때는 이 값만 수정하면 됩니다.
 */
export const REPLAY_SESSION_SAMPLE_RATE = 0.1

const REPLAY_SAMPLED_KEY = 'replaySampled'

function getSessionStorage() {
  try {
    return typeof window === 'undefined' ? null : window.sessionStorage
  } catch {
    // 브라우저 설정에 따라 sessionStorage에 접근만 해도 에러가 날 수 있습니다.
    return null
  }
}

/**
 * 이 탭 세션을 녹화할지 정합니다. 뽑힌 세션만 Replay 코드를 받습니다.
 * 결정은 탭 세션마다 한 번만 하고 sessionStorage에 저장해,
 * 새로고침해도 녹화가 중간에 끊기거나 새로 시작하지 않게 합니다.
 * 저장소를 쓸 수 없으면 저장하지 않고 이번 로드에서만 뽑습니다.
 */
export function isReplaySampled(
  rate = REPLAY_SESSION_SAMPLE_RATE,
  storage: Storage | null = getSessionStorage(),
  random: () => number = Math.random,
) {
  try {
    const saved = storage?.getItem(REPLAY_SAMPLED_KEY)
    if (saved === '1') return true
    if (saved === '0') return false
  } catch {
    // 읽기에 실패하면 새로 뽑습니다.
  }

  const sampled = random() < rate
  try {
    storage?.setItem(REPLAY_SAMPLED_KEY, sampled ? '1' : '0')
  } catch {
    // 저장에 실패해도 이번 로드의 결정은 그대로 씁니다.
  }
  return sampled
}
