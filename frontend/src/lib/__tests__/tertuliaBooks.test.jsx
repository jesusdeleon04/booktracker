// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { DownloadToggle } from '../../components/social/BookShareDialogs'
import { needsSession } from '../../reading/blocks/SessionImg'
import { bookBase, noticeText } from '../social'
import { tertuliaBooks as copy } from '../copy'

afterEach(cleanup)

describe('books in the Tertulia (frontend rules)', () => {
  it('download permission is a plain choice that the author turns on', () => {
    const onChange = vi.fn()
    render(<DownloadToggle checked={false} onChange={onChange} />)
    const box = screen.getByRole('checkbox')
    expect(box.checked).toBe(false)
    fireEvent.click(box)
    expect(onChange).toHaveBeenCalledWith(true)
    expect(screen.getByText(copy.downloadLabel)).toBeTruthy()
  })

  it('only a friend\'s frozen book needs the session for its pictures', () => {
    expect(needsSession('/api/book-publications/3/media/abc')).toBe(true)
    expect(needsSession('/api/book-gifts/9/cover')).toBe(true)
    expect(needsSession('/api/studio/media/abc')).toBe(false)
    expect(needsSession('https://example.com/a.png')).toBe(false)
    expect(needsSession(undefined)).toBe(false)
  })

  it('routes to the right API prefix and notices open the right page', () => {
    expect(bookBase('obsequio', 4)).toBe('/api/book-gifts/4')
    expect(bookBase('publicado', 4)).toBe('/api/book-publications/4')
    expect(noticeText({ kind: 'book_gift', refId: 7, actor: { name: 'Ana' } }).to).toBe('/tertulia/libros/obsequio/7')
    expect(noticeText({ kind: 'pubbook_comment', refId: 2, actor: { name: 'Bea' } }).to).toBe('/tertulia/libros/publicado/2')
    expect(noticeText({ kind: 'book_reply', refId: 2, actor: { name: 'Bea' } }).to).toBe('/tertulia/obsequios?caja=enviados') // the older gift kind is unchanged
  })

  it('never publishes anything without asking in plain words', () => {
    expect(copy.chooseAudience).toMatch(/no se publica nada/i)
    expect(copy.downloadHint).toMatch(/apagado por defecto/i)
  })
})
