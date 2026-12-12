import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import axios from 'axios'
import {
  createItemThumbnail,
  uploadItemDetailThumbnails,
  uploadItemThumbnail,
} from './itemThumbnail'
import { createThumbnail } from './thumbnail'
import type { SelectedImage } from '@/types/item'

// apiClient로 보낸 요청도 axios 스파이로 확인합니다.
vi.mock('@/config/apiClient', async () => ({
  apiClient: (await import('axios')).default,
}))

const bitmap = { width: 4000, height: 3000, close: vi.fn() }
let drawImage: ReturnType<typeof vi.fn>
beforeEach(() => {
  bitmap.width = 4000
  bitmap.height = 3000
  drawImage = vi.fn()
  vi.stubGlobal('createImageBitmap', vi.fn().mockResolvedValue(bitmap))
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
    fillStyle: '',
    fillRect: vi.fn(),
    drawImage,
  } as unknown as CanvasRenderingContext2D)
  vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation(
    function (callback, type) {
      callback(new Blob(['thumbnail'], { type }))
    },
  )
})
afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  vi.clearAllMocks()
})

it('원본을 유지하며 긴 변 224px, 화질 0.5, 원본 비율의 WebP를 만든다', async () => {
  const source = new File(['original'], 'original.png', { type: 'image/png' })
  const result = await createItemThumbnail(source)
  expect(drawImage).toHaveBeenCalledWith(bitmap, 0, 0, 224, 168)
  expect(HTMLCanvasElement.prototype.toBlob).toHaveBeenCalledWith(
    expect.any(Function),
    'image/webp',
    0.5,
  )
  expect(result.type).toBe('image/webp')
  expect(result.name).toBe('item-thumbnail.webp')
  expect(HTMLCanvasElement.prototype.toBlob).toHaveBeenCalledOnce()
  expect(source.name).toBe('original.png')
  expect(bitmap.close).toHaveBeenCalledOnce()
})
it.each(['image/png', null])(
  'WebP 생성 실패(%s) 시 다른 형식으로 업로드하지 않는다',
  async (type) => {
    vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation(
      (callback) => callback(type ? new Blob(['unsupported'], { type }) : null),
    )
    await expect(createItemThumbnail(new Blob())).rejects.toThrow(
      'WebP 이미지 변환',
    )
    expect(bitmap.close).toHaveBeenCalledOnce()
  },
)
it('작은 이미지를 확대하지 않는다', async () => {
  bitmap.width = 80
  bitmap.height = 120
  await createItemThumbnail(new Blob())
  expect(drawImage).toHaveBeenCalledWith(bitmap, 0, 0, 80, 120)
})
it('공통 함수에 최대 크기와 품질, 파일명을 지정해 썸네일을 만든다', async () => {
  bitmap.width = 3000
  bitmap.height = 4000
  const result = await createThumbnail(new Blob(), {
    maxSize: 512,
    quality: 0.6,
    fileName: 'profile-thumbnail.webp',
  })
  expect(drawImage).toHaveBeenCalledWith(bitmap, 0, 0, 384, 512)
  expect(HTMLCanvasElement.prototype.toBlob).toHaveBeenCalledWith(
    expect.any(Function),
    'image/webp',
    0.6,
  )
  expect(result.name).toBe('profile-thumbnail.webp')
})
it('물품용 기본 설정도 필요한 옵션만 덮어쓸 수 있다', async () => {
  const result = await createItemThumbnail(new Blob(), {
    maxSize: 400,
    quality: 0.4,
  })
  expect(drawImage).toHaveBeenCalledWith(bitmap, 0, 0, 400, 300)
  expect(HTMLCanvasElement.prototype.toBlob).toHaveBeenCalledWith(
    expect.any(Function),
    'image/webp',
    0.4,
  )
  expect(result.name).toBe('item-thumbnail.webp')
})
it.each([0, -1, 1.5, NaN, Infinity])(
  '잘못된 최대 크기(%s)는 이미지 처리 전에 거부한다',
  async (maxSize) => {
    await expect(createThumbnail(new Blob(), { maxSize })).rejects.toThrow(
      '최대 크기',
    )
    expect(createImageBitmap).not.toHaveBeenCalled()
  },
)
it.each([-0.1, 1.1, NaN, Infinity])(
  '잘못된 품질(%s)은 이미지 처리 전에 거부한다',
  async (quality) => {
    await expect(
      createThumbnail(new Blob(), { maxSize: 224, quality }),
    ).rejects.toThrow('품질')
    expect(createImageBitmap).not.toHaveBeenCalled()
  },
)
it('변환 실패 시 비트맵을 해제한다', async () => {
  vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation(
    (callback) => callback(null),
  )
  await expect(createItemThumbnail(new Blob())).rejects.toThrow(
    'WebP 이미지 변환',
  )
  expect(bitmap.close).toHaveBeenCalledOnce()
})
function mockPresignedUrls() {
  return vi.spyOn(axios, 'post').mockImplementation(async (_url, body) => ({
    data: {
      data: (body as { images: unknown[] }).images.map((_, index) => ({
        uploadUrl: `https://s3.example/upload-${index + 1}`,
        objectKey: `images/1/key-${index + 1}.webp`,
        requiredHeaders: {
          'Content-Type': 'image/webp',
          'x-amz-tagging': 'pending=true',
        },
      })),
    },
  }))
}

it('목록용 썸네일을 WebP로 올리고, 다시 시도하면 처음부터 다시 올린다', async () => {
  const post = mockPresignedUrls()
  const put = vi.spyOn(axios, 'put').mockResolvedValue({})
  const image: SelectedImage = {
    id: 'first',
    preview: 'preview',
    file: new File(['original'], 'original.png'),
  }

  await expect(uploadItemThumbnail(image)).resolves.toBe('images/1/key-1.webp')
  expect(post).toHaveBeenCalledWith(
    expect.stringContaining('/images/presigned-urls'),
    { images: [{ contentType: 'image/webp' }] },
    expect.anything(),
  )
  expect(put).toHaveBeenCalledWith(
    'https://s3.example/upload-1',
    expect.objectContaining({
      name: 'item-thumbnail.webp',
      type: 'image/webp',
    }),
    {
      headers: {
        'Content-Type': 'image/webp',
        'x-amz-tagging': 'pending=true',
      },
    },
  )

  await uploadItemThumbnail(image)
  expect(post).toHaveBeenCalledTimes(2)
  expect(put).toHaveBeenCalledTimes(2)
})

it('기존 대표 이미지로 바뀌면 URL에서 원본을 읽어 썸네일을 만든다', async () => {
  const original = new Blob(['original'])
  const fetchMock = vi
    .fn()
    .mockResolvedValue({ ok: true, blob: async () => original })
  vi.stubGlobal('fetch', fetchMock)
  mockPresignedUrls()
  vi.spyOn(axios, 'put').mockResolvedValue({})
  await uploadItemThumbnail({
    id: 'existing',
    imageId: 2,
    preview: 'https://s3.example/original',
  })
  expect(fetchMock).toHaveBeenCalledWith('https://s3.example/original')
  expect(createImageBitmap).toHaveBeenCalledWith(original)
})

it('모든 사진의 상세용 썸네일을 1280px, 화질 0.6으로 만들고 URL을 한 번에 받아 동시에 올린다', async () => {
  const images: SelectedImage[] = ['first', 'second', 'third'].map((id) => ({
    id,
    preview: id,
    file: new File([id], `${id}.png`, { type: 'image/png' }),
  }))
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

  await expect(uploadItemDetailThumbnails(images)).resolves.toEqual([
    'images/1/key-1.webp',
    'images/1/key-2.webp',
    'images/1/key-3.webp',
  ])
  expect(drawImage).toHaveBeenCalledTimes(3)
  expect(drawImage).toHaveBeenCalledWith(bitmap, 0, 0, 1280, 960)
  expect(HTMLCanvasElement.prototype.toBlob).toHaveBeenCalledWith(
    expect.any(Function),
    'image/webp',
    0.6,
  )
  expect(post).toHaveBeenCalledOnce()
  expect(post).toHaveBeenCalledWith(
    expect.stringContaining('/images/presigned-urls'),
    { images: Array(3).fill({ contentType: 'image/webp' }) },
    expect.anything(),
  )
  expect(put).toHaveBeenCalledTimes(3)
  expect(put).toHaveBeenCalledWith(
    'https://s3.example/upload-3',
    expect.objectContaining({ name: 'item-detail-thumbnail.webp' }),
    expect.anything(),
  )
})

it('상세용 썸네일 중 하나라도 업로드에 실패하면 전체가 실패한다', async () => {
  mockPresignedUrls()
  vi.spyOn(axios, 'put')
    .mockResolvedValueOnce({})
    .mockRejectedValueOnce(new Error('upload failed'))
  const images: SelectedImage[] = ['first', 'second'].map((id) => ({
    id,
    preview: id,
    file: new File([id], `${id}.png`),
  }))
  await expect(uploadItemDetailThumbnails(images)).rejects.toThrow(
    'upload failed',
  )
})
