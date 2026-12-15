// The clear sheet: its size, and turning it into a PNG.
// The frame is the box on screen. The sheet is the canvas inside it that holds the ink.

export function setFrameSize(frame: HTMLElement, width: number, height: number) {
  frame.style.width = `${width}px`
  frame.style.height = `${height}px`
}

// Makes the sheet the same size as its frame.
// Changing a canvas's size wipes it, so this must only run while the sheet is empty.
export function matchSheetToFrame(sheet: HTMLCanvasElement, frame: HTMLElement) {
  sheet.width = frame.clientWidth
  sheet.height = frame.clientHeight
}

// Turns the sheet into a PNG file. The photo is a separate element, so it is never included.
// With a background color, the PNG gets that color behind the ink. Without one, it stays clear.
export function sheetToPng(sheet: HTMLCanvasElement, background?: string): Promise<Blob> {
  const picture = background ? addBackground(sheet, background) : sheet
  return new Promise((resolve, reject) => {
    picture.toBlob((png) => (png ? resolve(png) : reject(new Error('The sheet could not be saved.'))), 'image/png')
  })
}

// Makes a copy of the sheet with a color filled in behind the ink. The sheet itself stays clear.
function addBackground(sheet: HTMLCanvasElement, color: string) {
  const copy = document.createElement('canvas')
  copy.width = sheet.width
  copy.height = sheet.height

  const pen = copy.getContext('2d')!
  pen.fillStyle = color
  pen.fillRect(0, 0, copy.width, copy.height)
  pen.drawImage(sheet, 0, 0)
  return copy
}
