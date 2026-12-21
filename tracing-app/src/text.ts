// Text. Each piece of text sits in its own box on the text layer, which is drawn above the tracing.
// A piece can also be moved onto the tracing layer, and then it is ordinary ink.
//
// Words that don't fit in the box's width go on the next line. The box is never smaller than its text.

import type { Box } from './selector.ts'
import type { Size } from './sheet.ts'

export type TextPiece = {
  text: string
  box: Box // in the sheet's own pixels, counted from the sheet's center
  font: string
  size: number // in the sheet's own pixels
  color: string
}

// A piece of text that was moved onto the tracing layer.
export type TextMark = {
  textPiece: TextPiece
  sheetSize: Size // how big the sheet was. Anything past its edge was never drawn
}

export const fonts = ['Arial', 'Times New Roman', 'Georgia', 'Courier New', 'Comic Sans MS']
export const fontSizes = [10, 11, 12, 14, 16, 18, 20, 22, 24, 26, 28, 32, 36, 40, 48, 60]

const lineHeight = 1.2 // times the font size, the same as the typing box uses

export const getFont = (piece: TextPiece) => `${piece.size}px "${piece.font}"`
export const getLineHeight = (piece: TextPiece) => piece.size * lineHeight

// A canvas that is only used to measure text.
const measurer = document.createElement('canvas').getContext('2d')!

// Splits the text into the lines it shows as in a box of the given width.
// New lines typed with Enter always start a new line. Other lines break between words.
function wrapText(piece: TextPiece, width: number) {
  measurer.font = getFont(piece)
  const lines: string[] = []
  for (const paragraph of piece.text.split('\n')) {
    let line = ''
    // Each word with the spaces after it. Spaces at the end of a line hang over the edge, like in a text box.
    for (const word of paragraph.match(/\s*\S+\s*|\s+/g) ?? ['']) {
      const longer = line + word
      if (line && measurer.measureText(longer.trimEnd()).width > width) {
        lines.push(line)
        line = word.trimStart()
      } else {
        line = longer
      }
    }
    lines.push(line)
  }
  return lines
}

// The smallest box the text fits in at the given width: as wide as its longest word, and as tall as its lines.
export function getSmallestBox(piece: TextPiece, width: number): Size {
  measurer.font = getFont(piece)
  const words = piece.text.split(/\s+/)
  const longestWord = Math.max(piece.size / 2, ...words.map((word) => measurer.measureText(word).width))
  const smallestWidth = Math.ceil(longestWord) + 2
  const lines = wrapText(piece, Math.max(width, smallestWidth))
  return { width: smallestWidth, height: lines.length * getLineHeight(piece) }
}

// Makes the box big enough again after typing or changing the font.
export function growBox(piece: TextPiece): Box {
  const { box } = piece
  const width = Math.max(box.width, getSmallestBox(piece, 0).width)
  const height = Math.max(box.height, getSmallestBox(piece, width).height)
  return { ...box, width, height }
}

export function drawText(pen: CanvasRenderingContext2D, piece: TextPiece) {
  pen.save()
  pen.globalCompositeOperation = 'source-over'
  pen.font = getFont(piece)
  pen.fillStyle = piece.color
  pen.textBaseline = 'middle' // each line sits in the middle of its line height, like in the typing box
  const height = getLineHeight(piece)
  wrapText(piece, piece.box.width).forEach((line, i) => {
    pen.fillText(line, piece.box.left, piece.box.top + (i + 0.5) * height)
  })
  pen.restore()
}

// Draws all the pieces on the text layer, which has the same size as the sheet.
export function drawTextLayer(layer: HTMLCanvasElement, size: Size, pieces: TextPiece[]) {
  layer.width = size.width
  layer.height = size.height
  const pen = layer.getContext('2d')!
  pen.translate(size.width / 2, size.height / 2) // count from the center
  for (const piece of pieces) drawText(pen, piece)
}

// The number of the top piece whose box holds the point, or -1 if there is none.
export function findTextAt(pieces: TextPiece[], x: number, y: number) {
  return pieces.findLastIndex(({ box }) => x >= box.left && x <= box.left + box.width && y >= box.top && y <= box.top + box.height)
}
