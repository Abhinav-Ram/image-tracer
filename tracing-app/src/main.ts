// Starts the app and connects the buttons to the other files.

import './style.css'
import { artworkToFile, askToSaveFirst, fileToArtwork, type Artwork } from './artwork.ts'
import { drawWithPointer, getPoint, redrawSheet, showBrushPreview, type Brush } from './brush.ts'
import { colors } from './colors.ts'
import { saveFile } from './files.ts'
import { drawFill, makeFill } from './fill.ts'
import {
  addStep,
  canRedo,
  canUndo,
  getImage,
  getView,
  getStartingLayer,
  getMarks,
  getTexts,
  hasDrawn,
  hasTracing,
  redo,
  startOver,
  undo,
} from './history.ts'
import { setUpMenus } from './menus.ts'
import { askToEnlargeSheet, fitPhoto, getRealSize, isBiggerThanSheet, openPhoto, type Picture } from './photo.ts'
import { resizeWithPointer } from './resize.ts'
import {
  drawPiece,
  liftInk,
  makeFreeFormSelection,
  selectionToPng,
  snapBox,
  wipeInk,
  type FloatMark,
  type Selection,
} from './select.ts'
import {
  dragOutBox,
  hideSelector,
  placeSelector,
  setSelectorBox,
  setSelectorCorners,
  setUpSelector,
  showSelector,
  type Box,
} from './selector.ts'
import { drawShape, fitBoxAround, getCornerPoints, makeRegularPolygon, type Point, type Shape, type ShapeKind } from './shapes.ts'
import { getContentSize, getPhotoPlace, getSheetPlace, getSheetSize, getShownScale, scaleToFit, sheetToPng, type Size } from './sheet.ts'
import { drawTextLayer, findTextAt, fonts, fontSizes, getFont, getLineHeight, getSmallestBox, growBox, type TextPiece } from './text.ts'

// Finds an element in index.html by its id.
function find<T extends HTMLElement>(id: string) {
  return document.getElementById(id) as T
}

const frame = find('frame')
const sheet = find<HTMLCanvasElement>('sheet')
const photo = find<HTMLImageElement>('photo')
const showPhoto = find<HTMLInputElement>('show-photo')
const showText = find<HTMLInputElement>('show-text')
const textLayer = find<HTMLCanvasElement>('text-layer')
const textInput = find<HTMLTextAreaElement>('text-input')
const lasso = find('lasso') as unknown as SVGSVGElement
const transparentSelect = find<HTMLInputElement>('transparent-select')
const fontChooser = find<HTMLSelectElement>('font')
const fontSizeChooser = find<HTMLSelectElement>('font-size')
const uploadImageButton = find<HTMLButtonElement>('upload-image')
const updateImageButton = find<HTMLButtonElement>('update-image')
const imageChooser = find<HTMLInputElement>('image-chooser')
const artworkChooser = find<HTMLInputElement>('artwork-chooser')
const tracingModeButton = find<HTMLButtonElement>('tracing-mode')
const resizingModeButton = find<HTMLButtonElement>('resizing-mode')
const corner = find('corner')
const toolButtons = {
  brush: find('brush'),
  eraser: find('eraser'),
  fill: find('fill'),
  text: find('text'),
  oval: find('oval'),
  rectangle: find('rectangle'),
  line: find('line'),
  polygon: find('polygon'),
  'rectangle-select': find('rectangle-select'),
  'free-select': find('free-select'),
}
const thicknessSlider = find<HTMLInputElement>('thickness')
const cornerCountChooser = find<HTMLInputElement>('corner-count')
const undoButton = find<HTMLButtonElement>('undo')
const redoButton = find<HTMLButtonElement>('redo')
const clearButton = find<HTMLButtonElement>('clear')
const newButton = find<HTMLButtonElement>('new-artwork')
const loadButton = find<HTMLButtonElement>('load-artwork')
const downloadButton = find<HTMLButtonElement>('download-trace')
const exportImageButton = find<HTMLButtonElement>('export-image')
const exportWhiteButton = find<HTMLButtonElement>('export-white')
const exportTransparentButton = find<HTMLButtonElement>('export-transparent')
const moveTextButton = find<HTMLButtonElement>('move-text')

// What the app needs to remember

type Tool = Brush['tool'] | 'fill' | 'text' | ShapeKind | 'rectangle-select' | 'free-select'

let tool: Tool = 'brush'
let color = colors[0].value
const thickness = { brush: 6, eraser: 24, shape: 6 } // the brush and eraser keep their own. All the shapes share one
let font = fonts[0]
let fontSize = 24
let cornerCount = 5 // how many corners a new polygon gets
let isTracing = false // false means resizing mode
let originalSize: Size | null = null // the sheet's size when tracing first started. Everything is scaled from it
let artworkName = 'Untitled' // used to fill in the name when saving
let hasUnsavedChanges = false

// A shape or piece of text that is waiting for [x] or [✓]. Nothing else can happen until then.
// For a shape, sheetBefore is the sheet as it was before the shape, so the shape can be moved around on it.
// For text, index is the number of the piece being edited, or null for a new piece.
let waiting:
  | { shape: Shape; sheetBefore: HTMLCanvasElement }
  | { textPiece: TextPiece; index: number | null }
  | null = null

let selectedText: number | null = null // the number of the selected piece of text, if one is selected
// The selected part of the tracing, if there is one. It floats above the tracing until it is let go:
// float is its number in the steps (see FloatMark), lifted is where it was lifted from (null for a pasted picture),
// piece is the floating ink or picture, box is where it is now, and sheetUnder is the sheet without it.
type Floating = {
  float: number
  lifted: Selection | null
  picture: ImageBitmap | null
  piece: CanvasImageSource
  box: Box
  outline?: Point[]
  sheetUnder: HTMLCanvasElement
}
let selection: Floating | null = null
let nextFloat = 1

// Showing the frame, the image and the tracing

const startingSize: Size = { width: 960, height: 640 }

const getFrameSize = () => getView().frameSize

// What was fitted into the frame at the last resize. It stays the same while drawing and erasing,
// so the picture never jumps in the middle of tracing. Before tracing, it is just the frame itself.
const getShownContent = () => getView().contentSize ?? originalSize ?? getFrameSize()

// What has to fit in the frame at the next resize: the original sheet, the ink there is now, the image and the text.
function measureContent() {
  return originalSize && addImageAndTexts(getContentSize(originalSize, sheet))
}

// Makes a size big enough for the image and the text too. An image uploaded later can be bigger than the original sheet.
function addImageAndTexts(size: Size): Size {
  let { width, height } = getPhotoSize() ?? size
  for (const { box } of getTexts()) {
    width = Math.max(width, 2 * Math.max(-box.left, box.left + box.width))
    height = Math.max(height, 2 * Math.max(-box.top, box.top + box.height))
  }
  // Adds whole pixels on both sides, so everything stays exactly in the center.
  const grow = (side: number, needed: number) => side + 2 * Math.max(0, Math.ceil((needed - side) / 2 - 0.001))
  return { width: grow(size.width, width), height: grow(size.height, height) }
}

// The image's size on the sheet. Until tracing starts, the image is fitted to the frame again every time.
function getPhotoSize(frameSize = getFrameSize()) {
  const image = getImage()
  return image && (image.size ?? fitPhoto(image.element, originalSize ?? frameSize))
}

// The image for an exported or copied picture, if it is shown.
function getPhotoToAdd() {
  const image = getImage()
  const size = getPhotoSize()
  return showPhoto.checked && image && size ? { element: image.element, size } : undefined
}

// Shows the image that the history says is there now, unless "Show image" is unticked.
function showImage() {
  const image = getImage()
  if (!image) photo.removeAttribute('src')
  else if (photo.src !== image.element.src) photo.src = image.element.src
  photo.hidden = !image || !showPhoto.checked
}

// Gives the frame a size, and puts the image and the sheet in its center, scaled together to fit.
function placeInFrame(frameSize: Size, content: Size) {
  frame.style.width = `${frameSize.width}px`
  frame.style.height = `${frameSize.height}px`

  const scale = scaleToFit(content, frameSize)
  const place = getSheetPlace(sheet, frameSize, scale)
  sheet.style.left = `${place.left}px`
  sheet.style.top = `${place.top}px`
  sheet.style.width = `${place.width}px`
  sheet.style.height = `${place.height}px`
  textLayer.style.cssText = sheet.style.cssText // the text layer always lies exactly on the sheet
  lasso.style.left = sheet.style.left // and so does the free-form outline
  lasso.style.top = sheet.style.top
  lasso.style.width = sheet.style.width
  lasso.style.height = sheet.style.height
  placeSelector()
  styleTextInput()

  const photoSize = getPhotoSize(frameSize)
  if (photoSize) {
    const photoPlace = getPhotoPlace(photoSize, place, scale)
    photo.style.left = `${photoPlace.left}px`
    photo.style.top = `${photoPlace.top}px`
    photo.style.width = `${photoPlace.width}px`
    photo.style.height = `${photoPlace.height}px`
  }

  find('sheet-size').textContent = `${frameSize.width} × ${frameSize.height} pixels`
}

// Shows the artwork as the history says it is now.
function showEverything() {
  const frameSize = getFrameSize()
  const content = getShownContent()
  redrawSheet(sheet, getSheetSize(content, frameSize), getStartingLayer(), getMarks())
  showImage()
  placeInFrame(frameSize, content)
  showTextLayer()
  updateButtons()
}

// Draws the text layer again, without the piece that is being typed in, because the typing box shows that one.
function showTextLayer() {
  const editing = waiting && 'textPiece' in waiting ? waiting.index : null
  drawTextLayer(textLayer, sheet, getTexts().filter((_, i) => i !== editing))
}

// File menu

setUpMenus()

// Puts an artwork on screen. Fails if a part of it can't be opened, and then nothing changes.
async function showArtwork(artwork: Artwork) {
  unselectText()
  const tracing = artwork.tracing && (await createImageBitmap(artwork.tracing))
  const element = artwork.image && (await openPhoto(artwork.image))
  showPhoto.checked = true
  originalSize = artwork.originalSize

  let image: Picture | null = null
  if (artwork.image && element) {
    let size = originalSize && artwork.imageSize // before tracing starts, the image has no fixed size yet
    if (artwork.isOldVersion) size = fitPhoto(element, artwork.frameSize, true)
    image = { file: artwork.image, element, size }
  }

  // The saved tracing is as big as the content was, so it is shown the same way again.
  const { frameSize, texts } = artwork
  startOver(tracing, { frameSize, contentSize: tracing && { width: tracing.width, height: tracing.height } }, texts, image)
  if (!tracing && originalSize) {
    // Without a tracing, the content is the original sheet, the image and the text.
    startOver(null, { frameSize, contentSize: addImageAndTexts(originalSize) }, texts, image)
  }
  setTracing(false)
  showEverything()
}

// Before replacing the artwork on screen, offers to save it, like Paint does.
// Returns false if the person cancelled, so the artwork must stay.
async function okToReplaceArtwork() {
  if (!hasUnsavedChanges) return true

  const answer = await askToSaveFirst(find('save-question'))
  if (answer === 'save') return exportArtwork()
  return answer === 'dont-save'
}

// Returns false if the person closed the "Save as" window.
async function exportArtwork() {
  // Saved in its own pixels, not resized, and big enough for both what was fitted and what was drawn since.
  const shown = getShownContent()
  const drawn = measureContent() ?? shown
  const size = { width: Math.max(shown.width, drawn.width), height: Math.max(shown.height, drawn.height) }
  const tracing = hasTracing() ? await sheetToPng(sheet, size, 1) : null
  const file = await artworkToFile({
    frameSize: getFrameSize(),
    originalSize,
    imageSize: getPhotoSize(),
    image: getImage()?.file ?? null,
    tracing,
    texts: getTexts(),
  })

  const savedName = await saveFile(file, `${artworkName}.trace`, 'Tracing artwork')
  if (!savedName) return false

  artworkName = savedName.replace(/\.trace$/, '')
  hasUnsavedChanges = false
  return true
}

newButton.addEventListener('click', async () => {
  if (!(await okToReplaceArtwork())) return

  await showArtwork({ frameSize: startingSize, originalSize: null, imageSize: null, image: null, tracing: null, texts: [] })
  artworkName = 'Untitled'
  hasUnsavedChanges = false
})

// Upload puts an image in an empty image layer, and Update replaces the one that is there. Each is one step.
uploadImageButton.addEventListener('click', () => imageChooser.click())
updateImageButton.addEventListener('click', () => imageChooser.click())

imageChooser.addEventListener('change', async () => {
  const file = imageChooser.files?.[0]
  if (!file) return
  imageChooser.value = '' // so the same file can be chosen again

  let element: HTMLImageElement
  try {
    element = await openPhoto(file)
  } catch {
    alert('Sorry, this file could not be opened as an image.')
    return
  }

  const frameSize = getFrameSize()
  if (!getImage() && !hasDrawn()) {
    // Nothing is here yet, so this is a fresh start, and the sheet may be enlarged to match the image.
    const enlarge = isBiggerThanSheet(element, frameSize) && (await askToEnlargeSheet(find('size-question')))
    originalSize = null
    const view = { frameSize: enlarge ? getRealSize(element) : frameSize, contentSize: null }
    addStep({ image: { file, element, size: null }, view })
  } else {
    // The frame stays as it is, and an image that is too big shrinks to fit in it.
    let size: Size | null = null
    if (originalSize) {
      const scale = getShownScale(sheet)
      const { width, height } = fitPhoto(element, frameSize) // in screen pixels
      size = { width: width / scale, height: height / scale }
    }
    addStep({ image: { file, element, size } })
  }

  hasUnsavedChanges = true
  showPhoto.checked = true
  showEverything()
})

// The file is chosen first and the "save first?" question comes after,
// because browsers only open the file chooser straight after a click.
loadButton.addEventListener('click', () => artworkChooser.click())

artworkChooser.addEventListener('change', async () => {
  const file = artworkChooser.files?.[0]
  if (!file) return
  artworkChooser.value = '' // so the same file can be chosen again

  if (!(await okToReplaceArtwork())) return

  try {
    await showArtwork(await fileToArtwork(file))
  } catch {
    alert('Sorry, this file could not be opened as a .trace artwork.')
    return
  }

  artworkName = file.name.replace(/\.trace$/, '')
  hasUnsavedChanges = false
})

downloadButton.addEventListener('click', () => exportArtwork())

// Saves the artwork as a PNG as big as the frame on screen, the way it looks there:
// the image only if "Show image" is ticked, and the text layer only if "Show text" is ticked.
// background is the color for the empty space, or nothing to leave it clear.
async function exportImage(background?: string) {
  const frameSize = getFrameSize()
  const scale = scaleToFit(getShownContent(), frameSize)
  const textToAdd = showText.checked ? textLayer : undefined
  const png = await sheetToPng(sheet, frameSize, scale, background, getPhotoToAdd(), textToAdd)
  await saveFile(png, `${artworkName}.png`, 'PNG image')
}

exportWhiteButton.addEventListener('click', () => exportImage('#ffffff'))
exportTransparentButton.addEventListener('click', () => exportImage())

// Reloading, closing the tab or going to another page while there is unsaved work
// makes the browser ask "Leave site? Changes you made may not be saved." with Leave and Cancel.
// The browser writes that message itself; a page can't change it.
// A shape or text waiting for [x] or [✓] counts too, even though it isn't a step yet.
window.addEventListener('beforeunload', (event) => {
  if (hasUnsavedChanges || waiting) event.preventDefault()
})

showPhoto.addEventListener('change', showImage)

showText.addEventListener('change', () => {
  textLayer.hidden = !showText.checked
  if (!showText.checked) unselectText() // hidden text can't be selected
})

// Tracing mode and resizing mode

function setTracing(on: boolean) {
  unselectText()
  dropSelection()
  isTracing = on
  if (isTracing && !originalSize) originalSize = getShownContent()

  tracingModeButton.classList.toggle('selected', isTracing)
  resizingModeButton.classList.toggle('selected', !isTracing)
  sheet.classList.toggle('tracing', isTracing)
  corner.hidden = isTracing
  updateButtons()
}

tracingModeButton.addEventListener('click', () => {
  if (!isTracing) setTracing(true)
})
resizingModeButton.addEventListener('click', () => {
  if (isTracing) setTracing(false)
})

const isSameSize = (a: Size, b: Size) => a.width === b.width && a.height === b.height

// Fits everything into a new frame size. This is one step that can be undone.
function resizeFrame(frameSize: Size, contentSize: Size | null) {
  const sameContent = !contentSize || isSameSize(contentSize, getShownContent())
  if (!isSameSize(frameSize, getFrameSize()) || !sameContent) {
    addStep({ view: { frameSize, contentSize } })
    if (getImage() || hasTracing()) hasUnsavedChanges = true // an empty sheet has nothing to save
  }
  showEverything() // even when nothing changed, because a drag may have ended where it began
}

// Dragging the corner. Everything is redrawn only at the end, so dragging stays smooth.
let draggedSize: Size | null = null
let draggedContent: Size | null = null

const isResizing = resizeWithPointer(
  corner,
  frame,
  (size) => {
    if (!draggedSize) draggedContent = measureContent() // only once, at the start of the drag
    draggedSize = size
    placeInFrame(size, draggedContent ?? size)
  },
  () => {
    if (draggedSize) resizeFrame(draggedSize, draggedContent)
    draggedSize = null
  },
)

function getBrush(): Brush | null {
  if (tool !== 'brush' && tool !== 'eraser') return null
  // The slider sets the thickness on screen, so it is converted to the sheet's own pixels.
  return { tool, color, thickness: thickness[tool] / getShownScale(sheet) }
}

const isDrawing = drawWithPointer(sheet, getBrush, (stroke) => {
  addStep({ mark: stroke })
  hasUnsavedChanges = true
  updateButtons()
})

showBrushPreview(sheet, find('brush-preview'), getBrush)

// While a shape or text waits for [x] or [✓], a click on the sheet outside its box does nothing.
// Otherwise a click unselects any selected text first. This runs before the other clicks on the sheet.
sheet.addEventListener(
  'pointerdown',
  (event) => {
    if (event.button !== 0 || !event.isPrimary) return
    if (waiting) {
      event.stopImmediatePropagation() // no drawing, filling or new shape
      return
    }
    unselectText()
    dropSelection() // clicking outside the selection lets go of it
  },
  { capture: true },
)

// The sheet only gets clicks in tracing mode, so fill only works there. Each fill is one step.
sheet.addEventListener('pointerdown', (event) => {
  if (tool !== 'fill' || event.button !== 0 || !event.isPrimary) return

  const point = getPoint(event, sheet)
  const x = Math.floor(point.x + sheet.width / 2)
  const y = Math.floor(point.y + sheet.height / 2)
  const fill = makeFill(sheet, x, y, color)
  if (!fill) return

  drawFill(sheet.getContext('2d')!, fill)
  addStep({ mark: fill })
  hasUnsavedChanges = true
  updateButtons()
})

// Shapes and text that wait for [x] or [✓]

const shapeTools: Tool[] = ['oval', 'rectangle', 'line', 'polygon']
const getShapeThickness = () => thickness.shape / getShownScale(sheet) // the slider is in screen pixels

// Puts the sheet back as it was before the waiting shape, then draws the shape again where it is now.
function drawWaitingShape() {
  if (!waiting || !('shape' in waiting)) return
  const pen = sheet.getContext('2d')!
  pen.save()
  pen.setTransform(1, 0, 0, 1, 0, 0)
  pen.globalCompositeOperation = 'copy' // replace everything, also the clear parts
  pen.drawImage(waiting.sheetBefore, 0, 0)
  pen.restore()
  drawShape(pen, waiting.shape)
}

// Where the corners of a regular polygon are inside its box (see Shape.corners).
const getRegularCorners = (n: number) => fitBoxAround(makeRegularPolygon(n, { x: 0, y: 0 }, 100)).corners

// Pulls one corner of the waiting polygon, then fits its box around all the corners again.
function pullCorner(index: number, point: Point) {
  if (!waiting || !('shape' in waiting)) return
  const { shape } = waiting
  const points = getCornerPoints(shape)
  points[index] = point
  Object.assign(shape, fitBoxAround(points))
  setSelectorBox(shape.box)
  setSelectorCorners(getCornerPoints(shape))
  drawWaitingShape()
}

// Pressing and dragging with a shape tool draws a new shape, which then waits for [x] or [✓].
function startShape(event: PointerEvent, kind: ShapeKind) {
  const sheetBefore = document.createElement('canvas')
  sheetBefore.width = sheet.width
  sheetBefore.height = sheet.height
  sheetBefore.getContext('2d')!.drawImage(sheet, 0, 0)

  const shape: Shape = {
    shape: kind,
    box: { left: 0, top: 0, width: 0, height: 0 },
    isFlipped: false,
    color,
    thickness: getShapeThickness(),
    sheetSize: { width: sheet.width, height: sheet.height },
    corners: kind === 'polygon' ? getRegularCorners(cornerCount) : undefined,
  }
  waiting = { shape, sheetBefore }
  updateButtons()

  const smallest = () => ({ width: 1, height: 1 }) // a shape can be squashed down to a thin line
  const fixBox = (box: Box) => ({ ...box, width: Math.max(1, box.width), height: Math.max(1, box.height) })

  dragOutBox(
    event,
    (box, isFlipped) => {
      shape.box = fixBox(box)
      shape.isFlipped = isFlipped
      drawWaitingShape()
    },
    (box, isFlipped, hasMoved) => {
      if (!hasMoved) return cancelWaiting() // a click without dragging makes no shape
      shape.box = fixBox(box)
      shape.isFlipped = isFlipped
      drawWaitingShape()
      showSelector({
        box: shape.box,
        smallest,
        edgesMove: false,
        buttons: 'cancel-accept',
        canChange: true,
        onChange: (newBox) => {
          shape.box = newBox
          if (shape.corners) setSelectorCorners(getCornerPoints(shape)) // the corners stretch with the box
          drawWaitingShape()
        },
        corners: shape.corners && getCornerPoints(shape),
        onCornerDrag: pullCorner,
        onCancel: cancelWaiting,
        onAccept: acceptWaiting,
      })
    },
  )
}

// Clicking with the text tool starts a new piece of text with a box of the default size.
// Dragging makes the box as big as the drag.
function startText(event: PointerEvent) {
  const point = getPoint(event, sheet)
  const textPiece: TextPiece = { text: '', box: { left: point.x, top: point.y, width: 0, height: 0 }, font, size: fontSize, color }
  const defaultBox = { ...textPiece.box, width: 10 * fontSize, height: getLineHeight(textPiece) }

  showSelector({ box: defaultBox, smallest: () => ({ width: 0, height: 0 }), edgesMove: true, buttons: 'none', canChange: false })
  dragOutBox(
    event,
    (box) => setSelectorBox(box),
    (box, _, hasMoved) => {
      textPiece.box = hasMoved ? box : defaultBox
      textPiece.box = growBox(textPiece)
      editText(textPiece, null)
    },
  )
}

// Opens the typing box for a piece of text. index is its number on the text layer, or null for a new piece.
function editText(textPiece: TextPiece, index: number | null) {
  unselectText()
  waiting = { textPiece, index }
  textInput.value = textPiece.text
  textInput.hidden = false
  styleTextInput()
  showTextLayer() // without the piece being edited
  showSelector({
    box: textPiece.box,
    smallest: (width) => getSmallestBox(textPiece, width),
    edgesMove: true,
    buttons: 'cancel-accept',
    canChange: true,
    onChange: (box) => {
      textPiece.box = box
      styleTextInput()
    },
    onCancel: cancelWaiting,
    onAccept: acceptWaiting,
  })
  textInput.focus()
  updateButtons()
}

// The typing box uses the same font, size and color as the text layer, at the size shown on screen.
function styleTextInput() {
  if (!waiting || !('textPiece' in waiting)) return
  const { textPiece } = waiting
  const scale = getShownScale(sheet)
  textInput.style.font = getFont({ ...textPiece, size: textPiece.size * scale })
  textInput.style.lineHeight = `${getLineHeight(textPiece) * scale}px`
  textInput.style.color = textPiece.color
}

textInput.addEventListener('input', () => {
  if (!waiting || !('textPiece' in waiting)) return
  waiting.textPiece.text = textInput.value
  waiting.textPiece.box = growBox(waiting.textPiece)
  setSelectorBox(waiting.textPiece.box)
})

// Changes the font, size or color of the piece being typed, and makes its box big enough again.
function changeWaitingText(change: Partial<TextPiece>) {
  if (!waiting || !('textPiece' in waiting)) return
  Object.assign(waiting.textPiece, change)
  waiting.textPiece.box = growBox(waiting.textPiece)
  setSelectorBox(waiting.textPiece.box)
  styleTextInput()
}

// [x]: forgets the waiting shape or text change, as if it never happened.
function cancelWaiting() {
  if (!waiting) return
  if ('shape' in waiting) {
    const pen = sheet.getContext('2d')!
    pen.save()
    pen.setTransform(1, 0, 0, 1, 0, 0)
    pen.globalCompositeOperation = 'copy'
    pen.drawImage(waiting.sheetBefore, 0, 0)
    pen.restore()
  }
  finishWaiting()
}

// [✓]: sets the shape or text in place. That is one step that can be undone.
function acceptWaiting() {
  if (!waiting) return
  if ('shape' in waiting) {
    addStep({ mark: waiting.shape })
    hasUnsavedChanges = true
  } else {
    const { textPiece, index } = waiting
    const texts = [...getTexts()]
    const isEmpty = textPiece.text.trim() === ''
    if (index === null && !isEmpty) texts.push(textPiece)
    if (index !== null && !isEmpty) texts[index] = textPiece
    if (index !== null && isEmpty) texts.splice(index, 1) // all its text was deleted

    if (JSON.stringify(texts) !== JSON.stringify(getTexts())) {
      addStep({ texts })
      hasUnsavedChanges = true
    }
  }
  finishWaiting()
}

function finishWaiting() {
  waiting = null
  textInput.hidden = true
  hideSelector()
  showTextLayer()
  updateButtons()
}

// Selecting a piece of text shows its pencil and bin, and lets it be moved to the tracing layer.
function selectText(index: number) {
  selectedText = index
  const textPiece = getTexts()[index]
  showSelector({
    box: textPiece.box,
    smallest: () => ({ width: 0, height: 0 }),
    edgesMove: true,
    buttons: 'edit-delete',
    canChange: false,
    onEdit: () => editText(structuredClone(textPiece), index),
    onDelete: () => {
      addStep({ texts: getTexts().filter((_, i) => i !== index) })
      hasUnsavedChanges = true
      unselectText()
      showTextLayer()
    },
  })
  // The font and size choosers show the selected text's.
  fontChooser.value = textPiece.font
  fontSizeChooser.value = String(textPiece.size)
  updateButtons()
}

function unselectText() {
  if (selectedText === null) return
  selectedText = null
  hideSelector()
  fontChooser.value = font
  fontSizeChooser.value = String(fontSize)
  updateButtons()
}

// Moves the selected text onto the tracing layer, in the same place. It is ink from then on.
moveTextButton.addEventListener('click', () => {
  if (selectedText === null) return
  const textPiece = getTexts()[selectedText]
  addStep({
    texts: getTexts().filter((_, i) => i !== selectedText),
    mark: { textPiece, sheetSize: { width: sheet.width, height: sheet.height } },
  })
  hasUnsavedChanges = true
  unselectText()
  showEverything()
})

sheet.addEventListener('pointerdown', (event) => {
  if (event.button !== 0 || !event.isPrimary) return

  if (shapeTools.includes(tool)) startShape(event, tool as ShapeKind)
  if (tool === 'rectangle-select') startRectangleSelect(event)
  if (tool === 'free-select') startFreeFormSelect(event)

  if (tool === 'text') {
    const point = getPoint(event, sheet)
    const index = showText.checked ? findTextAt(getTexts(), point.x, point.y) : -1
    if (index === -1) startText(event)
    else selectText(index)
  }
})

// With the text tool, the pointer is a normal arrow over a piece of text, because a click selects it.
sheet.addEventListener('pointermove', (event) => {
  if (tool !== 'text') return
  const point = getPoint(event, sheet)
  const isOverText = showText.checked && findTextAt(getTexts(), point.x, point.y) !== -1
  sheet.style.cursor = isOverText ? 'default' : ''
})

// Selecting part of the tracing
// A selection is not a step. Each drag, each resize, each delete and each paste is one.
// While something is selected it floats, so dragging it never picks up the ink it passes over.

const getSheetSizeNow = (): Size => ({ width: sheet.width, height: sheet.height })

function copyOfSheet() {
  const copy = document.createElement('canvas')
  copy.width = sheet.width
  copy.height = sheet.height
  copy.getContext('2d')!.drawImage(sheet, 0, 0)
  return copy
}

function putSheetBack(copy: HTMLCanvasElement) {
  const pen = sheet.getContext('2d')!
  pen.save()
  pen.setTransform(1, 0, 0, 1, 0, 0)
  pen.globalCompositeOperation = 'copy' // replace everything, also the clear parts
  pen.drawImage(copy, 0, 0)
  pen.restore()
}

// Shows the sheet with the floating piece in the given box, or without it when box is null.
function showFloating(box: Box | null) {
  if (!selection) return
  putSheetBack(selection.sheetUnder)
  if (box) drawPiece(sheet.getContext('2d')!, selection.piece, box)
}

// Remembers where the floating piece is now (or that it was deleted, when to is null) as one step.
function addFloatStep(to: Box | null) {
  if (!selection) return
  const { float, lifted, picture } = selection
  const mark: FloatMark = { float, lifted, picture, to, sheetSize: getSheetSizeNow() }
  addStep({ mark })
  hasUnsavedChanges = true
  updateButtons()
}

// Shows the dashed box with its squares around the floating piece. It has no buttons.
function startFloating(floating: Floating) {
  selection = floating
  showSelector({
    box: floating.box,
    smallest: () => ({ width: 1, height: 1 }),
    edgesMove: false,
    buttons: 'none',
    canChange: true,
    onChange: (box) => showFloating(snapBox(box, getSheetSizeNow())),
    onChangeEnd: finishMovingSelection,
  })
}

// Selecting lifts the ink inside off the tracing. Nothing changes on screen, and it isn't a step.
function select(newSelection: Selection) {
  const sheetUnder = copyOfSheet()
  const underPen = sheetUnder.getContext('2d')!
  underPen.translate(sheet.width / 2, sheet.height / 2) // count from the center
  wipeInk(underPen, newSelection)
  startFloating({
    float: nextFloat++,
    lifted: newSelection,
    picture: null,
    piece: liftInk(sheet, newSelection),
    box: newSelection.box,
    outline: newSelection.outline,
    sheetUnder,
  })
}

// Letting go of the selection puts the floating piece down on the tracing, where it already shows.
function dropSelection() {
  if (!selection) return
  selection = null
  hideSelector()
}

// Letting go of a drag or a resize makes it one step.
function finishMovingSelection(box: Box) {
  if (!selection) return
  const to = snapBox(box, getSheetSizeNow())
  const from = selection.box
  if (to.left !== from.left || to.top !== from.top || to.width !== from.width || to.height !== from.height) {
    selection.box = to
    addFloatStep(to)
  }
  showFloating(selection.box)
  setSelectorBox(selection.box) // on whole pixels
}

// Dragging with the rectangle select tool selects the area it covers. A click selects nothing.
function startRectangleSelect(event: PointerEvent) {
  const point = getPoint(event, sheet)
  const box = { left: point.x, top: point.y, width: 0, height: 0 }
  showSelector({ box, smallest: () => ({ width: 0, height: 0 }), edgesMove: false, buttons: 'none', canChange: false })
  dragOutBox(
    event,
    (newBox) => setSelectorBox(newBox),
    (newBox, _, hasMoved) => {
      hideSelector()
      if (hasMoved) select({ box: snapBox(newBox, getSheetSizeNow()) })
    },
  )
}

// The free-form select tool draws like the brush. Letting go closes the outline with a straight line back
// to where it started, like in Paint, and selects what is inside it.
function startFreeFormSelect(event: PointerEvent) {
  sheet.setPointerCapture(event.pointerId)
  const points = [getPoint(event, sheet)]
  const line = lasso.querySelector('polyline')!
  lasso.setAttribute('viewBox', `${-sheet.width / 2} ${-sheet.height / 2} ${sheet.width} ${sheet.height}`)
  lasso.style.display = ''
  const showLine = () => line.setAttribute('points', points.map(({ x, y }) => `${x},${y}`).join(' '))
  showLine()

  function move(moveEvent: PointerEvent) {
    if (!moveEvent.isPrimary) return
    points.push(getPoint(moveEvent, sheet))
    showLine()
  }

  function end(endEvent: PointerEvent) {
    if (!endEvent.isPrimary) return
    sheet.removeEventListener('pointermove', move)
    sheet.removeEventListener('pointerup', end)
    sheet.removeEventListener('pointercancel', end)
    lasso.style.display = 'none'

    const newSelection = makeFreeFormSelection(points)
    const { width, height } = newSelection.box
    if (points.length < 3 || width < 2 || height < 2) return // too small to hold anything
    select({ ...newSelection, box: snapBox(newSelection.box, getSheetSizeNow()) })
  }

  sheet.addEventListener('pointermove', move)
  sheet.addEventListener('pointerup', end)
  sheet.addEventListener('pointercancel', end)
}

// Select all is a rectangle selection of the whole sheet.
function selectAll() {
  chooseTool('rectangle-select')
  select({ box: { left: -sheet.width / 2, top: -sheet.height / 2, width: sheet.width, height: sheet.height } })
}

// Deleting only wipes the tracing. The image and the text stay.
function deleteSelection() {
  if (!selection) return
  showFloating(null)
  addFloatStep(null)
  dropSelection()
}

// Copies what is visible inside the selection as a picture: the image and the text only if they are shown.
// The empty places are white, or clear if "Transparent select" is ticked.
function copySelection() {
  if (!selection) return
  const textToAdd = showText.checked ? textLayer : undefined
  const background = transparentSelect.checked ? undefined : '#ffffff'
  const shape = { box: selection.box, outline: selection.outline }
  const png = selectionToPng(shape, getShownScale(sheet), sheet, background, getPhotoToAdd(), textToAdd)
  // The picture is handed over while it is still being made, because the browser only allows
  // copying straight after a key press.
  navigator.clipboard.write([new ClipboardItem({ 'image/png': png })]).catch(() => {
    alert('Sorry, the selection could not be copied.')
  })
}

// Where the pointer is on the sheet, or null when it isn't over the sheet. A pasted picture goes there.
let pointerOnSheet: Point | null = null
sheet.addEventListener('pointermove', (event) => (pointerOnSheet = getPoint(event, sheet)))
sheet.addEventListener('pointerleave', () => (pointerOnSheet = null))

// Pastes a picture onto the tracing, centered on the pointer, or on the middle of the sheet when the
// pointer is somewhere else. It is as big as it was on screen. A picture bigger than the frame asks first,
// like uploading does. Then the pasted picture is selected, so it can be moved straight away.
// Enlarging makes the frame bigger without showing the tracing any bigger: there is just more sheet around it.
async function pastePicture(picture: ImageBitmap, center: Point) {
  const frameSize = getFrameSize()
  let width = picture.width // in screen pixels
  let height = picture.height
  if (width > frameSize.width || height > frameSize.height) {
    if (await askToEnlargeSheet(find('size-question'))) {
      // The frame grows to fit the picture, and the tracing stays the same size on screen.
      const scale = getShownScale(sheet)
      const bigger = { width: Math.max(frameSize.width, width), height: Math.max(frameSize.height, height) }
      resizeFrame(bigger, { width: Math.round(bigger.width / scale), height: Math.round(bigger.height / scale) })
    } else {
      const fit = scaleToFit({ width, height }, frameSize)
      width *= fit
      height *= fit
    }
  }

  // Into the sheet's own pixels, and kept inside the sheet.
  const scale = getShownScale(sheet)
  width /= scale
  height /= scale
  const keepInside = (start: number, side: number, sheetSide: number) =>
    Math.min(Math.max(start, -sheetSide / 2), Math.max(-sheetSide / 2, sheetSide / 2 - side))
  const box = snapBox(
    {
      left: keepInside(center.x - width / 2, width, sheet.width),
      top: keepInside(center.y - height / 2, height, sheet.height),
      width,
      height,
    },
    getSheetSizeNow(),
  )

  // The pasted picture floats from the start, so it can be moved without picking up the ink under it.
  chooseTool('rectangle-select')
  startFloating({ float: nextFloat++, lifted: null, picture, piece: picture, box, sheetUnder: copyOfSheet() })
  showFloating(box)
  addFloatStep(box)
}

// Ctrl+V or Cmd+V. Works with pictures copied here and in other apps. Only in tracing mode.
document.addEventListener('paste', async (event) => {
  if (isTypingIn(event.target) || !isTracing || waiting || document.querySelector('dialog[open]')) return
  const file = [...(event.clipboardData?.files ?? [])].find((file) => file.type.startsWith('image/'))
  if (!file) return
  event.preventDefault()

  const center = pointerOnSheet ?? { x: 0, y: 0 }
  let picture: ImageBitmap
  try {
    picture = await createImageBitmap(file)
  } catch {
    alert('Sorry, this picture could not be pasted.')
    return
  }
  pastePicture(picture, center)
})

// Delete (Backspace on a Mac keyboard) deletes the selection.
document.addEventListener('keydown', (event) => {
  if (event.key !== 'Delete' && event.key !== 'Backspace') return
  if (!selection || isTypingIn(event.target)) return
  event.preventDefault()
  deleteSelection()
})

// Places where typing goes, where keys like Cmd+A and Delete keep their usual meaning.
function isTypingIn(target: EventTarget | null) {
  return target instanceof HTMLTextAreaElement || (target instanceof HTMLInputElement && target.type === 'number')
}

// Undo and redo

function updateButtons() {
  undoButton.disabled = !canUndo()
  redoButton.disabled = !canRedo()
  clearButton.disabled = !isTracing || !hasTracing()
  uploadImageButton.disabled = isTracing || getImage() !== null
  updateImageButton.disabled = isTracing || getImage() === null
  moveTextButton.disabled = selectedText === null
  for (const button of [newButton, loadButton, downloadButton, exportImageButton, exportWhiteButton, exportTransparentButton, tracingModeButton, resizingModeButton]) {
    button.disabled = false
  }

  // While a shape or text waits for [x] or [✓], the tools and everything in the menus are greyed out.
  // Colors, the slider, and the font and size still work, because they change what is waiting.
  for (const button of Object.values(toolButtons)) (button as HTMLButtonElement).disabled = waiting !== null
  if (waiting) {
    const menuButtons = document.querySelectorAll<HTMLButtonElement>('.menu button')
    for (const button of [...menuButtons, tracingModeButton, resizingModeButton]) button.disabled = true
  }
}

// step is either undo or redo.
function moveThroughHistory(step: () => void) {
  if (isDrawing() || isResizing() || waiting) return // wait until the current step is finished
  unselectText()
  dropSelection()
  step()
  hasUnsavedChanges = true
  showEverything()
}

undoButton.addEventListener('click', () => moveThroughHistory(undo))
redoButton.addEventListener('click', () => moveThroughHistory(redo))

// Clears all the tracing, but not the image. This is one step that can be undone.
clearButton.addEventListener('click', () => {
  unselectText()
  dropSelection()
  addStep({ clear: true })
  hasUnsavedChanges = true
  showEverything()
})

// Keyboard shortcuts
// Mac:     Cmd+Shift+O new, Cmd+O load, Cmd+S download .trace, Cmd+Shift+S export with white background, Cmd+Z undo, Cmd+Shift+Z redo
// Windows: Ctrl+Shift+O new, Ctrl+O load, Ctrl+S download .trace, Ctrl+Shift+S export with white background, Ctrl+Z undo, Ctrl+Y or Ctrl+Shift+Z redo
// Each one presses the menu button, so a greyed-out button does nothing.
// Also, in tracing mode: Cmd/Ctrl+A selects all, Cmd/Ctrl+C copies the selection, Cmd/Ctrl+V pastes a picture,
// and Delete (Backspace on a Mac) deletes the selection.

const isMac = /Mac|iPhone|iPad/.test(navigator.userAgent)

// Show the right grey hints in the menus
for (const hint of document.querySelectorAll<HTMLElement>('.shortcut')) {
  hint.textContent = (isMac ? hint.dataset.mac : hint.dataset.windows) ?? ''
}

document.addEventListener('keydown', (event) => {
  if (!event.metaKey && !event.ctrlKey) return
  if (document.querySelector('dialog[open]')) return // a question is being asked

  const key = event.key.toLowerCase()
  // While typing text, Cmd+Z and Cmd+Y undo and redo the typing itself, not the artwork.
  if (event.target === textInput && (key === 'z' || key === 'y')) return

  // Select all and copy. They only take over in tracing mode, and not while typing.
  if (key === 'a' || key === 'c') {
    if (isTypingIn(event.target)) return
    if (key === 'a' && isTracing && !waiting) {
      event.preventDefault()
      selectAll()
    }
    if (key === 'c' && selection) {
      event.preventDefault()
      copySelection()
    }
    return
  }
  let button: HTMLButtonElement
  if (key === 'z' && event.shiftKey) button = redoButton
  else if (key === 'z') button = undoButton
  else if (key === 'y') button = redoButton
  else if (key === 'o' && event.shiftKey) button = newButton
  else if (key === 'o') button = loadButton
  else if (key === 's' && event.shiftKey) button = exportWhiteButton
  else if (key === 's') button = downloadButton
  else return

  event.preventDefault() // stop the browser's own undo, open or save
  button.click()
})

// While a shape or text waits: Escape is [x], and Enter (Return on a Mac) is [✓].
// Inside text, Shift+Enter starts a new line instead.
document.addEventListener('keydown', (event) => {
  if (!waiting || document.querySelector('dialog[open]')) return
  if (event.key === 'Escape') {
    event.preventDefault()
    cancelWaiting()
  } else if (event.key === 'Enter' && !event.shiftKey) {
    event.preventDefault() // no new line in the text
    acceptWaiting()
  }
})

// Tools and colors

const thickest = { brush: 60, eraser: 120, shape: 60 }

// Which thickness the slider sets for a tool. Fill and text have none.
function getThicknessName(someTool: Tool) {
  if (someTool === 'brush' || someTool === 'eraser') return someTool
  if (shapeTools.includes(someTool)) return 'shape'
  return null
}

function chooseTool(newTool: Tool) {
  unselectText()
  dropSelection()
  tool = newTool
  const name = getThicknessName(tool)
  thicknessSlider.disabled = !name
  if (name) {
    thicknessSlider.max = String(thickest[name])
    thicknessSlider.value = String(thickness[name])
  }
  fontChooser.disabled = tool !== 'text'
  cornerCountChooser.disabled = tool !== 'polygon'
  fontSizeChooser.disabled = tool !== 'text'
  sheet.classList.toggle('text-tool', tool === 'text')
  sheet.style.cursor = ''
  for (const [name, button] of Object.entries(toolButtons)) button.classList.toggle('selected', name === tool)
}

for (const [name, button] of Object.entries(toolButtons)) {
  button.addEventListener('click', () => chooseTool(name as Tool))
}
chooseTool('brush')

thicknessSlider.addEventListener('input', () => {
  const name = getThicknessName(tool)
  if (name) thickness[name] = Number(thicknessSlider.value)

  // A waiting shape changes along with the slider.
  if (waiting && 'shape' in waiting) {
    waiting.shape.thickness = getShapeThickness()
    drawWaitingShape()
  }
})

// The number of corners. A waiting polygon becomes a regular one with the new number, in the same box.
cornerCountChooser.addEventListener('input', () => {
  const count = Math.round(Number(cornerCountChooser.value))
  if (!(count >= 3 && count <= 500)) return // still being typed, or out of range
  cornerCount = count
  if (waiting && 'shape' in waiting && waiting.shape.corners) {
    waiting.shape.corners = getRegularCorners(cornerCount)
    setSelectorCorners(getCornerPoints(waiting.shape))
    drawWaitingShape()
  }
})

// Leaving the box puts back the last number that worked, if what was typed doesn't.
cornerCountChooser.addEventListener('change', () => {
  cornerCountChooser.value = String(cornerCount)
})

// The text tool's font and size
// Each font's name is written in that font.
for (const name of fonts) {
  const option = new Option(name, name)
  option.style.fontFamily = `"${name}"`
  fontChooser.add(option)
}
for (const size of fontSizes) fontSizeChooser.add(new Option(String(size), String(size)))
fontChooser.value = font
fontSizeChooser.value = String(fontSize)

fontChooser.addEventListener('change', () => {
  if (selectedText !== null) return // only shows the selected text's font. The pencil is needed to change it
  font = fontChooser.value
  changeWaitingText({ font })
  textInput.focus()
})

fontSizeChooser.addEventListener('change', () => {
  if (selectedText !== null) return
  fontSize = Number(fontSizeChooser.value)
  changeWaitingText({ size: fontSize })
  textInput.focus()
})

// button is the circle to mark as selected. A waiting shape or text changes to the new color too.
function chooseColor(newColor: string, button: HTMLElement) {
  color = newColor
  for (const other of find('colors').children) other.classList.toggle('selected', other === button)

  if (waiting && 'shape' in waiting) {
    waiting.shape.color = color
    drawWaitingShape()
  }
  if (waiting && 'textPiece' in waiting) {
    changeWaitingText({ color })
    textInput.focus() // keep typing
  }
}

const colorButtons = colors.map(({ name, value }) => {
  const button = document.createElement('button')
  button.title = name
  button.ariaLabel = name
  button.style.background = value

  button.addEventListener('click', () => chooseColor(value, button))
  return button
})

colorButtons[0].classList.add('selected')
find('colors').prepend(...colorButtons)

// The rainbow circle. The browser opens its color picker by itself, at the last custom color.
const customColor = find<HTMLInputElement>('custom-color')
let hasCustomColor = false

// Runs while a color is being picked, so the new color is in use right away.
customColor.addEventListener('input', () => {
  hasCustomColor = true
  chooseColor(customColor.value, customColor)
})

// Clicking the circle also goes back to the last custom color, if there is one.
customColor.addEventListener('click', () => {
  if (hasCustomColor) chooseColor(customColor.value, customColor)
})

setUpSelector(sheet)

// The app starts with a clear sheet, in resizing mode.

startOver(null, { frameSize: startingSize, contentSize: null })
showEverything()
