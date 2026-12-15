// Undo and redo.
// The app remembers every stroke. To undo, it forgets the last one and redraws the rest.
//
// A reopened artwork's tracing is the starting layer. Like in Paint, undo can't go back past it.

import type { Stroke } from './brush.ts'

let startingLayer: ImageBitmap | null = null // what was on the sheet before any of these strokes
const strokes: Stroke[] = [] // what is on the sheet, oldest first
const undoneStrokes: Stroke[] = [] // what redo can bring back

// Forgets everything and starts again from the given layer (or from a clear sheet).
export function startOver(layer: ImageBitmap | null) {
  startingLayer = layer
  strokes.length = 0
  undoneStrokes.length = 0
}

export function addStroke(stroke: Stroke) {
  strokes.push(stroke)
  undoneStrokes.length = 0 // drawing something new clears what redo could bring back
}

export function undo() {
  const stroke = strokes.pop()
  if (stroke) undoneStrokes.push(stroke)
}

export function redo() {
  const stroke = undoneStrokes.pop()
  if (stroke) strokes.push(stroke)
}

export function getStartingLayer() {
  return startingLayer
}

export function getStrokes() {
  return strokes
}

export function canUndo() {
  return strokes.length > 0
}

export function canRedo() {
  return undoneStrokes.length > 0
}

// True when there is any tracing at all, new or reopened.
export function hasTracing() {
  return startingLayer !== null || strokes.length > 0
}
