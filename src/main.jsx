import { Component } from 'react'
import { createRoot } from 'react-dom/client'
import NotionTravel from './components/NotionTravel.jsx'

if (import.meta.env.PROD && import.meta.env.VITE_TRAVEL_LOG_ENABLED === 'true' && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => { navigator.serviceWorker.register('/travel-log-sw.js').catch(() => {}); });
}

class ErrorBoundary extends Component {
  state = { error: null };
  static getDerivedStateFromError(e) { return { error: e }; }
  render() {
    if (this.state.error) {
      return (
        <div style={{ padding: 20, fontFamily: 'monospace', fontSize: 13, color: '#c00', whiteSpace: 'pre-wrap' }}>
          <b>Render Error:</b>{'\n'}{this.state.error?.message}{'\n\n'}{this.state.error?.stack}
        </div>
      );
    }
    return this.props.children;
  }
}

createRoot(document.getElementById('root')).render(
  <ErrorBoundary>
    <NotionTravel />
  </ErrorBoundary>
)
