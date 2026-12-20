// Dragging the frame's bottom-right corner.

import type { Size } from './sheet.ts'

const smallestSide = 100

// onResize runs again and again while the corner moves. onFinished runs once, when it is let go.
// Returns a function that tells whether the corner is being dragged right now.
export function resizeWithPointer(
  corner: HTMLElement,
  frame: HTMLElement,
  onResize: (size: Size) => void,
  onFinished: () => void,
) {
  let grab: { x: number; y: number } | null = null // from the pointer to the frame's corner. null means no dragging

  corner.addEventListener('pointerdown', (event) => {
    if (event.button !== 0 || !event.isPrimary) return
    corner.setPointerCapture(event.pointerId)
    const box = frame.getBoundingClientRect()
    grab = { x: box.right - event.clientX, y: box.bottom - event.clientY }
  })

  corner.addEventListener('pointermove', (event) => {
    if (!grab || !event.isPrimary) return
    const box = frame.getBoundingClientRect()
    const moved = { x: event.clientX + grab.x - box.right, y: event.clientY + grab.y - box.bottom }

    // While the frame is smaller than the grey area it stays centered, so it grows on both sides.
    // It then has to grow twice as much for its corner to stay under the pointer.
    const workspace = frame.parentElement!
    const isCenteredX = workspace.scrollWidth <= workspace.clientWidth
    const isCenteredY = workspace.scrollHeight <= workspace.clientHeight

    onResize({
      width: Math.max(smallestSide, Math.round(box.width + moved.x * (isCenteredX ? 2 : 1))),
      height: Math.max(smallestSide, Math.round(box.height + moved.y * (isCenteredY ? 2 : 1))),
    })
  })

  function finish(event: PointerEvent) {
    if (!grab || !event.isPrimary) return
    grab = null
    onFinished()
  }
  corner.addEventListener('pointerup', finish)
  corner.addEventListener('pointercancel', finish)

  return () => grab !== null
}
