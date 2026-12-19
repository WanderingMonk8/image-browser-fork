import {
  PAGE_SIZE,
  constrainImageZoom,
  filterImages,
  formatDimensions,
  getPageWindow,
  hasDimensions,
  isGeneratedImage,
  isVideoMedia,
  mapWithConcurrency,
  pageNumberToOffset,
  pinchImageZoom,
  stripInlineImageReferences,
  summarizeDeleteResults,
} from './model.js'
import { imageBrowserIconSvg } from './icon.js'

const ICON_SVG = imageBrowserIconSvg(25, 'drawer')
const WIDGET_ICON_SVG = imageBrowserIconSvg(32, 'widget')
const ACTION_ICON_SVG = imageBrowserIconSvg(14, 'action')
const STYLES = `
  .lib-launcher { display:grid; gap:14px; padding:18px; color:var(--lumiverse-text); }
  .lib-launcher-card { padding:16px; border:1px solid var(--lumiverse-border); border-radius:14px; background:var(--lumiverse-fill-subtle); }
  .lib-launcher h3 { margin:0 0 6px; font-size:16px; }
  .lib-launcher p { margin:0; color:var(--lumiverse-text-muted); font-size:13px; line-height:1.5; }
  .lib-widget-row { display:flex; align-items:center; justify-content:space-between; gap:16px; }
  .lib-widget-copy { display:grid; gap:5px; }
  .lib-widget-label { font-size:13px; font-weight:650; }
  .lib-widget-hint { color:var(--lumiverse-text-muted); font-size:12px; line-height:1.5; }
  .lib-widget-hint[data-tone="warning"] { color:var(--lumiverse-warning, #c89b62); }
  .lib-widget-switch { position:relative; display:inline-flex; flex-shrink:0; cursor:pointer; }
  .lib-widget-switch input { position:absolute; width:1px; height:1px; opacity:0; }
  .lib-widget-track { display:block; width:38px; height:22px; border-radius:11px; background:var(--lumiverse-border); transition:background .16s ease; }
  .lib-widget-track::after { content:''; position:absolute; top:3px; left:3px; width:16px; height:16px; border-radius:50%; background:var(--lumiverse-text); transition:transform .16s ease; }
  .lib-widget-switch input:checked + .lib-widget-track { background:var(--lumiverse-primary); }
  .lib-widget-switch input:checked + .lib-widget-track::after { transform:translateX(16px); }
  .lib-widget-switch input:focus-visible + .lib-widget-track { outline:2px solid var(--lumiverse-primary); outline-offset:3px; }
  .lib-widget-switch input:disabled + .lib-widget-track { cursor:not-allowed; opacity:.5; }
  .lib-floating-widget { display:grid; place-items:center; width:100%; height:100%; padding:0; border:0; background:transparent; color:var(--lumiverse-primary); cursor:pointer; transition:transform .18s ease; }
  .lib-floating-widget:hover { transform:scale(1.08); }
  .lib-floating-widget:focus-visible { outline:2px solid var(--lumiverse-primary); outline-offset:2px; }
  .lib-floating-widget svg { display:block; width:32px; height:32px; }
  @media (prefers-reduced-motion:reduce) {
    .lib-floating-widget, .lib-widget-track, .lib-widget-track::after { transition:none; }
  }
  .lib-button { appearance:none; border:1px solid color-mix(in srgb, var(--lumiverse-primary) 48%, var(--lumiverse-border)); border-radius:10px; padding:9px 13px; background:color-mix(in srgb, var(--lumiverse-primary) 14%, var(--lumiverse-fill)); color:var(--lumiverse-text); font:inherit; font-weight:650; cursor:pointer; }
  .lib-button:hover { background:color-mix(in srgb, var(--lumiverse-primary) 22%, var(--lumiverse-fill)); }
  .lib-button:disabled { cursor:not-allowed; opacity:.5; }
  .lib-button-danger { border-color:color-mix(in srgb, #ef4444 55%, var(--lumiverse-border)); background:color-mix(in srgb, #ef4444 13%, var(--lumiverse-fill)); }
  .lib-button-quiet { background:var(--lumiverse-fill-subtle); border-color:var(--lumiverse-border); font-weight:550; }
  .lib-shell { display:flex; flex-direction:column; width:100%; height:min(760px, calc(100vh - 128px)); min-height:min(540px, calc(100vh - 128px)); color:var(--lumiverse-text); overflow:hidden; }
  .lib-summary { display:flex; align-items:center; justify-content:space-between; gap:12px; padding:0 0 12px; color:var(--lumiverse-text-muted); font-size:12px; }
  .lib-toolbar { display:grid; grid-template-columns:minmax(180px, 1fr) auto auto auto; align-items:center; gap:10px; padding-bottom:12px; border-bottom:1px solid var(--lumiverse-border); }
  .lib-toolbar[data-picker="true"] { grid-template-columns:minmax(180px, 1fr) auto auto; }
  .lib-search { width:100%; min-width:0; box-sizing:border-box; border:1px solid var(--lumiverse-border); border-radius:10px; padding:9px 11px; background:var(--lumiverse-fill); color:var(--lumiverse-text); font:inherit; }
  .lib-filter-group { display:inline-flex; align-items:center; padding:2px; border:1px solid var(--lumiverse-border); border-radius:10px; background:var(--lumiverse-fill-subtle); }
  .lib-filter-option { position:relative; cursor:pointer; }
  .lib-filter-option input { position:absolute; width:1px; height:1px; opacity:0; pointer-events:none; }
  .lib-filter-segment { display:block; padding:7px 10px; border-radius:7px; color:var(--lumiverse-text-muted); font-size:12px; font-weight:600; line-height:1; white-space:nowrap; transition:background .16s ease, color .16s ease; }
  .lib-filter-option input:checked + .lib-filter-segment { background:color-mix(in srgb, var(--lumiverse-primary) 18%, var(--lumiverse-fill)); color:var(--lumiverse-text); box-shadow:0 0 0 1px color-mix(in srgb, var(--lumiverse-primary) 40%, transparent); }
  .lib-filter-option input:focus-visible + .lib-filter-segment { outline:2px solid color-mix(in srgb, var(--lumiverse-primary) 45%, transparent); outline-offset:1px; }
  .lib-filter-option input:disabled + .lib-filter-segment { cursor:not-allowed; opacity:.5; }
  .lib-select-all { display:inline-flex; align-items:center; gap:7px; color:var(--lumiverse-text-muted); font-size:12px; white-space:nowrap; }
  .lib-chat-only { display:inline-flex; align-items:center; gap:7px; color:var(--lumiverse-text-muted); font-size:12px; white-space:nowrap; cursor:pointer; }
  .lib-chat-only input { width:15px; height:15px; accent-color:var(--lumiverse-primary); cursor:pointer; }
  .lib-chat-only[data-disabled="true"] { opacity:.55; cursor:not-allowed; }
  .lib-chat-only[data-disabled="true"] input { cursor:not-allowed; }
  .lib-status { min-height:20px; padding:9px 2px 7px; color:var(--lumiverse-text-muted); font-size:12px; }
  .lib-status[data-tone="error"] { color:#ff9d9d; }
  .lib-status[data-tone="warning"] { color:#f6c56f; }
  .lib-status[data-tone="success"] { color:#8be0b0; }
  .lib-grid { flex:1 1 0; min-height:0; overflow-x:hidden; overflow-y:auto; scrollbar-gutter:stable; display:grid; grid-template-columns:repeat(auto-fill, minmax(190px, 1fr)); grid-auto-rows:max-content; align-items:start; align-content:start; gap:14px; padding:4px 4px 14px 0; }
  .lib-empty { grid-column:1/-1; display:grid; place-items:center; min-height:220px; padding:24px; border:1px dashed var(--lumiverse-border); border-radius:14px; color:var(--lumiverse-text-muted); text-align:center; }
  .lib-card { position:relative; align-self:start; min-width:0; height:max-content; overflow:hidden; border:1px solid var(--lumiverse-border); border-radius:14px; background:var(--lumiverse-fill-subtle); transition:border-color .16s ease, transform .16s ease; }
  .lib-card:hover { border-color:color-mix(in srgb, var(--lumiverse-primary) 55%, var(--lumiverse-border)); transform:translateY(-1px); }
  .lib-card[data-selected="true"] { border-color:var(--lumiverse-primary); box-shadow:0 0 0 1px var(--lumiverse-primary); }
  .lib-reference-badge { position:absolute; z-index:2; right:8px; top:8px; padding:4px 7px; border-radius:999px; background:rgba(30,41,59,.88); color:#fff; font-size:10px; font-weight:750; cursor:help; }
  .lib-video-badge { position:absolute; z-index:1; right:8px; bottom:8px; padding:5px 8px; border-radius:999px; background:rgba(15,23,42,.88); color:#fff; font-size:11px; font-weight:750; pointer-events:none; }
  .lib-check { position:absolute; z-index:2; left:9px; top:9px; display:grid; place-items:center; width:26px; height:26px; border-radius:8px; background:rgba(15,23,42,.78); backdrop-filter:blur(5px); }
  .lib-check input { width:16px; height:16px; accent-color:var(--lumiverse-primary); cursor:pointer; }
  .lib-preview-button { position:relative; display:grid; place-items:center; width:100%; aspect-ratio:1/1; min-height:0; overflow:hidden; padding:0; border:0; background:color-mix(in srgb, var(--lumiverse-fill-subtle) 78%, #000 22%); cursor:zoom-in; }
  .lib-thumb { display:block; width:100%; height:100%; object-fit:contain; color:transparent; }
  .lib-thumb-fallback { display:none; place-items:center; width:100%; height:100%; color:var(--lumiverse-text-muted); font-size:12px; }
  .lib-meta { display:grid; gap:5px; padding:10px 11px 12px; }
  .lib-filename { overflow:hidden; color:var(--lumiverse-text); font-size:12px; font-weight:700; text-overflow:ellipsis; white-space:nowrap; }
  .lib-detail { display:flex; justify-content:space-between; gap:8px; color:var(--lumiverse-text-dim); font-size:10px; }
  .lib-kind { overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
  .lib-generated { color:var(--lumiverse-primary); font-weight:700; }
  .lib-footer { display:flex; align-items:center; justify-content:space-between; gap:12px; padding-top:12px; border-top:1px solid var(--lumiverse-border); }
  .lib-footer-actions { display:flex; align-items:center; gap:9px; }
  .lib-page-jump { display:inline-flex; align-items:center; gap:6px; color:var(--lumiverse-text-muted); font-size:12px; white-space:nowrap; }
  .lib-page-input { width:58px; box-sizing:border-box; border:1px solid var(--lumiverse-border); border-radius:8px; padding:7px 6px; background:var(--lumiverse-fill); color:var(--lumiverse-text); font:inherit; text-align:center; }
  .lib-page-input:focus { border-color:var(--lumiverse-primary); outline:2px solid color-mix(in srgb, var(--lumiverse-primary) 26%, transparent); outline-offset:1px; }
  .lib-preview-shell { display:grid; grid-template-rows:minmax(0, 1fr) auto; width:100%; height:min(800px, calc(100vh - 128px)); min-height:280px; gap:12px; }
  .lib-preview-stage { position:relative; display:grid; min-height:0; overflow:hidden; border-radius:10px; background:color-mix(in srgb, var(--lumiverse-fill-subtle) 72%, #000 28%); }
  .lib-preview-media { position:relative; display:grid; place-items:center; width:100%; height:100%; min-height:0; overflow:hidden; }
  .lib-preview-media[data-zoomable="true"] { touch-action:none; }
  .lib-full-media { display:block; width:100%; height:100%; min-height:0; object-fit:contain; border-radius:10px; background:color-mix(in srgb, var(--lumiverse-fill-subtle) 72%, #000 28%); }
  .lib-full-media[data-zoomable="true"] { width:auto; height:auto; max-width:100%; max-height:100%; border-radius:0; background:transparent; transform-origin:center center; user-select:none; -webkit-user-select:none; -webkit-user-drag:none; touch-action:none; cursor:zoom-in; will-change:transform; }
  .lib-full-media[data-zoomed="true"] { cursor:grab; }
  .lib-full-media[data-panning="true"] { cursor:grabbing; }
  .lib-preview-zoom { position:absolute; z-index:3; top:12px; right:12px; display:flex; align-items:center; gap:6px; }
  .lib-preview-zoom[hidden] { display:none; }
  .lib-preview-zoom-button { appearance:none; display:grid; place-items:center; min-width:34px; height:34px; padding:0 8px; border:1px solid rgba(255,255,255,.22); border-radius:9px; background:rgba(15,23,42,.72); color:#fff; font:inherit; font-size:16px; line-height:1; cursor:pointer; backdrop-filter:blur(6px); }
  .lib-preview-zoom-button:hover:not(:disabled) { background:rgba(15,23,42,.9); }
  .lib-preview-zoom-button:disabled { cursor:default; opacity:.35; }
  .lib-preview-zoom-reset { font-size:11px; font-weight:650; }
  .lib-preview-loading, .lib-preview-error { display:grid; place-items:center; width:100%; height:100%; min-height:220px; padding:24px; box-sizing:border-box; color:var(--lumiverse-text-muted); text-align:center; }
  .lib-preview-error { color:#ff9d9d; }
  .lib-preview-nav { position:absolute; z-index:2; top:50%; display:grid; place-items:center; width:46px; height:64px; border:1px solid rgba(255,255,255,.2); border-radius:12px; background:rgba(15,23,42,.72); color:#fff; font:inherit; font-size:34px; line-height:1; cursor:pointer; transform:translateY(-50%); backdrop-filter:blur(6px); }
  .lib-preview-nav:hover:not(:disabled) { background:rgba(15,23,42,.9); }
  .lib-preview-nav:disabled { cursor:default; opacity:.28; }
  .lib-preview-nav-previous { left:12px; }
  .lib-preview-nav-next { right:12px; }
  .lib-preview-meta { display:flex; flex-wrap:wrap; justify-content:space-between; gap:8px 16px; color:var(--lumiverse-text-muted); font-size:11px; }
  .lib-preview-name { flex:1 1 100%; overflow:hidden; color:var(--lumiverse-text); font-weight:700; text-overflow:ellipsis; white-space:nowrap; }
  @media (max-width:700px) {
    .lib-shell { height:calc(100vh - 112px); min-height:360px; }
    .lib-toolbar { grid-template-columns:1fr auto; }
    .lib-filter-group { grid-column:1/-1; display:grid; grid-template-columns:repeat(3, 1fr); }
    .lib-filter-segment { text-align:center; }
    .lib-chat-only { grid-column:1/-1; }
    .lib-grid { grid-template-columns:repeat(2, minmax(0, 1fr)); gap:9px; }
    .lib-footer { align-items:stretch; flex-direction:column; }
    .lib-footer-actions { flex-wrap:wrap; justify-content:space-between; }
  }
`

function createElement(tag, className, text) {
  const element = document.createElement(tag)
  if (className) element.className = className
  if (text !== undefined) element.textContent = text
  return element
}

// Track window-level movement because the host owns the widget's pointer capture.
export function bindDragSafeClick(target, pointerTarget, action) {
  let start = null
  let dragged = false
  let timer = null
  const reset = () => {
    start = null
    dragged = false
    if (timer !== null) window.clearTimeout(timer)
    timer = null
  }
  const scheduleReset = () => {
    if (timer !== null) window.clearTimeout(timer)
    timer = window.setTimeout(reset, 0)
  }
  const onDown = (event) => {
    if (event.isPrimary === false) return
    reset()
    start = { id: event.pointerId, x: event.clientX, y: event.clientY }
  }
  const onMove = (event) => {
    if (!start || event.pointerId !== start.id) return
    if ((event.clientX - start.x) ** 2 + (event.clientY - start.y) ** 2 >= 36) dragged = true
  }
  const onUp = (event) => {
    if (start && event.pointerId === start.id) scheduleReset()
  }
  const onCancel = (event) => {
    if (start && event.pointerId === start.id) reset()
  }
  const onClick = (event) => {
    if (dragged) {
      event.preventDefault()
      event.stopPropagation()
      reset()
      return
    }
    reset()
    action(event)
  }
  target.addEventListener('pointerdown', onDown)
  target.addEventListener('click', onClick)
  pointerTarget.addEventListener('pointermove', onMove, true)
  pointerTarget.addEventListener('pointerup', onUp, true)
  pointerTarget.addEventListener('pointercancel', onCancel, true)
  return {
    markDragged() { dragged = true; scheduleReset() },
    destroy() {
      reset()
      target.removeEventListener('pointerdown', onDown)
      target.removeEventListener('click', onClick)
      pointerTarget.removeEventListener('pointermove', onMove, true)
      pointerTarget.removeEventListener('pointerup', onUp, true)
      pointerTarget.removeEventListener('pointercancel', onCancel, true)
    },
  }
}

function relativeDate(unixSeconds) {
  if (!Number.isFinite(Number(unixSeconds))) return 'Unknown date'
  return new Date(Number(unixSeconds) * 1000).toLocaleString()
}

// The active chat is exposed by the host as a free state selector ({ chatId, characterId, avatarImageId }).
function getActiveChatId(ctx) {
  try {
    const get = ctx?.state?.get
    if (typeof get !== 'function') return null
    const value = get.call(ctx.state, 'chat.active')
    const id = value && typeof value === 'object' ? value.chatId : value
    const trimmed = typeof id === 'string' ? id.trim() : ''
    return trimmed.length > 0 && trimmed.length <= 256 ? trimmed : null
  } catch {
    return null
  }
}

async function safeDeleteImage(imageId) {
  const response = await fetch(`/api/v1/images/${encodeURIComponent(imageId)}?unused=true`, {
    method: 'DELETE',
    credentials: 'same-origin',
    headers: { Accept: 'application/json' },
  })
  const body = await response.json().catch(() => ({}))
  if (!response.ok) throw new Error(body.error || `Delete failed with status ${response.status}`)
  return body.deleted === true
}

// Message attachments and inline message content own images outside the
// gallery's own reference check, so a "safe" delete leaves them in the chat
// bubble. Find every attachment or inline image/video reference that points at
// a selected image and remove it through the host's own message endpoints,
// which also emit MESSAGE_EDITED so open chats drop the image.
const ATTACHMENT_SCAN_PAGE_SIZE = 100

function messageAttachmentsOf(message) {
  const attachments = message?.extra?.attachments
  return Array.isArray(attachments) ? attachments : []
}

function isImageAttachment(attachment, imageId) {
  return attachment && typeof attachment === 'object'
    && attachment.image_id === imageId
    && (attachment.type === undefined || attachment.type === 'image' || attachment.type === 'video')
}

function contentMatchesImage(text, imageId) {
  return typeof text === 'string' && stripInlineImageReferences(text, [imageId]) !== text
}

async function listAllChats() {
  const chats = []
  const seen = new Set()
  for (let offset = 0; ;) {
    const response = await fetch(`/api/v1/chats?limit=200&offset=${offset}`, {
      credentials: 'same-origin',
      headers: { Accept: 'application/json' },
    })
    if (!response.ok) throw new Error(`Could not list chats (status ${response.status})`)
    const body = await response.json().catch(() => null)
    const data = Array.isArray(body?.data) ? body.data : []
    for (const chat of data) {
      if (chat?.id && !seen.has(chat.id)) {
        seen.add(chat.id)
        chats.push(chat)
      }
    }
    offset += data.length
    const total = Number(body?.total)
    if (data.length === 0 || !Number.isFinite(total) || offset >= total) break
  }
  return chats
}

async function listChatMessages(chatId, full = false) {
  const messages = []
  const seen = new Set()
  for (let offset = 0; ;) {
    const response = await fetch(`/api/v1/chats/${encodeURIComponent(chatId)}/messages?${full ? 'full=true&' : ''}limit=${ATTACHMENT_SCAN_PAGE_SIZE}&offset=${offset}`, {
      credentials: 'same-origin',
      headers: { Accept: 'application/json' },
    })
    if (!response.ok) break
    const body = await response.json().catch(() => null)
    const data = Array.isArray(body?.data) ? body.data : Array.isArray(body) ? body : []
    for (const message of data) {
      if (message?.id && !seen.has(message.id)) {
        seen.add(message.id)
        messages.push(message)
      }
    }
    offset += data.length
    const total = Number(body?.total)
    if (data.length === 0 || !Number.isFinite(total) || offset >= total) break
  }
  return messages
}

function messageSwipes(message) {
  if (Array.isArray(message?.swipes) && message.swipes.length > 0) {
    return message.swipes.map((swipe) => typeof swipe === 'string' ? swipe : '')
  }
  return [typeof message?.content === 'string' ? message.content : '']
}

// `full: false` scans the light message projection (active swipe only), which
// is much smaller; the full pass is reserved for catching references in
// non-active swipe slots.
async function findImageReferences(imageIds, chatIds, { full = false } = {}) {
  const wanted = new Set(imageIds)
  const attachmentRefs = []
  const messageRefs = []
  const multiSwipeChatIds = new Set()
  await mapWithConcurrency(chatIds, 4, async (chatId) => {
    let messages
    try {
      messages = await listChatMessages(chatId, full)
    } catch {
      return
    }
    for (const message of messages) {
      for (const attachment of messageAttachmentsOf(message)) {
        if (wanted.has(attachment?.image_id) && isImageAttachment(attachment, attachment.image_id)) {
          attachmentRefs.push({ chatId, messageId: message.id, imageId: attachment.image_id })
        }
      }
      const inlineIds = new Set()
      if (full) {
        const swipes = messageSwipes(message)
        for (const imageId of wanted) {
          if (swipes.some((text) => contentMatchesImage(text, imageId))) inlineIds.add(imageId)
        }
      } else {
        if (Array.isArray(message.swipes) && message.swipes.length > 1) multiSwipeChatIds.add(chatId)
        const content = typeof message.content === 'string' ? message.content : ''
        for (const imageId of wanted) {
          if (contentMatchesImage(content, imageId)) inlineIds.add(imageId)
        }
      }
      for (const imageId of wanted) {
        if (stripMessageExtraReferences(message.extra, [imageId]).changed) inlineIds.add(imageId)
      }
      if (inlineIds.size > 0) {
        messageRefs.push({
          chatId,
          messageId: message.id,
          imageIds: [...inlineIds],
          ...(full
            ? { swipes: messageSwipes(message) }
            : { content: typeof message.content === 'string' ? message.content : '' }),
          extra: message.extra,
        })
      }
    }
  })
  return { attachmentRefs, messageRefs, multiSwipeChatIds: [...multiSwipeChatIds] }
}

async function detachImageAttachment(chatId, messageId, imageId) {
  const response = await fetch(`/api/v1/chats/${encodeURIComponent(chatId)}/messages/${encodeURIComponent(messageId)}/attachments/${encodeURIComponent(imageId)}`, {
    method: 'DELETE',
    credentials: 'same-origin',
    headers: { Accept: 'application/json' },
  })
  if (!response.ok && response.status !== 404) {
    const body = await response.json().catch(() => ({}))
    throw new Error(body.error || `Could not remove message attachment (status ${response.status})`)
  }
}

async function updateChatMessage(chatId, messageId, patch) {
  const response = await fetch(`/api/v1/chats/${encodeURIComponent(chatId)}/messages/${encodeURIComponent(messageId)}`, {
    method: 'PUT',
    credentials: 'same-origin',
    headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
    body: JSON.stringify(patch),
  })
  if (!response.ok) {
    const body = await response.json().catch(() => ({}))
    throw new Error(body.error || `Could not update chat message (status ${response.status})`)
  }
}

function stripMessageReferences(ref) {
  const extraResult = stripMessageExtraReferences(ref.extra, ref.imageIds)
  if (Array.isArray(ref.swipes)) {
    const sanitized = ref.swipes.map((text) => stripInlineImageReferences(text, ref.imageIds))
    const swipesChanged = sanitized.some((text, index) => text !== ref.swipes[index])
    if (!swipesChanged && !extraResult.changed) return { changed: false, patch: {}, removedIds: [] }
    const removedIds = ref.imageIds.filter((imageId) => {
      const hadSwipes = ref.swipes.some((text) => text.includes(imageId))
      const hasSwipes = sanitized.some((text) => text.includes(imageId))
      const hadExtra = stripMessageExtraReferences(ref.extra, [imageId]).changed
      const hasExtra = stripMessageExtraReferences(extraResult.extra, [imageId]).changed
      return (hadSwipes && !hasSwipes) || (hadExtra && !hasExtra)
    })
    const patch = {}
    if (swipesChanged) patch.swipes = sanitized
    if (extraResult.changed) patch.extra = extraResult.extra
    return { changed: true, patch, removedIds }
  }
  const content = typeof ref.content === 'string' ? ref.content : ''
  const sanitizedContent = stripInlineImageReferences(content, ref.imageIds)
  const contentChanged = sanitizedContent !== content
  if (!contentChanged && !extraResult.changed) return { changed: false, patch: {}, removedIds: [] }
  const removedIds = ref.imageIds.filter((imageId) => {
    const hadContent = content.includes(imageId)
    const hasContent = sanitizedContent.includes(imageId)
    const hadExtra = stripMessageExtraReferences(ref.extra, [imageId]).changed
    const hasExtra = stripMessageExtraReferences(extraResult.extra, [imageId]).changed
    return (hadContent && !hasContent) || (hadExtra && !hasExtra)
  })
  const patch = {}
  if (contentChanged) patch.content = sanitizedContent
  if (extraResult.changed) patch.extra = extraResult.extra
  return { changed: true, patch, removedIds }
}

function escapeReferencePattern(imageIds) {
  const ids = (Array.isArray(imageIds) ? imageIds : [imageIds]).filter((id) => typeof id === 'string' && id.length > 0)
  return ids.length ? new RegExp(ids.map((id) => id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|'), 'i') : null
}

function scrubExtraValue(value, idPattern) {
  if (typeof value === 'string') {
    return idPattern.test(value) ? { value: undefined, changed: true } : { value, changed: false }
  }
  if (Array.isArray(value)) {
    let changed = false
    const out = value.map((entry) => {
      const result = scrubExtraValue(entry, idPattern)
      if (result.changed) changed = true
      return result.value === undefined ? null : result.value
    })
    return { value: changed ? out : value, changed }
  }
  if (value && typeof value === 'object') {
    let changed = false
    const out = {}
    for (const [key, entry] of Object.entries(value)) {
      const result = scrubExtraValue(entry, idPattern)
      if (result.changed || result.value === undefined) changed = true
      if (result.value !== undefined) out[key] = result.value
    }
    return { value: changed ? out : value, changed }
  }
  return { value, changed: false }
}

// Removes image id references from message extra metadata (for example
// QuickGen's `spindle_metadata.quickGen.imageId`) while leaving the attachments
// array intact; attachments are removed through the host attachment endpoint.
function stripMessageExtraReferences(extra, imageIds) {
  if (!extra || typeof extra !== 'object' || Array.isArray(extra)) return { extra, changed: false }
  const idPattern = escapeReferencePattern(imageIds)
  if (!idPattern) return { extra, changed: false }
  let changed = false
  const out = {}
  for (const [key, value] of Object.entries(extra)) {
    if (key === 'attachments') {
      out[key] = value
      continue
    }
    const result = scrubExtraValue(value, idPattern)
    if (result.changed || result.value === undefined) changed = true
    if (result.value !== undefined) out[key] = result.value
  }
  return { extra: changed ? out : extra, changed }
}

export function setup(ctx) {
  ctx.deferReady()
  const removeStyle = ctx.dom.addStyle(STYLES)
  const pending = new Map()
  let requestSequence = 0
  let browserModal = null
  let browserState = null
  const previewModals = new Set()
  const pickerEvents = { probe: 'image_browser:picker:probe', availability: 'image_browser:picker:availability', request: 'image_browser:picker:request', result: 'image_browser:picker:result', cancel: 'image_browser:picker:cancel' }
  let permissionGranted = null
  let disposed = false
  let showWidget = true
  let widgetPreferenceReady = false
  let widgetPreferenceRevision = 0
  let pendingWidgetRevision = null
  let widgetSaveQueue = Promise.resolve()
  let widgetPreferenceError = ''
  let widgetUnavailable = ''
  let uiPanelsGranted = null

  function emitPicker(event, payload) {
    try { ctx.events?.emit(event, payload) }
    catch (error) { if (!disposed) throw error } // The host may invalidate events before teardown.
  }

  function announcePicker() {
    emitPicker(pickerEvents.availability, { version: 1, provider: 'image_browser', available: !disposed && permissionGranted === true })
  }
  function sendPickerResult(picker, status, extra = {}) {
    emitPicker(pickerEvents.result, { version: 1, provider: 'image_browser', requester: picker.requester, requestId: picker.requestId, status, ...extra })
  }
  function finishPicker(status, extra = {}) {
    if (!browserState?.picker) return
    const picker = browserState.picker
    browserState.picker = null
    sendPickerResult(picker, status, extra)
    browserModal?.dismiss()
  }
  const unsubscribePickerProbe = ctx.events?.on(pickerEvents.probe, announcePicker)
  const unsubscribePickerRequest = ctx.events?.on(pickerEvents.request, (request) => {
    if (request?.version !== 1 || request.requester !== 'quick_gen' || typeof request.requestId !== 'string' || !request.requestId || request.requestId.length > 256 || disposed) return
    if (permissionGranted !== true || browserModal) {
      sendPickerResult(request, 'error', { error: browserModal ? 'Image Browser is already open. Close it and try again.' : 'Enable Image Browser and grant its Images permission.' })
      return
    }
    void openBrowser(request)
  })
  const unsubscribePickerCancel = ctx.events?.on(pickerEvents.cancel, (request) => {
    if (request?.version === 1 && request.requester === browserState?.picker?.requester && request.requestId === browserState?.picker?.requestId) finishPicker('cancelled')
  })
  // Re-scope the visible page when the user switches chats while "Current chat only" is on.
  const unsubscribeChatSwitched = ctx.events?.on?.('CHAT_SWITCHED', () => {
    if (disposed) return
    const state = browserState
    if (state && !state.picker && state.currentChatOnly) void loadPage(0)
  })
  let floatingWidget = null
  let widgetInteraction = null
  let unsubscribeDrag = null
  let launcher = null
  let widgetSwitch = null

  function destroyWidget() {
    widgetInteraction?.destroy()
    widgetInteraction = null
    unsubscribeDrag?.()
    unsubscribeDrag = null
    try { floatingWidget?.destroy() } catch { /* the host may already have retired it */ }
    floatingWidget = null
  }

  function syncWidget() {
    if (disposed || !widgetPreferenceReady || !showWidget || permissionGranted !== true) {
      destroyWidget()
      widgetUnavailable = ''
      return
    }
    if (uiPanelsGranted === false || typeof ctx.ui.createFloatWidget !== 'function') {
      destroyWidget()
      widgetUnavailable = uiPanelsGranted === false
        ? 'Grant the UI panels permission in the Extensions panel to show the widget.'
        : 'Floating widgets are unavailable in this Lumiverse version.'
      return
    }
    if (floatingWidget) return
    try {
      floatingWidget = ctx.ui.createFloatWidget({
        width: 48,
        height: 48,
        initialPosition: { x: 12, y: Math.max(72, Math.round((window.innerHeight - 48) * 0.55)) },
        snapToEdge: true,
        tooltip: 'Open Image Browser',
        chromeless: true,
        persistGeometry: 'image-browser-launcher',
      })
      const button = createElement('button', 'lib-floating-widget')
      button.type = 'button'
      button.innerHTML = WIDGET_ICON_SVG
      button.title = 'Open Image Browser'
      button.setAttribute('aria-label', 'Open Image Browser')
      widgetInteraction = bindDragSafeClick(button, window, openBrowser)
      if (typeof floatingWidget.onDragEnd === 'function') {
        unsubscribeDrag = floatingWidget.onDragEnd(() => widgetInteraction?.markDragged())
      }
      floatingWidget.root.replaceChildren(button)
      widgetUnavailable = ''
    } catch {
      destroyWidget()
      widgetUnavailable = 'Floating widget unavailable. Grant the UI panels permission and reload the extension.'
    }
  }

  function applyWidgetPreference(result, revision) {
    if (disposed || revision !== widgetPreferenceRevision || pendingWidgetRevision !== null) return
    showWidget = result?.showWidget !== false
    widgetPreferenceReady = true
    widgetPreferenceError = ''
    syncWidget()
    renderLauncher()
  }

  async function loadWidgetPreference() {
    const revision = ++widgetPreferenceRevision
    try {
      const { result } = await rpc('image_browser_state_get')
      applyWidgetPreference(result, revision)
    } catch (error) {
      if (disposed || revision !== widgetPreferenceRevision) return
      widgetPreferenceError = `Could not load the widget preference: ${error instanceof Error ? error.message : String(error)}`
      // Let the user retry saving explicitly without overwriting state on a failed read.
      widgetPreferenceReady = true
      renderLauncher()
    }
  }

  function setWidgetVisibility(visible) {
    if (disposed || !widgetPreferenceReady || permissionGranted !== true) return
    showWidget = visible === true
    const revision = ++widgetPreferenceRevision
    pendingWidgetRevision = revision
    const patch = { showWidget }
    widgetPreferenceError = ''
    syncWidget()
    renderLauncher()
    // Preserve click order even when users toggle again before the first save completes.
    widgetSaveQueue = widgetSaveQueue.then(async () => {
      if (disposed) return
      try {
        await rpc('image_browser_state_patch', { patch })
      } catch (error) {
        if (!disposed && revision === widgetPreferenceRevision) {
          widgetPreferenceError = `Could not save the widget preference: ${error instanceof Error ? error.message : String(error)}`
        }
      }
      if (pendingWidgetRevision === revision) pendingWidgetRevision = null
      if (!disposed && revision === widgetPreferenceRevision) renderLauncher()
    })
  }

  function rpc(type, payload = {}) {
    requestSequence += 1
    const requestId = `image-browser-${Date.now().toString(36)}-${requestSequence.toString(36)}`
    return new Promise((resolve, reject) => {
      const timer = window.setTimeout(() => {
        pending.delete(requestId)
        reject(new Error('Image Browser request timed out.'))
      }, 20_000)
      pending.set(requestId, { resolve, reject, timer })
      ctx.sendToBackend({ type, requestId, ...payload })
    })
  }

  async function saveState(state, patch) {
    if (disposed || !state.storageReady) return
    try {
      await rpc('image_browser_state_patch', { patch })
      state.storageError = ''
    } catch (error) {
      state.storageError = `Could not save Image Browser preferences: ${error instanceof Error ? error.message : String(error)}`
    }
    if (browserState === state) renderBrowser()
  }

  const unsubscribeBackend = ctx.onBackendMessage((payload) => {
    if (!payload || typeof payload !== 'object') return
    if (payload.type === 'image_browser_permission_changed') {
      if (disposed) return
      if (payload.permission === 'ui_panels') {
        uiPanelsGranted = Boolean(payload.granted)
        syncWidget()
        renderLauncher()
        return
      }
      permissionGranted = Boolean(payload.granted)
      announcePicker()
      widgetPreferenceRevision += 1
      if (permissionGranted) void loadWidgetPreference()
      else {
        widgetPreferenceReady = false
        syncWidget()
      }
      renderLauncher()
      if (browserState) {
        browserState.permissionGranted = permissionGranted
        renderBrowser()
      }
      if (!permissionGranted) finishPicker('cancelled')
      return
    }
    if (payload.type === 'image_browser_assets_changed') return
    const entry = pending.get(payload.requestId)
    if (!entry) return
    window.clearTimeout(entry.timer)
    pending.delete(payload.requestId)
    if (payload.ok) entry.resolve(payload)
    else entry.reject(new Error(payload.error || 'Image Browser request failed.'))
  })

  const drawer = ctx.ui.registerDrawerTab({
    id: 'image-browser',
    title: 'Image Browser',
    shortName: 'Images',
    headerTitle: 'Image Browser',
    description: 'Browse, preview, and safely remove unused image assets',
    keywords: ['images', 'gallery', 'assets', 'cleanup', 'orphaned'],
    iconSvg: ICON_SVG,
  })
  drawer.root.classList.add('lib-launcher')

  function renderLauncher() {
    if (disposed) return
    if (!launcher) {
      const card = createElement('div', 'lib-launcher-card')
      const description = createElement('p')
      card.append(createElement('h3', '', 'Stored image assets'), description)
      const openButton = createElement('button', 'lib-button', 'Open Image Browser')
      openButton.type = 'button'
      openButton.addEventListener('click', openBrowser)
      const row = createElement('div', 'lib-launcher-card lib-widget-row')
      const copy = createElement('div', 'lib-widget-copy')
      const hint = createElement('div', 'lib-widget-hint')
      copy.append(createElement('div', 'lib-widget-label', 'Show Widget'), hint)
      const slot = createElement('div')
      row.append(copy, slot)
      drawer.root.replaceChildren(card, openButton, row)
      launcher = { description, openButton, hint }
      if (typeof ctx.components?.mountSwitch === 'function') {
        try {
          widgetSwitch = ctx.components.mountSwitch(slot, {
            checked: showWidget, disabled: true, size: 'md', ariaLabel: 'Show Widget', onChange: setWidgetVisibility,
          })
        } catch { /* use an accessible switch on older hosts */ }
      }
      if (!widgetSwitch) {
        const label = createElement('label', 'lib-widget-switch')
        const input = createElement('input')
        input.type = 'checkbox'
        input.setAttribute('role', 'switch')
        input.setAttribute('aria-label', 'Show Widget')
        input.addEventListener('change', () => setWidgetVisibility(input.checked))
        label.append(input, createElement('span', 'lib-widget-track'))
        slot.replaceChildren(label)
        launcher.input = input
      }
    }
    launcher.description.textContent = permissionGranted === false
      ? 'Grant the Images permission in the Extensions panel to browse your assets.'
      : 'Open a wide, paginated thumbnail browser. Safe deletion keeps every referenced image protected.'
    launcher.openButton.disabled = permissionGranted === false
    const disabled = !widgetPreferenceReady || permissionGranted !== true
    widgetSwitch?.update({ checked: showWidget, disabled })
    if (launcher.input) {
      launcher.input.checked = showWidget
      launcher.input.disabled = disabled
    }
    launcher.hint.textContent = widgetPreferenceError || widgetUnavailable || 'Show a draggable image icon that opens Image Browser.'
    launcher.hint.dataset.tone = widgetPreferenceError || widgetUnavailable ? 'warning' : ''
  }

  let inputAction = null
  let unsubscribeAction = () => {}
  if (typeof ctx.ui.registerInputBarAction === 'function') {
    try {
      inputAction = ctx.ui.registerInputBarAction({
        id: 'open-image-browser',
        label: 'Open Image Browser',
        iconSvg: ACTION_ICON_SVG,
        enabled: true,
      })
      if (typeof inputAction?.onClick === 'function') {
        unsubscribeAction = inputAction.onClick(openBrowser)
      }
    } catch (error) {
      try { inputAction?.destroy?.() } catch { /* best-effort cleanup */ }
      inputAction = null
      console.warn('[Image Browser] Input bar action is unavailable:', error)
    }
  }

  async function loadPage(offset = 0, selectedImageId = null) {
    const state = browserState
    if (!state) return
    const requestedOffset = Math.max(0, Math.trunc(Number(offset)) || 0)
    if (state.loading) { state.queuedOffset = requestedOffset; return }
    const { imageFilter, query, picker } = state
    const chatOnly = !picker && state.currentChatOnly === true
    const chatId = chatOnly ? getActiveChatId(ctx) : null
    const restoringSelection = picker && !query && typeof selectedImageId === 'string' && selectedImageId.length > 0 && selectedImageId.length <= 256
    let restoredImageId = null
    let selectionUnavailable = false
    state.loading = true
    state.status = `Loading images ${requestedOffset + 1}–${requestedOffset + PAGE_SIZE}…`
    state.tone = ''
    renderBrowser()
    try {
      let resolvedOffset = requestedOffset
      // Pausing the filter when no chat is open keeps "Current chat only" safe to leave enabled.
      const chatOnlyPayload = chatOnly && chatId ? { currentChatOnly: true, chatId } : {}
      let response = await rpc('image_browser_list', {
          limit: PAGE_SIZE,
          offset: resolvedOffset,
          imageFilter,
          ...(picker ? { picker: true, query } : {}),
          ...(restoringSelection ? { selectedImageId } : {}),
          ...chatOnlyPayload,
        })
      if (browserState !== state) return
      let result = response.result || { data: [], total: 0 }
      const resultItems = Array.isArray(result.data) ? result.data : []
      const resultTotal = Math.max(0, Number(result.total) || 0)

      if (resultItems.length === 0 && resultTotal > 0 && resolvedOffset >= resultTotal) {
        resolvedOffset = Math.max(0, (Math.ceil(resultTotal / PAGE_SIZE) - 1) * PAGE_SIZE)
        response = await rpc('image_browser_list', {
          limit: PAGE_SIZE,
          offset: resolvedOffset,
          imageFilter,
          ...(picker ? { picker: true, query } : {}),
          ...chatOnlyPayload,
        })
        if (browserState !== state) return
        result = response.result || { data: [], total: 0 }
      }

      if (state.imageFilter !== imageFilter || (picker && state.query !== query)) return
      state.items = Array.isArray(result.data) ? result.data : []
      for (const image of state.items) {
        if (image?.id && typeof image.owner_chat_id === 'string' && image.owner_chat_id) {
          state.imageChatIds.set(image.id, image.owner_chat_id)
        }
      }
      if (picker) state.items = state.items.filter((image) => String(image.mime_type || '').startsWith('image/'))
      if (restoringSelection) {
        state.imageFilter = result.imageFilter === 'non-generated' ? 'non-generated' : 'generated'
        resolvedOffset = Number.isSafeInteger(result.offset) && result.offset >= 0 ? result.offset : 0
        state.selectedImage = state.items.find((image) => image.id === selectedImageId) || null
        state.selected.clear()
        if (state.selectedImage) {
          state.selected.add(selectedImageId)
          restoredImageId = selectedImageId
        } else selectionUnavailable = true
      }
      state.total = Math.max(0, Number(result.total) || 0)
      state.offset = resolvedOffset
      state.permissionGranted = true
      permissionGranted = true
      const page = getPageWindow(state.offset, state.items.length, state.total)
      if (!picker) await saveState(state, { lastPage: page.pageNumber, imageFilter: state.imageFilter })
      if (browserState !== state) return
      state.status = state.items.length
        ? `Showing ${page.start}–${page.end} of ${state.total} images.`
        : state.total === 0
          ? chatOnly && chatId
            ? 'No images are linked to the current chat yet.'
            : state.imageFilter === 'generated'
              ? 'No generated images were found.'
              : state.imageFilter === 'non-generated'
                ? 'No non-generated images were found.'
                : 'No stored images were found.'
          : 'No images were found on this page.'
      if (chatOnly && !chatId) {
        state.status = `${state.status} (No chat is open, so "Current chat only" is paused — showing all images.)`
        state.tone = state.tone || 'warning'
      }
      if (selectionUnavailable) {
        state.status = `The previously selected image is unavailable. Showing Generated images. ${state.status}`
        state.tone = 'warning'
      }
    } catch (error) {
      if (browserState !== state) return
      state.status = error instanceof Error ? error.message : String(error)
      state.tone = 'error'
      if (String(state.status).includes('Images permission')) {
        state.permissionGranted = false
        permissionGranted = false
      }
    } finally {
      if (browserState !== state) return
      state.loading = false
      renderLauncher()
      renderBrowser({ scrollToImageId: restoredImageId })
      if (state.queuedOffset !== undefined) {
        const queued = state.queuedOffset
        delete state.queuedOffset
        void loadPage(queued)
      }
    }
  }

  async function openBrowser(request = null) {
    if (disposed || browserModal) return
    const picker = request?.requester === 'quick_gen' && request.version === 1 ? request : null
    browserModal = ctx.ui.showModal({
      title: 'Image Browser',
      width: 1120,
      maxHeight: Math.min(900, Math.max(520, window.innerHeight - 40)),
    })
    browserState = {
      root: browserModal.root,
      picker,
      selectedImage: null,
      confirming: false,
      searchTimer: null,
      items: [],
      offset: 0,
      total: 0,
      selected: new Set(),
      protectedImages: new Map(),
      mediaDimensions: new Map(),
      imageChatIds: new Map(),
      query: '',
      imageFilter: picker ? 'generated' : 'all',
      currentChatOnly: false,
      loading: true,
      storageReady: false,
      storageError: '',
      deleting: false,
      permissionGranted,
      status: 'Loading images…',
      tone: '',
    }
    browserState.root.classList.add('lib-shell')
    browserModal.onDismiss(() => {
      if (browserState?.picker) sendPickerResult(browserState.picker, 'cancelled')
      window.clearTimeout(browserState?.searchTimer)
      for (const preview of previewModals) preview.dismiss()
      browserModal = null
      browserState = null
    })
    if (picker) sendPickerResult(picker, 'opened')
    renderBrowser()
    const state = browserState
    const widgetRevision = widgetPreferenceRevision
    try {
      const { result } = await rpc('image_browser_state_get')
      if (browserState !== state) return
      applyWidgetPreference(result, widgetRevision)
      const offset = picker ? 0 : (result.lastPage - 1) * PAGE_SIZE
      state.offset = Number.isSafeInteger(offset) && offset >= 0 ? offset : 0
      if (!picker) {
        state.imageFilter = result.imageFilter
        state.currentChatOnly = result.currentChatOnly === true
      }
      state.protectedImages = new Map(Object.entries(result.references))
      state.storageReady = true
    } catch (error) {
      if (browserState !== state) return
      state.storageError = `Could not load saved preferences; changes will not be saved. Reopen Image Browser to retry. ${error instanceof Error ? error.message : String(error)}`
    }
    state.loading = false
    void loadPage(state.offset, picker?.selectedImageId)
  }

  function openPreview(image, previewImages) {
    if (!browserState) return
    const state = browserState
    const candidates = Array.isArray(previewImages) && previewImages.length > 0
      ? [...previewImages]
      : [image]
    let currentIndex = Math.max(0, candidates.findIndex((candidate) => candidate.id === image.id))
    let loading = false
    let dismissed = false
    let loadSequence = 0

    const preview = ctx.ui.showModal({
      title: 'Media preview',
      width: 1200,
      maxHeight: Math.min(940, Math.max(420, window.innerHeight - 40)),
    })
    previewModals.add(preview)
    const shell = createElement('div', 'lib-preview-shell')
    const stage = createElement('div', 'lib-preview-stage')
    const mediaHost = createElement('div', 'lib-preview-media')
    const previousButton = createElement('button', 'lib-preview-nav lib-preview-nav-previous', '‹')
    previousButton.type = 'button'
    previousButton.title = 'Previous image'
    previousButton.setAttribute('aria-label', 'Previous image')
    const nextButton = createElement('button', 'lib-preview-nav lib-preview-nav-next', '›')
    nextButton.type = 'button'
    nextButton.title = 'Next image'
    nextButton.setAttribute('aria-label', 'Next image')
    const zoomControls = createElement('div', 'lib-preview-zoom')
    zoomControls.hidden = true
    const zoomOutButton = createElement('button', 'lib-preview-zoom-button', '−')
    zoomOutButton.type = 'button'
    zoomOutButton.title = 'Zoom out'
    zoomOutButton.setAttribute('aria-label', 'Zoom out')
    const zoomResetButton = createElement('button', 'lib-preview-zoom-button lib-preview-zoom-reset', '100%')
    zoomResetButton.type = 'button'
    zoomResetButton.title = 'Reset zoom'
    zoomResetButton.setAttribute('aria-label', 'Reset zoom')
    const zoomInButton = createElement('button', 'lib-preview-zoom-button', '+')
    zoomInButton.type = 'button'
    zoomInButton.title = 'Zoom in'
    zoomInButton.setAttribute('aria-label', 'Zoom in')
    zoomControls.append(zoomOutButton, zoomResetButton, zoomInButton)
    const meta = createElement('div', 'lib-preview-meta')

    let zoom = { scale: 1, x: 0, y: 0 }
    let zoomableMedia = null
    let pinchStart = null
    let panStart = null
    let activePointers = new Map()

    function getUiScale() {
      try {
        const value = parseFloat(window.getComputedStyle(document.documentElement).getPropertyValue('--lumiverse-ui-scale'))
        return Number.isFinite(value) && value > 0 ? value : 1
      } catch {
        return 1
      }
    }

    function zoomGeometry() {
      if (!zoomableMedia) return null
      const bounds = {
        imageWidth: zoomableMedia.offsetWidth || 0,
        imageHeight: zoomableMedia.offsetHeight || 0,
        viewportWidth: mediaHost.clientWidth || 0,
        viewportHeight: mediaHost.clientHeight || 0,
      }
      const rect = typeof mediaHost.getBoundingClientRect === 'function'
        ? mediaHost.getBoundingClientRect()
        : { left: 0, top: 0, width: mediaHost.clientWidth || 0, height: mediaHost.clientHeight || 0 }
      const scale = getUiScale()
      return {
        bounds,
        scale,
        point: (clientX, clientY) => ({
          x: (clientX - rect.left - rect.width / 2) / scale,
          y: (clientY - rect.top - rect.height / 2) / scale,
        }),
      }
    }

    function applyZoom(next) {
      zoom = constrainImageZoom(next, zoomGeometry()?.bounds)
      if (!zoomableMedia) return
      zoomableMedia.style.transform = zoom.scale === 1
        ? ''
        : `translate3d(${zoom.x}px, ${zoom.y}px, 0) scale(${zoom.scale})`
      zoomableMedia.dataset.zoomed = String(zoom.scale > 1)
      zoomResetButton.textContent = `${Math.round(zoom.scale * 100)}%`
      zoomOutButton.disabled = zoom.scale <= 1
      zoomInButton.disabled = zoom.scale >= 4
    }

    function setZoomable(media) {
      zoomableMedia = media
      pinchStart = null
      panStart = null
      activePointers = new Map()
      zoom = { scale: 1, x: 0, y: 0 }
      zoomControls.hidden = !media
      mediaHost.dataset.zoomable = ''
      if (!media) return
      media.dataset.zoomable = 'true'
      media.draggable = false
      zoomResetButton.textContent = '100%'
      zoomOutButton.disabled = true
      zoomInButton.disabled = false
      mediaHost.dataset.zoomable = 'true'
    }

    function startPinch() {
      const pointers = [...activePointers.values()]
      const geometry = zoomGeometry()
      if (pointers.length < 2 || !geometry) return
      pinchStart = {
        distance: Math.hypot(pointers[0].x - pointers[1].x, pointers[0].y - pointers[1].y),
        point: geometry.point((pointers[0].x + pointers[1].x) / 2, (pointers[0].y + pointers[1].y) / 2),
        zoom,
      }
      panStart = null
    }

    function resetZoom() {
      pinchStart = null
      panStart = null
      activePointers = new Map()
      if (!zoomableMedia) return
      zoomableMedia.dataset.panning = 'false'
      applyZoom({ scale: 1, x: 0, y: 0 })
    }

    stage.addEventListener('wheel', (event) => {
      if (!zoomableMedia || !event.deltaY) return
      event.preventDefault()
      const geometry = zoomGeometry()
      if (!geometry) return
      const sensitivity = event.ctrlKey ? 0.01 : 0.002
      const point = geometry.point(event.clientX, event.clientY)
      applyZoom(pinchImageZoom(zoom, 1, Math.exp(-event.deltaY * sensitivity), point, point, geometry.bounds))
    }, { passive: false })

    stage.addEventListener('dblclick', (event) => {
      if (!zoomableMedia || event.target?.closest?.('button')) return
      if (zoom.scale > 1) { resetZoom(); return }
      const geometry = zoomGeometry()
      if (!geometry) return
      const point = geometry.point(event.clientX, event.clientY)
      applyZoom(pinchImageZoom(zoom, 1, 2, point, point, geometry.bounds))
    })

    mediaHost.addEventListener('pointerdown', (event) => {
      if (!zoomableMedia) return
      if (event.pointerType === 'mouse' && event.button !== 0) return
      activePointers.set(event.pointerId, { x: event.clientX, y: event.clientY })
      mediaHost.setPointerCapture?.(event.pointerId)
      if (activePointers.size >= 2) startPinch()
      else if (zoom.scale > 1) {
        panStart = { pointerId: event.pointerId, x: event.clientX, y: event.clientY, zoom }
        zoomableMedia.dataset.panning = 'true'
      }
    })

    mediaHost.addEventListener('pointermove', (event) => {
      if (!zoomableMedia || !activePointers.has(event.pointerId)) return
      activePointers.set(event.pointerId, { x: event.clientX, y: event.clientY })
      const geometry = zoomGeometry()
      if (!geometry) return
      if (activePointers.size >= 2) {
        if (!pinchStart) startPinch()
        if (!pinchStart) return
        const pointers = [...activePointers.values()]
        const distance = Math.hypot(pointers[0].x - pointers[1].x, pointers[0].y - pointers[1].y)
        const point = geometry.point((pointers[0].x + pointers[1].x) / 2, (pointers[0].y + pointers[1].y) / 2)
        applyZoom(pinchImageZoom(pinchStart.zoom, pinchStart.distance, distance, pinchStart.point, point, geometry.bounds))
        return
      }
      if (panStart && panStart.pointerId === event.pointerId && zoom.scale > 1) {
        applyZoom({
          scale: zoom.scale,
          x: panStart.zoom.x + (event.clientX - panStart.x) / geometry.scale,
          y: panStart.zoom.y + (event.clientY - panStart.y) / geometry.scale,
        })
      }
    })

    function endPointer(event) {
      if (!zoomableMedia) return
      activePointers.delete(event.pointerId)
      if (panStart?.pointerId === event.pointerId) {
        panStart = null
        zoomableMedia.dataset.panning = 'false'
      }
      if (activePointers.size < 2) pinchStart = null
      if (activePointers.size === 1 && zoom.scale > 1) {
        const [id, pointer] = [...activePointers.entries()][0]
        panStart = { pointerId: id, x: pointer.x, y: pointer.y, zoom }
      }
    }
    mediaHost.addEventListener('pointerup', endPointer)
    mediaHost.addEventListener('pointercancel', endPointer)

    zoomOutButton.addEventListener('click', () => {
      if (!zoomableMedia) return
      const geometry = zoomGeometry()
      const center = geometry ? { x: 0, y: 0 } : null
      applyZoom(pinchImageZoom(zoom, 1, Math.max(1, zoom.scale - 0.5), center, center, geometry?.bounds))
    })
    zoomInButton.addEventListener('click', () => {
      if (!zoomableMedia) return
      const geometry = zoomGeometry()
      const center = geometry ? { x: 0, y: 0 } : null
      applyZoom(pinchImageZoom(zoom, 1, Math.min(4, zoom.scale + 0.5), center, center, geometry?.bounds))
    })
    zoomResetButton.addEventListener('click', resetZoom)

    function updateNavigation() {
      previousButton.disabled = loading || currentIndex <= 0
      nextButton.disabled = loading || currentIndex >= candidates.length - 1
    }

    async function showImage(index) {
      if (dismissed || loading || index < 0 || index >= candidates.length) return
      currentIndex = index
      loading = true
      loadSequence += 1
      const sequence = loadSequence
      const target = candidates[currentIndex]
      updateNavigation()
      zoomableMedia = null
      zoomControls.hidden = true
      zoom = { scale: 1, x: 0, y: 0 }
      pinchStart = null
      panStart = null
      activePointers = new Map()
      delete mediaHost.dataset.zoomable
      mediaHost.replaceChildren(createElement('div', 'lib-preview-loading', `Loading ${target.original_filename || target.id}…`))
      meta.replaceChildren(
        createElement('span', 'lib-preview-name', target.original_filename || target.id),
        createElement('span', '', `${currentIndex + 1} of ${candidates.length}`),
      )

      try {
        const response = await rpc('image_browser_get', { imageId: target.id })
        if (dismissed || sequence !== loadSequence) return
        const fullImage = response.result
        if (!fullImage) throw new Error('The image is no longer available.')
        const isVideo = isVideoMedia(fullImage)
        const media = createElement(isVideo ? 'video' : 'img', 'lib-full-media')
        const dimensions = createElement('span', '', formatDimensions(state.mediaDimensions.get(target.id) || fullImage))
        const rememberDimensions = (size) => {
          if (dismissed || sequence !== loadSequence || !hasDimensions(size)) return
          dimensions.textContent = formatDimensions(size)
          if (browserState === state) {
            state.mediaDimensions.set(target.id, { width: size.width, height: size.height })
            renderBrowser({ preserveGridScroll: true })
          }
        }
        if (isVideo) {
          media.controls = true
          media.preload = 'metadata'
          if (!hasDimensions(fullImage)) {
            media.addEventListener('loadedmetadata', () => rememberDimensions({ width: media.videoWidth, height: media.videoHeight }))
          }
        } else {
          media.alt = fullImage.original_filename || 'Full image preview'
          if (!hasDimensions(fullImage)) {
            media.addEventListener('load', () => rememberDimensions({ width: media.naturalWidth, height: media.naturalHeight }))
          }
        }
        media.src = fullImage.url
        mediaHost.replaceChildren(media)
        if (isVideo) {
          setZoomable(null)
        } else {
          setZoomable(media)
          mediaHost.dataset.zoomable = 'true'
        }
        meta.replaceChildren(
          createElement('span', 'lib-preview-name', fullImage.original_filename || fullImage.id),
          dimensions,
          createElement('span', '', fullImage.mime_type || 'Unknown media type'),
          createElement('span', '', relativeDate(fullImage.created_at)),
          createElement('span', '', `${currentIndex + 1} of ${candidates.length}`),
        )
        if (hasDimensions(fullImage)) rememberDimensions(fullImage)
      } catch (error) {
        if (dismissed || sequence !== loadSequence) return
        mediaHost.replaceChildren(createElement('div', 'lib-preview-error', error instanceof Error ? error.message : String(error)))
      } finally {
        if (!dismissed && sequence === loadSequence) {
          loading = false
          updateNavigation()
        }
      }
    }

    previousButton.addEventListener('click', () => void showImage(currentIndex - 1))
    nextButton.addEventListener('click', () => void showImage(currentIndex + 1))
    shell.tabIndex = 0
    shell.addEventListener('keydown', (event) => {
      if (event.key === 'ArrowLeft' && !previousButton.disabled) {
        event.preventDefault()
        void showImage(currentIndex - 1)
      } else if (event.key === 'ArrowRight' && !nextButton.disabled) {
        event.preventDefault()
        void showImage(currentIndex + 1)
      }
    })
    preview.onDismiss(() => {
      previewModals.delete(preview)
      dismissed = true
      loadSequence += 1
    })
    stage.append(mediaHost, previousButton, nextButton, zoomControls)
    shell.append(stage, meta)
    preview.root.appendChild(shell)
    window.setTimeout(() => shell.focus(), 0)
    void showImage(currentIndex)
  }

  async function deleteSelected() {
    if (!browserState || browserState.picker || browserState.deleting || browserState.selected.size === 0) return
    const state = browserState
    const ids = [...browserState.selected]
    const knownProtectedCount = ids.filter((id) => browserState.protectedImages.has(id)).length
    const uncheckedCount = ids.length - knownProtectedCount
    const title = knownProtectedCount > 0
      ? `${knownProtectedCount} selected image${knownProtectedCount === 1 ? ' appears' : 's appear'} protected`
      : `Delete ${ids.length} selected image${ids.length === 1 ? '' : 's'}?`
    const knownProtectionWarning = knownProtectedCount > 0
      ? `${knownProtectedCount} selected image${knownProtectedCount === 1 ? ' is' : 's are'} already known to be referenced and will probably remain. `
      : ''
    const deletionWarning = uncheckedCount > 0
      ? `${uncheckedCount}${knownProtectedCount > 0 ? ' other' : ''} selected image${uncheckedCount === 1 ? '' : 's'} will be permanently deleted when unused. `
      : 'Lumiverse can check again in case the references have since been removed. '
    const { confirmed } = await ctx.ui.showConfirm({
      title,
      message: `${knownProtectionWarning}${deletionWarning}Any image or video references to chat messages (attachments or inline images) will also be removed from those messages. Images still referenced elsewhere stay stored and are labeled Referenced afterward. Deletion cannot be undone.`,
      variant: knownProtectedCount > 0 ? 'warning' : 'danger',
      confirmLabel: uncheckedCount === 0 ? 'Check again' : 'Delete images',
    })
    if (!confirmed || browserState !== state) return

    browserState.deleting = true
    browserState.status = `Checking ${ids.length} selected image${ids.length === 1 ? '' : 's'}…`
    browserState.tone = ''
    renderBrowser()

    // Try the host's safe delete first. Only images it retains can still be
    // referenced by chat messages, so scan messages just for those and remove
    // the matching attachment or inline image/video references before asking
    // the host to delete again.
    const initialResults = await mapWithConcurrency(ids, 3, async (id) => {
      try {
        const deleted = await safeDeleteImage(id)
        return deleted ? { id, status: 'deleted', referenceCount: 0 } : { id, status: 'retained' }
      } catch (error) {
        return { id, status: 'failed', error: error instanceof Error ? error.message : String(error) }
      }
    })
    const retainedIds = initialResults.filter((result) => result.status === 'retained').map((result) => result.id)
    const referenceCounts = new Map()
    const referenceErrors = new Map()
    const bumpReference = (imageId, amount = 1) => {
      referenceCounts.set(imageId, (referenceCounts.get(imageId) || 0) + amount)
    }
    const recordReferenceError = (imageIds, error) => {
      const message = error instanceof Error ? error.message : String(error)
      for (const imageId of imageIds) {
        if (!referenceErrors.has(imageId)) referenceErrors.set(imageId, message)
      }
    }
    const cleanReferences = async (references) => {
      // Inline content and metadata are updated once per message so several
      // selected images in the same message are stripped together instead of
      // overwriting each other.
      if (references.messageRefs.length > 0) {
        await mapWithConcurrency(references.messageRefs, 3, async (ref) => {
          try {
            const { changed, patch, removedIds } = stripMessageReferences(ref)
            if (!changed) return
            await updateChatMessage(ref.chatId, ref.messageId, patch)
            for (const imageId of removedIds) bumpReference(imageId)
          } catch (error) {
            recordReferenceError(ref.imageIds, error)
          }
        })
      }
      if (references.attachmentRefs.length > 0) {
        await mapWithConcurrency(references.attachmentRefs, 3, async (ref) => {
          try {
            await detachImageAttachment(ref.chatId, ref.messageId, ref.imageId)
            bumpReference(ref.imageId)
          } catch (error) {
            recordReferenceError([ref.imageId], error)
          }
        })
      }
    }
    const resultsById = new Map(initialResults.map((result) => [result.id, result]))
    const pendingIds = new Set(retainedIds)
    const scanReferences = async (chatIds, { full }) => {
      if (chatIds.length === 0 || pendingIds.size === 0) return []
      let references
      try {
        references = await findImageReferences([...pendingIds], chatIds, { full })
      } catch {
        return []
      }
      await cleanReferences(references)
      return references.multiSwipeChatIds || []
    }
    const finalizePending = async () => {
      if (pendingIds.size === 0) return
      const outcomes = await mapWithConcurrency([...pendingIds], 3, async (id) => {
        const referenceCount = referenceCounts.get(id) || 0
        const referenceError = referenceErrors.get(id)
        let exists = true
        if (referenceCount > 0) {
          // Removing the last reference can delete the now-unreferenced image.
          try {
            const response = await rpc('image_browser_get', { imageId: id })
            exists = Boolean(response.result)
          } catch {
            exists = false
          }
          if (!exists) return { id, status: 'deleted', referenceCount }
          try {
            if (await safeDeleteImage(id)) return { id, status: 'deleted', referenceCount }
          } catch (error) {
            return { id, status: 'failed', error: error instanceof Error ? error.message : String(error) }
          }
        }
        if (referenceError) return { id, status: 'failed', error: referenceError }
        return { id, status: 'protected', referenceCount }
      })
      for (const outcome of outcomes) {
        resultsById.set(outcome.id, outcome)
        if (outcome.status !== 'protected') pendingIds.delete(outcome.id)
      }
    }

    if (pendingIds.size > 0) {
      // Stage 1: scan the active chat and any chat that owns a selected image
      // with the light message projection (active swipe only).
      const candidateChatIds = new Set()
      const activeChatId = getActiveChatId(ctx)
      if (activeChatId) candidateChatIds.add(activeChatId)
      for (const id of pendingIds) {
        const ownerChatId = state.imageChatIds?.get(id)
        if (ownerChatId) candidateChatIds.add(ownerChatId)
      }
      const scannedChats = new Set(candidateChatIds)
      const multiSwipeChatIds = new Set()
      for (const chatId of await scanReferences([...candidateChatIds], { full: false })) multiSwipeChatIds.add(chatId)
      await finalizePending()

      // Stage 2: remaining chats, still light projection and parallelized.
      if (pendingIds.size > 0) {
        const remainingChatIds = []
        try {
          const chats = await listAllChats()
          for (const chat of chats) {
            if (typeof chat?.id === 'string' && chat.id && !scannedChats.has(chat.id)) remainingChatIds.push(chat.id)
          }
        } catch { /* chat lookup unavailable; leave images protected */ }
        for (const chatId of await scanReferences(remainingChatIds, { full: false })) multiSwipeChatIds.add(chatId)
        await finalizePending()
      }

      // Stage 3: only chats with multi-swipe messages need full payloads to
      // catch references in non-active swipe slots.
      if (pendingIds.size > 0 && multiSwipeChatIds.size > 0) {
        await scanReferences([...multiSwipeChatIds], { full: true })
        await finalizePending()
      }
    }
    const results = ids.map((id) => resultsById.get(id))

    const summary = summarizeDeleteResults(results)
    const deletedIds = new Set(results.filter((result) => result.status === 'deleted').map((result) => result.id))
    const protectedIds = results.filter((result) => result.status === 'protected').map((result) => result.id)
    await saveState(state, { protectedIds, deletedIds: [...deletedIds] })
    if (browserState !== state) return
    browserState.items = browserState.items.filter((image) => !deletedIds.has(image.id))
    browserState.total = Math.max(0, browserState.total - summary.deleted)
    browserState.selected.clear()
    for (const id of deletedIds) browserState.protectedImages.delete(id)
    const confirmedAt = Date.now()
    for (const id of protectedIds) browserState.protectedImages.set(id, confirmedAt)
    browserState.deleting = false
    const referenceTotal = results.reduce((sum, result) => sum + (result.referenceCount || 0), 0)
    browserState.status = [
      `${summary.deleted} deleted`,
      referenceTotal
        ? `${referenceTotal} chat message reference${referenceTotal === 1 ? '' : 's'} removed`
        : null,
      summary.protected
        ? `${summary.protected} kept because ${summary.protected === 1 ? 'it is' : 'they are'} referenced (still shown)`
        : null,
      summary.failed ? `${summary.failed} failed` : null,
    ].filter(Boolean).join(' · ')
    browserState.tone = summary.failed ? 'error' : summary.protected ? 'warning' : 'success'
    renderBrowser()
  }

  function renderCard(image, previewImages) {
    const state = browserState
    const isVideo = isVideoMedia(image)
    const card = createElement('article', 'lib-card')
    card.dataset.selected = String(browserState.selected.has(image.id))
    const referencedAt = browserState.protectedImages.get(image.id)
    card.dataset.protected = String(Number.isFinite(referencedAt))

    const checkboxLabel = createElement('label', 'lib-check')
    checkboxLabel.title = 'Select image'
    const checkbox = document.createElement('input')
    checkbox.type = state.picker ? 'radio' : 'checkbox'
    if (state.picker) checkbox.name = 'image-browser-picker-selection'
    checkbox.disabled = state.confirming
    checkbox.checked = browserState.selected.has(image.id)
    checkbox.setAttribute('aria-label', `Select ${image.original_filename || image.id}`)
    checkbox.addEventListener('change', () => {
      if (state.picker && checkbox.checked) { state.selected.clear(); state.selectedImage = image }
      if (checkbox.checked) browserState.selected.add(image.id)
      else browserState.selected.delete(image.id)
      renderBrowser({ preserveGridScroll: true })
    })
    checkboxLabel.appendChild(checkbox)

    const previewButton = createElement('button', 'lib-preview-button')
    previewButton.type = 'button'
    previewButton.disabled = state.confirming
    previewButton.title = isVideo ? 'Play video' : 'Open full image'
    previewButton.setAttribute('aria-label', `Preview ${isVideo ? 'video ' : ''}${image.original_filename || image.id}`)
    const thumbnail = createElement('img', 'lib-thumb')
    thumbnail.src = image.url
    thumbnail.alt = isVideo ? `Video thumbnail: ${image.original_filename || image.id}` : (image.original_filename || 'Image thumbnail')
    thumbnail.loading = 'lazy'
    const fallback = createElement('span', 'lib-thumb-fallback', 'Preview unavailable')
    thumbnail.addEventListener('error', () => {
      thumbnail.style.display = 'none'
      fallback.style.display = 'grid'
    })
    previewButton.append(thumbnail, fallback)
    if (isVideo) previewButton.appendChild(createElement('span', 'lib-video-badge', '▶ Video'))
    previewButton.addEventListener('click', () => openPreview(image, previewImages))

    const meta = createElement('div', 'lib-meta')
    const filename = createElement('div', 'lib-filename', image.original_filename || image.id)
    filename.title = image.original_filename || image.id
    const details = createElement('div', 'lib-detail')
    const kind = createElement('span', `lib-kind${isGeneratedImage(image) ? ' lib-generated' : ''}`, isGeneratedImage(image) ? 'Generated' : (image.mime_type || 'Unknown'))
    const dimensions = createElement('span', '', formatDimensions(browserState.mediaDimensions.get(image.id) || image))
    if (isVideo && !hasDimensions(browserState.mediaDimensions.get(image.id) || image)) {
      dimensions.title = 'Open the video preview to read its dimensions.'
    }
    details.append(kind, dimensions)
    meta.append(filename, details)
    card.append(checkboxLabel, previewButton, meta)
    if (Number.isFinite(referencedAt)) {
      const badge = createElement('span', 'lib-reference-badge', 'Referenced')
      badge.title = `Previously confirmed as referenced on ${new Date(referencedAt).toLocaleString()}. This cached status may have changed; select it and run the deletion check again to recheck.`
      card.appendChild(badge)
    }
    return card
  }

  function renderBrowser({ preserveGridScroll = false, scrollToImageId = null } = {}) {
    if (!browserState?.root) return
    const state = browserState
    const searchFocused = document.activeElement === state.root.querySelector('.lib-search')
    const previousGridScrollTop = preserveGridScroll
      ? Math.max(0, Number(state.root.querySelector('.lib-grid')?.scrollTop) || 0)
      : 0
    const visibleImages = state.picker ? state.items : filterImages(state.items, state.query, state.imageFilter)
    const page = getPageWindow(state.offset, state.items.length, state.total)
    state.root.replaceChildren()

    const summary = createElement('div', 'lib-summary')
    summary.append(
      createElement('span', '', state.total > 0
        ? `Page ${page.pageNumber} of ${page.pageCount} · ${page.start}–${page.end} of ${state.total}`
        : state.imageFilter === 'generated'
          ? '0 generated images'
          : state.imageFilter === 'non-generated'
            ? '0 non-generated images'
            : '0 stored images'),
      createElement('span', '', `${state.selected.size} selected`),
    )

    const toolbar = createElement('div', 'lib-toolbar')
    const search = createElement('input', 'lib-search')
    search.type = 'search'
    search.disabled = state.confirming
    search.placeholder = state.picker ? 'Search all images by filename, ID, or owner…' : 'Filter loaded images by filename, ID, or owner…'
    search.value = state.query
    search.addEventListener('input', () => {
      state.query = search.value
      if (state.picker) {
        window.clearTimeout(state.searchTimer)
        state.searchTimer = window.setTimeout(() => { if (browserState === state) void loadPage(0) }, 250)
        return
      }
      renderBrowser({ preserveGridScroll: true })
      const replacement = state.root.querySelector('.lib-search')
      replacement?.focus()
      replacement?.setSelectionRange(state.query.length, state.query.length)
    })
    const imageFilterGroup = createElement('div', 'lib-filter-group')
    imageFilterGroup.setAttribute('role', 'radiogroup')
    imageFilterGroup.setAttribute('aria-label', 'Image type')
    for (const option of [
      { value: 'all', label: 'All' },
      { value: 'generated', label: 'Generated' },
      { value: 'non-generated', label: 'Non-generated' },
    ]) {
      const optionLabel = createElement('label', 'lib-filter-option')
      if (option.value === 'non-generated') {
        optionLabel.title = 'Images not recognized as generated'
      }
      const radio = document.createElement('input')
      radio.type = 'radio'
      radio.name = 'image-browser-type-filter'
      radio.value = option.value
      radio.checked = state.imageFilter === option.value
      radio.disabled = state.loading || state.deleting || state.confirming
      radio.addEventListener('change', () => {
        if (!radio.checked || state.imageFilter === option.value) return
        state.imageFilter = option.value
        void loadPage(0)
      })
      optionLabel.append(radio, createElement('span', 'lib-filter-segment', option.label))
      imageFilterGroup.appendChild(optionLabel)
    }
    let chatOnlyLabel = null
    if (!state.picker) {
      const activeChatId = getActiveChatId(ctx)
      const disabled = state.loading || state.deleting || state.confirming || !activeChatId
      chatOnlyLabel = createElement('label', 'lib-chat-only')
      chatOnlyLabel.dataset.disabled = String(disabled)
      chatOnlyLabel.title = activeChatId
        ? 'Only show images linked to the current chat'
        : 'No chat is open. The option stays on but is paused, and applies when you open a chat.'
      const chatOnlyInput = document.createElement('input')
      chatOnlyInput.type = 'checkbox'
      chatOnlyInput.checked = state.currentChatOnly === true
      chatOnlyInput.disabled = disabled
      chatOnlyInput.setAttribute('aria-label', 'Only show images from the current chat')
      chatOnlyInput.addEventListener('change', () => {
        state.currentChatOnly = chatOnlyInput.checked
        void saveState(state, { currentChatOnly: state.currentChatOnly })
        void loadPage(0)
      })
      chatOnlyLabel.append(chatOnlyInput, document.createTextNode('Current chat only'))
    }
    const refreshButton = createElement('button', 'lib-button lib-button-quiet', 'Refresh')
    refreshButton.type = 'button'
    refreshButton.disabled = state.loading || state.deleting
    refreshButton.addEventListener('click', () => void loadPage(state.offset))
    toolbar.dataset.picker = String(Boolean(state.picker))
    toolbar.append(search, imageFilterGroup, ...(chatOnlyLabel ? [chatOnlyLabel] : []), refreshButton)

    const status = createElement('div', 'lib-status', state.permissionGranted === false
      ? 'Grant the Images permission in the Extensions panel, then refresh.'
      : [state.status, state.storageError].filter(Boolean).join(' '))
    status.dataset.tone = state.permissionGranted === false || state.storageError ? 'error' : state.tone

    const grid = createElement('div', 'lib-grid')
    let scrollTarget = null
    if (visibleImages.length === 0) {
      const chatEmpty = state.currentChatOnly && !state.picker && !state.loading && Boolean(getActiveChatId(ctx))
      grid.appendChild(createElement('div', 'lib-empty', state.loading
        ? 'Loading…'
        : chatEmpty
          ? 'No images are linked to the current chat yet.'
          : 'No loaded images match this view.'))
    } else {
      for (const image of visibleImages) {
        const card = renderCard(image, visibleImages)
        grid.appendChild(card)
        if (image.id === scrollToImageId) scrollTarget = card
      }
    }

    const footer = createElement('div', 'lib-footer')
    const selectAllLabel = createElement('label', 'lib-select-all')
    const selectAll = document.createElement('input')
    selectAll.type = 'checkbox'
    selectAll.checked = visibleImages.length > 0 && visibleImages.every((image) => state.selected.has(image.id))
    selectAll.indeterminate = !selectAll.checked && visibleImages.some((image) => state.selected.has(image.id))
    selectAll.addEventListener('change', () => {
      for (const image of visibleImages) {
        if (selectAll.checked) state.selected.add(image.id)
        else state.selected.delete(image.id)
      }
      renderBrowser({ preserveGridScroll: true })
    })
    selectAllLabel.append(selectAll, document.createTextNode('Select visible'))

    const footerActions = createElement('div', 'lib-footer-actions')
    const previousButton = createElement('button', 'lib-button lib-button-quiet', 'Previous')
    previousButton.type = 'button'
    previousButton.disabled = !page.hasPrevious || state.loading || state.deleting
    previousButton.addEventListener('click', () => void loadPage(page.previousOffset))
    const pageJump = createElement('label', 'lib-page-jump')
    pageJump.appendChild(document.createTextNode('Page'))
    const pageInput = createElement('input', 'lib-page-input')
    pageInput.type = 'number'
    pageInput.inputMode = 'numeric'
    pageInput.min = '1'
    pageInput.max = String(page.pageCount)
    pageInput.step = '1'
    pageInput.value = String(page.pageNumber)
    pageInput.disabled = state.loading || state.deleting
    pageInput.setAttribute('aria-label', `Page number, 1 to ${page.pageCount}`)
    const goToEnteredPage = () => {
      const requestedOffset = pageNumberToOffset(pageInput.value, page.pageCount)
      if (requestedOffset === null) {
        pageInput.setCustomValidity(`Enter a whole page number from 1 to ${page.pageCount}.`)
        pageInput.reportValidity()
        return
      }
      pageInput.setCustomValidity('')
      if (requestedOffset !== state.offset) void loadPage(requestedOffset)
    }
    pageInput.addEventListener('input', () => pageInput.setCustomValidity(''))
    pageInput.addEventListener('change', goToEnteredPage)
    pageInput.addEventListener('keydown', (event) => {
      if (event.key !== 'Enter') return
      event.preventDefault()
      goToEnteredPage()
    })
    pageJump.append(pageInput, document.createTextNode(`of ${page.pageCount}`))
    const nextButton = createElement('button', 'lib-button lib-button-quiet', 'Next')
    nextButton.type = 'button'
    nextButton.disabled = !page.hasNext || state.loading || state.deleting
    nextButton.addEventListener('click', () => void loadPage(page.nextOffset))
    const deleteButton = createElement('button', 'lib-button lib-button-danger', state.deleting ? 'Checking…' : `Delete unused (${state.selected.size})`)
    deleteButton.type = 'button'
    deleteButton.disabled = state.selected.size === 0 || state.loading || state.deleting || state.permissionGranted === false
    deleteButton.addEventListener('click', () => void deleteSelected())
    footerActions.append(previousButton, pageJump, nextButton, deleteButton)
    footer.append(selectAllLabel, footerActions)
    if (state.picker) {
      selectAllLabel.replaceChildren(document.createTextNode(state.selectedImage ? `Selected: ${state.selectedImage.original_filename || state.selectedImage.id}` : 'Choose one image.'))
      footerActions.replaceChildren(previousButton, pageJump, nextButton)
      const cancel = createElement('button', 'lib-button lib-button-quiet', 'Cancel')
      cancel.type = 'button'
      cancel.addEventListener('click', () => finishPicker('cancelled'))
      const use = createElement('button', 'lib-button', 'Use image')
      use.type = 'button'
      use.disabled = !state.selectedImage || state.confirming || state.permissionGranted !== true
      use.addEventListener('click', async () => {
        if (!state.selectedImage || state.confirming || state.permissionGranted !== true) return
        state.confirming = true; renderBrowser({ preserveGridScroll: true })
        try {
          const { result } = await rpc('image_browser_get', { imageId: state.selectedImage.id })
          if (browserState !== state || !state.picker) return
          if (!result || !String(result.mime_type || '').startsWith('image/')) throw new Error('This image is unavailable. Choose another image.')
          finishPicker('selected', { imageId: result.id })
        } catch (error) {
          if (browserState !== state) return
          state.status = error instanceof Error ? error.message : String(error)
          state.tone = 'error'
        } finally {
          if (browserState === state) { state.confirming = false; renderBrowser({ preserveGridScroll: true }) }
        }
      })
      footerActions.append(cancel, use)
    }

    state.root.append(summary, toolbar, status, grid, footer)
    if (preserveGridScroll) grid.scrollTop = previousGridScrollTop
    scrollTarget?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
    if (searchFocused) search.focus()
  }

  renderLauncher()
  void rpc('image_browser_permission')
    .then((response) => {
      if (disposed) return
      permissionGranted = Boolean(response.granted)
      announcePicker()
      renderLauncher()
      if (permissionGranted) void loadWidgetPreference()
    })
    .catch(() => {
      if (disposed) return
      permissionGranted = false
      announcePicker()
      renderLauncher()
    })

  ctx.ready()

  return () => {
    if (disposed) return
    disposed = true
    announcePicker()
    unsubscribePickerProbe?.()
    unsubscribePickerRequest?.()
    unsubscribePickerCancel?.()
    unsubscribeChatSwitched?.()
    destroyWidget()
    widgetSwitch?.destroy()
    browserModal?.dismiss()
    browserModal = null
    browserState = null
    for (const entry of pending.values()) {
      window.clearTimeout(entry.timer)
      entry.reject(new Error('Image Browser was unloaded.'))
    }
    pending.clear()
    unsubscribeBackend()
    unsubscribeAction()
    inputAction?.destroy?.()
    drawer.destroy()
    removeStyle()
  }
}
