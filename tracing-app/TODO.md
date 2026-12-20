# To-do

## Features to add

- [ ] Fill tool: click an area to fill it with the selected color. Only the tracing stops it, never the image. Leaking through gaps is fine. The fill reaches under the soft edges of brush lines. Clicking a filled area or a line recolors it, like Paint. Each fill is one undo step.
- [ ] Zoom: a slider at the bottom right like Paint's, 12.5% to 800%, with square pixels.
- [ ] Local saving: keep the work in the browser, so a crash or an accidental refresh doesn't lose it. Not needed for now: the leave-site warning covers the usual cases.
- [ ] Select tools: grid (rectangle) select, and free-form select by drawing around an area.

## Done

- [x] Project file: File menu with New artwork, Upload image, Load existing artwork, Download as .trace and Export as image. A .trace file keeps the image, the tracing and the sheet size, and asks to save first before replacing unsaved work.
- [x] Export as image has a side menu: White background or Transparent background.
- [x] Leave-site warning: reloading, closing the tab or going to another page with unsaved work shows the browser's "Leave site?" question with Leave and Cancel.
- [x] Custom color: a rainbow circle in the empty spot of the color grid opens the browser's color picker. It remembers the last custom color until the page is refreshed.
- [x] Tracing mode and resizing mode, instead of Start/Stop tracing. The button names the mode it switches to.
  - Dragging the bottom-right corner scales the image and the tracing together, without stretching them. The empty space beside the image can be drawn on.
  - Everything always fits: anything drawn beside the image shrinks along with it. Only ink that is still there counts, in any color, even white. Erased places don't, from the next resize on.
  - Each resize (drag and release) is one undo step.
  - A .trace file opens again at the size it was saved in.
  - Export as image uses the size on screen.
- [x] An uploaded image smaller than the sheet keeps its real size and sits in the center.
