// Draws and erases on the sheet.
// Points are counted from the center of the sheet, because the center stays put when the frame is resized.

import { drawFill, type Fill } from './fill.ts'
import { getShownScale, type Size } from './sheet.ts'

export type Point = { x: number; y: number }

export type Brush = {
  tool: 'brush' | 'eraser' | 'line'
  color: string
  thickness: number
}

// One press, drag and release. A straight line has only two points: its ends.
export type Stroke = {
  brush: Brush
  points: Point[]
  sheetSize: Size // how big the sheet was. Anything past its edge was never drawn
}

export function drawLine(pen: CanvasRenderingContext2D, from: Point, to: Point, brush: Brush) {
  // 'destination-out' removes ink, leaving the sheet clear again.
  // 'source-over' is normal drawing.
  pen.globalCompositeOperation = brush.tool === 'eraser' ? 'destination-out' : 'source-over'

  pen.strokeStyle = brush.color
  pen.lineWidth = brush.thickness
  pen.lineCap = 'round' // rounded ends, so joined pieces look like one smooth stroke

  pen.beginPath()
  pen.moveTo(from.x, from.y)
  pen.lineTo(to.x + 0.01, to.y) // the tiny extra length makes a single click show up as a dot
  pen.stroke()
}

function drawStroke(pen: CanvasRenderingContext2D, { brush, points }: Stroke) {
  drawLine(pen, points[0], points[0], brush) // a single click makes a dot
  for (let i = 1; i < points.length; i++) {
    drawLine(pen, points[i - 1], points[i], brush)
  }
}

// Gives the sheet a size, which also wipes it. Then puts back the starting layer (if there is one)
// and draws all the given strokes and fills again, oldest first.
export function redrawSheet(
  sheet: HTMLCanvasElement,
  size: Size,
  startingLayer: ImageBitmap | null,
  marks: (Stroke | Fill)[],
) {
  sheet.width = size.width
  sheet.height = size.height

  const pen = sheet.getContext('2d')!
  pen.translate(sheet.width / 2, sheet.height / 2) // count from the center

  if (startingLayer) pen.drawImage(startingLayer, -startingLayer.width / 2, -startingLayer.height / 2)

  for (const mark of marks) {
    if ('rows' in mark) {
      drawFill(pen, mark)
      continue
    }
    const { sheetSize } = mark
    pen.save()
    pen.beginPath()
    pen.rect(-sheetSize.width / 2, -sheetSize.height / 2, sheetSize.width, sheetSize.height)
    pen.clip() // stay inside the sheet as it was then

    drawStroke(pen, mark)
    pen.restore()
  }
}

// Where the pointer is on the sheet, in the sheet's own pixels, counted from its center.
export function getPoint(event: PointerEvent, sheet: HTMLCanvasElement): Point {
  const scale = getShownScale(sheet)
  return { x: event.offsetX / scale - sheet.width / 2, y: event.offsetY / scale - sheet.height / 2 }
}

// Watches the pointer and draws while it is pressed.
// Press, drag and release make one stroke, which is handed to onStrokeFinished.
// getBrush returns null when the selected tool doesn't draw strokes.
// Returns a function that tells whether a stroke is being drawn right now.
export function drawWithPointer(
  sheet: HTMLCanvasElement,
  getBrush: () => Brush | null,
  onStrokeFinished: (stroke: Stroke) => void,
) {
  const pen = sheet.getContext('2d')!
  let stroke: Stroke | null = null // null means nothing is being drawn
  const sheetBefore = document.createElement('canvas') // the sheet as it was before the current straight line

  sheet.addEventListener('pointerdown', (event) => {
    if (event.button !== 0 || !event.isPrimary) return // only left click or the first finger

    const brush = getBrush()
    if (!brush) return

    sheet.setPointerCapture(event.pointerId) // keep following the pointer outside the sheet
    const point = getPoint(event, sheet)
    stroke = { brush, points: [point], sheetSize: { width: sheet.width, height: sheet.height } }

    if (stroke.brush.tool === 'line') {
      sheetBefore.width = sheet.width
      sheetBefore.height = sheet.height
      sheetBefore.getContext('2d')!.drawImage(sheet, 0, 0)
    }
    drawStroke(pen, stroke)
  })

  sheet.addEventListener('pointermove', (event) => {
    if (!stroke || !event.isPrimary) return

    const newPoint = getPoint(event, sheet)

    // A straight line follows the pointer: put the sheet back as it was, then draw the line to its new end.
    if (stroke.brush.tool === 'line') {
      stroke.points = [stroke.points[0], newPoint]
      pen.globalCompositeOperation = 'copy' // replace everything, also the clear parts
      pen.drawImage(sheetBefore, -sheet.width / 2, -sheet.height / 2)
      drawStroke(pen, stroke)
      return
    }

    const lastPoint = stroke.points[stroke.points.length - 1]
    drawLine(pen, lastPoint, newPoint, stroke.brush)
    stroke.points.push(newPoint)
  })

  function finishStroke(event: PointerEvent) {
    if (!stroke || !event.isPrimary) return
    const finishedStroke = stroke
    stroke = null
    onStrokeFinished(finishedStroke)
  }
  sheet.addEventListener('pointerup', finishStroke)
  sheet.addEventListener('pointercancel', finishStroke)

  return () => stroke !== null
}

// Shows a circle around the pointer, as big as the mark it would make.
// The circle is filled with the current color. The eraser's circle is empty.
export function showBrushPreview(sheet: HTMLCanvasElement, preview: HTMLElement, getBrush: () => Brush | null) {
  function movePreview(event: PointerEvent) {
    const brush = getBrush()
    preview.hidden = !brush
    if (!brush) return
    const size = brush.thickness * getShownScale(sheet)
    preview.style.left = `${sheet.offsetLeft + event.offsetX}px`
    preview.style.top = `${sheet.offsetTop + event.offsetY}px`
    preview.style.width = `${size}px`
    preview.style.height = `${size}px`
    preview.style.background = brush.tool === 'eraser' ? 'transparent' : brush.color
  }

  sheet.addEventListener('pointerenter', movePreview)
  sheet.addEventListener('pointermove', movePreview)
  sheet.addEventListener('pointerleave', () => (preview.hidden = true))
}
