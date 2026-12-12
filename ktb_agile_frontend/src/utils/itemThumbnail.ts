import { createThumbnail, type ThumbnailOptions } from './thumbnail'
import type { SelectedImage } from '@/types/item'
import { uploadFilesToS3 } from './s3Upload'

// 목록의 112px 이미지에 2배 밀도를 확보하고 원본 비율을 유지합니다.
export const ITEM_THUMBNAIL_MAX_SIZE = 224
export const ITEM_DETAIL_THUMBNAIL_MAX_SIZE = 1280
// 이미지 최적화를 위해 용도별로 WebP 압축 품질을 나눕니다.
export const ITEM_THUMBNAIL_QUALITY = 0.5
export const ITEM_DETAIL_THUMBNAIL_QUALITY = 0.6

export async function createItemThumbnail(
  source: Blob,
  options: Partial<ThumbnailOptions> = {},
): Promise<File> {
  return createThumbnail(source, {
    maxSize: ITEM_THUMBNAIL_MAX_SIZE,
    quality: ITEM_THUMBNAIL_QUALITY,
    fileName: 'item-thumbnail.webp',
    background: '#fff',
    ...options,
  })
}

// 목록용 썸네일(대표 사진 1장)을 만들어 올립니다.
export async function uploadItemThumbnail(
  image: SelectedImage,
): Promise<string> {
  const thumbnail = await createItemThumbnail(await readSource(image))
  const [objectKey] = await uploadFilesToS3([thumbnail])
  return objectKey
}

// 모든 사진의 상세용 썸네일을 동시에 만들고, 업로드 URL을 한 번에 받아 동시에 올립니다.
// 돌려주는 objectKey는 images와 같은 순서입니다.
export async function uploadItemDetailThumbnails(
  images: SelectedImage[],
): Promise<string[]> {
  const thumbnails = await Promise.all(
    images.map(async (image) =>
      createItemThumbnail(await readSource(image), {
        maxSize: ITEM_DETAIL_THUMBNAIL_MAX_SIZE,
        quality: ITEM_DETAIL_THUMBNAIL_QUALITY,
        fileName: 'item-detail-thumbnail.webp',
      }),
    ),
  )
  return uploadFilesToS3(thumbnails)
}

async function readSource(image: SelectedImage): Promise<Blob> {
  if (image.file) return image.file
  // 수정 화면의 기존 이미지도 원본을 교체하지 않고 별도 썸네일만 생성합니다.
  const response = await fetch(image.preview)
  if (!response.ok)
    throw new Error('썸네일용 원본 이미지를 불러오지 못했습니다.')
  return response.blob()
}
