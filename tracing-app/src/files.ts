// Saves files to the computer.
//
// Chrome and Edge can show a "Save as" window, where the person picks the name and the folder.
// Other browsers can't, so there the file goes straight to the Downloads folder.

// Tells TypeScript about the "Save as" window, which only some browsers have.
declare global {
  interface Window {
    showSaveFilePicker?: (options: {
      suggestedName: string
      types: { description: string; accept: Record<string, string[]> }[]
    }) => Promise<FileSystemFileHandle>
  }
}

// Returns the name the file was saved as, or null if the person closed the "Save as" window.
export async function saveFile(file: Blob, suggestedName: string, description: string) {
  const extension = suggestedName.slice(suggestedName.lastIndexOf('.')) // like ".trace"

  if (window.showSaveFilePicker) {
    try {
      const place = await window.showSaveFilePicker({
        suggestedName,
        types: [{ description, accept: { [file.type]: [extension] } }],
      })
      const writer = await place.createWritable()
      await writer.write(file)
      await writer.close()
      return place.name
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return null // closed the window
      // Any other problem: fall back to a normal download below.
    }
  }

  const link = document.createElement('a')
  link.href = URL.createObjectURL(file)
  link.download = suggestedName
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 1000) // give the download time to start
  return suggestedName
}
