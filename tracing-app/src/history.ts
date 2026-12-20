// Undo and redo.
// The app remembers every step: a stroke, a fill, clearing the sheet, or a new view after resizing.
// To undo, it forgets the last step and shows the artwork again with the steps that are left.
//
// A reopened artwork's tracing is the starting layer. Like in Paint, undo can't go back past it.

import type { Stroke } from './brush.ts'
import type { Fill } from './fill.ts'
import type { Size } from './sheet.ts'

// The frame's size, and the size of the content that was fitted into it.
// contentSize is null if tracing hadn't started yet.
export type View = { frameSize: Size; contentSize: Size | null }

type Step = { mark: Stroke | Fill } | { clear: true } | { view: View }

let startingLayer: ImageBitmap | null = null // what was on the sheet before any of these steps
let startingView: View = { frameSize: { width: 0, height: 0 }, contentSize: null }
const steps: Step[] = [] // oldest first
const undoneSteps: Step[] = [] // what redo can bring back

// Forgets everything and starts again from the given layer (or from a clear sheet) and view.
export function startOver(layer: ImageBitmap | null, view: View) {
  startingLayer = layer
  startingView = view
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

// All the strokes and fills on the sheet, oldest first.
export function getMarks() {
  return steps.slice(findLastClear() + 1).flatMap((step) => ('mark' in step ? [step.mark] : []))
}

// The view after the last resize.
export function getView() {
  const views = steps.flatMap((step) => ('view' in step ? [step.view] : []))
  return views[views.length - 1] ?? startingView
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
