Object.defineProperty(window, 'matchMedia', {
  configurable: true,
  value: (query: string) => ({ matches: false, media: query }),
})

Object.defineProperty(Element.prototype, 'animate', {
  configurable: true,
  value: () => undefined,
})

Object.defineProperty(Element.prototype, 'scrollIntoView', {
  configurable: true,
  value: () => undefined,
})
