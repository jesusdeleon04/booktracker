import { useState } from 'react'
import { useNavigate } from 'react-router'
import { BookOpen, ChevronDown, Compass, Download, Printer, Send, Users } from 'lucide-react'
import MenuButton from './MenuButton'
import { Spinner } from '../../ui/Bits'
import { authHeaders, api } from '../../../lib/api'
import { useStore } from '../../../store/useStore'
import { studioBook as copy } from '../../../lib/copy'

/** «Publicar y compartir»: what the old header's five buttons did, unchanged, behind one menu.
 *  Every action saves what is pending first (flush). */
export default function PublishMenu({ bookId, title, flush, canRead, social, onShare, onPrint, atlasFindings = 0 }) {
  const navigate = useNavigate()
  const toast = useStore((s) => s.toast)
  const [busy, setBusy] = useState(null)

  const downloadEpub = async () => {
    setBusy('epub')
    try {
      await flush()
      const res = await fetch(`/api/studio/books/${bookId}/file.epub`, { headers: authHeaders() })
      if (!res.ok) {
        const body = await res.json().catch(() => null)
        throw new Error(body?.error || 'No se pudo preparar el EPUB.')
      }
      const blob = await res.blob()
      const a = document.createElement('a')
      a.href = URL.createObjectURL(blob)
      a.download = `${(title || 'libro').replace(/[\\/:*?"<>|]+/g, '').trim().slice(0, 80) || 'libro'}.epub`
      a.click()
      setTimeout(() => URL.revokeObjectURL(a.href), 4000)
      toast(copy.downloadDone, { tone: 'success' })
    } catch (err) {
      toast(err.message, { tone: 'error' })
    } finally {
      setBusy(null)
    }
  }

  const downloadPdf = async () => {
    setBusy('pdf')
    try {
      await flush()
      const book = await api.get(`/studio/books/${bookId}/read`)
      if (!book.chapters.length) throw new Error(copy.allExcluded)
      const { downloadBookPdf } = await import('../../../lib/bookPdf')
      await downloadBookPdf(book)
      toast(copy.downloadDone, { tone: 'success' })
    } catch (err) {
      toast(err.message, { tone: 'error' })
    } finally {
      setBusy(null)
    }
  }

  const downloadDocx = async (mode) => {
    setBusy('docx')
    try {
      await flush()
      const book = await api.get(`/studio/books/${bookId}/read`)
      if (!book.chapters.length) throw new Error(copy.allExcluded)
      const { downloadBookDocx } = await import('../../../lib/bookDocx')
      await downloadBookDocx(book, { mode })
      toast(copy.downloadDone, { tone: 'success' })
    } catch (err) {
      toast(err.message, { tone: 'error' })
    } finally {
      setBusy(null)
    }
  }

  const items = [
    // Fase 9: a note, never a lock — the Atlas has findings the writer has not looked at
    atlasFindings > 0 && { label: `Atlas: ${atlasFindings} ${atlasFindings === 1 ? 'hallazgo' : 'hallazgos'} sin revisar`, icon: Compass, onSelect: () => navigate(`/estudio/libro/${bookId}/atlas/hallazgos`) },
    { label: copy.readInRoom, icon: BookOpen, disabled: !canRead, onSelect: async () => (await flush(), navigate(`/leer/estudio/${bookId}`)) },
    { label: copy.downloadEpub, icon: Download, disabled: !canRead || !!busy, onSelect: downloadEpub },
    { label: copy.downloadPdf, icon: Download, disabled: !canRead || !!busy, onSelect: downloadPdf },
    { label: copy.print.menu, icon: Printer, disabled: !canRead, onSelect: onPrint },
    { label: copy.docx, icon: Download, disabled: !canRead || !!busy, onSelect: () => downloadDocx('book') },
    { label: copy.manuscript, icon: Download, disabled: !canRead || !!busy, onSelect: () => downloadDocx('manuscript') },
    social && { label: copy.publish, icon: Users, disabled: !canRead, onSelect: () => onShare('publish') },
    social && { label: copy.sendToFriends, icon: Send, disabled: !canRead, onSelect: () => onShare('send') },
  ]

  return (
    <MenuButton label={copy.shareMenu} items={items} className="btn btn-sm btn-share wk-touch">
      {busy ? <Spinner size={14} /> : null}
      <span className="max-sm:hidden">{busy ? copy.preparing : copy.shareMenu}</span>
      <span className="sm:hidden">{busy ? copy.preparing : copy.shareShort}</span>
      <ChevronDown size={14} aria-hidden="true" />
    </MenuButton>
  )
}
