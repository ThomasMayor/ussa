import { never } from '@nearby-departures/core'
import { useLayoutEffect, useRef, useState } from 'preact/hooks'
import { ScanOpening } from '../scan-opening.tsx'
import { ScanEnd, type ScanOutcome } from '../scan-outcome.ts'
import { openRearCamera } from './camera.ts'
import { createQrReader, type ReadCode } from './qr-reader.ts'
import { type ScanProgress, ScanState, startScan } from './scan-session.ts'

export interface ScanViewProps {
  onCodeRefused: () => void
  onEnd: (outcome: ScanOutcome) => void
  readCode?: ReadCode
}

const guidePath =
  'M2 24V10a8 8 0 0 1 8-8h14M76 2h14a8 8 0 0 1 8 8v14M98 76v14a8 8 0 0 1-8 8H76M24 98H10a8 8 0 0 1-8-8V76'

function ScanGuide() {
  return (
    <svg className="scan-guide" viewBox="0 0 100 100" aria-hidden="true">
      <path className="scan-guide-ground" d={guidePath} />
      <path className="scan-guide-line" d={guidePath} />
    </svg>
  )
}

export function ScanView({ onCodeRefused, onEnd, readCode }: ScanViewProps) {
  const videoRef = useRef<HTMLVideoElement>(null)
  const latestRef = useRef({ onCodeRefused, onEnd })
  const [readCodeOf] = useState<ReadCode>(() => readCode ?? createQrReader())
  const [scanning, setScanning] = useState(false)

  useLayoutEffect(() => {
    latestRef.current = { onCodeRefused, onEnd }
  }, [onCodeRefused, onEnd])

  useLayoutEffect(() => {
    const video = videoRef.current
    if (video === null) {
      return undefined
    }

    const onProgress = (progress: ScanProgress) => {
      switch (progress.state) {
        case ScanState.Opening:
          return
        case ScanState.Scanning:
          setScanning(true)
          if (progress.codeRefused) {
            latestRef.current.onCodeRefused()
          }

          return
        case ScanState.Refused:
          latestRef.current.onEnd({ end: ScanEnd.CameraRefused, refusal: progress.refusal })
          return
        case ScanState.Closed:
          latestRef.current.onEnd({ end: ScanEnd.Read, token: progress.token })
          return
        default:
          return never(progress)
      }
    }

    return startScan({
      openCamera: openRearCamera,
      show: (stream) => {
        video.srcObject = stream
      },
      readCode: () => readCodeOf(video),
      onProgress,
    })
  }, [readCodeOf])

  return (
    <>
      <video className="scan-video" ref={videoRef} playsInline muted autoPlay aria-hidden="true" />
      {scanning ? <ScanGuide /> : <ScanOpening />}
    </>
  )
}
