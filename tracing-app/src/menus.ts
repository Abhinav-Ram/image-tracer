// The File and Edit menus at the top. They open and close like the menus in Paint or Docs.

// Each menu in index.html is a .menu-holder: a button, followed by the .menu it opens.
export function setUpMenus() {
  const holders = [...document.querySelectorAll<HTMLElement>('.menu-holder')]
  const getButton = (holder: HTMLElement) => holder.querySelector('button')!
  const getMenu = (holder: HTMLElement) => holder.querySelector<HTMLElement>('.menu')!

  let openHolder: HTMLElement | null = null // null means all menus are closed

  function open(holder: HTMLElement | null) {
    openHolder = holder
    for (const other of holders) {
      getMenu(other).hidden = other !== holder
      getButton(other).ariaExpanded = String(other === holder)
    }
  }

  for (const holder of holders) {
    // While one menu is open, pointing at the other menu's name switches to it.
    getButton(holder).addEventListener('pointerenter', () => {
      if (openHolder) open(holder)
    })
  }

  // Clicking a menu's name opens or closes it. A click anywhere else closes it.
  document.addEventListener('click', (event) => {
    const clicked = event.target as Element
    if (clicked.matches('.has-side-menu > button')) return // it only opens its side menu

    const holder = holders.find((holder) => getButton(holder) === clicked) ?? null
    open(holder === openHolder ? null : holder)
  })

  document.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || !openHolder) return
    getButton(openHolder).focus()
    open(null)
  })
}
