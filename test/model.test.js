import assert from 'node:assert/strict'
import test from 'node:test'
import {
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
} from '../src/model.js'

const images = [
  { id: 'a', original_filename: 'image-gen-novelai-1.png', mime_type: 'image/png', width: 1024, height: 1024 },
  { id: 'b', original_filename: 'portrait.webp', mime_type: 'image/webp', owner_chat_id: 'chat-7' },
]

test('filters generated images and searchable ownership metadata', () => {
  assert.equal(isGeneratedImage(images[0]), true)
  assert.equal(isGeneratedImage(images[1]), false)
  assert.deepEqual(filterImages(images, '', 'generated').map((image) => image.id), ['a'])
  assert.deepEqual(filterImages(images, '', 'non-generated').map((image) => image.id), ['b'])
  assert.deepEqual(filterImages(images, 'CHAT-7', 'all').map((image) => image.id), ['b'])
  assert.equal(formatDimensions(images[0]), '1024 × 1024')
  assert.equal(formatDimensions(images[1]), 'Dimensions unavailable')
})

test('video detection uses the original media type even with an image filename or poster URL', () => {
  assert.equal(isVideoMedia({ mime_type: 'video/mp4', original_filename: 'poster.png', url: '/poster.webp' }), true)
  assert.equal(isVideoMedia({ mime_type: ' VIDEO/WEBM ' }), true)
  assert.equal(isVideoMedia({ mime_type: 'image/gif', original_filename: 'clip.mp4' }), false)
  assert.equal(isVideoMedia({}), false)
})

test('missing, zero, and invalid dimensions remain unavailable until real metadata loads', () => {
  for (const size of [{}, { width: null, height: null }, { width: 0, height: 0 }, { width: -1, height: 720 }, { width: Infinity, height: 720 }]) {
    assert.equal(hasDimensions(size), false)
    assert.equal(formatDimensions(size), 'Dimensions unavailable')
  }
  assert.equal(formatDimensions({ width: 1920, height: 1080 }), '1920 × 1080')
})

test('calculates fixed 60-image page windows without accumulating prior pages', () => {
  assert.deepEqual(getPageWindow(0, 60, 145), {
    start: 1,
    end: 60,
    pageNumber: 1,
    pageCount: 3,
    previousOffset: 0,
    nextOffset: 60,
    hasPrevious: false,
    hasNext: true,
  })
  assert.deepEqual(getPageWindow(60, 60, 145), {
    start: 61,
    end: 120,
    pageNumber: 2,
    pageCount: 3,
    previousOffset: 0,
    nextOffset: 120,
    hasPrevious: true,
    hasNext: true,
  })
  assert.deepEqual(getPageWindow(120, 25, 145), {
    start: 121,
    end: 145,
    pageNumber: 3,
    pageCount: 3,
    previousOffset: 60,
    nextOffset: 180,
    hasPrevious: true,
    hasNext: false,
  })
})

test('validates direct page entry and converts it to an offset', () => {
  assert.equal(pageNumberToOffset('1', 20), 0)
  assert.equal(pageNumberToOffset('20', 20), 1140)
  assert.equal(pageNumberToOffset('', 20), null)
  assert.equal(pageNumberToOffset('0', 20), null)
  assert.equal(pageNumberToOffset('21', 20), null)
  assert.equal(pageNumberToOffset('1.5', 20), null)
  assert.equal(pageNumberToOffset('1e1', 20), null)
  assert.equal(pageNumberToOffset('not-a-page', 20), null)
})

test('summarizes safe-delete outcomes', () => {
  assert.deepEqual(summarizeDeleteResults([
    { status: 'deleted' },
    { status: 'protected' },
    { status: 'protected' },
    { status: 'failed' },
  ]), { deleted: 1, protected: 2, failed: 1 })
})

test('bounded worker preserves result order and concurrency', async () => {
  let active = 0
  let maxActive = 0
  const output = await mapWithConcurrency([1, 2, 3, 4, 5], 2, async (value) => {
    active += 1
    maxActive = Math.max(maxActive, active)
    await new Promise((resolve) => setTimeout(resolve, 2))
    active -= 1
    return value * 10
  })
  assert.deepEqual(output, [10, 20, 30, 40, 50])
  assert.equal(maxActive, 2)
})

test('preview zoom clamps scale and pan to the viewport and zooms around points', () => {
  const bounds = { imageWidth: 400, imageHeight: 200, viewportWidth: 400, viewportHeight: 200 }
  assert.deepEqual(constrainImageZoom({ scale: 1.5, x: 50, y: -20 }, bounds), { scale: 1.5, x: 50, y: -20 })
  assert.deepEqual(constrainImageZoom({ scale: 1, x: 50, y: -20 }, bounds), { scale: 1, x: 0, y: 0 })
  assert.equal(constrainImageZoom({ scale: 99, x: 0, y: 0 }, bounds).scale, 4)
  assert.deepEqual(constrainImageZoom({ scale: 99, x: 0, y: 0 }, bounds), { scale: 4, x: 0, y: 0 })
  assert.deepEqual(constrainImageZoom({ scale: 4, x: 9999, y: -9999 }, bounds), { scale: 4, x: 600, y: -300 })
  const pinched = pinchImageZoom({ scale: 1, x: 0, y: 0 }, 100, 200, { x: 0, y: 0 }, { x: 0, y: 0 }, bounds)
  assert.equal(pinched.scale, 2)
  assert.deepEqual(pinched, { scale: 2, x: 0, y: 0 })
  const zoomedAtPoint = pinchImageZoom({ scale: 1, x: 0, y: 0 }, 1, 2, { x: 100, y: 0 }, { x: 100, y: 0 }, bounds)
  assert.deepEqual(zoomedAtPoint, { scale: 2, x: -100, y: 0 })
  assert.equal(pinchImageZoom({ scale: 2, x: 0, y: 0 }, 0, 200, { x: 0, y: 0 }, { x: 0, y: 0 }, bounds).scale, 2)
  assert.equal(pinchImageZoom({ scale: 2, x: 0, y: 0 }, 100, 10, { x: 0, y: 0 }, { x: 0, y: 0 }, bounds).scale, 1)
})

test('strips inline image and video references without touching other content', () => {
  const imageId = '11111111-2222-3333-4444-555555555555'
  const html = `<img src="/api/v1/images/${imageId}" alt="QuickGen image" />`
  assert.equal(stripInlineImageReferences(html, [imageId]), '')
  assert.equal(stripInlineImageReferences(`Hello\n\n${html}`, [imageId]), 'Hello')
  assert.equal(stripInlineImageReferences(`${html}\n\n${html}`, [imageId]), '')
  assert.equal(stripInlineImageReferences(`<video src="/api/v1/images/${imageId}" controls></video>`, [imageId]), '')
  assert.equal(stripInlineImageReferences(`![art](/api/v1/images/${imageId})`, [imageId]), '')
  assert.equal(stripInlineImageReferences('Keep <img src="/api/v1/images/other" />', [imageId]), 'Keep <img src="/api/v1/images/other" />')
  assert.equal(stripInlineImageReferences(`Mention ${imageId} in prose`, [imageId]), `Mention ${imageId} in prose`)
  assert.equal(stripInlineImageReferences(`<img src="https://example.test/api/v1/images/${imageId}?size=lg" />`, [imageId]), '')
})
