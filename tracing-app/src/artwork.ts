// Artwork files (.trace): the image, the tracing and their sizes, kept together in one file.
//
// Inside, a .trace file is plain text (JSON) that looks like this:
//   {
//     "format": "trace",
//     "version": 3,
//     "frameSize": { "width": 1200, "height": 700 },      the frame on screen when it was saved
//     "originalSize": { "width": 960, "height": 640 },    the sheet when tracing first started, or null
//     "imageSize": { "width": 800, "height": 640 },       the image on the original sheet, or null
//     "image": "data:image/jpeg;base64,...",              the image as it was uploaded, or null
//     "tracing": "data:image/png;base64,...",             the tracing layer, pixel for pixel, or null
//     "texts": [ { "text": "Hello", "box": {...}, "font": "Arial", "size": 24, "color": "#000000" } ]
//   }                                                     the text layer. Boxes are counted from the center
//
// The image and the tracing share the same center, so they line up exactly when opened again.
//
// Version 1 files had only one size, "width" and "height", and always enlarged a small image to fit.
// Version 1 and 2 files had no text layer.

import type { Size } from './sheet.ts'
import type { TextPiece } from './text.ts'

export type Artwork = {
  frameSize: Size
  originalSize: Size | null
  imageSize: Size | null // null also when an older file doesn't say it
  image: Blob | null
  tracing: Blob | null
  texts: TextPiece[]
  isOldVersion?: boolean
}

export async function artworkToFile(artwork: Artwork) {
  const contents = {
    format: 'trace',
    version: 3,
    frameSize: artwork.frameSize,
    originalSize: artwork.originalSize,
    imageSize: artwork.imageSize,
    image: artwork.image ? await fileToText(artwork.image) : null,
    tracing: artwork.tracing ? await fileToText(artwork.tracing) : null,
    texts: artwork.texts,
  }
  return new Blob([JSON.stringify(contents)], { type: 'application/json' })
}

function isSize(value: any): value is Size {
  return value?.width > 0 && value?.height > 0
}

function isTextPiece(value: any): value is TextPiece {
  const box = value?.box
  const isNumber = (n: any) => typeof n === 'number' && isFinite(n)
  return (
    typeof value?.text === 'string' &&
    isNumber(box?.left) &&
    isNumber(box?.top) &&
    isSize(box) &&
    typeof value.font === 'string' &&
    value.size > 0 &&
    typeof value.color === 'string'
  )
}

// Fails if the file isn't a .trace artwork.
export async function fileToArtwork(file: Blob): Promise<Artwork> {
  const contents = JSON.parse(await file.text())
  if (contents.format !== 'trace') throw new Error('This is not a .trace artwork.')

  const isOldVersion = contents.version === 1
  const oldSize = { width: contents.width, height: contents.height }
  const frameSize = isOldVersion ? oldSize : contents.frameSize
  const originalSize = isOldVersion ? oldSize : contents.originalSize

  const looksRight = isSize(frameSize) && (isSize(originalSize) || (originalSize === null && !contents.tracing))
  if (!looksRight) throw new Error('This .trace artwork is damaged.')

  return {
    frameSize,
    originalSize,
    imageSize: isSize(contents.imageSize) ? contents.imageSize : null,
    image: contents.image ? await textToFile(contents.image) : null,
    tracing: contents.tracing ? await textToFile(contents.tracing) : null,
    texts: Array.isArray(contents.texts) ? contents.texts.filter(isTextPiece) : [],
    isOldVersion,
  }
}

// Turns a file into text like "data:image/png;base64,iVBOR...", which can go inside JSON.
function fileToText(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result as string)
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(file)
  })
}

// The opposite of fileToText.
async function textToFile(text: string) {
  const response = await fetch(text)
  return response.blob()
}

// Asks whether to save the current artwork before it is replaced, and waits for the answer.
// Pressing Escape counts as "cancel", so nothing is lost by accident.
export function askToSaveFirst(question: HTMLDialogElement): Promise<'save' | 'dont-save' | 'cancel'> {
  question.returnValue = ''
  question.showModal()

  return new Promise((resolve) => {
    question.addEventListener(
      'close',
      () => {
        const answer = question.returnValue
        resolve(answer === 'save' || answer === 'dont-save' ? answer : 'cancel')
      },
      { once: true },
    )
  })
}
