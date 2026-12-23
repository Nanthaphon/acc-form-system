// The company's logo, made into something Excel can hold: a PNG or a JPEG with
// its size known. The logo is kept as a data URL of whatever was uploaded —
// often a WebP or an SVG, which a browser draws but Excel will not read — so
// anything but PNG and JPEG is drawn onto a canvas and written out as PNG.

export interface LogoImage {
  bytes: Uint8Array
  type: 'png' | 'jpeg'
  width: number
  height: number
}

// Longest side of a converted logo. It prints at 44px; this keeps it sharp when
// the sheet is zoomed in without carrying a megabyte of picture.
const MAX_SIDE = 256

/** The bytes and type of a data: URL, or null when it is not one. */
export function parseDataUrl(url: string): { mime: string; bytes: Uint8Array } | null {
  const m = /^data:([^;,]+)((?:;[^;,]+)*?),(.*)$/s.exec(url.trim())
  if (!m) return null
  const mime = m[1].toLowerCase()
  const base64 = m[2].toLowerCase().includes(';base64')
  try {
    const body = m[3]
    if (base64) {
      const bin = atob(body.replace(/\s+/g, ''))
      const bytes = new Uint8Array(bin.length)
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
      return { mime, bytes }
    }
    return { mime, bytes: new TextEncoder().encode(decodeURIComponent(body)) }
  } catch { return null }
}

/** Width and height read from a PNG's or a JPEG's own header. */
export function imageSize(bytes: Uint8Array, type: 'png' | 'jpeg'): { width: number; height: number } | null {
  if (type === 'png') {
    // 8-byte signature, then the IHDR chunk: width and height as 32-bit big-endian.
    if (bytes.length < 24 || bytes[0] !== 0x89 || bytes[1] !== 0x50) return null
    const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
    const width = v.getUint32(16), height = v.getUint32(20)
    return width && height ? { width, height } : null
  }
  // JPEG: walk the segments to the first "start of frame" (C0–CF except C4, C8, CC).
  if (bytes.length < 4 || bytes[0] !== 0xFF || bytes[1] !== 0xD8) return null
  let at = 2
  while (at + 9 < bytes.length) {
    if (bytes[at] !== 0xFF) { at++; continue }
    const marker = bytes[at + 1]
    if (marker === 0xFF) { at++; continue }
    if (marker >= 0xC0 && marker <= 0xCF && marker !== 0xC4 && marker !== 0xC8 && marker !== 0xCC) {
      const height = (bytes[at + 5] << 8) | bytes[at + 6]
      const width = (bytes[at + 7] << 8) | bytes[at + 8]
      return width && height ? { width, height } : null
    }
    at += 2 + ((bytes[at + 2] << 8) | bytes[at + 3])
  }
  return null
}

function asImage(bytes: Uint8Array, mime: string): LogoImage | null {
  const type = mime === 'image/png' ? 'png' : mime === 'image/jpeg' || mime === 'image/jpg' ? 'jpeg' : null
  if (!type) return null
  const size = imageSize(bytes, type)
  return size ? { bytes, type, ...size } : null
}

// Draws anything the browser can show onto a canvas and reads it back as PNG.
async function redraw(src: string): Promise<LogoImage | null> {
  if (typeof document === 'undefined') return null
  const img = document.createElement('img')
  img.src = src
  await img.decode()
  const scale = Math.min(1, MAX_SIDE / Math.max(img.naturalWidth || 1, img.naturalHeight || 1))
  const width = Math.max(1, Math.round((img.naturalWidth || MAX_SIDE) * scale))
  const height = Math.max(1, Math.round((img.naturalHeight || MAX_SIDE) * scale))
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  if (!ctx) return null
  ctx.drawImage(img, 0, 0, width, height)
  const blob = await new Promise<Blob | null>(res => canvas.toBlob(res, 'image/png'))
  if (!blob) return null
  return { bytes: new Uint8Array(await blob.arrayBuffer()), type: 'png', width, height }
}

/**
 * The logo as Excel can hold it, or null when it cannot be had — a sheet
 * without its logo is better than no sheet, so a failure here is never an error.
 */
export async function logoForExcel(src: string | null | undefined): Promise<LogoImage | null> {
  if (!src) return null
  try {
    const data = parseDataUrl(src)
    if (data) {
      const direct = asImage(data.bytes, data.mime)
      if (direct) return direct
    } else if (typeof fetch === 'function') {
      const blob = await (await fetch(src)).blob()
      const direct = asImage(new Uint8Array(await blob.arrayBuffer()), blob.type)
      if (direct) return direct
    }
    return await redraw(src)
  } catch { return null }
}

/** The logo's size on the sheet: fitted inside a box, the way the printed one is (object-contain). */
export function fitLogo(logo: Pick<LogoImage, 'width' | 'height'>, boxWidth: number, boxHeight = boxWidth): { width: number; height: number } {
  const scale = Math.min(boxWidth / logo.width, boxHeight / logo.height)
  return { width: Math.max(1, Math.round(logo.width * scale)), height: Math.max(1, Math.round(logo.height * scale)) }
}
