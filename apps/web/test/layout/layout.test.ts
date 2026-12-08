import { describe, expect, it } from 'vitest'
import { Layout, layoutOf } from '../../src/layout/layout.ts'

describe('the layout of a board with its map (006 T075, FR-034, design evaluation rules 11 and 12)', () => {
  it.each([
    { screen: 'the reference phone in portrait', width: 412, height: 839, em: 16, layout: Layout.Stacked },
    { screen: 'the reference phone in landscape', width: 915, height: 412, em: 16, layout: Layout.SideBySide },
    { screen: 'the same at 130 %', width: 915, height: 412, em: 20.8, layout: Layout.SideBySide },
    { screen: 'the same at 200 %', width: 915, height: 412, em: 32, layout: Layout.Stacked },
    { screen: 'a split screen', width: 412, height: 450, em: 16, layout: Layout.Stacked },
    { screen: 'a tablet in portrait', width: 768, height: 1024, em: 16, layout: Layout.SideBySide },
    { screen: 'a tablet in landscape', width: 1024, height: 768, em: 16, layout: Layout.SideBySide },
    { screen: 'a wide window', width: 1440, height: 900, em: 16, layout: Layout.SideBySide },
  ])('$screen: $layout', ({ width, height, em, layout }) => {
    expect(layoutOf({ width, height }, em)).toBe(layout)
  })

  it('puts the map beside the departures from 43em by 16em, both counted in the size of the text', () => {
    expect(layoutOf({ width: 688, height: 256 }, 16)).toBe(Layout.SideBySide)
    expect(layoutOf({ width: 687, height: 256 }, 16)).toBe(Layout.Stacked)
    expect(layoutOf({ width: 688, height: 255 }, 16)).toBe(Layout.Stacked)
    expect(layoutOf({ width: 688, height: 256 }, 17)).toBe(Layout.Stacked)
  })

  it('stacks a screen that has no size yet', () => {
    expect(layoutOf({ width: 0, height: 0 }, 16)).toBe(Layout.Stacked)
  })
})
