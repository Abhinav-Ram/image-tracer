// Rectangles, ovals and straight lines. They are always hollow: only their outline is drawn.
// A shape fills its box: a rectangle's outline sits just inside it, and a line goes from corner to corner.

import type { Box } from './selector.ts'
import type { Size } from './sheet.ts'

export type ShapeKind = 'rectangle' | 'oval' | 'line'

export type Shape = {
  shape: ShapeKind
  box: Box
  isFlipped: boolean // a line goes from top right to bottom left instead of top left to bottom right
  color: string
  thickness: number // in the sheet's own pixels
  sheetSize: Size // how big the sheet was. Anything past its edge was never drawn
}

export function drawShape(pen: CanvasRenderingContext2D, { shape, box, isFlipped, color, thickness }: Shape) {
  pen.save()
  pen.globalCompositeOperation = 'source-over'
  pen.strokeStyle = color
  pen.fillStyle = color
  pen.lineWidth = thickness

  const { left, top, width, height } = box
  const half = thickness / 2

  if (shape === 'line') {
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
