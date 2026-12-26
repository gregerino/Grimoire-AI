import { useEffect } from 'react'

/**
 * Keeps --app-height equal to the part of the screen that is not covered by an
 * on-screen keyboard, so the latest line and the text field stay in view.
 */
export function useVisibleHeight() {
  useEffect(() => {
    const viewport = window.visualViewport
    if (!viewport) return
    const root = document.documentElement
    const update = () => {
      // Pinch zoom also shrinks the viewport, but must not reflow the page.
      if (viewport.scale > 1.01) return
      root.style.setProperty('--app-height', `${viewport.height}px`)
    }
    update()
    viewport.addEventListener('resize', update)
    return () => {
      viewport.removeEventListener('resize', update)
      root.style.removeProperty('--app-height')
    }
  }, [])
}
