'use client'

import { ITEM_ERRORS } from '@/constants/errors/item'
import axios from 'axios'
import { apiClient } from '@/config/apiClient'
import { useQueryClient } from '@tanstack/react-query'
import { forgetCachedListThumbnail, itemListKeys } from '@/queries/itemList'
import { forgetItemDetailImage } from '@/utils/itemDetailPreview'
import { useEffect, useState } from 'react'
import { useParams, useRouter } from 'next/navigation'
import ModalDefault from '@/components/common/modal/Default'
import ItemRegisterForm from '@/components/item/ItemRegisterForm'
import type { ItemRegisterSubmitContext } from '@/components/item/ItemRegisterForm'
import {
  uploadItemDetailThumbnails,
  uploadItemThumbnail,
} from '@/utils/itemThumbnail'
import { uploadImagesToS3 } from '@/utils/itemImageUpload'
import { API_BASE_URL } from '@/config/api'
import type {
  ItemDetailResponse,
  ItemRegisterFormValues,
  SelectedImage,
} from '@/types/item'
import type { JoinedGroupOption } from '@/types/group'
import styles from '../../register/page.module.css'
import { getAccessTokenOrRedirect } from '@/utils/auth'

export default function ItemEditPage() {
  const { itemId } = useParams<{ itemId: string }>()
  const router = useRouter()
  const queryClient = useQueryClient()
  const [initialValues, setInitialValues] =
    useState<ItemRegisterFormValues | null>(null)
  const [modalMessage, setModalMessage] = useState<string | null>(null)
  const [initialImages, setInitialImages] = useState<SelectedImage[]>([])
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [groups, setGroups] = useState<JoinedGroupOption[]>([])

  useEffect(() => {
    let isMounted = true
    async function loadItemForEdit() {
      const accessToken = getAccessTokenOrRedirect(router)
      if (!accessToken) return

      try {
        const headers = {
          Accept: 'application/json',
        }
        const [itemResponse, groupResponse] = await Promise.all([
          apiClient.get<ItemDetailResponse>(`${API_BASE_URL}/items/${itemId}`, {
            headers,
          }),
          apiClient.get<{ data: { groups: JoinedGroupOption[] } }>(
            '/bff/me/groups',
            { headers: { Accept: 'application/json' } },
          ),
        ])
        if (!isMounted) return
        const item = itemResponse.data.data
        setGroups(groupResponse.data.data.groups)
        setInitialImages(
          item.images
            .toSorted(
              (first, second) =>
                Number(second.imageId === item.thumbnailImageId) -
                  Number(first.imageId === item.thumbnailImageId) ||
                first.displayOrder - second.displayOrder,
            )
            .map((image) => ({
              id: String(image.imageId),
              imageId: image.imageId,
              preview: image.imageUrl,
            })),
        )
        setInitialValues({
          title: item.title,
          content: item.content,
          quantity: item.quantity,
          itemState: item.itemState,
          groupIds: item.groups.map((group) => group.groupId),
          pace: Math.round(item.exchangeUrgencyScore * 100),
          condition: Math.round(item.valueGapToleranceScore * 100),
        })
      } catch (error) {
        if (!isMounted) return
        setModalMessage(
          axios.isAxiosError(error) && error.response?.status === 404
            ? ITEM_ERRORS.NOT_FOUND
            : ITEM_ERRORS.EDIT_LOAD_FAILED,
        )
      }
    }

    void loadItemForEdit()
    return () => {
      isMounted = false
    }
  }, [itemId, router])

  async function handleItemUpdate(
    values: ItemRegisterFormValues,
    context: ItemRegisterSubmitContext,
  ) {
    if (isSubmitting) return
    if (!getAccessTokenOrRedirect(router)) return

    setIsSubmitting(true)
    try {
      // 기존 사진은 imageIds로, 새로 추가한 사진은 업로드 후 objectKeys로 보냅니다.
      // 백엔드는 새 사진을 기존 사진 뒤에 붙이는데, 화면도 새 사진을 항상 뒤에 추가하므로 순서가 같습니다.
      const imageIds: number[] = []
      const newImages: SelectedImage[] = []
      for (const image of context.images) {
        if (image.imageId === undefined) newImages.push(image)
        else imageIds.push(image.imageId)
      }
      const firstImage = context.images[0]
      // 새 사진 원본, 상세용 썸네일, 바뀐 대표 사진의 목록용 썸네일을 동시에 올립니다.
      // 하나라도 실패하면 수정하지 않고, 다시 시도할 때 처음부터 다시 올립니다.
      const [objectKeys, detailThumbnailObjectKeys, thumbnailObjectKey] =
        await Promise.all([
          newImages.length > 0 ? uploadImagesToS3(newImages) : [],
          newImages.length > 0 ? uploadItemDetailThumbnails(newImages) : [],
          firstImage && firstImage.id !== initialImages[0]?.id
            ? uploadItemThumbnail(firstImage)
            : undefined,
        ])
      const imageDetailThumbnails = objectKeys.map((objectKey, index) => ({
        objectKey,
        detailThumbnailObjectKey: detailThumbnailObjectKeys[index],
      }))
      await apiClient.put(
        `${API_BASE_URL}/items/${itemId}`,
        {
          title: values.title,
          content: values.content,
          quantity: values.quantity,
          itemState: values.itemState,
          exchangeUrgencyScore: Number((values.pace / 100).toFixed(2)),
          valueGapToleranceScore: Number((values.condition / 100).toFixed(2)),
          groupIds: values.groupIds,
          imageIds,
          objectKeys,
          imageDetailThumbnails,
          ...(thumbnailObjectKey ? { thumbnailObjectKey } : {}),
        },
        {
          headers: {
            'Content-Type': 'application/json',
            Accept: 'application/json',
          },
        },
      )
      // 상세 화면이 응답 전에 수정 전 사진을 보여 주지 않도록 기억한 사진 주소를 지웁니다.
      forgetItemDetailImage(Number(itemId))
      forgetCachedListThumbnail(queryClient, Number(itemId))
      void queryClient.invalidateQueries({ queryKey: itemListKeys.all })
      router.replace(`/pages/items/${itemId}`)
    } catch (error) {
      // 서버·업로드 요청 오류는 axios 영문 메시지 대신 공통 안내를 보여 줍니다.
      setModalMessage(
        error instanceof Error && !axios.isAxiosError(error)
          ? error.message
          : ITEM_ERRORS.UPDATE_FAILED,
      )
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <section className={styles.page}>
      <header className={styles.header}>
        <button
          className={styles.backButton}
          type="button"
          onClick={() => router.back()}
        >
          <svg viewBox="0 0 24 24">
            <path d="m14.5 5.5-6.5 6.5 6.5 6.5M8 12h12" />
          </svg>
        </button>
        <h1>물건 수정</h1>
      </header>

      {initialValues && (
        <ItemRegisterForm
          key={itemId}
          initialValues={initialValues}
          initialImages={initialImages}
          groups={groups}
          isSubmitting={isSubmitting}
          requireChanges
          submitLabel="수정 완료"
          submittingLabel="수정 중..."
          onSubmit={handleItemUpdate}
          onValidationError={setModalMessage}
        />
      )}

      {modalMessage && (
        <ModalDefault
          message={modalMessage}
          onConfirm={() => {
            if (!initialValues) {
              router.replace('/pages/items')
              return
            }
            setModalMessage(null)
          }}
        />
      )}
    </section>
  )
}
