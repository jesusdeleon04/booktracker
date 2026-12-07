import { createContext, useContext } from 'react'
import { NodeViewWrapper } from '@tiptap/react'
import { AudioBlock, ImageBlock } from '../MediaBlocks'
import { cleanLabel } from '../../../lib/studioBlocks'

export const MediaContext = createContext({ audios: {}, loaded: false })

/** A picture or a tape inside the formatted sheet: the same cards as on the typewriter page. */
export default function MediaNode({ node, updateAttributes, deleteNode }) {
  const { audios, loaded } = useContext(MediaContext)
  const block = node.attrs
  const relabel = (_b, label) => updateAttributes({ label: cleanLabel(label) })
  return (
    <NodeViewWrapper className={`rich-media rich-media-${block.kind}`} contentEditable={false} data-drag-handle>
      {block.kind === 'imagen' ? (
        <ImageBlock block={block} onRelabel={relabel} onRemove={deleteNode} />
      ) : (
        <AudioBlock block={block} meta={audios?.[block.token]} loaded={loaded} onRelabel={relabel} onRemove={deleteNode} />
      )}
    </NodeViewWrapper>
  )
}
