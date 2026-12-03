import { cleanup, render, screen } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import axios from 'axios'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import {
  joinedGroupKeys,
  useHasJoinedGroup,
  useJoinedGroups,
} from './joinedGroups'

vi.mock('@/config/apiClient', async () => ({
  apiClient: (await import('axios')).default,
}))

let client: QueryClient

function GroupNames() {
  const { data } = useJoinedGroups()
  if (!data) return <p>로딩</p>
  if (data.length === 0) return <p>가입한 그룹 없음</p>
  return <p>{data.map((group) => group.groupName).join(',')}</p>
}

function JoinedFlag() {
  const { hasJoinedGroup } = useHasJoinedGroup()
  return (
    <p>{hasJoinedGroup === undefined ? '확인 중' : String(hasJoinedGroup)}</p>
  )
}

beforeEach(() => {
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  window.sessionStorage.setItem('accessToken', 'test-token')
})

afterEach(() => {
  cleanup()
  client.clear()
  window.sessionStorage.clear()
  vi.restoreAllMocks()
})

it('목록과 하단 메뉴가 함께 그려져도 가입 그룹은 한 번만 조회한다', async () => {
  const get = vi.spyOn(axios, 'get').mockResolvedValue({
    data: {
      data: {
        groups: [{ groupId: 1, groupName: '그룹 1', memberCount: 3 }],
        nextCursor: null,
        hasNext: false,
      },
      error: null,
    },
  })

  render(
    <QueryClientProvider client={client}>
      <GroupNames />
      <JoinedFlag />
    </QueryClientProvider>,
  )

  await screen.findByText('그룹 1')
  expect(screen.getByText('true')).toBeDefined()
  expect(get).toHaveBeenCalledTimes(1)
  expect(get).toHaveBeenCalledWith('/bff/me/groups', expect.anything())
  // 화면에서 쓰는 id와 이름만 캐시에 남깁니다.
  expect(client.getQueryData(joinedGroupKeys.user('test-token'))).toEqual([
    { groupId: 1, groupName: '그룹 1' },
  ])
})

it('그룹을 가입·탈퇴할 때 쓰는 전체 키로 무효화하면 사용자별 목록도 다시 조회한다', async () => {
  const get = vi
    .spyOn(axios, 'get')
    .mockResolvedValueOnce({
      data: { data: { groups: [], nextCursor: null, hasNext: false } },
    })
    .mockResolvedValueOnce({
      data: {
        data: {
          groups: [{ groupId: 2, groupName: '새 그룹' }],
          nextCursor: null,
          hasNext: false,
        },
      },
    })

  render(
    <QueryClientProvider client={client}>
      <GroupNames />
    </QueryClientProvider>,
  )
  await screen.findByText('가입한 그룹 없음')
  await client.invalidateQueries({ queryKey: joinedGroupKeys.all })

  await screen.findByText('새 그룹')
  expect(get).toHaveBeenCalledTimes(2)
})
