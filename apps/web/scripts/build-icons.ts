import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { chromium } from '@playwright/test'
import {
  iconDesignPath,
  iconDocumentOf,
  publicIconsPath,
  referenceDrawingPath,
  referenceSymbol,
} from './icon-drawing.ts'
import { IconSymbol, iconFiles } from './icon-set.ts'
import { differencesBetween, symbolOf } from './symbol-drawing.ts'

const iconDesign = readFileSync(iconDesignPath, 'utf8')
const differences = differencesBetween(
  symbolOf(iconDesign, IconSymbol.Icon, iconDesignPath),
  symbolOf(readFileSync(referenceDrawingPath, 'utf8'), referenceSymbol, referenceDrawingPath),
)
if (differences.length > 0) {
  throw new Error(`The icon of ${iconDesignPath} is no longer the symbol D5c:\n${differences.join('\n')}`)
}

mkdirSync(publicIconsPath, { recursive: true })
const browser = await chromium.launch()
try {
  const page = await browser.newPage({ deviceScaleFactor: 1 })
  for (const file of iconFiles) {
    const drawing = symbolOf(iconDesign, file.symbol, iconDesignPath)
    await page.setViewportSize({ width: file.size, height: file.size })
    await page.setContent(
      `<!doctype html><html><body style="margin:0;background:transparent">${iconDocumentOf(file, drawing)}</body></html>`,
    )
    const image = await page.locator('svg').screenshot({ omitBackground: true })
    writeFileSync(join(publicIconsPath, file.name), image)
    console.log(`${file.name}: ${String(file.size)} px from "${file.symbol}"`)
  }
} finally {
  await browser.close()
}
