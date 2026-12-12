import { mkdir, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { expect, test, type Page, type Request } from '@playwright/test'

// 물품 등록 시 사진 업로드에 걸리는 시간을 같은 조건에서 반복 측정한다.
// 네트워크는 고정 지연 응답으로 바꿔, 전후 차이가 요청 구조에서만 나오게 한다.
//   실행: npx playwright test e2e/item-upload-timing.spec.ts
//   환경 변수: UPLOAD_TIMING_LABEL(결과 파일 이름), UPLOAD_TIMING_RUNS(측정 횟수, 기본 5)

const PRESIGNED_DELAY_MS = 200
const S3_PUT_DELAY_MS = 500
const RUNS = Number(process.env.UPLOAD_TIMING_RUNS || 5)
const LABEL = process.env.UPLOAD_TIMING_LABEL || 'current'
const APP_ORIGIN = 'http://127.0.0.1:3000'
const UPLOAD_PATH = '/__upload-timing/'
const PHOTO_PATH = path.join(process.cwd(), 'public', 'fox_login_error.png')
const GROUP_NAME = '업로드 측정 그룹'

type RequestTiming = { kind: 'presigned' | 'put'; start: number; end: number }

type RunResult = {
  totalMs: number
  uploadPhaseMs: number
  presignedCount: number
  putCount: number
  maxConcurrentPuts: number
  putDurationsMs: number[]
}

const corsHeaders = {
  'Access-Control-Allow-Origin': APP_ORIGIN,
  'Access-Control-Allow-Credentials': 'true',
  'Access-Control-Allow-Headers': '*',
  'Access-Control-Allow-Methods': 'GET, POST, PUT, OPTIONS',
}

function wait(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

function median(values: number[]) {
  const sorted = [...values].sort((a, b) => a - b)
  const middle = Math.floor(sorted.length / 2)
  return sorted.length % 2
    ? sorted[middle]
    : (sorted[middle - 1] + sorted[middle]) / 2
}

function maxConcurrent(timings: RequestTiming[]) {
  const edges = timings.flatMap((timing) => [
    { at: timing.start, delta: 1 },
    { at: timing.end, delta: -1 },
  ])
  // 같은 시각이면 끝난 요청을 먼저 빼서, 이어진 요청을 동시로 세지 않는다.
  edges.sort((a, b) => a.at - b.at || a.delta - b.delta)
  let current = 0
  let max = 0
  for (const edge of edges) {
    current += edge.delta
    max = Math.max(max, current)
  }
  return max
}

async function mockApis(page: Page) {
  await page.addInitScript(() =>
    sessionStorage.setItem('accessToken', 'upload-timing-test'),
  )
  await page.route('**/*clarity.ms/**', (route) => route.abort())
  await page.route('**/bff/me/groups', (route) =>
    route.fulfill({
      json: { data: { groups: [{ groupId: 1, groupName: GROUP_NAME }] } },
    }),
  )
  await page.route('**/images/presigned-urls', async (route) => {
    if (route.request().method() === 'OPTIONS') {
      return route.fulfill({ status: 204, headers: corsHeaders })
    }
    const body = route.request().postDataJSON() as {
      images: { contentType: string }[]
    }
    await wait(PRESIGNED_DELAY_MS)
    await route.fulfill({
      headers: corsHeaders,
      json: {
        data: body.images.map((image) => {
          const objectKey = `items/${crypto.randomUUID()}.webp`
          return {
            uploadUrl: `${APP_ORIGIN}${UPLOAD_PATH}${objectKey}?X-Amz-Signature=test`,
            objectKey,
            expiresInSeconds: 600,
            requiredHeaders: { 'Content-Type': image.contentType },
          }
        }),
      },
    })
  })
  await page.route(`**${UPLOAD_PATH}**`, async (route) => {
    await wait(S3_PUT_DELAY_MS)
    await route.fulfill({ status: 200, body: '' })
  })
  await page.route(
    (url) => url.port === '8080' && url.pathname === '/items',
    async (route) => {
      if (route.request().method() === 'OPTIONS') {
        return route.fulfill({ status: 204, headers: corsHeaders })
      }
      await route.fulfill({
        status: 201,
        headers: corsHeaders,
        json: { data: { itemId: 1 } },
      })
    },
  )
}

async function measureOnce(page: Page, photo: Buffer): Promise<RunResult> {
  await mockApis(page)
  await page.goto('/pages/items/register')

  await page.locator('input[type="file"]').setInputFiles(
    [1, 2, 3].map((index) => ({
      name: `upload-timing-${index}.png`,
      mimeType: 'image/png',
      buffer: photo,
    })),
  )
  await expect(page.getByText('3/3')).toBeVisible()
  await page.getByPlaceholder('예: 게시글 제목').fill('업로드 측정 물품')
  await page
    .getByPlaceholder('예: 게시글 내용')
    .fill('업로드 시간을 측정합니다.')
  await page.getByPlaceholder('1 이상의 정수').fill('1')
  await page.getByRole('button', { name: GROUP_NAME }).click()

  const submit = page.getByRole('button', { name: '등록 완료', exact: true })
  await expect(submit).toBeEnabled()

  const timings: RequestTiming[] = []
  const pending = new Map<Request, RequestTiming>()
  page.on('request', (request) => {
    const url = request.url()
    const kind = url.includes(UPLOAD_PATH)
      ? 'put'
      : url.includes('/images/presigned-urls') && request.method() === 'POST'
        ? 'presigned'
        : null
    if (kind) pending.set(request, { kind, start: performance.now(), end: 0 })
  })
  page.on('requestfinished', (request) => {
    const timing = pending.get(request)
    if (!timing) return
    timing.end = performance.now()
    timings.push(timing)
  })

  const itemRequest = page.waitForRequest(
    (request) =>
      request.method() === 'POST' &&
      new URL(request.url()).pathname === '/items',
    { timeout: 60_000 },
  )
  const clickedAt = performance.now()
  await submit.click()
  await itemRequest
  const totalMs = performance.now() - clickedAt

  const puts = timings.filter((timing) => timing.kind === 'put')
  const firstStart = Math.min(...timings.map((timing) => timing.start))
  const lastPutEnd = Math.max(...puts.map((timing) => timing.end))

  return {
    totalMs: Math.round(totalMs),
    uploadPhaseMs: Math.round(lastPutEnd - firstStart),
    presignedCount: timings.length - puts.length,
    putCount: puts.length,
    maxConcurrentPuts: maxConcurrent(puts),
    putDurationsMs: puts.map((timing) => Math.round(timing.end - timing.start)),
  }
}

test('물품 등록 사진 업로드 시간을 고정 지연 조건에서 측정한다', async ({
  browser,
}) => {
  test.setTimeout(RUNS * 60_000 + 120_000)
  const photo = await readFile(PHOTO_PATH)
  const runs: RunResult[] = []

  // 첫 회는 페이지 컴파일과 캐시 준비가 섞이므로 기록하지 않는다.
  for (let index = 0; index <= RUNS; index += 1) {
    const context = await browser.newContext({ serviceWorkers: 'block' })
    const page = await context.newPage()
    const result = await measureOnce(page, photo)
    await context.close()
    if (index > 0) runs.push(result)
  }

  const summary = {
    label: LABEL,
    measuredAt: new Date().toISOString(),
    conditions: {
      presignedDelayMs: PRESIGNED_DELAY_MS,
      s3PutDelayMs: S3_PUT_DELAY_MS,
      photo: `${path.basename(PHOTO_PATH)} x3`,
      runs: RUNS,
    },
    median: {
      totalMs: median(runs.map((run) => run.totalMs)),
      uploadPhaseMs: median(runs.map((run) => run.uploadPhaseMs)),
      presignedCount: median(runs.map((run) => run.presignedCount)),
      putCount: median(runs.map((run) => run.putCount)),
      maxConcurrentPuts: median(runs.map((run) => run.maxConcurrentPuts)),
    },
    runs,
  }

  // Playwright는 실행마다 test-results를 지우므로 결과는 따로 모은다.
  const outputDir = path.join(process.cwd(), 'upload-timing-results')
  await mkdir(outputDir, { recursive: true })
  await writeFile(
    path.join(outputDir, `upload-timing-${LABEL}.json`),
    JSON.stringify(summary, null, 2),
  )
  console.log(`[upload-timing:${LABEL}]`, JSON.stringify(summary.median))
  console.table(
    runs.map(({ putDurationsMs, ...run }) => ({
      ...run,
      putDurationsMs: putDurationsMs.join(' / '),
    })),
  )

  // 사진 3장이면 원본 3 + 목록용 썸네일 1 + 상세용 썸네일 3 = PUT 7번
  for (const run of runs) expect(run.putCount).toBe(7)
})
