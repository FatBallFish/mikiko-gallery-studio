/**
 * Trigger a browser file download without opening a new tab or navigating the
 * current tab away to an untrusted cross-origin object-storage hostname.
 */
export function triggerStudioMediaDownload(url?: string | null, filename?: string | null) {
  const href = (url || '').trim()
  if (!href) return
  const anchor = document.createElement('a')
  anchor.href = href
  const safeName = (filename || '').trim().replace(/[\\/:*?"<>|]+/g, '_')
  if (safeName) {
    anchor.download = safeName
  } else {
    anchor.setAttribute('download', '')
  }
  anchor.rel = 'noopener noreferrer'
  anchor.style.display = 'none'
  document.body.appendChild(anchor)
  anchor.click()
  anchor.remove()
}
