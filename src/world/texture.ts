/**
 * Textures for the world (Tykes World T3.5). Browser only. Every loader
 * resolves to null on any failure and never throws: a missing picture leaves
 * the surface in its palette color.
 */

export interface LoadedTexture {
  texture: WebGLTexture
  width: number
  height: number
}

function upload(gl: WebGL2RenderingContext, source: TexImageSource, width: number, height: number): LoadedTexture | null {
  if (gl.isContextLost()) return null
  const texture = gl.createTexture()
  if (texture === null) return null
  gl.bindTexture(gl.TEXTURE_2D, texture)
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true)
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source)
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
