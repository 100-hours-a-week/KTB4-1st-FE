import { apiClient } from '@/config/apiClient'
import { useQuery } from '@tanstack/react-query'
import type { JoinedGroupListResponse, JoinedGroupOption } from '@/types/group'
import { getAccessToken, getCurrentUserId } from '@/utils/tokenStore'

export const joinedGroupKeys = {
  all: ['me', 'groups'] as const,
  // 같은 탭에서 다른 계정으로 바뀌어도 이전 사용자의 그룹을 보여 주지 않도록 사용자별로 나눕니다.
  user: (userId: number | string | null) => ['me', 'groups', userId] as const,
}

/**
 * 가입한 그룹 목록을 조회합니다.
 * 같은 키를 쓰는 화면(물품 목록, 하단 메뉴 등)이 동시에 그려져도 요청은 한 번만 나갑니다.
 */
export function useJoinedGroups() {
  const userId = getCurrentUserId() ?? getAccessToken()
  return useQuery({
    queryKey: joinedGroupKeys.user(userId),
    queryFn: async ({ signal }): Promise<JoinedGroupOption[]> => {
      const response = await apiClient.get<JoinedGroupListResponse>(
        '/bff/me/groups',
        { headers: { Accept: 'application/json' }, signal },
      )
      return (response.data.data?.groups ?? []).map(
        ({ groupId, groupName }) => ({ groupId, groupName }),
      )
    },
  })
}

//가입한 그룹이 하나라도 있는지 확인함 (확인 전에는 undefined)
export function useHasJoinedGroup() {
  const { data, isFetching } = useJoinedGroups()

  return {
    hasJoinedGroup: data === undefined ? undefined : data.length > 0,
    isFetching,
  }
}
