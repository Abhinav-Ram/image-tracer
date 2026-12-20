// Draws and erases on the sheet.
// Points are counted from the center of the sheet, because the center stays put when the frame is resized.

import { getShownScale, type Size } from './sheet.ts'

export type Point = { x: number; y: number }

export type Brush = {
  tool: 'brush' | 'eraser'
  color: string
  thickness: number
}

// One press, drag and release.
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

// Gives the sheet a size, which also wipes it. Then puts back the starting layer (if there is one)
// and draws all the given strokes again, oldest first.
export function redrawSheet(sheet: HTMLCanvasElement, size: Size, startingLayer: ImageBitmap | null, strokes: Stroke[]) {
  sheet.width = size.width
  sheet.height = size.height

  const pen = sheet.getContext('2d')!
  pen.translate(sheet.width / 2, sheet.height / 2) // count from the center

  if (startingLayer) pen.drawImage(startingLayer, -startingLayer.width / 2, -startingLayer.height / 2)

  for (const { brush, points, sheetSize } of strokes) {
    pen.save()
    pen.beginPath()
    pen.rect(-sheetSize.width / 2, -sheetSize.height / 2, sheetSize.width, sheetSize.height)
    pen.clip() // stay inside the sheet as it was then

    drawLine(pen, points[0], points[0], brush)
    for (let i = 1; i < points.length; i++) {
      drawLine(pen, points[i - 1], points[i], brush)
    }
    pen.restore()
  }
}

// Where the pointer is on the sheet, in the sheet's own pixels, counted from its center.
function getPoint(event: PointerEvent, sheet: HTMLCanvasElement): Point {
  const scale = getShownScale(sheet)
  return { x: event.offsetX / scale - sheet.width / 2, y: event.offsetY / scale - sheet.height / 2 }
}

// Watches the pointer and draws while it is pressed.
// Press, drag and release make one stroke, which is handed to onStrokeFinished.
// Returns a function that tells whether a stroke is being drawn right now.
export function drawWithPointer(
  sheet: HTMLCanvasElement,
  getBrush: () => Brush,
  onStrokeFinished: (stroke: Stroke) => void,
) {
  const pen = sheet.getContext('2d')!
  let stroke: Stroke | null = null // null means nothing is being drawn

  sheet.addEventListener('pointerdown', (event) => {
    if (event.button !== 0 || !event.isPrimary) return // only left click or the first finger

    sheet.setPointerCapture(event.pointerId) // keep following the pointer outside the sheet
    const point = getPoint(event, sheet)
    stroke = { brush: getBrush(), points: [point], sheetSize: { width: sheet.width, height: sheet.height } }
    drawLine(pen, point, point, stroke.brush) // a single click makes a dot
  })

  sheet.addEventListener('pointermove', (event) => {
    if (!stroke || !event.isPrimary) return

    const lastPoint = stroke.points[stroke.points.length - 1]
    const newPoint = getPoint(event, sheet)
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
// The brush circle is filled with the current color. The eraser circle is empty.
export function showBrushPreview(sheet: HTMLCanvasElement, preview: HTMLElement, getBrush: () => Brush) {
  function movePreview(event: PointerEvent) {
    const brush = getBrush()
    const size = brush.thickness * getShownScale(sheet)
    preview.hidden = false
    preview.style.left = `${sheet.offsetLeft + event.offsetX}px`
    preview.style.top = `${sheet.offsetTop + event.offsetY}px`
    preview.style.width = `${size}px`
    preview.style.height = `${size}px`
    preview.style.background = brush.tool === 'brush' ? brush.color : 'transparent'
  }

  sheet.addEventListener('pointerenter', movePreview)
  sheet.addEventListener('pointermove', movePreview)
  sheet.addEventListener('pointerleave', () => (preview.hidden = true))
}
