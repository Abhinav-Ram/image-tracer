// Artwork files (.trace): the image, the tracing and the sheet size, kept together in one file.
//
// Inside, a .trace file is plain text (JSON) that looks like this:
//   {
//     "format": "trace",
//     "version": 1,
//     "width": 960,
//     "height": 640,
//     "image": "data:image/jpeg;base64,...",   the original image, or null if there is none
//     "tracing": "data:image/png;base64,..."   the tracing layer, pixel for pixel
//   }
//
// The image is stored exactly as it was uploaded. When the artwork is opened again, the sheet gets
// the same size and the image is fitted the same way, so the tracing lines up exactly as before.

export type Artwork = {
  width: number
  height: number
  image: Blob | null
  tracing: Blob // a PNG the size of the sheet
}

export async function artworkToFile(artwork: Artwork) {
  const contents = {
    format: 'trace',
    version: 1,
    width: artwork.width,
    height: artwork.height,
    image: artwork.image ? await fileToText(artwork.image) : null,
    tracing: await fileToText(artwork.tracing),
  }
  return new Blob([JSON.stringify(contents)], { type: 'application/json' })
}

// Fails if the file isn't a .trace artwork.
export async function fileToArtwork(file: Blob): Promise<Artwork> {
  const contents = JSON.parse(await file.text())

  const looksRight =
    contents.format === 'trace' &&
    typeof contents.width === 'number' &&
    typeof contents.height === 'number' &&
    typeof contents.tracing === 'string'
  if (!looksRight) throw new Error('This is not a .trace artwork.')

  return {
    width: contents.width,
    height: contents.height,
    image: contents.image ? await textToFile(contents.image) : null,
    tracing: await textToFile(contents.tracing),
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
