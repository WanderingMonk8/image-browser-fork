import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import vm from 'node:vm'

async function createHarness(permission = true, listImplementation = null, stored = new Map()) {
  const source = await readFile(new URL('../dist/backend.js', import.meta.url), 'utf8')
  let frontendHandler
  const sent = []
  const listCalls = []
  const getCalls = []
  const eventHandlers = new Map()
  const storageCalls = []
  const storageErrors = { read: false, write: false }
  let permissionHandler
  const spindle = {
    permissions: {
      has: (name) => name === 'images' && permission,
      onChanged: (handler) => { permissionHandler = handler },
    },
    onFrontendMessage: (handler) => { frontendHandler = handler },
    sendToFrontend: (payload, userId) => sent.push({ payload, userId }),
    images: {
      list: async (options) => {
        listCalls.push(options)
        return listImplementation
          ? listImplementation(options)
          : { data: [{ id: 'image-1' }], total: 1 }
      },
      get: async (id, options) => {
        getCalls.push({ id, options })
        return { id, url: `/api/v1/images/${id}` }
      },
    },
    userStorage: {
      exists: async (path, userId) => {
        storageCalls.push({ method: 'exists', path, userId })
        if (storageErrors.read) throw new Error('Storage unavailable')
        return stored.has(`${userId}/${path}`)
      },
      getJson: async (path, { userId }) => {
        storageCalls.push({ method: 'getJson', path, userId })
        return JSON.parse(stored.get(`${userId}/${path}`))
      },
      setJson: async (path, value, { userId }) => {
        storageCalls.push({ method: 'setJson', path, userId })
        if (storageErrors.write) throw new Error('Storage write failed')
        stored.set(`${userId}/${path}`, JSON.stringify(value))
      },
    },
    on: (eventName, handler) => eventHandlers.set(eventName, handler),
    log: { info: () => undefined },
  }
  vm.runInNewContext(source, { spindle, Error, Number, Math, String })
  return { frontendHandler, sent, listCalls, getCalls, eventHandlers, permissionHandler, stored, storageCalls, storageErrors }
}

test('state persists across backend restarts and is isolated by authenticated account', async () => {
  const harness = await createHarness()
  await harness.frontendHandler({ type: 'image_browser_state_patch', userId: 'bob', patch: {
    lastPage: 4, imageFilter: 'generated', protectedIds: ['alice-image'],
  } }, 'alice')
  assert.ok(harness.storageCalls.every((call) => call.userId === 'alice'))
  const restarted = await createHarness(true, null, harness.stored)
  await restarted.frontendHandler({ type: 'image_browser_state_get' }, 'bob')
  assert.deepEqual(JSON.parse(JSON.stringify(restarted.sent[0].payload.result)), {
    version: 1, lastPage: 1, imageFilter: 'all', showWidget: true, currentChatOnly: false, references: {},
  })
  await restarted.frontendHandler({ type: 'image_browser_state_get' }, 'alice')
  const state = restarted.sent[1].payload.result
  assert.equal(state.lastPage, 4)
  assert.equal(state.imageFilter, 'generated')
  assert.equal(typeof state.references['alice-image'], 'number')
  assert.equal(restarted.sent[1].userId, 'alice')
})

test('concurrent incremental updates preserve other tabs preferences and references', async () => {
  const harness = await createHarness()
  await Promise.all([
    { lastPage: 3 },
    { imageFilter: 'non-generated' },
    { protectedIds: ['image-a'] },
    { protectedIds: ['image-b'] },
    { deletedIds: ['image-a'] },
  ].map((patch) => harness.frontendHandler({ type: 'image_browser_state_patch', patch }, 'alice')))
  const state = JSON.parse(harness.stored.get('alice/state.json'))
  assert.equal(state.lastPage, 3)
  assert.equal(state.imageFilter, 'non-generated')
  assert.deepEqual(Object.keys(state.references), ['image-b'])
})

test('reference cache expires and stays bounded while invalid preferences use defaults', async () => {
  const now = Date.now()
  const references = Object.fromEntries(Array.from({ length: 2001 }, (_, i) => [`image-${i}`, now - i]))
  references.expired = now - 91 * 24 * 60 * 60 * 1000
  references.future = now + 100_000
  references.invalid = 'yesterday'
  const stored = new Map([['alice/state.json', JSON.stringify({
    version: 1, lastPage: -4, imageFilter: 'bad', references,
  })]])
  const harness = await createHarness(true, null, stored)
  await harness.frontendHandler({ type: 'image_browser_state_get' }, 'alice')
  const state = harness.sent[0].payload.result
  assert.equal(state.lastPage, 1)
  assert.equal(state.imageFilter, 'all')
  assert.equal(Object.keys(state.references).length, 2000)
  for (const key of ['expired', 'future', 'invalid', 'image-2000']) assert.equal(state.references[key], undefined)
})

test('failed reads, corrupt JSON, invalid patches and failed writes do not overwrite saved state', async () => {
  const stored = new Map([['alice/state.json', '{broken']])
  const harness = await createHarness(true, null, stored)
  await harness.frontendHandler({ type: 'image_browser_state_patch', patch: { lastPage: 2 } }, 'alice')
  assert.equal(harness.sent.at(-1).payload.ok, false)
  assert.equal(stored.get('alice/state.json'), '{broken')
  stored.delete('alice/state.json')
  harness.storageErrors.read = true
  await harness.frontendHandler({ type: 'image_browser_state_get' }, 'alice')
  assert.equal(harness.sent.at(-1).payload.ok, false)
  harness.storageErrors.read = false
  harness.storageErrors.write = true
  await harness.frontendHandler({ type: 'image_browser_state_patch', patch: { lastPage: 2 } }, 'alice')
  assert.equal(harness.sent.at(-1).payload.ok, false)
  harness.storageErrors.write = false
  for (const patch of [{ lastPage: 0 }, { imageFilter: 'bad' }, { protectedIds: [null] }, { showWidget: 'false' }, { currentChatOnly: 'true' }]) {
    await harness.frontendHandler({ type: 'image_browser_state_patch', patch }, 'alice')
    assert.equal(harness.sent.at(-1).payload.ok, false)
  }
  assert.equal(stored.size, 0)
  await harness.frontendHandler({ type: 'image_browser_state_patch', patch: { lastPage: 2 } }, 'alice')
  assert.equal(harness.sent.at(-1).payload.ok, true)
  assert.equal(JSON.parse(stored.get('alice/state.json')).lastPage, 2)
})

test('state access requires a user identity and the Images permission', async () => {
  const harness = await createHarness(false)
  await harness.frontendHandler({ type: 'image_browser_state_get' }, 'alice')
  assert.equal(harness.sent.at(-1).payload.code, 'IMAGES_PERMISSION_REQUIRED')
  await harness.frontendHandler({ type: 'image_browser_state_patch', patch: { lastPage: 2 } }, undefined)
  assert.equal(harness.storageCalls.length, 0)
})

test('current chat only preference persists per account and survives restarts', async () => {
  const h = await createHarness()
  await h.frontendHandler({ type: 'image_browser_state_patch', patch: { currentChatOnly: true } }, 'alice')
  assert.equal(JSON.parse(h.stored.get('alice/state.json')).currentChatOnly, true)
  const restarted = await createHarness(true, null, h.stored)
  await restarted.frontendHandler({ type: 'image_browser_state_get' }, 'alice')
  assert.equal(restarted.sent.at(-1).payload.result.currentChatOnly, true)
  await restarted.frontendHandler({ type: 'image_browser_state_get' }, 'bob')
  assert.equal(restarted.sent.at(-1).payload.result.currentChatOnly, false)
  await restarted.frontendHandler({ type: 'image_browser_state_patch', patch: { currentChatOnly: false } }, 'alice')
  await restarted.frontendHandler({ type: 'image_browser_state_get' }, 'alice')
  assert.equal(restarted.sent.at(-1).payload.result.currentChatOnly, false)
})

test('widget visibility persists per account and survives unrelated state updates', async () => {
  const h = await createHarness()
  await h.frontendHandler({ type: 'image_browser_state_patch', patch: { showWidget: false } }, 'alice')
  await h.frontendHandler({ type: 'image_browser_state_patch', patch: { lastPage: 2 } }, 'alice')
  const restarted = await createHarness(true, null, h.stored)
  await restarted.frontendHandler({ type: 'image_browser_state_get' }, 'alice')
  assert.equal(restarted.sent.at(-1).payload.result.showWidget, false)
  await restarted.frontendHandler({ type: 'image_browser_state_get' }, 'bob')
  assert.equal(restarted.sent.at(-1).payload.result.showWidget, true)
})

test('UI panels permission changes reach the frontend without affecting Images access', async () => {
  const h = await createHarness()
  h.permissionHandler({ permission: 'ui_panels', granted: false })
  assert.deepEqual(JSON.parse(JSON.stringify(h.sent.at(-1).payload)), {
    type: 'image_browser_permission_changed', permission: 'ui_panels', granted: false,
  })
  await h.frontendHandler({ type: 'image_browser_list' }, 'alice')
  assert.equal(h.sent.at(-1).payload.ok, true)
})

test('current chat only forwards the active chat tag to the host-side list filter', async () => {
  const harness = await createHarness(true)
  await harness.frontendHandler({ type: 'image_browser_list', requestId: 'chat-1', limit: 60, offset: 0, currentChatOnly: true, chatId: 'chat-42' }, 'user-1')
  assert.deepEqual(
    JSON.parse(JSON.stringify(harness.listCalls[0])),
    { limit: 60, offset: 0, specificity: 'sm', userId: 'user-1', chatId: 'chat-42' },
  )
  assert.equal(harness.sent[0].payload.ok, true)
  await harness.frontendHandler({ type: 'image_browser_list', requestId: 'chat-2', limit: 60, offset: 0, currentChatOnly: true, chatId: '  chat-42  ' }, 'user-1')
  assert.equal(harness.listCalls[1].chatId, 'chat-42')
})

test('current chat only narrows generated and non-generated views to images tagged with the chat', async () => {
  const allImages = [
    { id: 'regular-here', original_filename: 'portrait.png', owner_chat_id: 'chat-42' },
    { id: 'generated-here', original_filename: 'image-gen-first.png', owner_chat_id: 'chat-42' },
    { id: 'generated-elsewhere', original_filename: 'image-gen-other.png', owner_chat_id: 'chat-elsewhere' },
    { id: 'untagged', original_filename: 'mystery.png' },
  ]
  const harness = await createHarness(true, (options) => ({
    data: allImages.slice(options.offset, options.offset + options.limit),
    total: allImages.length,
  }))
  await harness.frontendHandler({ type: 'image_browser_list', requestId: 'chat-3', limit: 60, imageFilter: 'generated', currentChatOnly: true, chatId: 'chat-42' }, 'user-1')
  assert.deepEqual(
    JSON.parse(JSON.stringify(harness.sent[0].payload.result.data)),
    [allImages[1]],
  )
  assert.equal(harness.sent[0].payload.result.total, 1)
  await harness.frontendHandler({ type: 'image_browser_list', requestId: 'chat-4', limit: 60, imageFilter: 'non-generated', currentChatOnly: true, chatId: 'chat-42' }, 'user-1')
  assert.deepEqual(
    JSON.parse(JSON.stringify(harness.sent[1].payload.result.data)),
    [allImages[0]],
  )
  assert.equal(harness.sent[1].payload.result.total, 1)
})

test('current chat only refuses to fall back to the whole library when no chat id is usable', async () => {
  for (const chatId of [undefined, '', '   ', 42, 'x'.repeat(257)]) {
    const harness = await createHarness(true)
    await harness.frontendHandler({ type: 'image_browser_list', requestId: 'chat-5', limit: 60, offset: 0, currentChatOnly: true, chatId }, 'user-1')
    assert.equal(harness.sent.at(-1).payload.ok, false)
    assert.equal(harness.sent.at(-1).payload.code, 'NO_ACTIVE_CHAT')
    assert.equal(harness.listCalls.length, 0)
  }
})

test('the QuickGen picker ignores the current chat only scope', async () => {
  const harness = await createHarness(true)
  await harness.frontendHandler({ type: 'image_browser_list', requestId: 'chat-6', picker: true, query: '', currentChatOnly: true, chatId: 'chat-42' }, 'user-1')
  assert.equal(harness.listCalls[0].chatId, undefined)
  assert.equal(harness.sent[0].payload.ok, true)
})

test('lists small thumbnails for the requesting user', async () => {
  const harness = await createHarness(true)
  await harness.frontendHandler({ type: 'image_browser_list', requestId: 'r1', limit: 60, offset: 0 }, 'user-1')
  assert.deepEqual(
    JSON.parse(JSON.stringify(harness.listCalls[0])),
    { limit: 60, offset: 0, specificity: 'sm', userId: 'user-1' },
  )
  assert.equal(harness.sent[0].payload.ok, true)
  assert.equal(harness.sent[0].payload.result.total, 1)
})

test('gets a full image for preview', async () => {
  const harness = await createHarness(true)
  await harness.frontendHandler({ type: 'image_browser_get', requestId: 'r2', imageId: 'image-1' }, 'user-1')
  assert.deepEqual(
    JSON.parse(JSON.stringify(harness.getCalls[0])),
    { id: 'image-1', options: { specificity: 'full', userId: 'user-1' } },
  )
  assert.equal(harness.sent[0].payload.result.url, '/api/v1/images/image-1')
})

test('picker searches the whole still-image library before pagination and keeps category totals accurate', async () => {
  const images = [
    ...Array.from({ length: 205 }, (_, i) => ({ id: `image-${i}`, mime_type: 'image/png', original_filename: `photo-${i}.png` })),
    { id: 'older-match', mime_type: 'image/png', original_filename: 'image-gen-needle.png' },
    { id: 'uploaded-match', mime_type: 'image/png', original_filename: 'needle-upload.png' },
    { id: 'video', mime_type: 'video/mp4', original_filename: 'image-gen-needle-video.png' },
  ]
  const h = await createHarness(true, ({ offset, limit }) => ({ data: images.slice(offset, offset + limit), total: images.length }))
  await h.frontendHandler({ type: 'image_browser_list', picker: true, query: 'NEEDLE', limit: 1, offset: 1 }, 'alice')
  assert.equal(h.listCalls.length, 2)
  assert.ok(h.listCalls.every((call) => call.userId === 'alice'))
  assert.equal(h.sent.at(-1).payload.result.total, 2)
  assert.equal(h.sent.at(-1).payload.result.data[0].id, 'uploaded-match')
  await h.frontendHandler({ type: 'image_browser_list', picker: true, query: 'needle', imageFilter: 'generated' }, 'alice')
  assert.equal(h.sent.at(-1).payload.result.total, 1)
  assert.equal(h.sent.at(-1).payload.result.data[0].id, 'older-match')
  await h.frontendHandler({ type: 'image_browser_list', picker: true, query: 'needle', imageFilter: 'non-generated' }, 'alice')
  assert.equal(h.sent.at(-1).payload.result.total, 1)
  assert.equal(h.sent.at(-1).payload.result.data[0].id, 'uploaded-match')
  assert.equal(h.listCalls.length, 2)
})

test('picker locates the selected generated image by ID and follows page shifts after uploads', async () => {
  const images = [
    { id: 'video', mime_type: 'video/mp4', original_filename: 'image-gen-video.png' },
    { id: 'upload', mime_type: 'image/png', original_filename: 'portrait.png' },
    ...Array.from({ length: 140 }, (_, i) => ({ id: `generated-${i}`, mime_type: 'image/png', original_filename: `image-gen-${i}.png` })),
  ]
  const h = await createHarness(true, ({ offset, limit }) => ({ data: images.slice(offset, offset + limit), total: images.length }))
  const request = { type: 'image_browser_list', picker: true, selectedImageId: 'generated-119', imageFilter: 'non-generated', query: 'unrelated', offset: 999, limit: 60, userId: 'bob' }
  await h.frontendHandler(request, 'alice')
  let result = h.sent.at(-1).payload.result
  assert.equal(result.imageFilter, 'generated')
  assert.equal(result.offset, 60)
  assert.equal(result.total, 140)
  assert.equal(result.data.at(-1).id, 'generated-119')
  assert.ok(h.listCalls.every((call) => call.userId === 'alice'))
  images.unshift({ id: 'new', mime_type: 'image/png', original_filename: 'image-gen-new.png' })
  h.eventHandlers.get('IMAGE_UPLOADED')({}, 'alice')
  await h.frontendHandler(request, 'alice')
  result = h.sent.at(-1).payload.result
  assert.equal(result.offset, 120)
  assert.equal(result.total, 141)
  assert.equal(result.data[0].id, 'generated-119')
  images.splice(images.findIndex((image) => image.id === 'generated-119'), 1)
  h.eventHandlers.get('IMAGE_DELETED')({}, 'alice')
  await h.frontendHandler(request, 'alice')
  result = h.sent.at(-1).payload.result
  assert.equal(result.offset, 0)
  assert.equal(result.imageFilter, 'generated')
  assert.equal(result.data[0].id, 'new')
})

test('picker restores uploaded images on their non-generated still-image page', async () => {
  const images = [
    { id: 'generated', mime_type: 'image/png', original_filename: 'image-gen-test.png' },
    { id: 'video', mime_type: 'video/mp4', original_filename: 'video.mp4' },
    ...Array.from({ length: 80 }, (_, i) => ({ id: `upload-${i}`, mime_type: 'image/png', original_filename: `photo-${i}.png` })),
  ]
  const h = await createHarness(true, ({ offset, limit }) => ({ data: images.slice(offset, offset + limit), total: images.length }))
  await h.frontendHandler({ type: 'image_browser_list', picker: true, selectedImageId: 'upload-65', imageFilter: 'generated', limit: 60 }, 'alice')
  const result = h.sent.at(-1).payload.result
  assert.equal(result.imageFilter, 'non-generated')
  assert.equal(result.offset, 60)
  assert.equal(result.total, 80)
  assert.equal(result.data[5].id, 'upload-65')
})

test('missing and video selections fall back to Generated page one; management ignores picker anchors', async () => {
  const images = [
    { id: 'video', mime_type: 'video/mp4', original_filename: 'image-gen-video.png' },
    { id: 'generated', mime_type: 'image/png', original_filename: 'image-gen-test.png' },
    { id: 'upload', mime_type: 'image/png', original_filename: 'photo.png' },
  ]
  const h = await createHarness(true, ({ offset, limit }) => ({ data: images.slice(offset, offset + limit), total: images.length }))
  for (const selectedImageId of ['missing', 'video']) {
    await h.frontendHandler({ type: 'image_browser_list', picker: true, selectedImageId, imageFilter: 'non-generated', offset: 60, query: 'no match' }, 'alice')
    const result = h.sent.at(-1).payload.result
    assert.equal(result.imageFilter, 'generated')
    assert.equal(result.offset, 0)
    assert.equal(result.total, 1)
    assert.equal(result.data[0].id, 'generated')
  }
  await h.frontendHandler({ type: 'image_browser_list', selectedImageId: 'upload', imageFilter: 'generated', offset: 1, limit: 1 }, 'alice')
  const result = h.sent.at(-1).payload.result
  assert.equal(result.total, 2)
  assert.equal(result.data[0].id, 'generated')
  assert.equal(result.imageFilter, undefined)
  assert.equal(result.offset, undefined)
})

test('paginates generated and non-generated images from one invalidated classification cache', async () => {
  const allImages = [
    { id: 'regular-1', original_filename: 'portrait.png' },
    { id: 'generated-1', original_filename: 'image-gen-first.png' },
    { id: 'regular-2', original_filename: 'photo.webp' },
    { id: 'generated-2', original_filename: 'IMAGE-GEN-second.png' },
  ]
  const harness = await createHarness(true, (options) => ({
    data: allImages.slice(options.offset, options.offset + options.limit),
    total: allImages.length,
  }))

  await harness.frontendHandler({
    type: 'image_browser_list',
    requestId: 'generated-1',
    limit: 1,
    offset: 1,
    imageFilter: 'generated',
  }, 'user-1')

  assert.equal(harness.listCalls.length, 1)
  assert.equal(harness.listCalls[0].limit, 200)
  assert.equal(harness.sent[0].payload.result.total, 2)
  assert.deepEqual(
    JSON.parse(JSON.stringify(harness.sent[0].payload.result.data)),
    [allImages[3]],
  )

  await harness.frontendHandler({
    type: 'image_browser_list',
    requestId: 'non-generated-1',
    limit: 1,
    offset: 0,
    imageFilter: 'non-generated',
  }, 'user-1')
  assert.equal(harness.listCalls.length, 1)
  assert.equal(harness.sent[1].payload.result.total, 2)
  assert.deepEqual(
    JSON.parse(JSON.stringify(harness.sent[1].payload.result.data)),
    [allImages[0]],
  )

  harness.eventHandlers.get('IMAGE_UPLOADED')({}, 'user-1')
  await harness.frontendHandler({
    type: 'image_browser_list',
    requestId: 'generated-3',
    imageFilter: 'generated',
  }, 'user-1')
  assert.equal(harness.listCalls.length, 2)
})

test('refuses image reads when permission is absent', async () => {
  const harness = await createHarness(false)
  await harness.frontendHandler({ type: 'image_browser_list', requestId: 'r3' }, 'user-1')
  assert.equal(harness.listCalls.length, 0)
  assert.equal(harness.sent[0].payload.code, 'IMAGES_PERMISSION_REQUIRED')
})
