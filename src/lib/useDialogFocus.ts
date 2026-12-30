import { useEffect, type RefObject } from 'react'

const TABBABLE = 'a[href], button, input, select, textarea, [tabindex]:not([tabindex="-1"])'

/** Everything Tab stops on inside the dialog, in order. A set of radio buttons is one stop. */
function tabStops(dialog: HTMLElement): HTMLElement[] {
  return [...dialog.querySelectorAll<HTMLElement>(TABBABLE)].filter((el) => {
    if (el.matches(':disabled') || el.getClientRects().length === 0) return false
    if (el instanceof HTMLInputElement && el.type === 'radio' && !el.checked && el.name !== '') {
      return dialog.querySelector(`input[type="radio"][name="${CSS.escape(el.name)}"]:checked`) === null
    }
    return true
  })
}

/**
 * Keyboard and screen-reader focus for anything that covers the page: moves in
 * when it opens, Tab goes round inside it, and focus goes back to whatever
 * opened it when it closes. The dialog itself takes focus, not its first field,
 * so opening one on a phone does not throw up the keyboard. The dialog needs
 * `tabIndex={-1}`. One dialog at a time, like useBodyScrollLock.
 */
export function useDialogFocus(dialogRef: RefObject<HTMLElement | null>, active: boolean): void {
  useEffect(() => {
    if (!active) return
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null
    // A field that focused itself on opening keeps the focus.
    if (!dialogRef.current?.contains(document.activeElement)) dialogRef.current?.focus({ preventScroll: true })

    const onKey = (e: KeyboardEvent) => {
      const dialog = dialogRef.current
      if (e.key !== 'Tab' || !dialog) return
      const stops = tabStops(dialog)
      const [first, last] = [stops[0], stops[stops.length - 1]]
      if (!first || !last) {
        e.preventDefault()
        return
      }
      const at = document.activeElement
      const outside = !dialog.contains(at)
      if (e.shiftKey ? outside || at === first || at === dialog : outside || at === last) {
        e.preventDefault()
        ;(e.shiftKey ? last : first).focus()
      }
    }
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('keydown', onKey)
      if (opener?.isConnected) opener.focus({ preventScroll: true })
    }
  }, [active, dialogRef])
}
