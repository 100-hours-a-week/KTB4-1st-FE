import { fetchItems } from '@/api/items'
import { readLastItemListSession } from '@/utils/itemListSession'
import { getAccessToken, getCurrentUserId } from '@/utils/tokenStore'
import { startEarlyRequest } from './earlyRequest'
import { itemListKeys } from './itemList'
import { fetchJoinedGroups, joinedGroupKeys } from './joinedGroups'

export const ITEM_LIST_PATH = '/pages/items'

/**
 * 물품 목록 주소로 처음 들어왔을 때, 페이지를 그리기 전에 가입 그룹과 물품 첫 페이지 요청을 시작합니다.
 * 페이지를 그린 뒤 요청하면 0.2~0.4초 늦어 첫 사진도 그만큼 늦게 뜹니다.
 *
 * - useJoinedGroups·useItemList와 같은 키로 담아 두므로, 페이지를 그릴 때 키가 같으면 그 결과를 이어받습니다.
 * - 그룹은 페이지가 처음 고르는 값(readGroupId), 정렬·필터는 마지막 목록 저장값을 써야 키가 같아집니다.
 * - 다른 화면에서 페이지 파일을 미리 불러와도 요청하지 않도록 주소와 로그인 여부를 확인합니다.
 * - 짐작한 그룹이 없으면 가입 그룹만 요청합니다.
 */
export function startItemListRequests(readGroupId: () => number | null) {
  if (typeof window === 'undefined') return
  if (window.location.pathname !== ITEM_LIST_PATH || !getAccessToken()) return

  const userId = getCurrentUserId() ?? getAccessToken()
  startEarlyRequest(joinedGroupKeys.user(userId), () => fetchJoinedGroups())

  const groupId = readGroupId()
  if (groupId === null) return
  const last = readLastItemListSession()
  const sort = last?.sort ?? 'latest'
  const itemState = last?.itemState ?? null
  startEarlyRequest(itemListKeys.list(groupId, userId, sort, itemState), () =>
    fetchItems({ groupId, sort, itemState }),
  )
}
