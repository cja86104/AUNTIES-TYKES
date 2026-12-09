/**
 * Textures for the world (Tykes World T3.5). Browser only. Every loader
 * resolves to null on any failure and never throws: a missing picture leaves
 * the surface in its palette color.
 */
import { cssColor, fitParagraph, LETTER_FONT_FAMILY, LETTER_FONT_URL, LETTERING, letterRows, type LetterRow } from './lettering.ts'

export interface LoadedTexture {
  texture: WebGLTexture
  width: number
  height: number
}

function upload(gl: WebGL2RenderingContext, source: TexImageSource, width: number, height: number, premultiply = false): LoadedTexture | null {
  if (gl.isContextLost()) return null
  const texture = gl.createTexture()
  if (texture === null) return null
  gl.bindTexture(gl.TEXTURE_2D, texture)
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true)
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, premultiply)
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source)
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false)
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false)
  gl.generateMipmap(gl.TEXTURE_2D)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
  gl.bindTexture(gl.TEXTURE_2D, null)
  return { texture, width, height }
}

/** A picture from the site (same origin), or null if it cannot be loaded. */
export async function loadTexture(gl: WebGL2RenderingContext, url: string): Promise<LoadedTexture | null> {
  try {
    const image = new Image()
    image.decoding = 'async'
    image.src = url
    await image.decode()
    if (image.naturalWidth === 0 || image.naturalHeight === 0) return null
    return upload(gl, image, image.naturalWidth, image.naturalHeight)
  } catch {
    return null
  }
}

/**
 * Two words in the owner's handwriting font, one per half (top, bottom), white
 * on clear: the sign's "Open" and "Closed". The font is the one the landing
 * already loads; if it is not ready the browser's cursive face is used.
 */
export async function textTexture(gl: WebGL2RenderingContext, top: string, bottom: string): Promise<LoadedTexture | null> {
  try {
    const font = "700 84px Caveat, 'Comic Sans MS', cursive"
    await document.fonts.load(font).catch(() => undefined)
    const canvas = document.createElement('canvas')
    canvas.width = 512
    canvas.height = 256
    const context = canvas.getContext('2d')
    if (context === null) return null
    context.clearRect(0, 0, canvas.width, canvas.height)
    context.fillStyle = 'white'
    context.textAlign = 'center'
    context.textBaseline = 'middle'
    context.font = font
    context.fillText(top, 256, 64, 480)
    context.fillText(bottom, 256, 192, 480)
    return upload(gl, canvas, canvas.width, canvas.height)
  } catch {
    return null
  }
}

let letterFont: Promise<void> | null = null

/** Adds Fraunces' stylesheet once, for the world only; resolves when it has loaded or failed. */
function loadLetterFont(): Promise<void> {
  if (letterFont !== null) return letterFont
  letterFont = new Promise<void>((resolve) => {
    const link = document.createElement('link')
    link.rel = 'stylesheet'
    link.href = LETTER_FONT_URL
    link.dataset.world = 'lettering'
    link.onload = () => resolve()
    link.onerror = () => resolve()
    document.head.appendChild(link)
  }).then(async () => {
    await Promise.all([
      document.fonts.load(`700 96px ${LETTER_FONT_FAMILY}`).catch(() => undefined),
      document.fonts.load(`600 48px ${LETTER_FONT_FAMILY}`).catch(() => undefined),
    ])
  })
  return letterFont
}

/**
 * The Yard's two signs' words (lettering.ts), one row per face, colored on
 * clear. `aspects` is each face's width ÷ height, in LETTERING's order. If
 * Fraunces cannot load, the browser's serif is used. The colors are
 * premultiplied by coverage.
 */
export async function letteringTexture(
  gl: WebGL2RenderingContext,
  aspects: readonly number[],
): Promise<{ texture: WebGLTexture; rows: LetterRow[] } | null> {
  try {
    await loadLetterFont()
    const width = 1024
    const { height, rows } = letterRows(width, aspects)
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const context = canvas.getContext('2d')
    if (context === null) return null
    context.clearRect(0, 0, width, height)
    context.textAlign = 'left'
    context.textBaseline = 'middle'
    const fontAt = (px: number, weight = 700) => `${weight} ${px}px ${LETTER_FONT_FAMILY}, Georgia, 'Times New Roman', serif`
    rows.forEach((row, i) => {
      const face = LETTERING[i]
      if (face === undefined) return
      const fit = width * 0.86
      if (face.paragraph) {
        // A paragraph: wrapped and centred, as big as the face allows.
        const run = face.runs[0]
        if (run === undefined) return
        const leading = 1.28
        const { size, lines } = fitParagraph(run.text, fit, row.height * 0.84, row.height * 0.2, leading, (line, px) => {
          context.font = fontAt(px, 600)
          return context.measureText(line).width
        })
        context.font = fontAt(size, 600)
        context.textAlign = 'center'
        context.fillStyle = cssColor(run.color)
        const first = row.top + row.height / 2 - ((lines.length - 1) * size * leading) / 2
        lines.forEach((line, k) => context.fillText(line, width / 2, first + k * size * leading))
        context.textAlign = 'left'
        return
      }
      const runs = face.runs
      let size = row.height * 0.6
      context.font = fontAt(size)
      const measure = () =>
        runs.reduce((sum, run) => sum + context.measureText(run.text).width, 0) + context.measureText(' ').width * Math.max(0, runs.length - 1)
      const natural = measure()
      if (natural > fit) {
        size *= fit / natural
        context.font = fontAt(size)
      }
      const gap = context.measureText(' ').width
      let x = (width - measure()) / 2
      for (const run of runs) {
        context.fillStyle = cssColor(run.color)
        context.fillText(run.text, x, row.top + row.height * 0.52)
        x += context.measureText(run.text).width + gap
      }
    })
    // Premultiplied, so the letters' soft edges blend cleanly at every mip level.
    const loaded = upload(gl, canvas, width, height, true)
    return loaded === null ? null : { texture: loaded.texture, rows }
  } catch {
    return null
  }
}
