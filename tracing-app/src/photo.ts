// Opens the image that sits under the sheet, and works out its size.
// (In the code it is called the photo; on screen it is called the image.)

import { scaleToFit, type Size } from './sheet.ts'

// An uploaded image.
export type Picture = {
  file: Blob // the image as it was uploaded, so it can go into a .trace file
  element: HTMLImageElement // the opened image
  // Its size on the sheet. null means it is fitted to the original sheet,
  // or to the frame for as long as tracing hasn't started.
  size: Size | null
}

// Opens a file as an image. Fails if it can't be read as one.
export async function openPhoto(file: Blob) {
  const element = new Image()
  // The file stays on this device. Its address is never taken back, because undo may need the image again.
  element.src = URL.createObjectURL(file)
  await element.decode()
  return element
}

export function getRealSize(photo: HTMLImageElement): Size {
  return { width: photo.naturalWidth, height: photo.naturalHeight }
}

export function isBiggerThanSheet(photo: HTMLImageElement, sheet: Size) {
  return photo.naturalWidth > sheet.width || photo.naturalHeight > sheet.height
}

// The photo's size on the sheet, always in its own proportions.
// A big photo shrinks until it fits. A small one keeps its real size, unless it may be enlarged.
export function fitPhoto(photo: HTMLImageElement, sheet: Size, mayEnlarge = false): Size {
  const { width, height } = getRealSize(photo)
  const fit = scaleToFit({ width, height }, sheet)
  const scale = mayEnlarge ? fit : Math.min(fit, 1)
  return { width: width * scale, height: height * scale }
}

// Shows the size question and waits for the answer.
// Pressing Escape counts as "shrink", because that changes nothing about the sheet.
export function askToEnlargeSheet(question: HTMLDialogElement): Promise<boolean> {
  question.returnValue = ''
  question.showModal()

  return new Promise((resolve) => {
    question.addEventListener('close', () => resolve(question.returnValue === 'enlarge-sheet'), { once: true })
  })
}
