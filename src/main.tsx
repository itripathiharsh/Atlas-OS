import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './styles/main.css'
import App from './App.tsx'


// Maker's mark.
console.info(
  '%cAtlas%c  by HVT — Harsh Vardhan Tripathi · https://harshdev.pages.dev/',
  'font: 600 14px system-ui; color: #0B7285',
  'font: 12px system-ui; color: inherit'
);

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
