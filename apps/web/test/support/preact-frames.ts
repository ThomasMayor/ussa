import { options } from 'preact'

options.requestAnimationFrame = (flushAfterPaint) => {
  setTimeout(flushAfterPaint)
}
