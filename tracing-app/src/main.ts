// Starts the app and connects the buttons to the other files.

import './style.css'
import { artworkToFile, askToSaveFirst, fileToArtwork } from './artwork.ts'
import { drawWithPointer, redrawSheet, showBrushPreview, type Brush } from './brush.ts'
import { colors } from './colors.ts'
import { saveFile } from './files.ts'
import {
  addStroke,
  canRedo,
  canUndo,
  getStartingLayer,
  getStrokes,
  hasTracing,
  redo,
  startOver,
  undo,
} from './history.ts'
import { askToEnlargeSheet, closePhoto, isBiggerThanSheet, openPhoto } from './photo.ts'
import { matchSheetToFrame, setFrameSize, sheetToPng } from './sheet.ts'

// Finds an element in index.html by its id.
function find<T extends HTMLElement>(id: string) {
  return document.getElementById(id) as T
}

const frame = find('frame')
const sheet = find<HTMLCanvasElement>('sheet')
const photo = find<HTMLImageElement>('photo')
const showPhoto = find<HTMLInputElement>('show-photo')
const fileButton = find<HTMLButtonElement>('file-button')
const fileMenu = find('file-menu')
const uploadImageButton = find<HTMLButtonElement>('upload-image')
const imageChooser = find<HTMLInputElement>('image-chooser')
const artworkChooser = find<HTMLInputElement>('artwork-chooser')
const traceButton = find<HTMLButtonElement>('trace')
const brushButton = find<HTMLButtonElement>('brush')
const eraserButton = find<HTMLButtonElement>('eraser')
const brushThickness = find<HTMLInputElement>('brush-thickness')
const eraserThickness = find<HTMLInputElement>('eraser-thickness')
const undoButton = find<HTMLButtonElement>('undo')
const redoButton = find<HTMLButtonElement>('redo')

// What the app needs to remember

let tool: Brush['tool'] = 'brush'
let color = colors[0].value
let isTracing = false
let imageFile: Blob | null = null // the uploaded image, kept as it was so it can go into a .trace file
let artworkName = 'Untitled' // used to fill in the name when saving
let hasUnsavedChanges = false

// Sheet size

const startingWidth = 960
const startingHeight = 640

// The size can't change, and no new image can be uploaded, while tracing or once there is tracing.
function updateLock() {
  const locked = isTracing || hasTracing()
  frame.classList.toggle('locked', locked)
  uploadImageButton.disabled = locked
}

function showSheetSize() {
  find('sheet-size').textContent = `${sheet.width} × ${sheet.height} pixels`
}

// Runs once at the start, then whenever the frame's corner is dragged.
new ResizeObserver(() => {
  if (hasTracing()) return // resizing would wipe the tracing
  matchSheetToFrame(sheet, frame)
  showSheetSize()
}).observe(frame)

setFrameSize(frame, startingWidth, startingHeight)

// File menu

function showFileMenu(show: boolean) {
  fileMenu.hidden = !show
  fileButton.ariaExpanded = String(show)
}

// The File button opens and closes the menu. A click anywhere else closes it.
document.addEventListener('click', (event) => {
  if (event.target === find('export-image')) return // it only opens its side menu, so the menu stays open
  const clickedFileButton = event.target === fileButton
  const menuIsClosed = fileMenu.hidden === true
  showFileMenu(clickedFileButton && menuIsClosed)
})

// Puts an artwork on screen: the sheet size, the image under it, and the tracing on it.
// tracing is null for a clear sheet. Fails if the image can't be opened, and then nothing changes.
async function showArtwork(width: number, height: number, image: Blob | null, tracing: ImageBitmap | null) {
  if (image) await openPhoto(image, photo)
  else closePhoto(photo)
  imageFile = image
  showPhoto.checked = true
  photo.hidden = !image

  setTracing(false)
  startOver(tracing)
  setFrameSize(frame, width, height)
  matchSheetToFrame(sheet, frame) // right away, so the tracing below isn't wiped later
  showSheetSize()
  redrawSheet(sheet, getStartingLayer(), getStrokes())
  updateHistoryButtons()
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
  const tracing = await sheetToPng(sheet)
  const file = await artworkToFile({ width: sheet.width, height: sheet.height, image: imageFile, tracing })

  const savedName = await saveFile(file, `${artworkName}.trace`, 'Tracing artwork')
  if (!savedName) return false

  artworkName = savedName.replace(/\.trace$/, '')
  hasUnsavedChanges = false
  return true
}

find('new-artwork').addEventListener('click', async () => {
  if (!(await okToReplaceArtwork())) return

  await showArtwork(startingWidth, startingHeight, null, null)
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

  if (isBiggerThanSheet(photo, sheet) && (await askToEnlargeSheet(find('size-question')))) {
    setFrameSize(frame, photo.naturalWidth, photo.naturalHeight)
  }
})

// The file is chosen first and the "save first?" question comes after,
// because browsers only open the file chooser straight after a click.
find('load-artwork').addEventListener('click', () => artworkChooser.click())

artworkChooser.addEventListener('change', async () => {
  const file = artworkChooser.files?.[0]
  if (!file) return
  artworkChooser.value = '' // so the same file can be chosen again

  if (!(await okToReplaceArtwork())) return

  try {
    const artwork = await fileToArtwork(file)
    const tracing = await createImageBitmap(artwork.tracing)
    await showArtwork(artwork.width, artwork.height, artwork.image, tracing)
  } catch {
    alert('Sorry, this file could not be opened as a .trace artwork.')
    return
  }

  artworkName = file.name.replace(/\.trace$/, '')
  hasUnsavedChanges = false
})

find('download-trace').addEventListener('click', () => exportArtwork())

// Only the tracing layer, never the image under it.
// background is the color to put behind the ink, or nothing for a clear background.
async function exportImage(background?: string) {
  await saveFile(await sheetToPng(sheet, background), `${artworkName}.png`, 'PNG image')
}

find('export-colored').addEventListener('click', () => exportImage(color)) // the color selected in the palette
find('export-transparent').addEventListener('click', () => exportImage())

// Reloading, closing the tab or going to another page while there is unsaved work
// makes the browser ask "Leave site? Changes you made may not be saved." with Leave and Cancel.
// The browser writes that message itself; a page can't change it.
window.addEventListener('beforeunload', (event) => {
  if (hasUnsavedChanges) event.preventDefault()
})

showPhoto.addEventListener('change', () => {
  photo.hidden = !showPhoto.checked || !photo.src
})

// Tracing

function setTracing(on: boolean) {
  isTracing = on
  traceButton.textContent = isTracing ? 'Stop tracing' : 'Start tracing'
  traceButton.classList.toggle('selected', isTracing)
  sheet.classList.toggle('tracing', isTracing)
  updateLock()
}

traceButton.addEventListener('click', () => setTracing(!isTracing))

function getBrush(): Brush {
  const slider = tool === 'brush' ? brushThickness : eraserThickness
  return { tool, color, thickness: Number(slider.value) }
}

const isDrawing = drawWithPointer(sheet, getBrush, (stroke) => {
  addStroke(stroke)
  hasUnsavedChanges = true
  updateHistoryButtons()
})

showBrushPreview(sheet, find('brush-preview'), getBrush)

// Undo and redo

function updateHistoryButtons() {
  undoButton.disabled = !canUndo()
  redoButton.disabled = !canRedo()
  updateLock()
}

// step is either undo or redo.
function moveThroughHistory(step: () => void) {
  if (isDrawing()) return // wait until the current stroke is finished
  step()
  hasUnsavedChanges = true
  redrawSheet(sheet, getStartingLayer(), getStrokes())
  updateHistoryButtons()
}

undoButton.addEventListener('click', () => moveThroughHistory(undo))
redoButton.addEventListener('click', () => moveThroughHistory(redo))

// Mac:     Cmd+Z to undo, Cmd+Shift+Z to redo
// Windows: Ctrl+Z to undo, Ctrl+Y or Ctrl+Shift+Z to redo
document.addEventListener('keydown', (event) => {
  const key = event.key.toLowerCase()
  const isZ = key === 'z' && (event.metaKey || event.ctrlKey)
  const isY = key === 'y' && event.ctrlKey
  if (!isZ && !isY) return

  event.preventDefault() // stop the browser's own undo
  moveThroughHistory(isY || event.shiftKey ? redo : undo)
})

// Tools and colors

function chooseTool(newTool: Brush['tool']) {
  tool = newTool
  brushButton.classList.toggle('selected', tool === 'brush')
  eraserButton.classList.toggle('selected', tool === 'eraser')
}

brushButton.addEventListener('click', () => chooseTool('brush'))
eraserButton.addEventListener('click', () => chooseTool('eraser'))

const colorButtons = colors.map(({ name, value }) => {
  const button = document.createElement('button')
  button.title = name
  button.ariaLabel = name
  button.style.background = value

  button.addEventListener('click', () => {
    color = value
    colorButtons.forEach((other) => other.classList.toggle('selected', other === button))
  })
  return button
})

colorButtons[0].classList.add('selected')
find('colors').append(...colorButtons)
