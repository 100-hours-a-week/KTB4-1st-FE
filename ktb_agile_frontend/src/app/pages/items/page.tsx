'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type MouseEvent,
} from 'react'
import Navbar from '@/components/common/navbar/Navbar'
import IntentPrefetchLink from '@/components/common/IntentPrefetchLink'
import ChatbotButton from '@/components/common/chatbot/ChatbotButton'
import FloatingInquiryButton from '@/components/common/inquiry/FloatingInquiryButton'
import ItemCardList from '@/components/item/ItemCardList'
import ItemAvailableFilterButton from '@/components/item/ItemAvailableFilterButton'
import ItemSortDropdown from '@/components/item/ItemSortDropdown'
import Loading from '@/components/common/Loading'
import { useElasticPull } from '@/hooks/useElasticPull'
import { useQueryClient } from '@tanstack/react-query'
import { itemListKeys, useItemList } from '@/queries/itemList'
import { useJoinedGroups } from '@/queries/joinedGroups'
import { startItemListRequests } from '@/queries/itemListEarlyRequests'
import type { JoinedGroupOption } from '@/types/group'
import type { ItemSort, ItemState } from '@/types/item'
import { getCurrentGroupId, setCurrentGroupId } from '@/utils/currentGroup'
import {
  clearItemListSession,
  readLastItemListSession,
  removeLegacySnapshots,
  saveItemListSession,
  type ItemListSnapshot,
} from '@/utils/itemListSession'
import styles from './page.module.css'

// 알림 모달은 종 버튼을 눌러야 쓰므로 첫 화면 JS에서 뺍니다.
// 불러오는 함수를 하나로 두어야 미리 받은 파일을 그대로 씁니다.
// import()를 따로 쓰면 같은 내용의 파일이 두 개 생겨 두 번 받습니다.
const loadNotificationModal = () =>
  import('@/components/common/modal/NotificationModal')
const NotificationModal = lazy(loadNotificationModal)
// 종 버튼을 누르려는 순간 미리 받아, 눌렀을 때 바로 뜨게 합니다.
function preloadNotificationModal() {
  void loadNotificationModal()
}

const toGroupId = (value: unknown) =>
  Number.isSafeInteger(value) && (value as number) > 0
    ? (value as number)
    : null

/**
 * 가입 그룹 목록 없이 바로 읽을 수 있는 값으로 보여 줄 그룹을 짐작합니다.
 * chooseGroupId와 같은 순서(URL → 마지막 목록 → 현재 그룹)이며, 물품 요청을 그룹 조회와 함께 시작하는 데 씁니다.
 * 가입 여부는 확인하지 않으므로 그룹 목록이 오면 chooseGroupId로 다시 확인해야 합니다.
 */
function readHintGroupId() {
  return (
    toGroupId(
      Number(new URLSearchParams(window.location.search).get('groupId')),
    ) ??
    toGroupId(readLastItemListSession()?.groupId) ??
    toGroupId(getCurrentGroupId())
  )
}

// 이 파일이 실행되는 순간(페이지를 그리기 전) 그룹·물품 첫 요청을 시작합니다.
// 페이지는 처음에 같은 그룹(readHintGroupId)·정렬·필터로 조회하므로 그 결과를 이어받습니다.
startItemListRequests(readHintGroupId)

function chooseGroupId(groups: JoinedGroupOption[]) {
  const requestedGroupId = Number(
    new URLSearchParams(window.location.search).get('groupId'),
  )
  const lastGroupId = readLastItemListSession()?.groupId
  const currentGroupId = getCurrentGroupId()
  return (
    groups.find((group) => group.groupId === requestedGroupId)?.groupId ??
    groups.find((group) => group.groupId === lastGroupId)?.groupId ??
    groups.find((group) => group.groupId === currentGroupId)?.groupId ??
    groups[0]?.groupId ??
    null
  )
}

export default function ItemList() {
  const queryClient = useQueryClient()
  // 가입 그룹 조회는 TanStack Query에 맡겨 하단 메뉴(Navbar)와 같은 요청·캐시를 함께 씁니다.
  const { data: groupData, isPending: isLoadingGroups } = useJoinedGroups()
  const joinedGroups = groupData ?? []
  // 그룹 목록이 오기 전에는 짐작한 그룹으로 물품 조회를 먼저 시작합니다(화면에는 확인 후에만 표시).
  const [selectedGroupId, setSelectedGroupId] = useState<number | null>(() =>
    typeof window === 'undefined'
      ? null
      : groupData
        ? chooseGroupId(groupData)
        : readHintGroupId(),
  )
  // 가입 그룹 목록으로 선택 그룹을 확인했는지. 확인 전에는 미리 받은 물품을 그리지 않습니다.
  const isGroupVerified = groupData !== undefined
  const verifiedGroupId = isGroupVerified ? selectedGroupId : null
  // 그룹 목록이 새로 도착하면 그 목록 기준으로 선택 그룹을 다시 정합니다.
  // 짐작한 그룹과 다르면 키가 바뀌어 올바른 그룹으로 다시 조회하고, 짐작한 결과는 쓰지 않습니다.
  const [syncedGroupData, setSyncedGroupData] = useState(groupData)
  if (groupData !== syncedGroupData) {
    setSyncedGroupData(groupData)
    if (groupData) setSelectedGroupId(chooseGroupId(groupData))
  }
  const snapshotRef = useRef<ItemListSnapshot | null>(null)
  const leavingRef = useRef(false)
  const restoringRef = useRef(true)
  const [refreshError, setRefreshError] = useState(false)
  const [isGroupMenuOpen, setGroupMenuOpen] = useState(false)
  const [isSortMenuOpen, setSortMenuOpen] = useState(false)
  const [isNotificationModalOpen, setNotificationModalOpen] = useState(false)
  const [sort, setSort] = useState<ItemSort>(
    () => readLastItemListSession()?.sort ?? 'latest',
  )
  // 거래 가능한 물품만 보기 필터. 정렬처럼 돌아왔을 때 복원됩니다.
  const [itemState, setItemState] = useState<ItemState | null>(
    () => readLastItemListSession()?.itemState ?? null,
  )

  const dropdownRef = useRef<HTMLDivElement>(null)
  const router = useRouter()
  const selectedGroup =
    joinedGroups.find((group) => group.groupId === selectedGroupId) ?? null
  const {
    data,
    queryKey,
    isPending,
    isPlaceholderData,
    isFetching,
    isFetchingNextPage,
    isFetchNextPageError,
    isError,
    hasNextPage,
    fetchNextPage,
    refetch,
  } = useItemList(selectedGroupId, router, sort, itemState)
  const items = useMemo(
    () => data?.pages.flatMap((page) => page.items) ?? [],
    [data],
  )
  const isLoadingItems = selectedGroupId !== null && isPending
  const refreshItems = useCallback(
    async (signal: AbortSignal) => {
      if (selectedGroupId === null || signal.aborted) return
      setRefreshError(false)
      const cancel = () => {
        void queryClient.cancelQueries({ queryKey, exact: true })
      }
      signal.addEventListener('abort', cancel, { once: true })
      try {
        const result = await refetch()
        if (!signal.aborted) setRefreshError(result.isError)
      } finally {
        signal.removeEventListener('abort', cancel)
      }
    },
    [selectedGroupId, queryClient, queryKey, refetch],
  )
  const {
    contentRef: pullContentRef,
    pullProgress,
    isRefreshing,
  } = useElasticPull(
    !isLoadingGroups &&
      !isLoadingItems &&
      !isGroupMenuOpen &&
      !isSortMenuOpen &&
      !isNotificationModalOpen &&
      selectedGroupId !== null,
    refreshItems,
  )
  const searchHref = `/pages/search?${new URLSearchParams({
    groups: JSON.stringify(joinedGroups),
    ...(verifiedGroupId === null ? {} : { groupId: String(verifiedGroupId) }),
  })}`

  // 화면에 들어오기 전부터 캐시에 있던 목록만 위치를 복원합니다.
  // 그룹 확인 전에 미리 받은 첫 페이지는 새로 받은 목록이므로 이전 스크롤 위치를 적용하지 않습니다.
  const [listsCachedOnMount] = useState(
    () =>
      new Set(
        queryClient
          .getQueriesData({ queryKey: itemListKeys.all })
          .filter(([, cached]) => cached !== undefined)
          .map(([key]) => JSON.stringify(key)),
      ),
  )
  const initialPosition = useMemo(() => {
    const saved = readLastItemListSession()
    const cached = queryClient.getQueryData(queryKey)
    const canRestore = Boolean(
      cached &&
      listsCachedOnMount.has(JSON.stringify(queryKey)) &&
      saved?.groupId === verifiedGroupId &&
      saved.sort === sort &&
      (saved.itemState ?? null) === itemState,
    )
    return {
      // 그룹 확인 전에는 저장 위치를 건드리지 않습니다(chooseGroupId가 마지막 목록 그룹을 읽어야 합니다).
      groupId: verifiedGroupId,
      sort,
      itemState,
      scrollY: canRestore && saved ? saved.scrollY : 0,
      discardSaved: Boolean(saved && !canRestore),
    }
  }, [
    verifiedGroupId,
    listsCachedOnMount,
    queryClient,
    queryKey,
    sort,
    itemState,
  ])
  useLayoutEffect(() => {
    if (initialPosition.groupId === null) return
    if (initialPosition.discardSaved) clearItemListSession()
    snapshotRef.current = {
      groupId: initialPosition.groupId,
      sort: initialPosition.sort,
      ...(initialPosition.itemState
        ? { itemState: initialPosition.itemState }
        : {}),
      scrollY: initialPosition.scrollY,
    }
    restoringRef.current = true
    // 캐시된 카드는 이미 DOM에 있으므로 첫 화면이 그려지기 전에 복원합니다.
    window.scrollTo({ top: initialPosition.scrollY, behavior: 'instant' })
    restoringRef.current = false
    const frame = requestAnimationFrame(() => {
      if (window.scrollY !== initialPosition.scrollY) {
        window.scrollTo({ top: initialPosition.scrollY, behavior: 'instant' })
      }
    })
    return () => cancelAnimationFrame(frame)
  }, [initialPosition])

  const saveCurrentList = useCallback(() => {
    const snapshot = snapshotRef.current
    if (!snapshot) return
    if (!restoringRef.current && !leavingRef.current)
      snapshot.scrollY = window.scrollY
    saveItemListSession(snapshot)
  }, [])

  useEffect(() => {
    leavingRef.current = false
    const trackScroll = () => {
      if (snapshotRef.current && !restoringRef.current && !leavingRef.current) {
        snapshotRef.current.scrollY = window.scrollY
      }
    }
    const saveOnLeave = () => {
      if (snapshotRef.current) saveItemListSession(snapshotRef.current)
    }
    const resume = () => {
      leavingRef.current = false
    }
    window.addEventListener('scroll', trackScroll, { passive: true })
    window.addEventListener('pagehide', saveOnLeave)
    window.addEventListener('pageshow', resume)
    return () => {
      saveOnLeave()
      window.removeEventListener('scroll', trackScroll)
      window.removeEventListener('pagehide', saveOnLeave)
      window.removeEventListener('pageshow', resume)
    }
  }, [])

  const handleNavigate = (event: MouseEvent<HTMLElement>) => {
    const link = (event.target as Element).closest<HTMLAnchorElement>('a[href]')
    if (
      !link ||
      event.button !== 0 ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey ||
      link.target === '_blank' ||
      link.hasAttribute('download') ||
      new URL(link.href).pathname === window.location.pathname
    )
      return
    saveCurrentList()
    leavingRef.current = true
  }

  useEffect(() => {
    removeLegacySnapshots()
  }, [])

  useEffect(() => {
    if (groupData?.length !== 0) return

    // 가입한 그룹이 없으면 예전 그룹 값을 모두 지워, 다음 진입 때 쓸모없는 물품 요청을 미리 보내지 않게 합니다.
    setCurrentGroupId(0)
    clearItemListSession()
    const url = new URL(window.location.href)
    if (url.searchParams.has('groupId')) {
      url.searchParams.delete('groupId')
      router.replace(`${url.pathname}${url.search}${url.hash}`, {
        scroll: false,
      })
    }
  }, [groupData, router])

  useEffect(() => {
    // 짐작한 그룹은 가입 여부를 확인한 뒤에만 현재 그룹과 주소에 반영합니다.
    if (verifiedGroupId === null) return

    const groupId = verifiedGroupId
    setCurrentGroupId(groupId)
    const url = new URL(window.location.href)
    if (url.searchParams.get('groupId') !== String(groupId)) {
      url.searchParams.set('groupId', String(groupId))
      router.replace(`${url.pathname}${url.search}${url.hash}`, {
        scroll: false,
      })
    }
  }, [verifiedGroupId, router])

  // 정렬이나 필터를 바꾸면 저장된 위치를 버리고 해당 목록의 첫 페이지부터 다시 조회합니다.
  const changeList = (nextSort: ItemSort, nextItemState: ItemState | null) => {
    clearItemListSession()
    snapshotRef.current = null
    restoringRef.current = true
    // 무효화만 하면 누적된 모든 페이지가 재조회되므로 대상 캐시를 비웁니다.
    queryClient.removeQueries({
      queryKey: itemListKeys.list(
        selectedGroupId,
        queryKey[2],
        nextSort,
        nextItemState,
      ),
      exact: true,
    })
    window.scrollTo({ top: 0, behavior: 'instant' })
    setRefreshError(false)
    setSort(nextSort)
    setItemState(nextItemState)
  }

  const loadMore = useCallback(() => {
    if (
      restoringRef.current ||
      !hasNextPage ||
      queryClient.isFetching({ queryKey, exact: true })
    )
      return
    void fetchNextPage({ cancelRefetch: false })
  }, [hasNextPage, queryClient, queryKey, fetchNextPage])

  useEffect(() => {
    if (!isGroupMenuOpen) return

    const closeOnOutsideClick = (event: PointerEvent) => {
      if (!dropdownRef.current?.contains(event.target as Node)) {
        setGroupMenuOpen(false)
      }
    }

    document.addEventListener('pointerdown', closeOnOutsideClick)

    return () => {
      document.removeEventListener('pointerdown', closeOnOutsideClick)
    }
  }, [isGroupMenuOpen])

  return (
    <section className={styles.page} onClickCapture={handleNavigate}>
      <header className={styles.header}>
        <div className={styles.headerInner}>
          {isLoadingGroups ? null : selectedGroup ? (
            <div className={styles.groupDropdown} ref={dropdownRef}>
              <button
                className={styles.groupTrigger}
                type="button"
                onClick={() => setGroupMenuOpen((open) => !open)}
              >
                <span className={styles.groupName}>
                  {selectedGroup.groupName}
                </span>
              </button>
              {isGroupMenuOpen && (
                <div className={styles.groupMenu}>
                  <ul className={styles.groupList}>
                    {joinedGroups.map((group) => (
                      <li key={group.groupId}>
                        <button
                          className={`${styles.groupOption} ${
                            group.groupId === selectedGroup.groupId
                              ? styles.selected
                              : ''
                          }`}
                          type="button"
                          onClick={() => {
                            if (group.groupId !== selectedGroupId) {
                              clearItemListSession()
                              snapshotRef.current = null
                              restoringRef.current = true
                              // 그룹 전환은 첫 페이지부터 다시 시작합니다.
                              queryClient.removeQueries({
                                queryKey: itemListKeys.group(group.groupId),
                              })
                              window.scrollTo({ top: 0, behavior: 'instant' })
                              setSelectedGroupId(group.groupId)
                            }
                            setGroupMenuOpen(false)
                          }}
                        >
                          {group.groupName}
                        </button>
                      </li>
                    ))}
                  </ul>
                  <Link className={styles.groupPageLink} href="/pages/groups">
                    그룹 페이지로 이동 &gt;
                  </Link>
                </div>
              )}
            </div>
          ) : (
            <Link className={styles.joinLink} href="/pages/groups">
              그룹 가입
            </Link>
          )}
          <div className={styles.headerActions}>
            {/* 첫 화면에 항상 보이는 버튼이라, 누르려는 순간에만 검색 페이지를 미리 받습니다. */}
            <IntentPrefetchLink
              className={styles.iconButton}
              href={searchHref}
              aria-label="물품 검색"
            >
              <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <circle cx="10.8" cy="10.8" r="6.8" />
                <path d="m16 16 4.5 4.5" />
              </svg>
            </IntentPrefetchLink>
            <button
              className={styles.iconButton}
              type="button"
              aria-label="알림"
              title="알림"
              aria-haspopup="dialog"
              aria-expanded={isNotificationModalOpen}
              onClick={() => setNotificationModalOpen(true)}
              onTouchStart={preloadNotificationModal}
              onMouseEnter={preloadNotificationModal}
              onFocus={preloadNotificationModal}
            >
              <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9" />
                <path d="M10 21h4" />
              </svg>
            </button>
          </div>
        </div>
      </header>
      <div ref={pullContentRef} className={styles.pullContent}>
        <div className={styles.listToolbar}>
          <ItemAvailableFilterButton
            pressed={itemState === 'AVAILABLE'}
            onToggle={(pressed) =>
              changeList(sort, pressed ? 'AVAILABLE' : null)
            }
          />
          <ItemSortDropdown
            isOpen={isSortMenuOpen}
            onOpenChange={setSortMenuOpen}
            value={sort}
            onChange={(nextSort) => {
              if (nextSort === sort) return
              changeList(nextSort, itemState)
            }}
          />
        </div>
        {(pullProgress > 0 || isRefreshing) && (
          <div className={styles.pullIndicator}>
            <Loading progress={isRefreshing ? undefined : pullProgress} />
          </div>
        )}
        {/* 짐작한 그룹 요청의 오류(가입하지 않은 그룹 등)는 확인 전이라 표시하지 않습니다. */}
        {isGroupVerified && isError && (!data || isPlaceholderData) && (
          <button type="button" onClick={() => void refetch()}>
            목록 다시 불러오기
          </button>
        )}
        {refreshError && (
          <p role="alert" className={styles.refreshError}>
            새로고침하지 못했습니다. 다시 당겨서 시도해주세요.
          </p>
        )}
        {isLoadingGroups ||
        isLoadingItems ||
        (selectedGroup && items.length > 0) ? (
          <ItemCardList
            key={`${verifiedGroupId}-${sort}`}
            className={styles.itemList}
            isLoading={isLoadingGroups || isLoadingItems}
            isLoadingMore={isFetchingNextPage && hasNextPage}
            items={items}
            onLoadMore={
              !isRefreshing &&
              hasNextPage &&
              !isFetching &&
              !isFetchNextPageError
                ? loadMore
                : undefined
            }
          />
        ) : (
          <div className={styles.emptyState}>
            <h1 className={styles.emptyTitle}>
              {selectedGroup
                ? '등록된 물건이 없습니다.'
                : '그룹에 가입하지 않았습니다.'}
            </h1>
            <p className={styles.emptyDescription}>
              {selectedGroup
                ? `${selectedGroup.groupName}에 첫 물건을 등록해보세요.`
                : '그룹에 가입해서 물품들을 구경해보아요.'}
            </p>
          </div>
        )}
        {!isLoadingItems && isFetchNextPageError && (
          <button type="button" onClick={loadMore}>
            다시 불러오기
          </button>
        )}
      </div>
      <Navbar />
      {isNotificationModalOpen && (
        <Suspense fallback={null}>
          <NotificationModal onClose={() => setNotificationModalOpen(false)} />
        </Suspense>
      )}
      <FloatingInquiryButton />
      <ChatbotButton />
    </section>
  )
}
