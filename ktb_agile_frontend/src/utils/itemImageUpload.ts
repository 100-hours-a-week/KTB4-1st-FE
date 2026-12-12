import { ITEM_ERRORS } from '@/constants/errors/item'
import type { SelectedImage } from '@/types/item'
import { convertImageToWebp } from './imageWebp'
import { uploadFilesToS3 } from './s3Upload'

// 원본은 화질을 최대한 유지하면서 WebP로 용량을 줄입니다.
export const ITEM_ORIGINAL_IMAGE_QUALITY = 0.9

// 원본 사진을 모두 WebP로 바꾼 뒤 동시에 올립니다.
// 하나라도 실패하면 전체가 실패하고, 다시 시도할 때 처음부터 다시 올립니다.
export async function uploadImagesToS3(
  images: SelectedImage[],
): Promise<string[]> {
  if (images.length === 0 || images.length > 3) {
    throw new Error(ITEM_ERRORS.IMAGE_COUNT_INVALID)
  }
  if (images.some((image) => !image.file)) {
    throw new Error(ITEM_ERRORS.EXISTING_IMAGE_UPLOAD_UNSUPPORTED)
  }

  const webpFiles = await Promise.all(
    images.map((image) =>
      convertImageToWebp(image.file!, { quality: ITEM_ORIGINAL_IMAGE_QUALITY }),
    ),
  )
  return uploadFilesToS3(webpFiles)
}
