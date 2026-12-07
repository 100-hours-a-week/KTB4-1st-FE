import { useMemo } from 'react'
import {
  keepPreviousData,
  useInfiniteQuery,
  type InfiniteData,
  type QueryClient,
} from '@tanstack/react-query'
import { fetchItems } from '@/api/items'
import type { ItemListItem, ItemSort, ItemState } from '@/types/item'
import { getAccessTokenOrRedirect } from '@/utils/auth'
import { getAccessToken, getCurrentUserId } from '@/utils/tokenStore'
import { takeEarlyRequestOr } from './earlyRequest'

export const itemListKeys = {
  all: ['items'] as const,
  group: (groupId: number | null) => ['items', groupId] as const,
  /**
   * 거래 상태 필터가 없는 목록은 기존 키를 그대로 쓰고,
   * 필터가 있으면 상태를 덧붙여 필터별로 따로 캐시합니다.
   */
  list: (
    groupId: number | null,
    userId: number | string | null,
    sort: ItemSort,
    itemState: ItemState | null = null,
  ) =>
    itemState
      ? (['items', groupId, userId, sort, itemState] as const)
      : (['items', groupId, userId, sort] as const),
}

/**
 * 목록 캐시에 남아 있는 물품의 목록용 썸네일 주소를 찾습니다.
 * 상세 화면은 이 주소를 응답 전 자리 표시 이미지로 사용하므로, 목록이 받은 주소를 그대로 돌려줘 브라우저 캐시를 재사용합니다.
 */
export function findCachedListThumbnail(
  queryClient: QueryClient,
  itemId: number,
): string | null {
  const cachedLists = queryClient.getQueriesData<
    InfiniteData<{ items?: ItemListItem[] }>
  >({ queryKey: itemListKeys.all })
  for (const [, data] of cachedLists) {
    for (const page of data?.pages ?? []) {
      const item = page?.items?.find((entry) => entry.itemId === itemId)
      if (item?.thumbnailImageUrl) return item.thumbnailImageUrl
    }
  }
  return null
}

/**
 * 물품을 수정한 뒤 목록 캐시에 남은 예전 사진 주소를 지웁니다.
 * 무효화만으로는 다시 받기 전까지 예전 값이 남아, 상세 화면이 예전 사진을 자리 표시로 보여 줄 수 있습니다.
 */
export function forgetCachedListThumbnail(
  queryClient: QueryClient,
  itemId: number,
) {
  queryClient.setQueriesData<InfiniteData<{ items?: ItemListItem[] }>>(
    { queryKey: itemListKeys.all },
    (data) =>
      data?.pages
        ? {
            ...data,
            pages: data.pages.map((page) =>
              page?.items?.some((entry) => entry.itemId === itemId)
                ? {
                    ...page,
                    items: page.items.map((entry) =>
                      entry.itemId === itemId
                        ? {
                            ...entry,
                            thumbnailImageUrl: null,
                            detailThumbnailImageUrl: null,
                          }
                        : entry,
                    ),
                  }
                : page,
            ),
          }
        : data,
  )
}

export function useItemList(
  groupId: number | null,
  router: { replace(href: string): void },
  sort: ItemSort = 'latest',
  itemState: ItemState | null = null,
) {
  const userId = getCurrentUserId() ?? getAccessToken()
  const queryKey = useMemo(
    () => itemListKeys.list(groupId, userId, sort, itemState),
    [groupId, userId, sort, itemState],
  )
  const query = useInfiniteQuery({
    queryKey,
    enabled: groupId !== null,
    initialPageParam: '',
    queryFn: async ({ pageParam, signal }) => {
      if (!getAccessTokenOrRedirect(router)) {
        throw new Error('로그인이 필요합니다.')
      }
      if (groupId === null) throw new Error('그룹을 선택해주세요.')
      const request = () =>
        fetchItems({
          groupId,
          sort,
          itemState,
          cursor: pageParam,
          signal,
        })
      // 첫 페이지는 물품 목록 페이지 코드가 먼저 보낸 요청이 있으면 그 결과를 이어받습니다.
      return pageParam === ''
        ? takeEarlyRequestOr(queryKey, request)
        : request()
    },
    getNextPageParam: (lastPage) =>
      lastPage.hasNext && lastPage.nextCursor ? lastPage.nextCursor : undefined,
    // 정렬·필터를 바꿔 키가 달라져도 새 목록이 올 때까지 이전 목록을 그대로 보여 줍니다.
    // 그룹이 바뀐 경우(짐작한 그룹이 틀렸거나 그룹을 전환)에는 다른 그룹 물품을 보여 주지 않습니다.
    placeholderData: (previousData, previousQuery) =>
      previousQuery?.queryKey[1] === groupId
        ? keepPreviousData(previousData)
        : undefined,
    staleTime: 0,
    gcTime: 30 * 60 * 1000,
    refetchOnMount: 'always',
    refetchOnWindowFocus: 'always',
    retry: false,
  })
  return { ...query, queryKey }
}
