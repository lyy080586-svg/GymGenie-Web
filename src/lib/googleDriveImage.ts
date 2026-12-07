/**
 * Google Drive Image Utilities for GymGenie
 *
 * Requirements:
 * 1. Supports both JPG/JPEG and animated GIF images.
 * 2. Never converts animated GIFs to static images.
 * 3. Extracts file IDs from all known Google Drive sharing/export formats.
 * 4. Converts sharing links to direct display URLs (via Google CDN).
 * 5. Provides fallback URLs and web viewer URLs.
 * 6. Detects animated GIF URLs to display appropriate format badges.
 */

const GOOGLE_DRIVE_HOST_PATTERN = /(?:drive|docs)\.google\.com|googleusercontent\.com/i

/**
 * Extracts the unique Google Drive file ID from a wide variety of link formats:
 * - https://drive.google.com/file/d/{id}/view?usp=sharing
 * - https://drive.google.com/file/d/{id}/view
 * - https://drive.google.com/open?id={id}
 * - https://drive.google.com/uc?id={id}
 * - https://drive.google.com/uc?export=view&id={id}
 * - https://drive.google.com/thumbnail?id={id}
 * - https://docs.google.com/file/d/{id}/edit
 * - https://lh3.googleusercontent.com/d/{id}
 * - Raw Google Drive file IDs (25-60 characters)
 */
export function extractGoogleDriveFileId(url: string | null | undefined): string | null {
  if (!url || typeof url !== 'string') return null
  const trimmed = url.trim()
  if (!trimmed) return null

  // 1. /file/d/{fileId}
  const fileDMatch = trimmed.match(/\/file\/d\/([a-zA-Z0-9_-]+)/i)
  if (fileDMatch?.[1]) return fileDMatch[1]

  // 2. id={fileId} parameter
  const idParamMatch = trimmed.match(/[?&]id=([a-zA-Z0-9_-]+)/i)
  if (idParamMatch?.[1]) return idParamMatch[1]

  // 3. googleusercontent.com/d/{fileId}
  const lh3Match = trimmed.match(/googleusercontent\.com\/d\/([a-zA-Z0-9_-]+)/i)
  if (lh3Match?.[1]) return lh3Match[1]

  // 4. Raw file ID check (Google Drive file IDs are typically 25 to 50 chars of [a-zA-Z0-9_-])
  if (
    trimmed.length >= 25 &&
    trimmed.length <= 60 &&
    /^[a-zA-Z0-9_-]+$/.test(trimmed) &&
    !trimmed.startsWith('http')
  ) {
    return trimmed
  }

  return null
}

/**
 * Checks whether the given string is a Google Drive link or file ID.
 */
export function isGoogleDriveUrl(url: string | null | undefined): boolean {
  if (!url || typeof url !== 'string') return false
  const trimmed = url.trim()
  if (GOOGLE_DRIVE_HOST_PATTERN.test(trimmed)) return true
  return Boolean(extractGoogleDriveFileId(trimmed))
}

/**
 * Converts a Google Drive sharing URL into a high-speed direct image display URL.
 *
 * We use `https://lh3.googleusercontent.com/d/{fileId}` because:
 * - It directly serves the raw image bytes (JPG, PNG, WebP, GIF).
 * - For animated GIFs, it preserves full multi-frame animation (unlike thumbnail APIs).
 * - It supports cross-origin embedding and browser edge caching.
 *
 * If the input is not a Google Drive URL, the trimmed original URL is returned as-is.
 */
export function toDirectImageUrl(url: string | null | undefined): string | null {
  if (!url || typeof url !== 'string') return null
  const trimmed = url.trim()
  if (!trimmed) return null

  const fileId = extractGoogleDriveFileId(trimmed)
  if (fileId) {
    return `https://lh3.googleusercontent.com/d/${fileId}`
  }

  return trimmed
}

/**
 * Secondary direct view URL for Google Drive files:
 * Uses `https://drive.google.com/thumbnail?id={fileId}&sz=w1200` which avoids CORP blocks.
 * Used as an automatic fallback if the primary CDN endpoint is blocked or throttled.
 */
export function toGoogleDriveFallbackUrl(url: string | null | undefined): string | null {
  const fileId = extractGoogleDriveFileId(url)
  if (!fileId) return null
  // Uses Google high-resolution thumbnail endpoint to bypass Cross-Origin-Resource-Policy (CORP) blocks
  return `https://drive.google.com/thumbnail?id=${fileId}&sz=w1200`
}

/**
 * Generates the canonical Google Drive web preview URL:
 * `https://drive.google.com/file/d/{fileId}/view`
 * Useful for opening the file in Google Drive to inspect sharing permissions.
 */
export function toGoogleDriveWebUrl(url: string | null | undefined): string | null {
  const fileId = extractGoogleDriveFileId(url)
  if (!fileId) return null
  return `https://drive.google.com/file/d/${fileId}/view`
}

/**
 * Detects whether the URL points to an animated GIF based on extension or parameters.
 */
export function isLikelyGif(url: string | null | undefined): boolean {
  if (!url || typeof url !== 'string') return false
  const lower = url.toLowerCase()
  return (
    lower.endsWith('.gif') ||
    lower.includes('.gif?') ||
    lower.includes('format=gif') ||
    lower.includes('mime=image/gif')
  )
}

