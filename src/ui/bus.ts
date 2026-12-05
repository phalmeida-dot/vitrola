export type ToastAction = { label: string; run: () => void }

export type ToastDetail = string | { text: string; action?: ToastAction }

export function pushToast(message: string, action?: ToastAction) {
  const detail: ToastDetail = action ? { text: message, action } : message
  window.dispatchEvent(new CustomEvent('vitrola-toast', { detail }))
}

export function onToast(listener: (detail: ToastDetail) => void) {
  const handler = (event: Event) => {
    const detail = (event as CustomEvent<ToastDetail>).detail
    if (detail) listener(detail)
  }
  window.addEventListener('vitrola-toast', handler)
  return () => window.removeEventListener('vitrola-toast', handler)
}
