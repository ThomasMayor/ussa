import { describe, expect, it } from 'vitest'
import {
  ComponentMark,
  componentMarkOf,
  componentMarkSelector,
  FocusMark,
  focusMarkOf,
  focusMarkSelector,
} from '../../src/ui/dom-marks.ts'

const focusMarks = Object.values(FocusMark)
const componentMarks = Object.values(ComponentMark)

function elementWith(attributes: Record<string, string>): HTMLElement {
  const element = document.createElement('span')
  for (const [name, value] of Object.entries(attributes)) {
    element.setAttribute(name, value)
  }

  return element
}

describe('the DOM marks the app code finds elements by (owner decision of 2026-11-29)', () => {
  it('gives each focus mark its own value, which its selector finds and no other selector does', () => {
    for (const mark of focusMarks) {
      const element = elementWith(focusMarkOf(mark))

      expect(focusMarks.filter((other) => element.matches(focusMarkSelector(other)))).toEqual([mark])
    }
  })

  it('gives each component mark its own value, which its selector finds and no other selector does', () => {
    for (const mark of componentMarks) {
      const element = elementWith(componentMarkOf(mark))

      expect(componentMarks.filter((other) => element.matches(componentMarkSelector(other)))).toEqual([mark])
    }
  })

  it('names the attributes data-focus and data-component-name', () => {
    expect(Object.keys(focusMarkOf(FocusMark.Heading))).toEqual(['data-focus'])
    expect(Object.keys(componentMarkOf(ComponentMark.Screen))).toEqual(['data-component-name'])
  })
})
