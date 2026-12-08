import { useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { EditorContent, useEditor } from '@tiptap/react'
import { BubbleMenu } from '@tiptap/react/menus'
import { TextSelection } from '@tiptap/pm/state'
import { entries, fromPlain, openRich, plainOf } from '../../../lib/richDoc'
import { extensions, marksKey } from './extensions'
import { MediaContext } from './MediaNode'
import Toolbar from './Toolbar'
import './rich.css'

/** Where each line of the plain text sits in the editor's document. */
function lineMap(editor) {
  const spots = []
  editor.state.doc.descendants((node, pos) => {
    if (node.isTextblock) spots.push({ from: pos + 1, size: node.content.size })
    else if (node.isAtom && node.isBlock) spots.push({ from: pos, size: 0, atom: true })
    else return true
    return false
  })
  const out = []
  let at = 0
  let k = 0
  for (const e of entries(editor.getJSON())) {
    const spot = e.pad ? out[out.length - 1] : spots[k++]
    if (!spot) break
    out.push({ from: spot.from, size: spot.size, atom: spot.atom, start: at, prefix: e.prefix?.length || 0 })
    at += e.text.length + 1
  }
  return out
}

function posOf(map, offset) {
  const line = map.findLast((l) => l.start <= offset) || map[0]
  if (!line) return 0
  if (line.atom) return line.from
  return line.from + Math.max(0, Math.min(line.size, offset - line.start - line.prefix))
}

function offsetOf(map, pos) {
  const line = map.findLast((l) => l.from <= pos)
  if (!line) return 0
  return line.start + (line.atom ? 0 : line.prefix + Math.min(line.size, pos - line.from))
}

/** A document that says exactly `content`; if the editor cannot hold the saved shape, the text alone. */
function load(editor, rich, content) {
  editor.commands.setContent(openRich(rich, content), { emitUpdate: false })
  if (plainOf(editor.getJSON()) !== content) editor.commands.setContent(fromPlain(content), { emitUpdate: false })
}

/**
 * The formatted sheet. It is controlled by the same two values the editor saves: the plain text and the
 * document. `handle` offers what the rest of the page asks of the typewriter's textarea (value, selection,
 * focus, where a character is), so search, review, the line guide and the saved caret work on both.
 */
export default function RichSheet({ handle, content, rich, onChange, onSelect, onKeyDown, marks, spellCheck, pinned, hideTools, style, audios, audiosLoaded, placeholder }) {
  const last = useRef({ content, rich })
  const cb = useRef({})
  cb.current = { onChange, onSelect, onKeyDown }
  const mapRef = useRef(null)
  const [ready, setReady] = useState(false) // the editor's page exists only after it mounts

  const emit = (editor) => {
    const json = editor.getJSON()
    const next = { content: plainOf(json), contentRich: JSON.stringify(json) }
    last.current = { content: next.content, rich: next.contentRich }
    cb.current.onChange(next)
  }

  const editor = useEditor({
    extensions,
    enableInputRules: false,
    enablePasteRules: false,
    editorProps: {
      attributes: { class: 'rich-page', role: 'textbox', 'aria-multiline': 'true', 'aria-label': 'Texto del escrito' },
      handleKeyDown: (_view, event) => {
        cb.current.onKeyDown?.(event)
        return false
      },
      // lines stay lines: pasted text keeps its blank lines, and a <br> from the web becomes its own line
      handlePaste: (view, event) => {
        const data = event.clipboardData
        if (!data || data.getData('text/html')) return false
        const text = data.getData('text/plain')
        if (!text.includes('\n')) return false
        const slice = view.state.schema.nodeFromJSON(fromPlain(text)).slice(0)
        view.dispatch(view.state.tr.replaceSelection(new slice.constructor(slice.content, 1, 1)).scrollIntoView())
        return true
      },
      transformPastedHTML: (html) => html.replace(/<br[^>]*>/gi, '</p><p>'),
      clipboardTextSerializer: (slice) => {
        const blocks = []
        slice.content.forEach((n) => blocks.push(n.toJSON()))
        return blocks.every((b) => b.type === 'text') ? blocks.map((b) => b.text).join('') : plainOf({ type: 'doc', content: blocks })
      },
    },
    onCreate: ({ editor: e }) => {
      load(e, last.current.rich, last.current.content)
      mapRef.current = null
      setReady(true)
    },
    onUpdate: ({ editor: e }) => {
      mapRef.current = null
      emit(e)
    },
    onSelectionUpdate: () => cb.current.onSelect?.(),
    onFocus: () => cb.current.onSelect?.(),
  })

  // changes made around the sheet (a replacement, a correction, a version, the other tab's text)
  useEffect(() => {
    if (!editor || (content === last.current.content && rich === last.current.rich)) return
    const textChanged = content !== last.current.content
    const keep = editor.state.selection.from
    load(editor, rich, content)
    mapRef.current = null
    editor.commands.setTextSelection(Math.min(keep, editor.state.doc.content.size))
    last.current = { content, rich }
    if (textChanged) emit(editor) // the document learns the new text, and that is what gets saved
  }, [editor, content, rich])

  useEffect(() => {
    if (ready) editor.view.dom.setAttribute('spellcheck', spellCheck ? 'true' : 'false')
  }, [ready, editor, spellCheck])

  const api = useMemo(() => {
    if (!editor || !ready) return null
    const map = () => (mapRef.current ||= lineMap(editor))
    const clamp = (p) => Math.min(p, editor.state.doc.content.size)
    // positions are measured from the same box the line guide is placed in (the pinned tools sit inside it)
    const origin = () => (editor.view.dom.closest('[data-sheet-anchor]') || editor.view.dom).getBoundingClientRect()
    return {
      isRich: true,
      editor,
      get value() {
        return plainOf(editor.getJSON())
      },
      get selectionStart() {
        return offsetOf(map(), editor.state.selection.from)
      },
      get selectionEnd() {
        return offsetOf(map(), editor.state.selection.to)
      },
      focus: (opts) => editor.view.dom.focus(opts),
      setSelectionRange(a, b) {
        const doc = editor.state.doc
        editor.view.dispatch(editor.state.tr.setSelection(TextSelection.between(doc.resolve(clamp(posOf(map(), a))), doc.resolve(clamp(posOf(map(), b))))))
      },
      getBoundingClientRect: origin,
      /** Pixels from the top of the page to the line that holds this character. */
      topOf(offset) {
        try {
          return editor.view.coordsAtPos(clamp(posOf(map(), offset))).top - origin().top
        } catch {
          return 0
        }
      },
      insertBlock: (node) => editor.chain().focus().insertContent(node).run(),
      /** Search and review marks: [{ start, end, className }] in offsets of the plain text. */
      mark(list) {
        const m = map()
        editor.view.dispatch(editor.state.tr.setMeta(marksKey, list.map((x) => ({ from: posOf(m, x.start), to: posOf(m, x.end), className: x.className }))))
      },
    }
  }, [editor, ready])

  useImperativeHandle(handle, () => api, [api])

  useLayoutEffect(() => {
    api?.mark(marks || [])
  }, [api, marks])

  const media = useMemo(() => ({ audios, loaded: audiosLoaded }), [audios, audiosLoaded])

  if (!editor) return null
  return (
    <MediaContext.Provider value={media}>
      {pinned && !hideTools && (
        <div className="studio-chrome rt-pinned">
          <Toolbar editor={editor} />
        </div>
      )}
      {!pinned && !hideTools && (
        <BubbleMenu editor={editor} className="rt-bubble" options={{ placement: 'top', offset: 10 }} shouldShow={({ editor: e, state, element }) => !state.selection.empty && !e.isActive('media') && (e.isFocused || element.contains(document.activeElement))}>
          <Toolbar editor={editor} />
        </BubbleMenu>
      )}
      <div className="rich-sheet" style={style} data-empty={content ? undefined : ''} data-placeholder={placeholder}>
        <EditorContent editor={editor} />
      </div>
    </MediaContext.Provider>
  )
}
