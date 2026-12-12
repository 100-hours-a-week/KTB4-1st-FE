import { afterEach, expect, it, vi } from 'vitest'
import axios from 'axios'
import { ITEM_ERRORS } from '@/constants/errors/item'
import type { SelectedImage } from '@/types/item'
import { convertImageToWebp } from './imageWebp'
import { uploadImagesToS3 } from './itemImageUpload'

// apiClient로 보낸 요청도 axios 스파이로 확인합니다.
vi.mock('@/config/apiClient', async () => ({
  apiClient: (await import('axios')).default,
}))
vi.mock('./imageWebp', () => ({
  convertImageToWebp: vi.fn(
    async (file: File) =>
      new File([file], file.name.replace(/\.\w+$/, '.webp'), {
        type: 'image/webp',
      }),
  ),
}))

afterEach(() => {
  vi.restoreAllMocks()
  vi.clearAllMocks()
})

const images: SelectedImage[] = ['first', 'second', 'third'].map((id) => ({
  id,
  preview: id,
  file: new File([id], `${id}.png`, { type: 'image/png' }),
}))

function mockPresignedUrls(count?: number) {
  return vi.spyOn(axios, 'post').mockImplementation(async (_url, body) => ({
    data: {
      data: (body as { images: unknown[] }).images
        .slice(0, count)
        .map((_, index) => ({
          uploadUrl: `https://s3.example/original-${index + 1}`,
          objectKey: `images/1/original-${index + 1}.webp`,
          requiredHeaders: { 'Content-Type': 'image/webp' },
        })),
    },
  }))
}

it('원본을 모두 WebP로 바꾸고 URL을 한 번에 받아 동시에 올린다', async () => {
  const post = mockPresignedUrls()
  // 모든 PUT이 시작될 때까지 응답을 붙잡아, 차례로 올리면 테스트가 끝나지 않게 한다.
  let releaseUploads = () => {}
  const uploadsReleased = new Promise<void>((resolve) => {
    releaseUploads = resolve
  })
  const put = vi.spyOn(axios, 'put').mockImplementation(async () => {
    if (put.mock.calls.length === images.length) releaseUploads()
    await uploadsReleased
    return {}
  })

  await expect(uploadImagesToS3(images)).resolves.toEqual([
    'images/1/original-1.webp',
    'images/1/original-2.webp',
    'images/1/original-3.webp',
  ])
  expect(convertImageToWebp).toHaveBeenCalledTimes(3)
  expect(convertImageToWebp).toHaveBeenCalledWith(images[0].file, {
    quality: 0.9,
  })
  expect(post).toHaveBeenCalledOnce()
  expect(post).toHaveBeenCalledWith(
    expect.stringContaining('/images/presigned-urls'),
    { images: Array(3).fill({ contentType: 'image/webp' }) },
    expect.anything(),
  )
  expect(put).toHaveBeenNthCalledWith(
    2,
    'https://s3.example/original-2',
    expect.objectContaining({ name: 'second.webp' }),
    { headers: { 'Content-Type': 'image/webp' } },
  )
})

it('발급된 URL 수가 사진 수와 다르면 올리지 않고 실패한다', async () => {
  mockPresignedUrls(2)
  const put = vi.spyOn(axios, 'put').mockResolvedValue({})
  await expect(uploadImagesToS3(images)).rejects.toThrow(
    ITEM_ERRORS.UPLOAD_URL_COUNT_MISMATCH,
  )
  expect(put).not.toHaveBeenCalled()
})

it('하나라도 업로드에 실패하면 전체가 실패하고, 다시 시도하면 모두 다시 올린다', async () => {
  const post = mockPresignedUrls()
  const put = vi
    .spyOn(axios, 'put')
    .mockResolvedValueOnce({})
    .mockRejectedValueOnce(new Error('upload failed'))
    .mockResolvedValue({})

  await expect(uploadImagesToS3(images)).rejects.toThrow('upload failed')
  await expect(uploadImagesToS3(images)).resolves.toHaveLength(3)
  expect(post).toHaveBeenCalledTimes(2)
  expect(put).toHaveBeenCalledTimes(6)
})

it.each([
  [[], ITEM_ERRORS.IMAGE_COUNT_INVALID],
  [
    [...images, { ...images[0], id: 'fourth' }],
    ITEM_ERRORS.IMAGE_COUNT_INVALID,
  ],
  [
    [{ id: 'existing', imageId: 1, preview: 'url' }],
    ITEM_ERRORS.EXISTING_IMAGE_UPLOAD_UNSUPPORTED,
  ],
])(
  '올릴 수 없는 사진 목록은 요청 전에 거부한다 (%#)',
  async (input, message) => {
    const post = vi.spyOn(axios, 'post')
    await expect(uploadImagesToS3(input as SelectedImage[])).rejects.toThrow(
      message,
    )
    expect(post).not.toHaveBeenCalled()
  },
)
