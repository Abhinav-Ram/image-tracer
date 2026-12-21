// Selecting part of the tracing, with a rectangle or a free-form outline, and what can be done with it:
// moving or resizing it, deleting it, and pasting a picture. Each of those is one step.
//
// While something is selected, it floats: it is lifted off the tracing, and moving it never picks up
// the ink underneath. It only becomes part of the tracing when the selection is let go.
//
// Only the tracing layer is changed. The image and the text layer are never touched.
// Like everything else, boxes are in the sheet's own pixels, counted from the sheet's center.

import type { Box } from './selector.ts'
import type { Size } from './sheet.ts'
import { fitBoxAround, type Point } from './shapes.ts'

// What is selected. A free-form selection also has its outline, as places inside the box
// from 0 (left or top) to 1 (right or bottom), so the outline stretches along with the box.
export type Selection = { box: Box; outline?: Point[] }

// One step of a floating selection: where the floating piece is now.
// Every step of the same floating piece has the same float number, and each one replaces the ones before it,
// so only the latest counts. That is why the piece never picks up the ink it was dragged over.
// lifted is where the piece was lifted off the tracing. A pasted picture wasn't lifted from anywhere.
// to is where the piece is now, or null when it was deleted.
export type FloatMark = {
  float: number
  lifted: Selection | null
  picture: ImageBitmap | null // only for a pasted picture
  to: Box | null
  sheetSize: Size // how big the sheet was then, like for any other mark
}

// A free-form selection made from the points the pointer went through. Its box fits tightly around them.
export function makeFreeFormSelection(points: Point[]): Selection {
  const { box, corners } = fitBoxAround(points)
  return { box, outline: corners }
}

// Moves a box onto whole pixels of the sheet, so moved ink stays sharp instead of blurring.
export function snapBox(box: Box, sheet: Size): Box {
  const snap = (value: number, sheetSide: number) => Math.round(value + sheetSide / 2) - sheetSide / 2
  return {
    left: snap(box.left, sheet.width),
    top: snap(box.top, sheet.height),
    width: Math.max(1, Math.round(box.width)),
    height: Math.max(1, Math.round(box.height)),
  }
}

// The selection's shape on the sheet: its box, or its free-form outline.
export function getSelectionPath({ box, outline }: Selection): Path2D {
  const path = new Path2D()
  if (!outline) {
    path.rect(box.left, box.top, box.width, box.height)
    return path
  }
  for (const { x, y } of outline) path.lineTo(box.left + x * box.width, box.top + y * box.height)
  path.closePath()
  return path
}

// A copy of the ink inside the selection, as big as its box. Outside a free-form outline it is clear.
export function liftInk(sheet: HTMLCanvasElement, selection: Selection) {
  const { box } = selection
  const piece = document.createElement('canvas')
  piece.width = box.width
  piece.height = box.height
  const pen = piece.getContext('2d')!
  pen.drawImage(sheet, -(box.left + sheet.width / 2), -(box.top + sheet.height / 2))
  if (selection.outline) {
    pen.globalCompositeOperation = 'destination-in' // keep only what is inside the outline
    pen.translate(-box.left, -box.top)
    pen.fill(getSelectionPath(selection))
  }
  return piece
}

// Wipes the ink inside the selection, leaving the sheet clear there.
export function wipeInk(pen: CanvasRenderingContext2D, selection: Selection) {
  pen.save()
  pen.globalCompositeOperation = 'destination-out'
  pen.fill(getSelectionPath(selection))
  pen.restore()
}

// Draws a floating piece in its box, on top of the ink that is there.
export function drawPiece(pen: CanvasRenderingContext2D, piece: CanvasImageSource, { left, top, width, height }: Box) {
  pen.save()
  pen.globalCompositeOperation = 'source-over'
  pen.drawImage(piece, left, top, width, height)
  pen.restore()
}

// Draws a floating piece's latest step on the sheet: it is lifted (or pasted) and put down where it is now.
// pen counts from the sheet's center.
export function drawFloatMark(pen: CanvasRenderingContext2D, sheet: HTMLCanvasElement, mark: FloatMark) {
  const piece = mark.picture ?? (mark.lifted && liftInk(sheet, mark.lifted))
  if (mark.lifted) wipeInk(pen, mark.lifted)
  if (piece && mark.to) drawPiece(pen, piece, mark.to)
}

// A picture of what is visible inside the selection, as big as it is on screen.
// In order: the background (unless it is left clear), the image if shown, the tracing, the text layer if shown.
// Outside a free-form outline the picture is always clear.
export function selectionToPng(
  selection: Selection,
  scale: number,
  sheet: HTMLCanvasElement,
  background?: string,
  photo?: { element: HTMLImageElement; size: Size },
  textLayer?: HTMLCanvasElement,
): Promise<Blob> {
  const { box } = selection
  const picture = document.createElement('canvas')
  picture.width = Math.max(1, Math.round(box.width * scale))
  picture.height = Math.max(1, Math.round(box.height * scale))

  const pen = picture.getContext('2d')!
  pen.imageSmoothingQuality = 'high'
  pen.scale(scale, scale)
  pen.translate(-box.left, -box.top) // from here on, count from the sheet's center like everywhere else

  if (background) {
    pen.fillStyle = background
    pen.fillRect(box.left, box.top, box.width, box.height)
  }
  if (photo) pen.drawImage(photo.element, -photo.size.width / 2, -photo.size.height / 2, photo.size.width, photo.size.height)
  pen.drawImage(sheet, -sheet.width / 2, -sheet.height / 2)
  if (textLayer) pen.drawImage(textLayer, -sheet.width / 2, -sheet.height / 2)

  if (selection.outline) {
    pen.globalCompositeOperation = 'destination-in'
    pen.fill(getSelectionPath(selection))
  }

  return new Promise((resolve, reject) => {
    picture.toBlob((png) => (png ? resolve(png) : reject(new Error('The selection could not be copied.'))), 'image/png')
  })
}
