// What the formatted sheet knows beyond plain TipTap: a page break, a scene break, a picture or a tape, a
// boxed note («recuadro»), first-line indent and room after a paragraph, and the marks of search and review.
import { Extension, Node, mergeAttributes } from '@tiptap/core'
import { Plugin, PluginKey } from '@tiptap/pm/state'
import { Decoration, DecorationSet } from '@tiptap/pm/view'
import { ReactNodeViewRenderer } from '@tiptap/react'
import StarterKit from '@tiptap/starter-kit'
import TextAlign from '@tiptap/extension-text-align'
import { TextStyleKit } from '@tiptap/extension-text-style'
import MediaNode from './MediaNode'

const PageBreak = Node.create({
  name: 'pageBreak',
  group: 'block',
  atom: true,
  selectable: true,
  parseHTML: () => [{ tag: 'div[data-page-break]' }],
  renderHTML: () => ['div', { 'data-page-break': '', class: 'rich-page-break', contenteditable: 'false' }, ['span', 'Salto de página']],
})

const SceneBreak = Node.create({
  name: 'sceneBreak',
  group: 'block',
  atom: true,
  selectable: true,
  addAttributes: () => ({ raw: { default: '* * *', parseHTML: (el) => el.getAttribute('data-raw') || '* * *', renderHTML: (a) => ({ 'data-raw': a.raw }) } }),
  parseHTML: () => [{ tag: 'div[data-scene]' }, { tag: 'hr' }],
  renderHTML: ({ node, HTMLAttributes }) => ['div', mergeAttributes(HTMLAttributes, { 'data-scene': '', class: 'rich-scene', contenteditable: 'false' }), node.attrs.raw.trim()],
})

const Media = Node.create({
  name: 'media',
  group: 'block',
  atom: true,
  selectable: true,
  draggable: true,
  addAttributes: () => ({ kind: { default: 'imagen' }, token: { default: '' }, label: { default: '' }, pad: { default: 0 } }),
  parseHTML: () => [{ tag: 'div[data-media]', getAttrs: (el) => ({ kind: el.getAttribute('data-kind'), token: el.getAttribute('data-token'), label: el.getAttribute('data-label') || '' }) }],
  renderHTML: ({ node }) => ['div', { 'data-media': '', 'data-kind': node.attrs.kind, 'data-token': node.attrs.token, 'data-label': node.attrs.label }],
  addNodeView: () => ReactNodeViewRenderer(MediaNode),
})

const Callout = Node.create({
  name: 'callout',
  group: 'block',
  content: 'block+',
  defining: true,
  parseHTML: () => [{ tag: 'aside[data-callout]' }],
  renderHTML: () => ['aside', { 'data-callout': '', class: 'rich-callout' }, 0],
})

const flag = (name, attr) => ({ default: false, parseHTML: (el) => el.hasAttribute(attr), renderHTML: (a) => (a[name] ? { [attr]: '' } : {}) })

const ParagraphShape = Extension.create({
  name: 'paragraphShape',
  addGlobalAttributes: () => [{ types: ['paragraph'], attributes: { indent: flag('indent', 'data-indent'), spaced: flag('spaced', 'data-spaced') } }],
})

export const marksKey = new PluginKey('sheetMarks')

/** Underlines and highlights placed from outside (search, review): [{ from, to, className }]. */
const SheetMarks = Extension.create({
  name: 'sheetMarks',
  addProseMirrorPlugins: () => [
    new Plugin({
      key: marksKey,
      state: {
        init: () => DecorationSet.empty,
        apply(tr, set) {
          const next = tr.getMeta(marksKey)
          if (!next) return set.map(tr.mapping, tr.doc)
          const ok = next.filter((m) => m.to > m.from && m.to <= tr.doc.content.size)
          return DecorationSet.create(tr.doc, ok.map((m) => Decoration.inline(m.from, m.to, { class: m.className })))
        },
      },
      props: {
        decorations(state) {
          return marksKey.getState(state)
        },
      },
    }),
  ],
})

export const extensions = [
  // one block per line: no soft breaks, nothing that turns typed signs into format by surprise
  StarterKit.configure({ code: false, codeBlock: false, hardBreak: false, horizontalRule: false, link: false, trailingNode: false, heading: { levels: [2, 3] } }),
  TextStyleKit.configure({ backgroundColor: false, lineHeight: false }),
  TextAlign.configure({ types: ['paragraph', 'heading'] }),
  ParagraphShape,
  PageBreak,
  SceneBreak,
  Media,
  Callout,
  SheetMarks,
]
