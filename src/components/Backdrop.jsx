// Pop-up backdrop: click outside the pop-up or press Escape to close it.
// Only a click that both starts and ends on the backdrop counts, so selecting text in a
// field and releasing the mouse outside doesn't close the pop-up.
import { useEffect, useRef } from 'react'

export default function Backdrop({ onClose, children }) {
  const ref = useRef(null)
  const downOnBackdrop = useRef(false)
  const cb = useRef(onClose)
  cb.current = onClose

  useEffect(() => {
    const onKey = (e) => {
      if (e.key !== 'Escape') return
      const all = document.querySelectorAll('.modal-backdrop')
      if (all[all.length - 1] === ref.current) cb.current() // only the top-most pop-up
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [])

  return (
    <div
      ref={ref}
      className="modal-backdrop"
      onMouseDown={(e) => { downOnBackdrop.current = e.target === e.currentTarget }}
      onClick={(e) => { if (e.target === e.currentTarget && downOnBackdrop.current) cb.current() }}
    >
      {children}
    </div>
  )
}
