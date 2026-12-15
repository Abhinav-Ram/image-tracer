// Opens the image that sits under the sheet.
// (In the code it is called the photo; on screen it is called the image.)

// Shows the given file in the photo element. Fails if the file can't be read as an image.
// If it fails, the old photo stays as it was.
export async function openPhoto(file: Blob, photo: HTMLImageElement) {
  const newPhoto = new Image()
  newPhoto.src = URL.createObjectURL(file) // the file stays on this device
  await newPhoto.decode()

  URL.revokeObjectURL(photo.src) // let go of the previous photo
  photo.src = newPhoto.src
  await photo.decode()
}

// Takes the photo away, leaving the sheet with nothing under it.
export function closePhoto(photo: HTMLImageElement) {
  URL.revokeObjectURL(photo.src)
  photo.removeAttribute('src')
  photo.hidden = true
}

export function isBiggerThanSheet(photo: HTMLImageElement, sheet: HTMLCanvasElement) {
  return photo.naturalWidth > sheet.width || photo.naturalHeight > sheet.height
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
