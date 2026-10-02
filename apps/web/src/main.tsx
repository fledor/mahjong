import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)

// Preload the label font so the first toggle cannot briefly display fallback glyphs.
document.fonts.load('27px "Ma Shan Zheng"').catch(() => {})

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(error => {
      console.warn('[offline] Service worker registration failed', error)
    })
  })
}

// Preload every tile face when idle so faces not yet seen don't show blank on first use. Keep the
// list in sync with public/tiles/ and TILE_FACES in sw.js.
const TILE_FACES = [
  'Back', 'Chun', 'Flower1', 'Flower2', 'Flower3', 'Flower4', 'Haku', 'Hatsu',
  'Man1', 'Man2', 'Man3', 'Man4', 'Man5', 'Man6', 'Man7', 'Man8', 'Man9',
  'Nan', 'Pei', 'Pin1', 'Pin2', 'Pin3', 'Pin4', 'Pin5', 'Pin6', 'Pin7', 'Pin8', 'Pin9',
  'Season1', 'Season2', 'Season3', 'Season4', 'Shaa',
  'Sou1', 'Sou2', 'Sou3', 'Sou4', 'Sou5', 'Sou6', 'Sou7', 'Sou8', 'Sou9', 'Ton',
]
const warmTileCache = () => {
  for (const face of TILE_FACES) {
    const img = new Image()
    img.src = `/tiles/${face}.svg`
  }
}
if ('requestIdleCallback' in window) {
  requestIdleCallback(warmTileCache)
} else {
  setTimeout(warmTileCache, 0)
}
