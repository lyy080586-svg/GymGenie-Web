import test from 'node:test'
import assert from 'node:assert/strict'
import {
  extractGoogleDriveFileId,
  isGoogleDriveUrl,
  toDirectImageUrl,
  toGoogleDriveFallbackUrl,
  toGoogleDriveWebUrl,
  isLikelyGif,
} from './googleDriveImage.ts'

const TEST_FILE_ID = '1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs'
const SAMPLE_PNG_ID = '13XE4Ah1aK5kSGniMbeard9DJ1iuroR_K'
const SAMPLE_JPG_ID = '1234567890abcdefghijklmnopqrstuv'
const SAMPLE_GIF_ID = '1gifAnimFileId9876543210zyxwvuts'

test('extractGoogleDriveFileId: extracts from standard /file/d/ sharing URL', () => {
  const url = `https://drive.google.com/file/d/${TEST_FILE_ID}/view?usp=sharing`
  assert.equal(extractGoogleDriveFileId(url), TEST_FILE_ID)
})

test('extractGoogleDriveFileId: extracts from /file/d/ view URL without parameters', () => {
  const url = `https://drive.google.com/file/d/${TEST_FILE_ID}/view`
  assert.equal(extractGoogleDriveFileId(url), TEST_FILE_ID)
})

test('extractGoogleDriveFileId: extracts from open?id= URL', () => {
  const url = `https://drive.google.com/open?id=${TEST_FILE_ID}`
  assert.equal(extractGoogleDriveFileId(url), TEST_FILE_ID)
})

test('extractGoogleDriveFileId: extracts from uc?id= URL', () => {
  const url = `https://drive.google.com/uc?id=${TEST_FILE_ID}`
  assert.equal(extractGoogleDriveFileId(url), TEST_FILE_ID)
})

test('extractGoogleDriveFileId: extracts from uc?export=view&id= URL', () => {
  const url = `https://drive.google.com/uc?export=view&id=${TEST_FILE_ID}`
  assert.equal(extractGoogleDriveFileId(url), TEST_FILE_ID)
})

test('extractGoogleDriveFileId: extracts from docs.google.com/file/d/ URL', () => {
  const url = `https://docs.google.com/file/d/${TEST_FILE_ID}/edit`
  assert.equal(extractGoogleDriveFileId(url), TEST_FILE_ID)
})

test('extractGoogleDriveFileId: extracts from googleusercontent.com/d/ URL', () => {
  const url = `https://lh3.googleusercontent.com/d/${TEST_FILE_ID}`
  assert.equal(extractGoogleDriveFileId(url), TEST_FILE_ID)
})

test('extractGoogleDriveFileId: extracts raw alphanumeric file ID', () => {
  assert.equal(extractGoogleDriveFileId(TEST_FILE_ID), TEST_FILE_ID)
})

test('extractGoogleDriveFileId: returns null for non-Google URLs or empty input', () => {
  assert.equal(extractGoogleDriveFileId('https://images.unsplash.com/photo-12345'), null)
  assert.equal(extractGoogleDriveFileId(''), null)
  assert.equal(extractGoogleDriveFileId(null), null)
  assert.equal(extractGoogleDriveFileId(undefined), null)
})

test('isGoogleDriveUrl: identifies Drive URLs and raw IDs', () => {
  assert.equal(isGoogleDriveUrl(`https://drive.google.com/file/d/${TEST_FILE_ID}/view`), true)
  assert.equal(isGoogleDriveUrl(TEST_FILE_ID), true)
  assert.equal(isGoogleDriveUrl('https://example.com/image.jpg'), false)
  assert.equal(isGoogleDriveUrl(''), false)
})

test('toDirectImageUrl: converts Drive sharing link to direct CDN URL preserving full bytes and GIF animation', () => {
  const sharingUrl = `https://drive.google.com/file/d/${TEST_FILE_ID}/view?usp=sharing`
  const expectedDirect = `https://lh3.googleusercontent.com/d/${TEST_FILE_ID}`
  assert.equal(toDirectImageUrl(sharingUrl), expectedDirect)
})

test('toDirectImageUrl: leaves non-Drive image URLs unchanged', () => {
  const nonDriveUrl = 'https://images.unsplash.com/photo-98765.jpg'
  assert.equal(toDirectImageUrl(nonDriveUrl), nonDriveUrl)
})

test('toGoogleDriveFallbackUrl: generates thumbnail fallback bypassing CORP restrictions', () => {
  const sharingUrl = `https://drive.google.com/file/d/${TEST_FILE_ID}/view?usp=sharing`
  assert.equal(
    toGoogleDriveFallbackUrl(sharingUrl),
    `https://drive.google.com/thumbnail?id=${TEST_FILE_ID}&sz=w1200`
  )
})

test('toGoogleDriveWebUrl: generates canonical view link for permission checking', () => {
  assert.equal(
    toGoogleDriveWebUrl(TEST_FILE_ID),
    `https://drive.google.com/file/d/${TEST_FILE_ID}/view`
  )
})

test('isLikelyGif: detects animated GIF extensions and mime hints', () => {
  assert.equal(isLikelyGif('https://example.com/animation.gif'), true)
  assert.equal(isLikelyGif('https://example.com/exercise.GIF?v=1'), true)
  assert.equal(isLikelyGif('https://example.com/photo.jpg'), false)
  assert.equal(isLikelyGif(null), false)
})

// --- Required Verification Tests (Section 8) ---

test('Scenario 1: Publicly shared JPG image URL transforms to direct CDN endpoint', () => {
  const jpgShareUrl = `https://drive.google.com/file/d/${SAMPLE_JPG_ID}/view?usp=sharing`
  const direct = toDirectImageUrl(jpgShareUrl)
  assert.equal(direct, `https://lh3.googleusercontent.com/d/${SAMPLE_JPG_ID}`)

  const fallback = toGoogleDriveFallbackUrl(jpgShareUrl)
  assert.equal(fallback, `https://drive.google.com/thumbnail?id=${SAMPLE_JPG_ID}&sz=w1200`)
})

test('Scenario 2: Publicly shared PNG image URL transforms to direct CDN endpoint', () => {
  const pngShareUrl = `https://drive.google.com/file/d/${SAMPLE_PNG_ID}/view?usp=sharing`
  const direct = toDirectImageUrl(pngShareUrl)
  assert.equal(direct, `https://lh3.googleusercontent.com/d/${SAMPLE_PNG_ID}`)
})

test('Scenario 3: Publicly shared animated GIF transforms to direct raw stream without resizing degradation', () => {
  const gifShareUrl = `https://drive.google.com/file/d/${SAMPLE_GIF_ID}/view`
  const direct = toDirectImageUrl(gifShareUrl)
  // Must point directly to /d/{fileId} without thumbnail parameters that would rasterize to static single frame
  assert.equal(direct, `https://lh3.googleusercontent.com/d/${SAMPLE_GIF_ID}`)
  assert.equal(isLikelyGif('https://lh3.googleusercontent.com/d/foo.gif'), true)
})

test('Scenario 4: Restricted Google Drive image produces valid web view URL for user inspection and sharing repair', () => {
  const restrictedUrl = `https://drive.google.com/file/d/${TEST_FILE_ID}/view`
  assert.equal(isGoogleDriveUrl(restrictedUrl), true)
  const webUrl = toGoogleDriveWebUrl(restrictedUrl)
  assert.equal(webUrl, `https://drive.google.com/file/d/${TEST_FILE_ID}/view`)
})

test('Scenario 5: Invalid Google Drive link is handled gracefully without crashing', () => {
  assert.equal(extractGoogleDriveFileId('https://drive.google.com/invalid/path/no_id'), null)
  assert.equal(toDirectImageUrl('https://drive.google.com/invalid/path/no_id'), 'https://drive.google.com/invalid/path/no_id')
  assert.equal(toGoogleDriveFallbackUrl('https://drive.google.com/invalid/path/no_id'), null)
})

test('Scenario 6: Non-Google Drive image URL remains untouched and is not identified as Drive', () => {
  const cdnUrl = 'https://cdn.example.com/exercises/squat.jpg?token=abc123xyz'
  assert.equal(isGoogleDriveUrl(cdnUrl), false)
  assert.equal(toDirectImageUrl(cdnUrl), cdnUrl)
  assert.equal(toGoogleDriveFallbackUrl(cdnUrl), null)
})
