import { describe, expect, it } from 'vitest'
import { checkAudioFile, extensionForMime, fmtDuration, pickRecorderMime } from '../studioMedia'
import { fitImage } from '../poemPdf'
import { textForFile } from '../studioBlocks'

const TOKEN = 'a'.repeat(32)

describe('pickRecorderMime', () => {
  it('prefers webm/opus where supported (Chrome, Firefox)', () => {
    const MR = { isTypeSupported: (t) => t.startsWith('audio/webm') }
    expect(pickRecorderMime(MR)).toBe('audio/webm;codecs=opus')
  })
  it('falls back to mp4 on Safari', () => {
    const MR = { isTypeSupported: (t) => t === 'audio/mp4' }
    expect(pickRecorderMime(MR)).toBe('audio/mp4')
  })
  it('returns empty when nothing is known or there is no MediaRecorder', () => {
    expect(pickRecorderMime({ isTypeSupported: () => false })).toBe('')
    expect(pickRecorderMime({})).toBe('')
    expect(pickRecorderMime(null)).toBe('')
  })
})

describe('checkAudioFile', () => {
  const file = (name, size, type = '') => ({ name, size, type })
  it('accepts supported formats by type or extension', () => {
    expect(checkAudioFile(file('a.mp3', 1000, 'audio/mpeg'))).toBeNull()
    expect(checkAudioFile(file('a.m4a', 1000))).toBeNull()
  })
  it('rejects other formats and oversize files', () => {
    expect(checkAudioFile(file('a.wav', 1000, 'audio/wav'))).toMatch(/Formato/)
    expect(checkAudioFile(file('a.mp3', 16 * 1024 * 1024, 'audio/mpeg'))).toMatch(/máximo/)
    expect(checkAudioFile(null)).toMatch(/ningún/)
  })
})

describe('small helpers', () => {
  it('maps recorder mime types to extensions', () => {
    expect(extensionForMime('audio/mp4')).toBe('m4a')
    expect(extensionForMime('audio/ogg;codecs=opus')).toBe('ogg')
    expect(extensionForMime('audio/webm')).toBe('webm')
  })
  it('formats durations', () => {
    expect(fmtDuration(75)).toBe('1:15')
    expect(fmtDuration(null)).toBe('0:00')
  })
  it('fits images into the page without enlarging them', () => {
    expect(fitImage(100, 50, 400, 300)).toEqual({ width: 100, height: 50 })
    const big = fitImage(2000, 1000, 300, 300)
    expect(big.width).toBe(300)
    expect(big.height).toBe(150)
    expect(fitImage(0, 0, 10, 10)).toEqual({ width: 0, height: 0 })
  })
  it('writes media lines as readable notes in .txt', () => {
    const out = textForFile(`Hola\n\n[[imagen:${TOKEN}|Mi casa]]\n\n\n\n\n\nAdiós`)
    expect(out).toContain('[Imagen: Mi casa]')
    expect(out).not.toContain(TOKEN)
  })
})
