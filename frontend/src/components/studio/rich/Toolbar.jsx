import { useEffect, useState } from 'react'
import { useEditorState } from '@tiptap/react'
import { AlignCenter, AlignJustify, AlignLeft, AlignRight, Bold, Heading2, Heading3, IndentIncrease, Italic, List, ListOrdered, Quote, RemoveFormatting, SeparatorHorizontal, SquareDashed, Strikethrough, Underline } from 'lucide-react'
import { rich as copy } from '../../../lib/copy'

export const FONTS = [
  { label: 'EB Garamond', css: '"EB Garamond Variable"' },
  { label: 'Cormorant', css: '"Cormorant Garamond"' },
  { label: 'Instrument Sans', css: '"Instrument Sans Variable"' },
  { label: 'Courier Prime', css: '"Courier Prime"' },
]
const COLORS = ['#2a1e15', '#8a2d22', '#2c4a73', '#2f5b45', '#5e3560', '#7a6652']
const MIN_SIZE = 8
const MAX_SIZE = 72

function B({ label, on, onClick, children }) {
  // mousedown is stopped so the selection on the page stays where it is
  return (
    <button type="button" className={`rt-btn ${on ? 'is-on' : ''}`} aria-pressed={on ?? undefined} aria-label={label} title={label} onMouseDown={(e) => e.preventDefault()} onClick={onClick}>
      {children}
    </button>
  )
}

function SizeField({ editor, value }) {
  const [text, setText] = useState(value)
  useEffect(() => setText(value), [value])
  const apply = () => {
    const n = Math.round(Number(text))
    if (!text) editor.chain().focus().unsetFontSize().run()
    else if (n >= MIN_SIZE && n <= MAX_SIZE) editor.chain().focus().setFontSize(`${n}px`).run()
    else setText(value)
  }
  return (
    <input
      className="rt-size"
      type="number"
      min={MIN_SIZE}
      max={MAX_SIZE}
      inputMode="numeric"
      placeholder={copy.sizeShort}
      aria-label={copy.size}
      title={copy.size}
      value={text}
      onChange={(e) => setText(e.target.value)}
      onBlur={() => text !== value && apply()}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          e.preventDefault()
          apply()
        }
      }}
    />
  )
}

export default function Toolbar({ editor }) {
  const s = useEditorState({
    editor,
    selector: ({ editor: e }) => ({
      bold: e.isActive('bold'),
      italic: e.isActive('italic'),
      underline: e.isActive('underline'),
      strike: e.isActive('strike'),
      h2: e.isActive('heading', { level: 2 }),
      h3: e.isActive('heading', { level: 3 }),
      quote: e.isActive('blockquote'),
      bullets: e.isActive('bulletList'),
      numbers: e.isActive('orderedList'),
      box: e.isActive('callout'),
      align: ['center', 'right', 'justify'].find((a) => e.isActive({ textAlign: a })) || 'left',
      indent: !!e.getAttributes('paragraph').indent,
      spaced: !!e.getAttributes('paragraph').spaced,
      font: e.getAttributes('textStyle').fontFamily || '',
      size: String(parseInt(e.getAttributes('textStyle').fontSize, 10) || ''),
      color: e.getAttributes('textStyle').color || '',
    }),
  })
  const run = () => editor.chain().focus()
  const shape = (key) => run().updateAttributes('paragraph', { [key]: !s[key] }).run()
  return (
    <div className="rt-bar" role="toolbar" aria-label={copy.toolbar}>
      <div className="rt-row">
        <B label={copy.bold} on={s.bold} onClick={() => run().toggleBold().run()}><Bold size={15} /></B>
        <B label={copy.italic} on={s.italic} onClick={() => run().toggleItalic().run()}><Italic size={15} /></B>
        <B label={copy.underline} on={s.underline} onClick={() => run().toggleUnderline().run()}><Underline size={15} /></B>
        <B label={copy.strike} on={s.strike} onClick={() => run().toggleStrike().run()}><Strikethrough size={15} /></B>
        <i className="rt-sep" />
        <B label={copy.h2} on={s.h2} onClick={() => run().toggleHeading({ level: 2 }).run()}><Heading2 size={15} /></B>
        <B label={copy.h3} on={s.h3} onClick={() => run().toggleHeading({ level: 3 }).run()}><Heading3 size={15} /></B>
        <B label={copy.quote} on={s.quote} onClick={() => run().toggleBlockquote().run()}><Quote size={15} /></B>
        <B label={copy.bullets} on={s.bullets} onClick={() => run().toggleBulletList().run()}><List size={15} /></B>
        <B label={copy.numbers} on={s.numbers} onClick={() => run().toggleOrderedList().run()}><ListOrdered size={15} /></B>
        <B label={copy.box} on={s.box} onClick={() => (s.box ? run().lift('callout').run() : run().wrapIn('callout').run())}><SquareDashed size={15} /></B>
        <B label={copy.scene} onClick={() => run().insertContent({ type: 'sceneBreak', attrs: { raw: '* * *' } }).run()}><SeparatorHorizontal size={15} /></B>
      </div>
      <div className="rt-row">
        {[['left', AlignLeft], ['center', AlignCenter], ['right', AlignRight], ['justify', AlignJustify]].map(([a, Icon]) => (
          <B key={a} label={copy.align[a]} on={s.align === a} onClick={() => run().setTextAlign(a).run()}><Icon size={15} /></B>
        ))}
        <B label={copy.indent} on={s.indent} onClick={() => shape('indent')}><IndentIncrease size={15} /></B>
        <B label={copy.spaced} on={s.spaced} onClick={() => shape('spaced')}><span className="rt-text">¶+</span></B>
        <i className="rt-sep" />
        <select className="rt-font" aria-label={copy.font} title={copy.font} value={s.font} onChange={(e) => (e.target.value ? run().setFontFamily(e.target.value).run() : run().unsetFontFamily().run())}>
          <option value="">{copy.sheetFont}</option>
          {FONTS.map((f) => (
            <option key={f.label} value={f.css}>{f.label}</option>
          ))}
        </select>
        <SizeField editor={editor} value={s.size} />
      </div>
      <div className="rt-row">
        {COLORS.map((c, i) => (
          <button key={c} type="button" className={`rt-color ${s.color === c ? 'is-on' : ''}`} style={{ background: c }} aria-label={`${copy.color}: ${copy.colors[i]}`} title={copy.colors[i]} onMouseDown={(e) => e.preventDefault()} onClick={() => (i ? run().setColor(c).run() : run().unsetColor().run())} />
        ))}
        <input type="color" className="rt-pick" aria-label={copy.otherColor} title={copy.otherColor} value={/^#[0-9a-f]{6}$/i.test(s.color) ? s.color : COLORS[0]} onChange={(e) => editor.chain().setColor(e.target.value).run()} />
        <i className="rt-sep" />
        <B label={copy.clear} onClick={() => run().unsetAllMarks().clearNodes().unsetTextAlign().run()}><RemoveFormatting size={15} /></B>
      </div>
    </div>
  )
}
