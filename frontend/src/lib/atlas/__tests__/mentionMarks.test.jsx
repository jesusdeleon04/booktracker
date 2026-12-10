// @vitest-environment jsdom
import { cleanup, render } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { mentionSheetMarks } from '../mentionMarks'
import RichSheet from '../../../components/studio/rich/RichSheet'
afterEach(cleanup)
describe('Resaltar menciones en la hoja', () => {
  it('convierte las menciones en marcas y descarta las que ya no caben', () => {
    expect(mentionSheetMarks(null, 10)).toEqual([])
    expect(mentionSheetMarks([[4, 8, 1], [9, 30, 2], [5, 5, 3]], 12)).toEqual([{ start: 4, end: 8, className: 'atlas-mention-hit' }])
  })
  it('en la hoja con formato la mención se subraya sin cambiar el texto', async () => {
    const content = 'Ana vio la hora y la hora pasó.'
    const marks = mentionSheetMarks([[11, 15, 1], [21, 25, 1]], content.length)
    const { container, findAllByText } = render(<RichSheet content={content} rich={null} onChange={() => {}} marks={marks} />)
    await findAllByText('hora', { selector: '.atlas-mention-hit' })
    expect(container.querySelectorAll('.atlas-mention-hit')).toHaveLength(2)
    expect(container.querySelector('.ProseMirror').textContent).toBe(content)
  })
})
