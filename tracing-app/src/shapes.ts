// Rectangles, ovals, straight lines and polygons. They are always hollow: only their outline is drawn.
// A shape fills its box: a rectangle's outline sits just inside it, and a line goes from corner to corner.
// A polygon's corners touch the sides of its box, so stretching the box stretches the polygon.

import type { Box } from './selector.ts'
import type { Size } from './sheet.ts'

export type ShapeKind = 'rectangle' | 'oval' | 'line' | 'polygon'

export type Point = { x: number; y: number }

export type Shape = {
  shape: ShapeKind
  box: Box
  isFlipped: boolean // a line goes from top right to bottom left instead of top left to bottom right
  color: string
  thickness: number // in the sheet's own pixels
  sheetSize: Size // how big the sheet was. Anything past its edge was never drawn
  // Only for a polygon: where each corner is inside the box, from 0 (left or top) to 1 (right or bottom)
  corners?: Point[]
}

// The corners of a regular polygon with n corners around a circle, in the sheet's pixels.
// Its bottom side is flat, so a triangle points up and a square stands straight.
export function makeRegularPolygon(n: number, center: Point, radius: number): Point[] {
  const start = -Math.PI / 2 + (n % 2 === 0 ? Math.PI / n : 0)
  return Array.from({ length: n }, (_, i) => {
    const angle = start + (2 * Math.PI * i) / n
    return { x: center.x + radius * Math.cos(angle), y: center.y + radius * Math.sin(angle) }
  })
}

// The smallest box around some points, and where each point is inside it (see Shape.corners).
export function fitBoxAround(points: Point[]): { box: Box; corners: Point[] } {
  const xs = points.map((point) => point.x)
  const ys = points.map((point) => point.y)
  const left = Math.min(...xs)
  const top = Math.min(...ys)
  const width = Math.max(1, Math.max(...xs) - left) // never 0, so it can still be divided by
  const height = Math.max(1, Math.max(...ys) - top)
  const corners = points.map((point) => ({ x: (point.x - left) / width, y: (point.y - top) / height }))
  return { box: { left, top, width, height }, corners }
}

// Where a polygon's corners are on the sheet.
export function getCornerPoints({ box, corners = [] }: Shape): Point[] {
  return corners.map((corner) => ({ x: box.left + corner.x * box.width, y: box.top + corner.y * box.height }))
}

export function drawShape(pen: CanvasRenderingContext2D, { shape, box, isFlipped, color, thickness, corners }: Shape) {
  pen.save()
  pen.globalCompositeOperation = 'source-over'
  pen.strokeStyle = color
  pen.fillStyle = color
  pen.lineWidth = thickness

  const { left, top, width, height } = box
  const half = thickness / 2

  if (shape === 'polygon') {
    pen.lineJoin = 'miter' // sharp corners, like the rectangle
    pen.beginPath()
    for (const point of getCornerPoints({ box, corners } as Shape)) pen.lineTo(point.x, point.y)
    pen.closePath()
    pen.stroke()
  } else if (shape === 'line') {
    pen.lineCap = 'round'
    pen.beginPath()
    pen.moveTo(isFlipped ? left + width : left, top)
    pen.lineTo(isFlipped ? left : left + width, top + height + 0.01) // the tiny extra length keeps a dot visible
    pen.stroke()
  } else if (width <= thickness || height <= thickness) {
    // Too small for a hole in the middle, so it is solid.
    pen.beginPath()
    if (shape === 'rectangle') pen.rect(left, top, width, height)
    else pen.ellipse(left + width / 2, top + height / 2, width / 2, height / 2, 0, 0, 2 * Math.PI)
    pen.fill()
  } else if (shape === 'rectangle') {
    pen.lineJoin = 'miter' // sharp corners, like Paint
    pen.strokeRect(left + half, top + half, width - thickness, height - thickness)
  } else {
    pen.beginPath()
    pen.ellipse(left + width / 2, top + height / 2, width / 2 - half, height / 2 - half, 0, 0, 2 * Math.PI)
    pen.stroke()
  }
  pen.restore()
}
