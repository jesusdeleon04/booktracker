import { afterEach, describe, expect, it } from 'vitest'
import { DEFAULT_UPLOAD_MB, precheck, setUploadLimitMb, uploadLimitMb } from '../bookUpload'
import { upload } from '../copy'

const MB = 1024 * 1024
const book = (mb, name = 'libro.epub') => ({ name, size: Math.round(mb * MB) })

describe('the upload limit follows the server', () => {
  afterEach(() => setUploadLimitMb(undefined))

  it('starts at 50 MB (Render) until /api/config says otherwise', () => {
    expect(uploadLimitMb()).toBe(DEFAULT_UPLOAD_MB)
    expect(precheck(book(45))).toBeNull()
    expect(precheck(book(51))).toMatch(/50 MB/)
  })

  it('uses 30 MB on Cloud Run and says so before sending anything', () => {
    setUploadLimitMb(30)
    expect(precheck(book(29.5))).toBeNull()
    expect(precheck(book(31))).toBe('Pesa más de 30 MB, el máximo que admite el servidor.')
  })

  it('ignores a missing or broken value', () => {
    setUploadLimitMb('nada')
    expect(uploadLimitMb()).toBe(DEFAULT_UPLOAD_MB)
    setUploadLimitMb(0)
    expect(uploadLimitMb()).toBe(DEFAULT_UPLOAD_MB)
  })

  it('still checks format and emptiness first', () => {
    expect(precheck(book(1, 'virus.exe'))).toMatch(/Solo se admiten/)
    expect(precheck(book(0))).toBe('El archivo está vacío.')
  })

  it('explains a 413 that came without JSON (the platform cut the request)', () => {
    expect(upload.failure(413, 30)).toBe('El archivo supera el máximo de 30 MB que admite el servidor.')
    expect(upload.failure(413)).toBe('El archivo supera el límite que admite el servidor.')
  })
})
