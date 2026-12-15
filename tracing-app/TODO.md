# To-do

## Features to add

- [ ] Fill tool: click inside a closed brush outline to fill it with the selected color.
- [ ] Local saving: keep the work in the browser, so a crash or an accidental refresh doesn't lose it. Not needed for now: the leave-site warning covers the usual cases.
- [ ] Select tools: grid (rectangle) select, and free-form select by drawing around an area.

## Still to decide

- [ ] Resizing after a drawing is started: what should happen to the drawing? For now the size stays locked.
- [ ] Get rid of the Start/Stop tracing button, so drawing is always on. The button only exists because dragging the sheet's resize corner and drawing with the brush clash. Find another way to keep resizing and drawing apart (I'll work out the solution myself).

## Done

- [x] Project file: File menu with New artwork, Upload image, Load existing artwork, Download as .trace and Export as image. A .trace file keeps the image, the tracing and the sheet size, and asks to save first before replacing unsaved work.
- [x] Export as image has a side menu: Colored background (the color selected in the palette) or Transparent background.
- [x] Leave-site warning: reloading, closing the tab or going to another page with unsaved work shows the browser's "Leave site?" question with Leave and Cancel.
