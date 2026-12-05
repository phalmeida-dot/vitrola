export function pushToast(message: string) {
  window.dispatchEvent(new CustomEvent('vitrola-toast', { detail: message }))
}

export function onToast(listener: (message: string) => void) {
  const handler = (event: Event) => {
    const detail = (event as CustomEvent<string>).detail
    if (detail) listener(detail)
  }
  window.addEventListener('vitrola-toast', handler)
  return () => window.removeEventListener('vitrola-toast', handler)
}
