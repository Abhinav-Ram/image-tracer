// The clear sheet: how big it is, where it sits in the frame, and turning it into a PNG.
//
// The frame is the box on screen. The sheet is the canvas inside it that holds the ink.
// Resizing the frame never changes the ink's own pixels. They are only shown bigger or smaller,
// so shrinking the frame and enlarging it again loses nothing.

export type Size = { width: number; height: number }

const largestSheetSide = 16000 // browsers can't make a canvas much bigger than this
const faintestInk = 8 // out of 255. Erasing can leave specks too faint to see, which don't count as ink

// How many times bigger the content has to be shown so that all of it just fits in the frame.
export function scaleToFit(content: Size, frame: Size) {
  return Math.min(frame.width / content.width, frame.height / content.height)
}

// Returns 4 numbers per pixel: red, green, blue and opacity.
export function readPixels(sheet: HTMLCanvasElement) {
  // Looks at a copy, because reading pixels can make the browser draw on that canvas more slowly.
  const copy = document.createElement('canvas')
  copy.width = sheet.width
  copy.height = sheet.height
  const pen = copy.getContext('2d', { willReadFrequently: true })!
  pen.drawImage(sheet, 0, 0)
  return pen.getImageData(0, 0, sheet.width, sheet.height).data
}

// The content is everything that must stay visible: the original sheet plus any ink beside it.
// Only ink that is really there counts, in any color, even white. Erased and empty places don't.
// The content grows equally on both sides, so the image always stays in the center.
export function getContentSize(original: Size, sheet: HTMLCanvasElement): Size {
  const { width, height } = sheet
  if (width <= original.width && height <= original.height) return original // there is no space beside it

  const pixels = readPixels(sheet)

  // How far the original sheet and the ink reach from the center.
  let reachX = original.width / 2
  let reachY = original.height / 2
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const opacity = pixels[(y * width + x) * 4 + 3]
      if (opacity < faintestInk) continue
      reachX = Math.max(reachX, width / 2 - x, x + 1 - width / 2)
      reachY = Math.max(reachY, height / 2 - y, y + 1 - height / 2)
    }
  }
  return { width: 2 * reachX, height: 2 * reachY }
}

// The sheet covers the whole frame, so the empty space beside the content can be drawn on too.
export function getSheetSize(content: Size, frame: Size): Size {
  const scale = scaleToFit(content, frame)
  // Adds whole pixels on both sides, so the content stays exactly in the center.
  const grow = (side: number, frameSide: number) => {
    const visible = Math.min(frameSide / scale, largestSheetSide)
    return side + 2 * Math.max(0, Math.floor((visible - side) / 2 + 0.001)) // 0.001 covers tiny rounding errors
  }
  return { width: grow(content.width, frame.width), height: grow(content.height, frame.height) }
}

// Where the sheet goes inside the frame: in the center, shown at the given scale.
export function getSheetPlace(sheet: Size, frame: Size, scale: number) {
  const width = sheet.width * scale
  const height = sheet.height * scale
  return {
    left: Math.round((frame.width - width) / 2),
    top: Math.round((frame.height - height) / 2),
    width,
    height,
  }
}

// Where the photo goes inside the frame: in the center of the sheet, shown at the same scale.
export function getPhotoPlace(photo: Size, sheetPlace: Size & { left: number; top: number }, scale: number) {
  const width = photo.width * scale
  const height = photo.height * scale
  return {
    left: sheetPlace.left + (sheetPlace.width - width) / 2,
    top: sheetPlace.top + (sheetPlace.height - height) / 2,
    width,
    height,
  }
}

// How many times bigger than its real pixels the sheet is being shown right now.
export function getShownScale(sheet: HTMLCanvasElement) {
  return sheet.getBoundingClientRect().width / sheet.width
}

// Makes a picture of the given size, with the sheet in the center, as a PNG file.
// background is a color to put behind the ink. Without one, the PNG stays clear.
// photo goes on top of that color and under the ink. photo.size is its size on the sheet.
// textLayer goes on top of the ink. It is as big as the sheet.
export function sheetToPng(
  sheet: HTMLCanvasElement,
  size: Size,
  scale: number,
  background?: string,
  photo?: { element: HTMLImageElement; size: Size },
  textLayer?: HTMLCanvasElement,
): Promise<Blob> {
  const picture = document.createElement('canvas')
  picture.width = size.width
  picture.height = size.height

  const pen = picture.getContext('2d')!
  if (background) {
    pen.fillStyle = background
    pen.fillRect(0, 0, picture.width, picture.height)
  }
  const place = getSheetPlace(sheet, size, scale)
  pen.imageSmoothingQuality = 'high'
  if (photo) {
    const box = getPhotoPlace(photo.size, place, scale)
    pen.drawImage(photo.element, box.left, box.top, box.width, box.height)
  }
  pen.drawImage(sheet, place.left, place.top, place.width, place.height)
  if (textLayer) pen.drawImage(textLayer, place.left, place.top, place.width, place.height)

  return new Promise((resolve, reject) => {
    picture.toBlob((png) => (png ? resolve(png) : reject(new Error('The sheet could not be saved.'))), 'image/png')
  })
}
