import axios from 'axios'
import { apiClient } from '@/config/apiClient'
import { API_BASE_URL } from '@/config/api'
import { ITEM_ERRORS } from '@/constants/errors/item'

type PresignedUpload = {
  uploadUrl: string
  objectKey: string
  expiresInSeconds: number
  requiredHeaders: Record<string, string>
}

// 업로드 URL을 한 번에 발급받고(백엔드 제한: 요청당 최대 3장), 파일을 동시에 올립니다.
// 돌려주는 objectKey는 files와 같은 순서입니다.
export async function uploadFilesToS3(files: File[]): Promise<string[]> {
  const response = await apiClient.post<{ data: PresignedUpload[] }>(
    `${API_BASE_URL}/images/presigned-urls`,
    { images: files.map((file) => ({ contentType: file.type })) },
    {
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
    },
  )
  const uploads = response.data.data
  if (uploads.length !== files.length) {
    throw new Error(ITEM_ERRORS.UPLOAD_URL_COUNT_MISMATCH)
  }

  // S3 presigned URL에는 토큰이 붙지 않도록 전역 axios로 보냅니다.
  await Promise.all(
    uploads.map((upload, index) =>
      axios.put(upload.uploadUrl, files[index], {
        headers: upload.requiredHeaders,
      }),
    ),
  )
  return uploads.map((upload) => upload.objectKey)
}
