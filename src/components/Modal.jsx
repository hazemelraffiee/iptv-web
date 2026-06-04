import { useEffect, useRef } from 'react'

const FOCUSABLE =
  'a[href], button:not([disabled]), input, select, textarea, video, [tabindex]:not([tabindex="-1"])'

// Accessible modal shell: backdrop click + Escape to close, role="dialog" with
// aria-modal, a focus trap (Tab/Shift+Tab cycle within), and focus restoration
// to the element that opened it. Shared by <Player> and <SeriesModal>.
export default function Modal({ titleId, className, onClose, children }) {
  const ref = useRef(null)
  const restoreRef = useRef(null)

  useEffect(() => {
    restoreRef.current = document.activeElement
    const node = ref.current
    // Focus the first focusable element inside the dialog.
    const focusables = node?.querySelectorAll(FOCUSABLE)
    if (focusables && focusables.length) focusables[0].focus()

    const onKey = (e) => {
      if (e.key === 'Escape') {
        onClose()
        return
      }
      if (e.key !== 'Tab') return
      const items = node?.querySelectorAll(FOCUSABLE)
      if (!items || !items.length) return
      const first = items[0]
      const last = items[items.length - 1]
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault()
        last.focus()
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault()
        first.focus()
      }
    }

    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('keydown', onKey)
      // Restore focus to the trigger on close.
      if (restoreRef.current && restoreRef.current.focus) {
        restoreRef.current.focus()
      }
    }
  }, [onClose])

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        ref={ref}
        className={className}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        onClick={(e) => e.stopPropagation()}
      >
        {children}
      </div>
    </div>
  )
}
