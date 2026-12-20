// The fill tool. It spreads from the clicked pixel to all touching pixels of the same color,
// like water, until it meets a different color.
//
// The edges of brush lines are soft: their pixels are a mix of the line and what is behind it.
// The fill doesn't flow through those pixels, but it does change the part of the mix that is being
// filled. That way there is no pale ring between the fill and the line.

import { readPixels } from './sheet.ts'

type Color = [red: number, green: number, blue: number, opacity: number] // each 0 to 255

// What one fill changed, so it can be drawn again after an undo without working it all out again.
// Places are counted from the center of the sheet, like the points of a stroke.
export type Fill = {
  color: string
  rows: { x: number; y: number; width: number }[] // pieces of pixel rows that got the full color
  edges: { x: number; y: number; color: Color }[] // soft pixels along the edge, and their new color
}

const sameColorLimit = 8 // colors that differ less than this look the same
const softEdgeWidth = 3 // in pixels

// x and y are the clicked pixel, counted from the sheet's top-left corner.
// Returns null if there is nothing to change.
export function makeFill(sheet: HTMLCanvasElement, x: number, y: number, color: string): Fill | null {
  const { width, height } = sheet
  if (x < 0 || y < 0 || x >= width || y >= height) return null

  const pixels = readPixels(sheet)
  const oldColor = getColor(pixels, y * width + x)
  const newColor: Color = [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16)).concat(255) as Color // "#e02020"
  if (getDifference(oldColor, newColor) === 0) return null

  const differenceAt = (pixel: number) => getDifference(getColor(pixels, pixel), oldColor)

  // 1. Spread to every touching pixel of the old color.
  const filled = new Uint8Array(width * height) // 1 for every filled pixel
  const border = new Set<number>() // the pixels that stopped it
  const toVisit = [y * width + x]
  filled[toVisit[0]] = 1
  while (toVisit.length > 0) {
    for (const next of getNeighbors(toVisit.pop()!, width, height)) {
      if (filled[next]) continue
      if (differenceAt(next) < sameColorLimit) {
        filled[next] = 1
        toVisit.push(next)
      } else {
        border.add(next)
      }
    }
  }

  // 2. Recolor the soft edge. It only goes deeper into the line, never out on its other side.
  const edges: Fill['edges'] = []
  const seen = new Set(border)
  let layer = [...border]
  for (let depth = 0; depth < softEdgeWidth; depth++) {
    const nextLayer: number[] = []
    for (const pixel of layer) {
      const before = getColor(pixels, pixel)
      const share = getShareOfOldColor(pixels, pixel, oldColor, width, height)
      const after = before.map((part, i) => part + share * (newColor[i] - oldColor[i])) as Color
      if (getDifference(before, after) >= 1) edges.push({ ...getPlace(pixel), color: after })

      for (const next of getNeighbors(pixel, width, height)) {
        if (filled[next] || seen.has(next) || differenceAt(next) < differenceAt(pixel)) continue
        seen.add(next)
        nextLayer.push(next)
      }
    }
    layer = nextLayer
  }

  // 3. Collect the filled pixels as pieces of rows, which takes far less memory than a whole picture.
  const rows: Fill['rows'] = []
  for (let pixel = 0; pixel < filled.length; pixel++) {
    if (!filled[pixel]) continue
    const start = pixel
    while (filled[pixel + 1] && (pixel + 1) % width !== 0) pixel++
    rows.push({ ...getPlace(start), width: pixel - start + 1 })
  }

  return { color, rows, edges }

  function getPlace(pixel: number) {
    return { x: (pixel % width) - width / 2, y: Math.floor(pixel / width) - height / 2 }
  }
}

export function drawFill(pen: CanvasRenderingContext2D, fill: Fill) {
  pen.globalCompositeOperation = 'source-over'

  pen.fillStyle = fill.color
  for (const { x, y, width } of fill.rows) pen.fillRect(x, y, width, 1)

  for (const { x, y, color } of fill.edges) {
    const [red, green, blue, opacity] = color
    pen.clearRect(x, y, 1, 1)
    // Undoes what getColor does.
    const full = (part: number) => Math.round((part * 255) / opacity)
    pen.fillStyle = `rgb(${full(red)} ${full(green)} ${full(blue)} / ${opacity / 255})`
    pen.fillRect(x, y, 1, 1)
  }
}

// Red, green and blue are weakened by the opacity, so that a nearly clear pixel counts as nearly nothing.
function getColor(pixels: Uint8ClampedArray, pixel: number): Color {
  const i = pixel * 4
  const opacity = pixels[i + 3]
  const strength = opacity / 255
  return [pixels[i] * strength, pixels[i + 1] * strength, pixels[i + 2] * strength, opacity]
}

function getDifference(a: Color, b: Color) {
  return Math.max(Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1]), Math.abs(a[2] - b[2]), Math.abs(a[3] - b[3]))
}

// The pixels above, below, left and right.
function getNeighbors(pixel: number, width: number, height: number) {
  const neighbors: number[] = []
  const x = pixel % width
  if (x > 0) neighbors.push(pixel - 1)
  if (x < width - 1) neighbors.push(pixel + 1)
  if (pixel >= width) neighbors.push(pixel - width)
  if (pixel < width * (height - 1)) neighbors.push(pixel + width)
  return neighbors
}

// A soft pixel is a mix of the old color and the line's color. Returns how much of it is the old color, 0 to 1.
function getShareOfOldColor(pixels: Uint8ClampedArray, pixel: number, oldColor: Color, width: number, height: number) {
  const color = getColor(pixels, pixel)
  if (oldColor[3] < sameColorLimit) return 1 - color[3] / 255 // filling a clear place: what shows through the line

  // The line's own color is the nearby color that is the most different from the old one.
  let lineColor = color
  const x = pixel % width
  const y = Math.floor(pixel / width)
  for (let nearY = Math.max(0, y - 2); nearY <= Math.min(height - 1, y + 2); nearY++) {
    for (let nearX = Math.max(0, x - 2); nearX <= Math.min(width - 1, x + 2); nearX++) {
      const near = getColor(pixels, nearY * width + nearX)
      if (getDifference(near, oldColor) > getDifference(lineColor, oldColor)) lineColor = near
    }
  }

  // How far the pixel is on the way from the line's color to the old color.
  let way = 0
  let total = 0
  for (let i = 0; i < 4; i++) {
    way += (color[i] - lineColor[i]) * (oldColor[i] - lineColor[i])
    total += (oldColor[i] - lineColor[i]) ** 2
  }
  return total === 0 ? 0 : Math.min(1, Math.max(0, way / total))
}
