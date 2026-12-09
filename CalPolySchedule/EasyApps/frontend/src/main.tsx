import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { LazyMotion, MotionConfig, domMax } from 'motion/react'
import './index.css'
import App from './App.tsx'

// LazyMotion + `m` components keep the motion bundle small; domMax adds
// layout animations (used for sort reordering and the tab indicator).
// reducedMotion="user" drops transforms for users who ask for less motion.
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <LazyMotion features={domMax} strict>
      <MotionConfig reducedMotion="user">
        <App />
      </MotionConfig>
    </LazyMotion>
  </StrictMode>,
)
