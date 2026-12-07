import { cleanup, render, screen } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import axios from 'axios'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { ItemSort, ItemState } from '@/types/item'
import { clearEarlyRequests } from './earlyRequest'
import { useItemList } from './itemList'
import { startItemListRequests } from './itemListEarlyRequests'
import { useJoinedGroups } from './joinedGroups'

vi.mock('@/config/apiClient', async () => ({
  apiClient: (await import('axios')).default,
}))

let client: QueryClient
const router = { replace: vi.fn() }

const groupsResponse = {
  data: { data: { groups: [{ groupId: 3, groupName: '그룹 3' }] } },
}
const itemsResponse = (title: string) => ({
  data: {
    data: {
      items: [{ itemId: 1, title }],
      nextCursor: null,
      hasNext: false,
    },
  },
})

function mockApi(itemTitle = '물품') {
  return vi
    .spyOn(axios, 'get')
    .mockImplementation(async (url: string) =>
      url === '/bff/me/groups' ? groupsResponse : itemsResponse(itemTitle),
    )
}

function ItemListScreen({
  groupId,
  sort = 'latest',
  itemState = null,
}: {
  groupId: number
  sort?: ItemSort
  itemState?: ItemState | null
}) {
  const groups = useJoinedGroups()
  const items = useItemList(groupId, router, sort, itemState)
  const title = items.data?.pages[0]?.items[0]?.title
  return (
    <p>
      {groups.data && title
        ? `${groups.data[0]?.groupName}:${title}`
        : '로딩'}
    </p>
  )
}

function renderScreen(props: Parameters<typeof ItemListScreen>[0]) {
  return render(
    <QueryClientProvider client={client}>
      <ItemListScreen {...props} />
    </QueryClientProvider>,
  )
}

beforeEach(() => {
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  window.history.replaceState({}, '', '/pages/items')
  window.sessionStorage.setItem('accessToken', 'test-token')
})

afterEach(() => {
  cleanup()
  client.clear()
  clearEarlyRequests()
  window.sessionStorage.clear()
  window.history.replaceState({}, '', '/')
  vi.restoreAllMocks()
})

it('물품 목록 주소가 아니면 요청하지 않는다', () => {
  const get = mockApi()
  window.history.replaceState({}, '', '/pages/mypage')

  startItemListRequests(() => 3)

  expect(get).not.toHaveBeenCalled()
})

it('로그인 토큰이 없으면 요청하지 않는다', () => {
  const get = mockApi()
  window.sessionStorage.removeItem('accessToken')

  startItemListRequests(() => 3)

  expect(get).not.toHaveBeenCalled()
})

it('짐작할 그룹이 없으면 가입 그룹만 요청한다', () => {
  const get = mockApi()

  startItemListRequests(() => null)

  expect(get).toHaveBeenCalledTimes(1)
  expect(get).toHaveBeenCalledWith('/bff/me/groups', expect.anything())
})

it('마지막 목록의 정렬·필터로 요청한다', () => {
  const get = mockApi()
  window.sessionStorage.setItem(
    'item-list:v3:position',
    JSON.stringify({
      groupId: 3,
      sort: 'recommended',
      itemState: 'AVAILABLE',
      scrollY: 0,
    }),
  )

  startItemListRequests(() => 3)

  expect(get).toHaveBeenCalledWith(
    expect.stringContaining('/items/recommendations'),
    expect.objectContaining({
      params: expect.objectContaining({ groupId: 3, itemState: 'AVAILABLE' }),
    }),
  )
})

it('페이지가 같은 그룹·정렬·필터로 조회하면 먼저 보낸 요청을 이어받아 다시 요청하지 않는다', async () => {
  const get = mockApi()

  startItemListRequests(() => 3)
  renderScreen({ groupId: 3 })

  await screen.findByText('그룹 3:물품')
  expect(get).toHaveBeenCalledTimes(2)
})

it('페이지가 다른 그룹으로 조회하면 물품은 원래대로 다시 요청한다', async () => {
  const get = mockApi()

  startItemListRequests(() => 3)
  renderScreen({ groupId: 4 })

  await screen.findByText('그룹 3:물품')
  expect(get).toHaveBeenCalledTimes(3)
  expect(get).toHaveBeenLastCalledWith(
    expect.stringContaining('/groups/4/items'),
    expect.anything(),
  )
})

it('먼저 보낸 물품 요청이 실패하면 원래대로 다시 요청한다', async () => {
  const get = mockApi('다시 받은 물품')
  get.mockImplementationOnce(async () => groupsResponse)
  get.mockImplementationOnce(async () => {
    throw new Error('실패')
  })

  startItemListRequests(() => 3)
  renderScreen({ groupId: 3 })

  await screen.findByText('그룹 3:다시 받은 물품')
  expect(get).toHaveBeenCalledTimes(3)
})

it('이어받은 뒤 다시 조회하면 새로 요청한다', async () => {
  const get = mockApi()

  startItemListRequests(() => 3)
  renderScreen({ groupId: 3 })
  await screen.findByText('그룹 3:물품')

  get.mockImplementation(async (url: string) =>
    url === '/bff/me/groups' ? groupsResponse : itemsResponse('새 물품'),
  )
  await client.refetchQueries()

  await screen.findByText('그룹 3:새 물품')
  expect(get).toHaveBeenCalledTimes(4)
})
