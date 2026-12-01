import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { keepTooltipsOnScreen } from './keepTooltipsOnScreen'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)

keepTooltipsOnScreen()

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
  'wan1', 'wan2', 'wan3', 'wan4', 'wan5', 'wan6', 'wan7', 'wan8', 'wan9',
  'tiao1', 'tiao2', 'tiao3', 'tiao4', 'tiao5', 'tiao6', 'tiao7', 'tiao8', 'tiao9',
  'tong1', 'tong2', 'tong3', 'tong4', 'tong5', 'tong6', 'tong7', 'tong8', 'tong9',
  'dong', 'nan', 'xi', 'bei', 'zhong', 'fa', 'bai', 'flower1', 'flower2',
  'flower3', 'flower4', 'season1', 'season2', 'season3', 'season4',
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
