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
  getView,
  getStartingLayer,
  getMarks,
  hasTracing,
  redo,
  startOver,
  undo,
} from './history.ts'
import { setUpMenus } from './menus.ts'
import { askToEnlargeSheet, closePhoto, fitPhoto, getRealSize, isBiggerThanSheet, openPhoto } from './photo.ts'
import { resizeWithPointer } from './resize.ts'
import { getContentSize, getPhotoPlace, getSheetPlace, getSheetSize, getShownScale, scaleToFit, sheetToPng, type Size } from './sheet.ts'

// Finds an element in index.html by its id.
function find<T extends HTMLElement>(id: string) {
  return document.getElementById(id) as T
}

const frame = find('frame')
const sheet = find<HTMLCanvasElement>('sheet')
const photo = find<HTMLImageElement>('photo')
const showPhoto = find<HTMLInputElement>('show-photo')
const uploadImageButton = find<HTMLButtonElement>('upload-image')
const imageChooser = find<HTMLInputElement>('image-chooser')
const artworkChooser = find<HTMLInputElement>('artwork-chooser')
const modeButton = find<HTMLButtonElement>('mode')
const corner = find('corner')
const toolButtons = { brush: find('brush'), eraser: find('eraser'), fill: find('fill'), line: find('line') }
const thicknessSlider = find<HTMLInputElement>('thickness')
const undoButton = find<HTMLButtonElement>('undo')
const redoButton = find<HTMLButtonElement>('redo')
const clearButton = find<HTMLButtonElement>('clear')
const newButton = find<HTMLButtonElement>('new-artwork')
const loadButton = find<HTMLButtonElement>('load-artwork')
const downloadButton = find<HTMLButtonElement>('download-trace')
const exportWhiteButton = find<HTMLButtonElement>('export-white')

// What the app needs to remember

type Tool = Brush['tool'] | 'fill'

let tool: Tool = 'brush'
let color = colors[0].value
const thickness = { brush: 6, eraser: 24, line: 6 } // each tool keeps its own
let isTracing = false // false means resizing mode
let originalSize: Size | null = null // the sheet's size when tracing first started. Everything is scaled from it
let photoSize: Size | null = null // the image's size on the original sheet
let imageFile: Blob | null = null // the uploaded image, kept as it was so it can go into a .trace file
let artworkName = 'Untitled' // used to fill in the name when saving
let hasUnsavedChanges = false

// Showing the frame, the image and the tracing

const startingSize: Size = { width: 960, height: 640 }

const getFrameSize = () => getView().frameSize

// What was fitted into the frame at the last resize. It stays the same while drawing and erasing,
// so the picture never jumps in the middle of tracing. Before tracing, it is just the frame itself.
const getShownContent = () => getView().contentSize ?? originalSize ?? getFrameSize()

// What has to fit in the frame at the next resize: the original sheet and the ink there is now.
const measureContent = () => originalSize && getContentSize(originalSize, sheet)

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

  // Until tracing starts, the image is fitted to the frame again every time.
  if (!originalSize) photoSize = imageFile && fitPhoto(photo, frameSize)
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
  placeInFrame(frameSize, content)
  updateButtons()
}

// File menu

setUpMenus()

// Puts an artwork on screen. Fails if a part of it can't be opened, and then nothing changes.
async function showArtwork(artwork: Artwork) {
  const tracing = artwork.tracing && (await createImageBitmap(artwork.tracing))
  if (artwork.image) await openPhoto(artwork.image, photo)
  else closePhoto(photo)
  imageFile = artwork.image
  showPhoto.checked = true
  photo.hidden = !imageFile

  originalSize = artwork.originalSize
  photoSize = artwork.imageSize
  if (artwork.isOldVersion && imageFile) photoSize = fitPhoto(photo, artwork.frameSize, true)

  // The saved tracing is as big as the content was, so it is shown the same way again.
  const contentSize = tracing && { width: tracing.width, height: tracing.height }
  startOver(tracing, { frameSize: artwork.frameSize, contentSize })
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
    imageSize: photoSize,
    image: imageFile,
    tracing,
  })

  const savedName = await saveFile(file, `${artworkName}.trace`, 'Tracing artwork')
  if (!savedName) return false

  artworkName = savedName.replace(/\.trace$/, '')
  hasUnsavedChanges = false
  return true
}

newButton.addEventListener('click', async () => {
  if (!(await okToReplaceArtwork())) return

  await showArtwork({ frameSize: startingSize, originalSize: null, imageSize: null, image: null, tracing: null })
  artworkName = 'Untitled'
  hasUnsavedChanges = false
})

uploadImageButton.addEventListener('click', () => imageChooser.click())

imageChooser.addEventListener('change', async () => {
  const file = imageChooser.files?.[0]
  if (!file) return
  imageChooser.value = '' // so the same file can be chosen again

  try {
    await openPhoto(file, photo)
  } catch {
    alert('Sorry, this file could not be opened as an image.')
    return
  }

  imageFile = file
  hasUnsavedChanges = true
  showPhoto.checked = true
  photo.hidden = false

  // There is no tracing yet, so a new image is a fresh start.
  originalSize = null
  startOver(null, { frameSize: getFrameSize(), contentSize: null })
  showEverything()

  if (isBiggerThanSheet(photo, getFrameSize()) && (await askToEnlargeSheet(find('size-question')))) {
    startOver(null, { frameSize: getRealSize(photo), contentSize: null })
    showEverything()
  }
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

// Saves the tracing as a PNG as big as the frame on screen.
// background is the color to put behind the ink, or nothing for a clear background.
// withPhoto also puts the image under the ink, whether or not "Show image" is ticked.
async function exportImage(background?: string, withPhoto = false) {
  const frameSize = getFrameSize()
  const scale = scaleToFit(getShownContent(), frameSize)
  const photoToAdd = withPhoto && imageFile && photoSize ? { element: photo, size: photoSize } : undefined
  const png = await sheetToPng(sheet, frameSize, scale, background, photoToAdd)
  await saveFile(png, `${artworkName}.png`, 'PNG image')
}

exportWhiteButton.addEventListener('click', () => exportImage('#ffffff'))
find('export-transparent').addEventListener('click', () => exportImage())
find('export-with-image').addEventListener('click', () => exportImage('#ffffff', true)) // white where there is no image

// Reloading, closing the tab or going to another page while there is unsaved work
// makes the browser ask "Leave site? Changes you made may not be saved." with Leave and Cancel.
// The browser writes that message itself; a page can't change it.
window.addEventListener('beforeunload', (event) => {
  if (hasUnsavedChanges) event.preventDefault()
})

showPhoto.addEventListener('change', () => {
  photo.hidden = !showPhoto.checked || !photo.src
})

// Tracing mode and resizing mode

function setTracing(on: boolean) {
  isTracing = on
  if (isTracing && !originalSize) originalSize = getFrameSize()

  modeButton.textContent = isTracing ? 'Resizing mode' : 'Tracing mode'
  sheet.classList.toggle('tracing', isTracing)
  corner.hidden = isTracing
  updateButtons()
}

modeButton.addEventListener('click', () => setTracing(!isTracing))

const isSameSize = (a: Size, b: Size) => a.width === b.width && a.height === b.height

// Fits everything into a new frame size. This is one step that can be undone.
function resizeFrame(frameSize: Size, contentSize: Size | null) {
  const sameContent = !contentSize || isSameSize(contentSize, getShownContent())
  if (!isSameSize(frameSize, getFrameSize()) || !sameContent) {
    addStep({ view: { frameSize, contentSize } })
    if (imageFile || hasTracing()) hasUnsavedChanges = true // an empty sheet has nothing to save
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
  if (tool === 'fill') return null
  // The slider sets the thickness on screen, so it is converted to the sheet's own pixels.
  return { tool, color, thickness: thickness[tool] / getShownScale(sheet) }
}

const isDrawing = drawWithPointer(sheet, getBrush, (stroke) => {
  addStep({ mark: stroke })
  hasUnsavedChanges = true
  updateButtons()
})

showBrushPreview(sheet, find('brush-preview'), getBrush)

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

// Undo and redo

function updateButtons() {
  undoButton.disabled = !canUndo()
  redoButton.disabled = !canRedo()
  clearButton.disabled = !isTracing || !hasTracing()
  uploadImageButton.disabled = isTracing || hasTracing() // a new image wouldn't match the tracing
}

// step is either undo or redo.
function moveThroughHistory(step: () => void) {
  if (isDrawing() || isResizing()) return // wait until the current step is finished
  step()
  hasUnsavedChanges = true
  showEverything()
}

undoButton.addEventListener('click', () => moveThroughHistory(undo))
redoButton.addEventListener('click', () => moveThroughHistory(redo))

// Clears all the tracing, but not the image. This is one step that can be undone.
clearButton.addEventListener('click', () => {
  addStep({ clear: true })
  hasUnsavedChanges = true
  showEverything()
})

// Keyboard shortcuts
// Mac:     Cmd+Shift+O new, Cmd+O load, Cmd+S download .trace, Cmd+Shift+S export with white background, Cmd+Z undo, Cmd+Shift+Z redo
// Windows: Ctrl+Shift+O new, Ctrl+O load, Ctrl+S download .trace, Ctrl+Shift+S export with white background, Ctrl+Z undo, Ctrl+Y or Ctrl+Shift+Z redo
// Each one presses the menu button, so a greyed-out button does nothing.

const isMac = /Mac|iPhone|iPad/.test(navigator.userAgent)

// Show the right grey hints in the menus
for (const hint of document.querySelectorAll<HTMLElement>('.shortcut')) {
  hint.textContent = (isMac ? hint.dataset.mac : hint.dataset.windows) ?? ''
}

document.addEventListener('keydown', (event) => {
  if (!event.metaKey && !event.ctrlKey) return
  if (document.querySelector('dialog[open]')) return // a question is being asked

  const key = event.key.toLowerCase()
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

// Tools and colors

const thickest = { brush: 60, eraser: 120, line: 60 }

function chooseTool(newTool: Tool) {
  tool = newTool
  thicknessSlider.disabled = tool === 'fill' // a fill has no thickness
  if (tool !== 'fill') {
    thicknessSlider.max = String(thickest[tool])
    thicknessSlider.value = String(thickness[tool])
  }
  for (const [name, button] of Object.entries(toolButtons)) button.classList.toggle('selected', name === tool)
}

toolButtons.brush.addEventListener('click', () => chooseTool('brush'))
toolButtons.eraser.addEventListener('click', () => chooseTool('eraser'))
toolButtons.fill.addEventListener('click', () => chooseTool('fill'))
toolButtons.line.addEventListener('click', () => chooseTool('line'))
chooseTool('brush')

thicknessSlider.addEventListener('input', () => {
  if (tool !== 'fill') thickness[tool] = Number(thicknessSlider.value)
})

// button is the circle to mark as selected.
function chooseColor(newColor: string, button: HTMLElement) {
  color = newColor
  for (const other of find('colors').children) other.classList.toggle('selected', other === button)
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

// The app starts with a clear sheet, in resizing mode.

startOver(null, { frameSize: startingSize, contentSize: null })
showEverything()
