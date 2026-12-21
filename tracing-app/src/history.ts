// Undo and redo.
// The app remembers every step: a mark (stroke, fill or shape), clearing the sheet, a new view after resizing,
// a change to the text layer, or a new image.
// To undo, it forgets the last step and shows the artwork again with the steps that are left.
//
// A reopened artwork's tracing is the starting layer. Like in Paint, undo can't go back past it.
//
// A text step holds the whole text layer as it is after that step. Moving a piece of text onto the
// tracing is one text step that also has a mark.

import type { Mark } from './brush.ts'
import type { Picture } from './photo.ts'
import type { Size } from './sheet.ts'
import type { TextMark, TextPiece } from './text.ts'

// The frame's size, and the size of the content that was fitted into it.
// contentSize is null if tracing hadn't started yet.
export type View = { frameSize: Size; contentSize: Size | null }

// An image step also has a view when the sheet was enlarged to match the image.
type Step =
  | { mark: Mark }
  | { clear: true }
  | { view: View }
  | { texts: TextPiece[]; mark?: TextMark }
  | { image: Picture; view?: View }

let startingLayer: ImageBitmap | null = null // what was on the sheet before any of these steps
let startingView: View = { frameSize: { width: 0, height: 0 }, contentSize: null }
let startingTexts: TextPiece[] = []
let startingImage: Picture | null = null
const steps: Step[] = [] // oldest first
const undoneSteps: Step[] = [] // what redo can bring back

// Forgets everything and starts again from the given layer (or from a clear sheet), view, text and image.
export function startOver(layer: ImageBitmap | null, view: View, texts: TextPiece[] = [], image: Picture | null = null) {
  startingLayer = layer
  startingView = view
  startingTexts = texts
  startingImage = image
  steps.length = 0
  undoneSteps.length = 0
}

export function addStep(step: Step) {
  steps.push(step)
  undoneSteps.length = 0 // doing something new clears what redo could bring back
}

export function undo() {
  const step = steps.pop()
  if (step) undoneSteps.push(step)
}

export function redo() {
  const step = undoneSteps.pop()
  if (step) steps.push(step)
}

// Clearing doesn't delete the older steps. It only hides everything before it, so undo can bring it all back.
const findLastClear = () => steps.findLastIndex((step) => 'clear' in step) // -1 means never

export function getStartingLayer() {
  return findLastClear() === -1 ? startingLayer : null
}

// All the marks on the sheet, oldest first.
// A floating selection makes one step for each drag, but only its latest one is drawn (see FloatMark).
export function getMarks() {
  const marks = steps.slice(findLastClear() + 1).flatMap((step) => ('mark' in step && step.mark ? [step.mark] : []))
  const latest = new Map<number, Mark>()
  for (const mark of marks) if ('float' in mark) latest.set(mark.float, mark)
  return marks.filter((mark) => !('float' in mark) || latest.get(mark.float) === mark)
}

// The pieces of text on the text layer. Clearing the sheet doesn't touch them.
export function getTexts() {
  const textSteps = steps.flatMap((step) => ('texts' in step ? [step.texts] : []))
  return textSteps[textSteps.length - 1] ?? startingTexts
}

// The view after the last resize.
export function getView() {
  const views = steps.flatMap((step) => ('view' in step && step.view ? [step.view] : []))
  return views[views.length - 1] ?? startingView
}

// The image in the image layer, or null when it is empty.
export function getImage() {
  const images = steps.flatMap((step) => ('image' in step ? [step.image] : []))
  return images[images.length - 1] ?? startingImage
}

// True when anything was ever traced or typed here, even if it was cleared or deleted since.
export function hasDrawn() {
  const isDrawing = (step: Step) => 'mark' in step || 'clear' in step || 'texts' in step
  return startingLayer !== null || startingTexts.length > 0 || steps.some(isDrawing)
}

export function canUndo() {
  return steps.length > 0
}

export function canRedo() {
  return undoneSteps.length > 0
}

// True when there is any tracing at all, new or reopened, that hasn't been cleared.
export function hasTracing() {
  return getStartingLayer() !== null || getMarks().length > 0
}
