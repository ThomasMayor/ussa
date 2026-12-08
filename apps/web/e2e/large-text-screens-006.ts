import { never } from '@nearby-departures/core'
import type { Page } from '@playwright/test'
import { t } from '../src/i18n/t.ts'
import {
  acceptTheToken,
  activateWith,
  answerAccessChecks,
  newAccessToken,
  openedLinkBand,
  openReplace,
  openTheActivatedAppWithALink,
  openTheRefusedBoard,
  openTheRefusedSearch,
  refuseTheToken,
  replaceNote,
  replaceWith,
} from './activation.ts'
import { expect, NearbyFixture, networkFailureAnswer, openActivated, serveNearbyBoard } from './api-fixtures.ts'
import { CameraAnswer, openTheScan, scanControl, scanView, standInForTheCamera, startScanning } from './camera.ts'
import { feedPositions, loseThePosition } from './fed-positions.ts'
import { openAboutFromTheMenu, openTheBelAirBoard } from './help-about.ts'
import { boardScreenPart, errorTitle, makeFail, startErrorTitle, startFallback, storagePart } from './internal-error.ts'
import type { LargeTextEntry } from './large-text-screens.ts'
import { openTheBoardWithTheMap } from './map.ts'
import { aimAway, riderPosition } from './place.ts'

export enum LargeTextScreen006 {
  ActivationRefusedText = 'ActivationRefusedText',
  RefusedBoard = 'RefusedBoard',
  RefusedSearch = 'RefusedSearch',
  Replace = 'Replace',
  ReplaceChecking = 'ReplaceChecking',
  ReplaceRefused = 'ReplaceRefused',
  Replaced = 'Replaced',
  BoardWithAnUncheckedLink = 'BoardWithAnUncheckedLink',
  ScanOpening = 'ScanOpening',
  ScanWrongCode = 'ScanWrongCode',
  CameraDenied = 'CameraDenied',
  CameraAbsent = 'CameraAbsent',
  CameraUnavailable = 'CameraUnavailable',
  MapFollowing = 'MapFollowing',
  MapFreeWithTheLastKnownPosition = 'MapFreeWithTheLastKnownPosition',
  AboutIdentity = 'AboutIdentity',
  InternalError = 'InternalError',
  InternalErrorAgain = 'InternalErrorAgain',
  StartFailed = 'StartFailed',
  StartFallback = 'StartFallback',
}

const screens006: readonly LargeTextScreen006[] = [
  LargeTextScreen006.ActivationRefusedText,
  LargeTextScreen006.RefusedBoard,
  LargeTextScreen006.RefusedSearch,
  LargeTextScreen006.Replace,
  LargeTextScreen006.ReplaceChecking,
  LargeTextScreen006.ReplaceRefused,
  LargeTextScreen006.Replaced,
  LargeTextScreen006.BoardWithAnUncheckedLink,
  LargeTextScreen006.ScanOpening,
  LargeTextScreen006.ScanWrongCode,
  LargeTextScreen006.CameraDenied,
  LargeTextScreen006.CameraAbsent,
  LargeTextScreen006.CameraUnavailable,
  LargeTextScreen006.MapFollowing,
  LargeTextScreen006.MapFreeWithTheLastKnownPosition,
  LargeTextScreen006.AboutIdentity,
  LargeTextScreen006.InternalError,
  LargeTextScreen006.InternalErrorAgain,
  LargeTextScreen006.StartFailed,
  LargeTextScreen006.StartFallback,
]

function screenName006(screen: LargeTextScreen006): string {
  switch (screen) {
    case LargeTextScreen006.ActivationRefusedText:
      return 'the activation screen with a refused text and its help open'
    case LargeTextScreen006.RefusedBoard:
      return 'the board refused by the server, with the field'
    case LargeTextScreen006.RefusedSearch:
      return 'the search refused by the server, with the field'
    case LargeTextScreen006.Replace:
      return '« Remplacer mon activation »'
    case LargeTextScreen006.ReplaceChecking:
      return '« Remplacer mon activation » while it checks'
    case LargeTextScreen006.ReplaceRefused:
      return '« Remplacer mon activation » after a refusal'
    case LargeTextScreen006.Replaced:
      return '« Remplacer mon activation » once it is done'
    case LargeTextScreen006.BoardWithAnUncheckedLink:
      return 'the board with the message of a link that could not be checked'
    case LargeTextScreen006.ScanOpening:
      return 'the scan while its camera opens'
    case LargeTextScreen006.ScanWrongCode:
      return 'the scan with a code that is not the activation link'
    case LargeTextScreen006.CameraDenied:
      return 'the activation screen after a refused camera'
    case LargeTextScreen006.CameraAbsent:
      return 'the activation screen without a camera'
    case LargeTextScreen006.CameraUnavailable:
      return 'the activation screen with an unavailable camera'
    case LargeTextScreen006.MapFollowing:
      return 'the map that follows the rider'
    case LargeTextScreen006.MapFreeWithTheLastKnownPosition:
      return 'the map moved by hand, with the last known position'
    case LargeTextScreen006.AboutIdentity:
      return 'À propos with the icon, the name and the signature'
    case LargeTextScreen006.InternalError:
      return 'the display of a screen that cannot be drawn'
    case LargeTextScreen006.InternalErrorAgain:
      return 'the display of a screen that still cannot be drawn'
    case LargeTextScreen006.StartFailed:
      return 'the display of a start that failed'
    case LargeTextScreen006.StartFallback:
      return "the page's own message when no script runs"
    default:
      return never(screen)
  }
}

async function openTheRefusedCamera(page: Page, answer: CameraAnswer, title: string): Promise<void> {
  await standInForTheCamera(page, answer)
  await page.goto('/')
  await scanControl(page).tap()
  await expect(page.locator('.activation-note')).toContainText(title)
}

async function openTheFailingBoard(page: Page): Promise<void> {
  await makeFail(page, boardScreenPart)
  await serveNearbyBoard(page, NearbyFixture.BelAir)
  await openActivated(page)
  await expect(errorTitle(page)).toBeVisible()
}

export async function openScreen006(page: Page, screen: LargeTextScreen006): Promise<void> {
  switch (screen) {
    case LargeTextScreen006.ActivationRefusedText:
      await page.goto('/')
      await activateWith(page, 'bonjour')
      await expect(page.getByRole('alert')).toBeVisible()
      await page.getByRole('button', { name: t('activation.help.title') }).tap()
      await expect(page.getByRole('listitem')).toHaveCount(3)
      return
    case LargeTextScreen006.RefusedBoard:
      await openTheRefusedBoard(page)
      return
    case LargeTextScreen006.RefusedSearch:
      await openTheRefusedSearch(page)
      return
    case LargeTextScreen006.Replace:
      await openReplace(page)
      return
    case LargeTextScreen006.ReplaceChecking:
      await answerAccessChecks(page, () => new Promise(() => undefined))
      await openReplace(page)
      await replaceWith(page, newAccessToken)
      await expect(replaceNote(page)).toHaveText(t('replace.checking'))
      return
    case LargeTextScreen006.ReplaceRefused:
      await answerAccessChecks(page, refuseTheToken)
      await openReplace(page)
      await replaceWith(page, newAccessToken)
      await expect(replaceNote(page)).toContainText(t('replace.refusal.refused'))
      return
    case LargeTextScreen006.Replaced:
      await answerAccessChecks(page, acceptTheToken)
      await openReplace(page)
      await replaceWith(page, newAccessToken)
      await expect(replaceNote(page)).toHaveText(t('replace.done'))
      return
    case LargeTextScreen006.BoardWithAnUncheckedLink:
      await serveNearbyBoard(page, NearbyFixture.BelAir)
      await answerAccessChecks(page, networkFailureAnswer)
      await openTheActivatedAppWithALink(page, newAccessToken)
      await expect(openedLinkBand(page)).toContainText(t('openedLink.unchecked'))
      return
    case LargeTextScreen006.ScanOpening:
      await standInForTheCamera(page, CameraAnswer.Held)
      await page.goto('/')
      await openTheScan(page)
      await expect(scanView(page).locator('video')).toHaveCount(1)
      return
    case LargeTextScreen006.ScanWrongCode:
      await standInForTheCamera(page, CameraAnswer.Granted, 'bonjour')
      await page.goto('/')
      await startScanning(page)
      await expect(scanView(page).getByRole('status')).toHaveText(t('scan.notActivation'))
      return
    case LargeTextScreen006.CameraDenied:
      await openTheRefusedCamera(page, CameraAnswer.Denied, t('activation.camera.denied.title'))
      return
    case LargeTextScreen006.CameraAbsent:
      await openTheRefusedCamera(page, CameraAnswer.Absent, t('activation.camera.absent.title'))
      return
    case LargeTextScreen006.CameraUnavailable:
      await openTheRefusedCamera(page, CameraAnswer.Unavailable, t('activation.camera.unavailable.title'))
      return
    case LargeTextScreen006.MapFollowing:
      await feedPositions(page, riderPosition)
      await openTheBoardWithTheMap(page, { shown: true })
      await expect(page.locator('.map-return-lamp')).toBeVisible()
      return
    case LargeTextScreen006.MapFreeWithTheLastKnownPosition:
      await feedPositions(page, riderPosition)
      await openTheBoardWithTheMap(page, { shown: true })
      await aimAway(page)
      await loseThePosition(page)
      await expect(page.getByText(t('map.lastKnown'))).toBeVisible()
      await expect(page.locator('.map-return-lamp')).toHaveCount(0)
      return
    case LargeTextScreen006.AboutIdentity:
      await openTheBelAirBoard(page)
      await openAboutFromTheMenu(page)
      await expect(page.locator('.about-lockup')).toBeVisible()
      return
    case LargeTextScreen006.InternalError:
      await openTheFailingBoard(page)
      return
    case LargeTextScreen006.InternalErrorAgain:
      await openTheFailingBoard(page)
      await page.getByRole('button', { name: t('state.action.retry') }).tap()
      await expect(page.locator('.state-text')).toHaveText(t('state.internalError.again.text'))
      return
    case LargeTextScreen006.StartFailed:
      await makeFail(page, storagePart)
      await page.goto('/')
      await expect(startErrorTitle(page)).toBeVisible()
      return
    case LargeTextScreen006.StartFallback:
      await page.route('**/src/main.tsx', (route) => route.abort('failed'))
      await page.goto('/')
      await expect(startFallback(page)).toBeVisible({ timeout: 10_000 })
      return
    default:
      return never(screen)
  }
}

export const largeTextScreens006: readonly LargeTextEntry[] = screens006.map((screen) => ({
  name: screenName006(screen),
  open: (page: Page) => openScreen006(page, screen),
}))
