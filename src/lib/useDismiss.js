// Close floating panels when the person clicks elsewhere or presses Escape.
import { useEffect, useRef } from 'react'

/**
 * Side panel (table drawer): closes on a click outside `ref`, except on elements matching
 * `ignore` selectors, and never while a pop-up (modal) is open. Uses `click`, not `mousedown`,
 * so dragging a guest onto the open drawer doesn't close it.
 */
export function useClickOutside(ref, onClose, ignore = []) {
  const cb = useRef(onClose)
  cb.current = onClose
  const ignoreKey = ignore.join('|')
  useEffect(() => {
    const selectors = ignoreKey ? ignoreKey.split('|') : []
    const onClick = (e) => {
      const t = e.target
      if (!(t instanceof Element) || !t.isConnected) return
      if (ref.current?.contains(t)) return
      if (t.closest('.modal-backdrop')) return
      if (selectors.some((s) => t.closest(s))) return
      cb.current()
    }
    const onKey = (e) => {
      if (e.key === 'Escape' && !document.querySelector('.modal-backdrop')) cb.current()
    }
    document.addEventListener('click', onClick)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('click', onClick)
      document.removeEventListener('keydown', onKey)
    }
  }, [ref, ignoreKey])
}
