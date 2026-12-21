// The box around a shape or a piece of text that isn't set in place yet, with its [x|✓] buttons at the bottom right.
// It can be dragged around and resized from its edges and corners.
// A polygon also gets a round dot on each of its own corners, which pulls just that corner.
//
// Like everything else, the box is in the sheet's own pixels, counted from the sheet's center.
// It is only turned into screen pixels to place the box element in the frame.

import { getPoint } from './brush.ts'
import type { Point } from './shapes.ts'
import { getShownScale, type Size } from './sheet.ts'

export type Box = { left: number; top: number; width: number; height: number }

export type SelectorOptions = {
  box: Box
  // How small the box may get, for a given width. A piece of text needs more height when it is narrower.
  smallest: (width: number) => Size
  // For text, the middle is where you type, so dragging an edge moves the box. Only the small squares resize it.
  // For shapes, dragging the middle moves the box and dragging an edge resizes it.
  edgesMove: boolean
  // 'cancel-accept': [x|✓] at the bottom right, and the box can be moved and resized.
  // 'edit-delete': a pencil and a bin at the bottom right, and the box stays where it is.
  // 'none': only the outline, while a new box is being dragged out.
  buttons: 'cancel-accept' | 'edit-delete' | 'none'
  // Whether the box can be moved and resized. A selected part of the tracing can, with no buttons at all.
  canChange: boolean
  onChange?: (box: Box) => void // while dragging
  onChangeEnd?: (box: Box) => void // when a drag that changed the box is let go
  // Only for a polygon: its corners on the sheet, and what to do when one is pulled to a new point.
  corners?: Point[]
  onCornerDrag?: (index: number, point: Point) => void
  onCancel?: () => void
  onAccept?: () => void
  onEdit?: () => void
  onDelete?: () => void
}

let sheet: HTMLCanvasElement
let selector: HTMLElement
let options: SelectorOptions | null = null // null means the selector is hidden
let cornerDots: HTMLElement[] = [] // one for each corner of a polygon

// A polygon with more corners than this only shows the dots near the pointer, so they don't hide its outline.
const manyCorners = 20
const nearPointer = 30 // in screen pixels
const tooTight = 12 // dots closer together than this would overlap
let pointer: Point | null = null // where the pointer is in the window, or null when it isn't over the frame
let draggedCorner: number | null = null // its dot stays visible until it is let go

export function setUpSelector(theSheet: HTMLCanvasElement) {
  sheet = theSheet
  selector = document.getElementById('selector')!

  const press = (id: string, action: keyof SelectorOptions) => {
    document.getElementById(id)!.addEventListener('click', () => (options?.[action] as (() => void) | undefined)?.())
  }
  press('cancel', 'onCancel')
  press('accept', 'onAccept')
  press('edit-text', 'onEdit')
  press('delete-text', 'onDelete')

  // Follow the pointer over the whole frame, to know which corner dots are near it.
  const frame = selector.parentElement!
  const followPointer = (event: PointerEvent) => {
    pointer = { x: event.clientX, y: event.clientY }
    showCornerDots()
  }
  frame.addEventListener('pointermove', followPointer)
  frame.addEventListener('pointerdown', followPointer) // on a touch screen, a tap shows the dots there
  frame.addEventListener('pointerleave', () => {
    pointer = null
    showCornerDots()
  })

  // Every part that can be dragged says in data-drag which sides it moves: "move", or for example "top left".
  for (const part of selector.querySelectorAll<HTMLElement>('[data-drag]')) {
    part.addEventListener('pointerdown', (event) => startDragging(event, part.dataset.drag!.split(' ')))
  }
}

export function showSelector(newOptions: SelectorOptions) {
  options = newOptions
  selector.hidden = false
  selector.dataset.buttons = options.buttons
  selector.classList.toggle('edges-move', options.edgesMove)
  selector.classList.toggle('can-change', options.canChange)
  placeSelector()
}

export function hideSelector() {
  options = null
  selector.hidden = true
  makeCornerDots(0)
}

export function isSelectorShown() {
  return options !== null
}

// Changes the box from outside, for example when typed text needs more room.
export function setSelectorBox(box: Box) {
  if (!options) return
  options.box = box
  placeSelector()
}

// Changes where a polygon's corners are, for example after the box was stretched.
export function setSelectorCorners(corners: Point[]) {
  if (!options) return
  options.corners = corners
  placeSelector()
}

// Makes the right number of corner dots. Dots that are already there stay, so one being dragged keeps going.
function makeCornerDots(count: number) {
  while (cornerDots.length > count) cornerDots.pop()!.remove()
  while (cornerDots.length < count) {
    const dot = document.createElement('div')
    dot.className = 'selector-corner'
    const index = cornerDots.length
    dot.addEventListener('pointerdown', (event) => startDraggingCorner(event, index))
    selector.append(dot)
    cornerDots.push(dot)
  }
}

// Shows all the corner dots, or only the ones near the pointer when there are many.
// Where even those are too tight, only the closest one shows.
function showCornerDots() {
  const corners = options?.corners
  if (!options || !corners) return
  if (corners.length <= manyCorners) {
    for (const dot of cornerDots) dot.hidden = false
    return
  }

  const scale = getShownScale(sheet)
  const { box } = options
  const place = selector.getBoundingClientRect()
  const distances = corners.map((corner) => {
    if (!pointer) return Infinity
    const x = place.left + (corner.x - box.left) * scale
    const y = place.top + (corner.y - box.top) * scale
    return Math.hypot(x - pointer.x, y - pointer.y)
  })
  const closest = distances.indexOf(Math.min(...distances))
  const isTight = corners.some((corner, i) => {
    const gap = Math.hypot(corner.x - corners[closest].x, corner.y - corners[closest].y) * scale
    return i !== closest && gap < tooTight
  })

  cornerDots.forEach((dot, i) => {
    const isNear = distances[i] <= nearPointer && (!isTight || i === closest)
    dot.hidden = draggedCorner === null ? !isNear : i !== draggedCorner
  })
}

// Puts the box element over the right place on the sheet.
export function placeSelector() {
  if (!options) return
  const scale = getShownScale(sheet)
  const { box } = options
  const left = sheet.offsetLeft + (box.left + sheet.width / 2) * scale
  const top = sheet.offsetTop + (box.top + sheet.height / 2) * scale
  const height = box.height * scale
  selector.style.left = `${left}px`
  selector.style.top = `${top}px`
  selector.style.width = `${box.width * scale}px`
  selector.style.height = `${height}px`

  // The corner dots are placed inside the box element, so they move along with it.
  const corners = options.corners ?? []
  makeCornerDots(corners.length)
  corners.forEach((corner, i) => {
    cornerDots[i].style.left = `${(corner.x - box.left) * scale}px`
    cornerDots[i].style.top = `${(corner.y - box.top) * scale}px`
  })
  showCornerDots()

  // The buttons go under the box, or above it when the frame ends too soon.
  const frameHeight = selector.parentElement!.clientHeight
  selector.classList.toggle('buttons-above', top + height + 34 > frameHeight)
}

function startDragging(event: PointerEvent, sides: string[]) {
  if (!options?.canChange) return
  if (event.button !== 0 || !event.isPrimary) return
  event.preventDefault() // don't select text or move the typing cursor
  const part = event.currentTarget as HTMLElement
  part.setPointerCapture(event.pointerId)

  if (options.edgesMove && part.classList.contains('selector-edge')) sides = ['move']
  const startBox = options.box
  const startX = event.clientX
  const startY = event.clientY
  let hasChanged = false

  function onMove(moveEvent: PointerEvent) {
    if (!options || !moveEvent.isPrimary) return
    const scale = getShownScale(sheet)
    const dx = (moveEvent.clientX - startX) / scale
    const dy = (moveEvent.clientY - startY) / scale
    options.box = changeBox(startBox, sides, dx, dy, options.smallest)
    hasChanged = true
    placeSelector()
    options.onChange?.(options.box)
  }

  function onEnd() {
    if (hasChanged && options) options.onChangeEnd?.(options.box)
    part.removeEventListener('pointermove', onMove)
    part.removeEventListener('pointerup', onEnd)
    part.removeEventListener('pointercancel', onEnd)
  }

  part.addEventListener('pointermove', onMove)
  part.addEventListener('pointerup', onEnd)
  part.addEventListener('pointercancel', onEnd)
}

// Pulls one corner of a polygon. The polygon's own code then fits the box around the corners again.
function startDraggingCorner(event: PointerEvent, index: number) {
  if (!options?.corners || !options.canChange) return
  if (event.button !== 0 || !event.isPrimary) return
  event.preventDefault()
  const dot = event.currentTarget as HTMLElement
  dot.setPointerCapture(event.pointerId)

  draggedCorner = index
  const startCorner = options.corners[index]
  const startX = event.clientX
  const startY = event.clientY

  function onMove(moveEvent: PointerEvent) {
    if (!options || !moveEvent.isPrimary) return
    const scale = getShownScale(sheet)
    const point = { x: startCorner.x + (moveEvent.clientX - startX) / scale, y: startCorner.y + (moveEvent.clientY - startY) / scale }
    options.onCornerDrag?.(index, point)
  }

  function onEnd() {
    draggedCorner = null
    showCornerDots()
    dot.removeEventListener('pointermove', onMove)
    dot.removeEventListener('pointerup', onEnd)
    dot.removeEventListener('pointercancel', onEnd)
  }

  dot.addEventListener('pointermove', onMove)
  dot.addEventListener('pointerup', onEnd)
  dot.addEventListener('pointercancel', onEnd)
}

// Moves the given sides of the box. A side stops before it reaches the opposite side.
function changeBox(start: Box, sides: string[], dx: number, dy: number, smallest: (width: number) => Size): Box {
  let left = start.left
  let right = start.left + start.width
  let top = start.top
  let bottom = start.top + start.height

  if (sides.includes('move')) {
    left += dx
    right += dx
    top += dy
    bottom += dy
  }
  const smallestWidth = smallest(0).width
  if (sides.includes('left')) left = Math.min(left + dx, right - smallestWidth)
  if (sides.includes('right')) right = Math.max(right + dx, left + smallestWidth)

  // The smallest height depends on the new width.
  const smallestHeight = smallest(right - left).height
  if (sides.includes('top')) top = Math.min(top + dy, bottom - smallestHeight)
  if (sides.includes('bottom')) bottom = Math.max(bottom + dy, top + smallestHeight)
  if (bottom - top < smallestHeight) bottom = top + smallestHeight // a narrower text box gets taller

  return { left, top, width: right - left, height: bottom - top }
}

// Watches a press and drag on the sheet that draws out a new box, from where it was pressed
// to where the pointer is. isFlipped means the drag went from top right to bottom left (or back),
// which matters for which way a line goes. hasMoved is false for a click without dragging.
export function dragOutBox(
  event: PointerEvent,
  onMove: (box: Box, isFlipped: boolean) => void,
  onEnd: (box: Box, isFlipped: boolean, hasMoved: boolean) => void,
) {
  sheet.setPointerCapture(event.pointerId)
  const start = getPoint(event, sheet)
  const startX = event.clientX
  const startY = event.clientY
  let hasMoved = false

  const boxTo = (moveEvent: PointerEvent) => {
    const end = getPoint(moveEvent, sheet)
    const box = {
      left: Math.min(start.x, end.x),
      top: Math.min(start.y, end.y),
      width: Math.abs(end.x - start.x),
      height: Math.abs(end.y - start.y),
    }
    const isFlipped = end.x < start.x !== end.y < start.y
    return { box, isFlipped }
  }

  function move(moveEvent: PointerEvent) {
    if (!moveEvent.isPrimary) return
    if (Math.hypot(moveEvent.clientX - startX, moveEvent.clientY - startY) > 3) hasMoved = true
    const { box, isFlipped } = boxTo(moveEvent)
    onMove(box, isFlipped)
  }

  function end(endEvent: PointerEvent) {
    if (!endEvent.isPrimary) return
    sheet.removeEventListener('pointermove', move)
    sheet.removeEventListener('pointerup', end)
    sheet.removeEventListener('pointercancel', end)
    const { box, isFlipped } = boxTo(endEvent)
    onEnd(box, isFlipped, hasMoved)
  }

  sheet.addEventListener('pointermove', move)
  sheet.addEventListener('pointerup', end)
  sheet.addEventListener('pointercancel', end)
}
