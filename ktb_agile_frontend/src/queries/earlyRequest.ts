// 화면을 그리기 전에 먼저 보낸 요청을 담아 두고, 같은 키의 첫 조회가 한 번만 이어받게 합니다.
// 페이지를 그린 뒤 TanStack Query가 요청하면 늦으므로, 페이지 코드가 실행될 때 요청을 먼저 시작합니다.

// 오래된 결과를 화면에 쓰지 않도록, 시작한 뒤 이 시간이 지나면 이어받지 않습니다.
const MAX_AGE_MS = 10_000

const requests = new Map<
  string,
  { promise: Promise<unknown>; startedAt: number }
>()

const toKey = (queryKey: readonly unknown[]) => JSON.stringify(queryKey)

/** 같은 키로 이미 시작한 요청이 있으면 다시 보내지 않습니다. */
export function startEarlyRequest(
  queryKey: readonly unknown[],
  request: () => Promise<unknown>,
) {
  const key = toKey(queryKey)
  if (requests.has(key)) return
  const promise = request()
  // 실패는 이어받는 쪽에서 다시 요청해 처리하므로 여기서는 처리되지 않은 오류로 남기지 않습니다.
  promise.catch(() => {})
  requests.set(key, { promise, startedAt: Date.now() })
}

/**
 * 같은 키로 먼저 보낸 요청이 있으면 그 결과를 쓰고, 없거나 실패하면 request로 새로 요청합니다.
 * 한 번 이어받으면 지우므로 새로고침·재조회는 항상 새로 요청합니다.
 */
export async function takeEarlyRequestOr<T>(
  queryKey: readonly unknown[],
  request: () => Promise<T>,
): Promise<T> {
  const key = toKey(queryKey)
  const early = requests.get(key)
  requests.delete(key)
  if (early && Date.now() - early.startedAt <= MAX_AGE_MS) {
    try {
      return (await early.promise) as T
    } catch {
      /* 먼저 보낸 요청이 실패하면 원래대로 다시 요청합니다. */
    }
  }
  return request()
}

/** 테스트에서 이전 테스트가 남긴 요청을 지울 때 씁니다. */
export function clearEarlyRequests() {
  requests.clear()
}
