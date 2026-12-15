// Draws and erases on the sheet.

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

// Wipes the sheet, puts back the starting layer (if there is one),
// then draws all the given strokes again, oldest first.
export function redrawSheet(sheet: HTMLCanvasElement, startingLayer: ImageBitmap | null, strokes: Stroke[]) {
  const pen = sheet.getContext('2d')!
  pen.clearRect(0, 0, sheet.width, sheet.height)

  if (startingLayer) {
    pen.globalCompositeOperation = 'source-over' // the last stroke may have left the pen erasing
    pen.drawImage(startingLayer, 0, 0)
  }

  for (const { brush, points } of strokes) {
    drawLine(pen, points[0], points[0], brush)
    for (let i = 1; i < points.length; i++) {
      drawLine(pen, points[i - 1], points[i], brush)
    }
  }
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
    const point = { x: event.offsetX, y: event.offsetY }
    stroke = { brush: getBrush(), points: [point] }
    drawLine(pen, point, point, stroke.brush) // a single click makes a dot
  })

  sheet.addEventListener('pointermove', (event) => {
    if (!stroke || !event.isPrimary) return

    const lastPoint = stroke.points[stroke.points.length - 1]
    const newPoint = { x: event.offsetX, y: event.offsetY }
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
    preview.hidden = false
    preview.style.left = `${event.offsetX}px`
    preview.style.top = `${event.offsetY}px`
    preview.style.width = `${brush.thickness}px`
    preview.style.height = `${brush.thickness}px`
    preview.style.background = brush.tool === 'brush' ? brush.color : 'transparent'
  }

  sheet.addEventListener('pointerenter', movePreview)
  sheet.addEventListener('pointermove', movePreview)
  sheet.addEventListener('pointerleave', () => (preview.hidden = true))
}
