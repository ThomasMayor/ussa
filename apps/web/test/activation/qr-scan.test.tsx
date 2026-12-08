import { act, cleanup, fireEvent, render, screen } from '@testing-library/preact'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ActivationField } from '../../src/activation/activation-field.tsx'
import { decodingIntervalMilliseconds } from '../../src/activation/scan/scan-session.ts'
import { ScanView, type ScanViewProps } from '../../src/activation/scan/scan-view.tsx'
import { type ScanPart, ScanProvider } from '../../src/activation/scan-overlay.tsx'
import { Overlay, ReturnTargetKind, ScreenKind, useScreenHistory } from '../../src/app/use-screen-history.ts'
import { t } from '../../src/i18n/t.ts'
import { ComponentMark, componentMarkOf } from '../../src/ui/dom-marks.ts'
import { newToken } from '../support/access.ts'
import { type FakeCamera, fakeCamera, type FakeStream, setMediaDevices, setPageVisibility } from '../support/camera.ts'

const link = `${window.location.origin}/#token=${newToken}`
const launch = {
  activated: false,
  screen: { kind: ScreenKind.Board } as const,
  startReturnTo: { kind: ReturnTargetKind.NearbyChoice } as const,
}

let camera: FakeCamera
let reader: ReturnType<typeof vi.fn<(video: HTMLVideoElement) => string | undefined>>
let onToken: ReturnType<typeof vi.fn<(token: string) => void>>

function ScanViewWithTheReader(props: ScanViewProps) {
  return <ScanView {...props} readCode={reader} />
}

function Scene({ loadScan, formKey }: { loadScan: () => Promise<ScanPart | undefined>; formKey?: string }) {
  const history = useScreenHistory(launch)

  return (
    <ScanProvider history={history} loadScan={loadScan}>
      <main {...componentMarkOf(ComponentMark.Screen)}>
        <ActivationField
          key={formKey}
          label={t('activation.field.label')}
          action={t('activation.confirm')}
          onToken={onToken}
        />
      </main>
    </ScanProvider>
  )
}

function renderScene(
  loadScan: () => Promise<ScanPart | undefined> = () => Promise.resolve({ ScanView: ScanViewWithTheReader }),
) {
  return render(<Scene loadScan={loadScan} />)
}

function scanButton(): HTMLElement | null {
  return screen.queryByRole('button', { name: t('activation.scan') })
}

function scanView(): HTMLElement | null {
  return screen.queryByRole('dialog', { name: t('scan.title') })
}

function video(): HTMLVideoElement {
  const element = scanView()?.querySelector('video')
  if (element === null || element === undefined) {
    throw new Error('No video is shown')
  }

  return element
}

function note(): HTMLElement | null {
  return document.querySelector<HTMLElement>('.activation-note')
}

const realSetTimeout = globalThis.setTimeout
const historyStepMilliseconds = 10

async function settle(): Promise<void> {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(20)
    await new Promise((resolve) => realSetTimeout(resolve, historyStepMilliseconds))
  })
}

async function openTheScan(): Promise<void> {
  fireEvent.click(screen.getByRole('button', { name: t('activation.scan') }))
  await settle()
  expect(scanView()).not.toBeNull()
}

async function startScanning(): Promise<FakeStream> {
  await openTheScan()
  const stream = camera.grant()
  await settle()

  return stream
}

async function decodeOnce(): Promise<void> {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(decodingIntervalMilliseconds)
  })
  await settle()
}

function expectReleased(stream: FakeStream): void {
  expect(stream.tracks.map(({ readyState }) => readyState)).toEqual(['ended', 'ended'])
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] })
  window.history.replaceState(null, '', '/')
  camera = fakeCamera()
  reader = vi.fn<(video: HTMLVideoElement) => string | undefined>(() => undefined)
  onToken = vi.fn<(token: string) => void>()
  setMediaDevices(camera)
})

afterEach(() => {
  cleanup()
  setPageVisibility('visible')
  setMediaDevices(undefined)
  vi.useRealTimers()
})

describe('the way to scan (006 FR-007, FR-008)', () => {
  it('shows only where the browser can use a camera in a page, the field alone otherwise', () => {
    setMediaDevices(undefined)
    renderScene()

    expect(scanButton()).toBeNull()
    expect(screen.queryByText(t('activation.scan.privacy'))).toBeNull()
    expect(screen.getByLabelText(t('activation.field.label'))).toBeDefined()
  })

  it('loads nothing and asks for no camera before the tap, then asks once for the one at the back', async () => {
    const loadScan = vi.fn<() => Promise<ScanPart>>(() => Promise.resolve({ ScanView: ScanViewWithTheReader }))
    renderScene(loadScan)
    await settle()
    expect(loadScan).not.toHaveBeenCalled()
    expect(camera.getUserMedia).not.toHaveBeenCalled()

    await openTheScan()

    expect(loadScan).toHaveBeenCalledTimes(1)
    expect(camera.getUserMedia).toHaveBeenCalledExactlyOnceWith({ video: { facingMode: { ideal: 'environment' } } })
  })

  it('opens over the screen, which is out of reach meanwhile, with the focus on its title', async () => {
    renderScene()

    await openTheScan()

    expect(document.activeElement).toBe(screen.getByRole('heading', { name: t('scan.title') }))
    expect(document.querySelector('main')?.hasAttribute('inert')).toBe(true)
    expect(scanView()?.textContent).toContain(t('scan.opening'))
  })

  it('says it opens while its part loads, and can be cancelled then, without any camera', async () => {
    let deliver: (part: ScanPart) => void = () => undefined
    renderScene(
      () =>
        new Promise((resolve) => {
          deliver = resolve
        }),
    )
    await openTheScan()
    expect(scanView()?.textContent).toContain(t('scan.opening'))

    fireEvent.click(screen.getByRole('button', { name: t('scan.cancel') }))
    await settle()
    deliver({ ScanView: ScanViewWithTheReader })
    await settle()

    expect(scanView()).toBeNull()
    expect(camera.getUserMedia).not.toHaveBeenCalled()
  })

  it('never opens by going forward in the history: only a tap does', async () => {
    renderScene()
    await openTheScan()
    camera.grant()
    await settle()
    fireEvent.click(screen.getByRole('button', { name: t('scan.cancel') }))
    await settle()

    window.history.forward()
    await settle()
    await settle()

    expect(scanView()).toBeNull()
    expect(camera.getUserMedia).toHaveBeenCalledTimes(1)
    expect(window.history.state).not.toHaveProperty('overlay', Overlay.Scan)
  })
})

describe('reading the code (006 FR-009, FR-010, data-model.md Scan)', () => {
  it('shows the image once the camera is given, then tries every 250 ms', async () => {
    renderScene()
    const stream = await startScanning()
    expect(video().srcObject).toBe(stream)
    expect(scanView()?.textContent).not.toContain(t('scan.opening'))
    expect(scanView()?.textContent).toContain(t('scan.line'))
    expect(screen.getByRole('status').textContent).toBe('')
    expect(decodingIntervalMilliseconds).toBe(250)

    await decodeOnce()
    await decodeOnce()

    expect(reader).toHaveBeenCalledWith(video())
  })

  it.each([
    ['the link', link],
    ['the token alone', newToken],
  ])('closes the camera on %s, then goes on with the token where it came from', async (_what, text) => {
    renderScene()
    const stream = await startScanning()
    const shown = video()
    reader.mockReturnValue(text)

    await act(async () => {
      await vi.advanceTimersByTimeAsync(decodingIntervalMilliseconds)
    })
    expectReleased(stream)
    expect(shown.srcObject).toBeNull()
    await settle()

    expect(onToken).toHaveBeenCalledExactlyOnceWith(newToken)
    expect(scanView()).toBeNull()
    expect(note()).toBeNull()
    expect(document.querySelector('main')?.hasAttribute('inert')).toBe(false)
    expect(document.activeElement).toBe(scanButton())

    await decodeOnce()
    expect(reader).toHaveBeenCalledTimes(1)
  })

  it('gives the token only once the view has left the history', async () => {
    renderScene()
    await startScanning()
    const states: unknown[] = []
    onToken.mockImplementation(() => {
      states.push(window.history.state)
    })
    reader.mockReturnValue(link)

    await decodeOnce()

    expect(states).toEqual([{ screen: { kind: ScreenKind.Board }, depth: 0 }])
  })

  it('empties the field when the scan gives the token', async () => {
    renderScene()
    fireEvent.input(screen.getByLabelText(t('activation.field.label')), { target: { value: 'bonjour' } })
    fireEvent.click(screen.getByRole('button', { name: t('activation.confirm') }))
    expect(screen.getByRole('alert')).toBeDefined()
    await startScanning()
    reader.mockReturnValue(link)

    await decodeOnce()

    expect(screen.getByLabelText<HTMLInputElement>(t('activation.field.label')).value).toBe('')
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it.each([
    ['a link to another address', `https://example.ch/#token=${newToken}`],
    ['two links', `${link} ${link}`],
    ['another text', 'WIFI:S:maison;;'],
    ['a code without text', ''],
  ])('says that %s is not the activation link, quotes nothing of it, and goes on', async (_what, text) => {
    renderScene()
    const stream = await startScanning()
    reader.mockReturnValue(text)

    await decodeOnce()

    const said = screen.getByRole('status')
    expect(said.textContent).toBe(t('scan.notActivation'))
    expect(stream.tracks.map(({ readyState }) => readyState)).toEqual(['live', 'live'])
    expect(onToken).not.toHaveBeenCalled()

    reader.mockReturnValue(link)
    await decodeOnce()
    expect(onToken).toHaveBeenCalledExactlyOnceWith(newToken)
  })
})

describe('the camera is released on every path (006 FR-009, SC-002)', () => {
  const ends: readonly { what: string; end: () => void }[] = [
    {
      what: '« Annuler »',
      end: () => {
        fireEvent.click(screen.getByRole('button', { name: t('scan.cancel') }))
      },
    },
    {
      what: 'the back control',
      end: () => {
        fireEvent.click(screen.getByRole('button', { name: t('board.back') }))
      },
    },
    {
      what: 'the Escape key',
      end: () => {
        fireEvent.keyDown(document, { key: 'Escape' })
      },
    },
    {
      what: "the phone's own back",
      end: () => {
        window.history.back()
      },
    },
    {
      what: 'a page hidden',
      end: () => {
        setPageVisibility('hidden')
      },
    },
    {
      what: 'a page closed',
      end: () => {
        window.dispatchEvent(new Event('pagehide'))
      },
    },
  ]

  it.each(ends)('$what stops every track, clears the video and reads no more', async ({ end }) => {
    renderScene()
    const stream = await startScanning()
    const shown = video()

    end()
    await settle()

    expectReleased(stream)
    expect(shown.srcObject).toBeNull()
    expect(scanView()?.querySelector('video') ?? null).toBeNull()
    reader.mockClear()
    await decodeOnce()
    expect(reader).not.toHaveBeenCalled()
    expect(onToken).not.toHaveBeenCalled()
  })

  it('a screen that goes away stops every track too', async () => {
    const { unmount } = renderScene()
    const stream = await startScanning()

    unmount()

    expectReleased(stream)
  })

  it.each(ends)('a camera given after $what is stopped at once and never shown', async ({ end }) => {
    renderScene()
    await openTheScan()
    const opening = video()

    end()
    await settle()
    const stream = camera.grant()
    await settle()

    expectReleased(stream)
    expect(opening.srcObject ?? null).toBeNull()
    expect(document.querySelector('video')).toBeNull()
    await decodeOnce()
    expect(reader).not.toHaveBeenCalled()
  })

  it('a camera given after the screen went away is stopped at once', async () => {
    const { unmount } = renderScene()
    await openTheScan()

    unmount()
    const stream = camera.grant()
    await settle()

    expectReleased(stream)
  })

  it('a late camera of an ended scan leaves the next scan alone', async () => {
    renderScene()
    await openTheScan()
    fireEvent.click(screen.getByRole('button', { name: t('scan.cancel') }))
    await settle()
    await openTheScan()

    const late = camera.grant()
    await settle()
    expectReleased(late)
    expect(scanView()?.textContent).toContain(t('scan.opening'))

    const stream = camera.grant()
    await settle()
    expect(video().srcObject).toBe(stream)
  })

  it.each([
    [
      'hidden then shown',
      () => {
        setPageVisibility('hidden')
      },
      () => {
        setPageVisibility('visible')
      },
    ],
    [
      'left then restored',
      () => window.dispatchEvent(new Event('pagehide')),
      () => window.dispatchEvent(new Event('pageshow')),
    ],
  ])('a page %s is back on the screen with the field, the focus on the way to scan', async (_what, leave, comeBack) => {
    renderScene()
    await startScanning()
    leave()
    await settle()

    comeBack()
    await settle()

    expect(scanView()).toBeNull()
    expect(note()).toBeNull()
    expect(document.activeElement).toBe(scanButton())
    expect(camera.getUserMedia).toHaveBeenCalledTimes(1)
  })

  it('releases the camera at the cancel itself, without waiting for the history to go back', async () => {
    renderScene()
    const stream = await startScanning()
    const back = vi.spyOn(window.history, 'back').mockImplementation(() => undefined)

    fireEvent.click(screen.getByRole('button', { name: t('scan.cancel') }))
    await settle()

    expect(back).toHaveBeenCalledTimes(1)
    expect(scanView()).not.toBeNull()
    expectReleased(stream)
    back.mockRestore()
  })

  it('goes on when the page finishes to load after the tap: it was never left', async () => {
    renderScene()
    const stream = await startScanning()

    window.dispatchEvent(new Event('pageshow'))
    await settle()

    expect(video().srcObject).toBe(stream)
  })

  it('is cancelled without a word, the field as the rider left it', async () => {
    renderScene()
    fireEvent.input(screen.getByLabelText(t('activation.field.label')), { target: { value: 'bonjour' } })
    await startScanning()

    fireEvent.click(screen.getByRole('button', { name: t('scan.cancel') }))
    await settle()

    expect(note()).toBeNull()
    expect(screen.getByLabelText<HTMLInputElement>(t('activation.field.label')).value).toBe('bonjour')
    expect(document.activeElement).toBe(scanButton())
  })
})

describe('the first outcome of a scan is the one that counts (Review F M1)', () => {
  function holdTheHistory(): () => void {
    const goBack = window.history.back.bind(window.history)
    const held = vi.spyOn(window.history, 'back').mockImplementation(() => undefined)

    return () => {
      held.mockRestore()
      goBack()
    }
  }

  it('a cancel, though the part then fails to load before the history went back', async () => {
    let fail: (error: Error) => void = () => undefined
    renderScene(
      () =>
        new Promise((_resolve, reject) => {
          fail = reject
        }),
    )
    await openTheScan()
    const letTheHistoryGo = holdTheHistory()
    fireEvent.click(screen.getByRole('button', { name: t('scan.cancel') }))
    fail(new Error('Failed to fetch'))
    await settle()

    letTheHistoryGo()
    await settle()

    expect(scanView()).toBeNull()
    expect(note()).toBeNull()
  })

  it('an accepted code, though the page is left and shown again before the history went back', async () => {
    renderScene()
    await startScanning()
    const letTheHistoryGo = holdTheHistory()
    reader.mockReturnValue(link)
    await decodeOnce()
    setPageVisibility('hidden')
    setPageVisibility('visible')
    await settle()

    letTheHistoryGo()
    await settle()

    expect(onToken).toHaveBeenCalledExactlyOnceWith(newToken)
  })
})

describe('a scan that ended leaves the next one alone (006 FR-009)', () => {
  it('when its camera is refused late', async () => {
    renderScene()
    await openTheScan()
    fireEvent.click(screen.getByRole('button', { name: t('scan.cancel') }))
    await settle()
    await openTheScan()

    camera.refuse('NotAllowedError')
    await settle()

    expect(scanView()).not.toBeNull()
    expect(note()).toBeNull()
  })

  it('when its part fails to load late', async () => {
    const failures: ((error: Error) => void)[] = []
    renderScene(
      () =>
        new Promise((_resolve, reject) => {
          failures.push(reject)
        }),
    )
    await openTheScan()
    fireEvent.click(screen.getByRole('button', { name: t('scan.cancel') }))
    await settle()
    await openTheScan()

    failures[0]?.(new Error('Failed to fetch'))
    await settle()

    expect(scanView()).not.toBeNull()
    expect(note()).toBeNull()
  })

  it('and its outcome is never given again by the next one', async () => {
    renderScene()
    await openTheScan()
    camera.refuse('NotAllowedError')
    await settle()
    expect(note()).not.toBeNull()
    await startScanning()

    window.history.back()
    await settle()

    expect(scanView()).toBeNull()
    expect(note()).toBeNull()
  })

  it('takes away what the field said before, as soon as the rider scans', async () => {
    renderScene()
    fireEvent.click(screen.getByRole('button', { name: t('activation.confirm') }))
    expect(screen.getByRole('alert')).toBeDefined()

    await openTheScan()
    fireEvent.click(screen.getByRole('button', { name: t('scan.cancel') }))
    await settle()

    expect(screen.queryByRole('alert')).toBeNull()
  })
})

describe('a camera that cannot be used (006 FR-011, evaluation rule 26)', () => {
  it.each([
    ['NotAllowedError', 'activation.camera.denied.title', 'activation.camera.denied.text'],
    ['NotReadableError', 'activation.camera.unavailable.title', 'activation.camera.unavailable.text'],
    ['AbortError', 'activation.camera.unavailable.title', 'activation.camera.unavailable.text'],
    ['SecurityError', 'activation.camera.unavailable.title', 'activation.camera.unavailable.text'],
  ] as const)('says %s in plain words where the scan came from, and can be tried again', async (name, title, text) => {
    renderScene()
    await openTheScan()

    camera.refuse(name)
    await settle()

    expect(scanView()).toBeNull()
    expect(note()?.textContent).toBe(`${t(title)}${t(text, { scan: t('activation.scan') })}`)
    expect(note()?.classList.contains('status-banner-sand')).toBe(true)
    expect(document.activeElement).toBe(note())
    expect(screen.getByLabelText(t('activation.field.label'))).toBeDefined()

    await openTheScan()
    expect(note()).toBeNull()
    expect(camera.getUserMedia).toHaveBeenCalledTimes(2)
  })

  it('takes the way to scan away when the phone has no camera, and leaves the field', async () => {
    renderScene()
    await openTheScan()

    camera.refuse('NotFoundError')
    await settle()
    await settle()

    expect(note()?.textContent).toBe(`${t('activation.camera.absent.title')}${t('activation.camera.absent.text')}`)
    expect(document.activeElement).toBe(note())
    expect(scanButton()).toBeNull()
    expect(screen.queryByText(t('activation.scan.privacy'))).toBeNull()
    expect(screen.getByLabelText(t('activation.field.label'))).toBeDefined()
  })

  it('offers the field only on the next form too, without the message, once the phone has no camera', async () => {
    const { rerender } = renderScene()
    await openTheScan()
    camera.refuse('NotFoundError')
    await settle()

    rerender(<Scene loadScan={() => Promise.resolve(undefined)} formKey="next" />)
    await settle()

    expect(screen.getByLabelText(t('activation.field.label'))).toBeDefined()
    expect(scanButton()).toBeNull()
    expect(note()).toBeNull()
  })

  it('says that a camera which stops by itself is unavailable, every track stopped', async () => {
    renderScene()
    const stream = await startScanning()

    stream.tracks[0]?.breakDown()
    await settle()

    expectReleased(stream)
    expect(note()?.textContent).toContain(t('activation.camera.unavailable.title'))
  })

  it('releases the camera when the reading itself fails', async () => {
    renderScene()
    const stream = await startScanning()
    reader.mockImplementation(() => {
      throw new Error('No canvas')
    })

    await decodeOnce()

    expectReleased(stream)
    expect(note()?.textContent).toContain(t('activation.camera.unavailable.title'))
  })

  it('says that the part could not be loaded, and a tap tries again', async () => {
    const loadScan = vi
      .fn<() => Promise<ScanPart | undefined>>()
      .mockRejectedValueOnce(new Error('Failed to fetch'))
      .mockResolvedValue({ ScanView: ScanViewWithTheReader })
    renderScene(loadScan)
    fireEvent.click(screen.getByRole('button', { name: t('activation.scan') }))
    await settle()

    expect(scanView()).toBeNull()
    expect(note()?.textContent).toBe(`${t('activation.scan.notLoaded.title')}${t('activation.scan.notLoaded.text')}`)

    await openTheScan()
    expect(camera.getUserMedia).toHaveBeenCalledTimes(1)
  })

  it('keeps its waiting look when the page is about to reload for the part (004 FR-016)', async () => {
    renderScene(() => Promise.resolve(undefined))

    await openTheScan()

    expect(scanView()?.textContent).toContain(t('scan.opening'))
    expect(camera.getUserMedia).not.toHaveBeenCalled()
  })
})
