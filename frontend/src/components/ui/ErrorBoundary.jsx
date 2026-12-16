import { Component } from 'react'

/**
 * Last line of defence: if something throws while drawing, the writer sees a message and a way back instead of a
 * black screen. What they typed is kept by the editor's local copy, so reloading never loses it.
 */
export default class ErrorBoundary extends Component {
  state = { failed: false }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  componentDidCatch(error, info) {
    console.error('Pantalla caída:', error, info?.componentStack)
  }

  render() {
    if (!this.state.failed) return this.props.children
    return (
      <div role="alert" style={{ minHeight: '100dvh', display: 'grid', placeItems: 'center', padding: '1.5rem', textAlign: 'center', background: '#14100d', color: '#f1e7d8', fontFamily: 'Georgia, serif' }}>
        <div style={{ maxWidth: 420 }}>
          <h1 style={{ fontSize: '1.6rem', margin: 0 }}>Algo se torció en esta pantalla</h1>
          <p style={{ opacity: 0.8, lineHeight: 1.5 }}>Lo que escribiste está a salvo en este dispositivo. Recarga para seguir donde lo dejaste.</p>
          <button onClick={() => window.location.reload()} style={{ marginTop: 8, padding: '0.7rem 1.4rem', borderRadius: 999, border: '1px solid #e9a34f', background: 'transparent', color: '#e9a34f', fontSize: '1rem', cursor: 'pointer' }}>
            Recargar
          </button>
        </div>
      </div>
    )
  }
}
