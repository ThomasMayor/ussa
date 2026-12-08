function keepsTheFocus(event: MouseEvent): void {
  event.preventDefault()
}

export const outOfReach: { tabIndex: number; 'aria-hidden': true; onMouseDown: (event: MouseEvent) => void } = {
  tabIndex: -1,
  'aria-hidden': true,
  onMouseDown: keepsTheFocus,
}
