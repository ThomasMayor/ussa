import { CameraRefusal } from '../scan-outcome.ts'

export function openRearCamera(): Promise<MediaStream> {
  return navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } } })
}

export function cameraRefusalOf(error: unknown): CameraRefusal {
  const name = error instanceof DOMException ? error.name : ''

  switch (name) {
    case 'NotAllowedError':
      return CameraRefusal.Denied
    case 'NotFoundError':
      return CameraRefusal.Absent
    default:
      return CameraRefusal.Unavailable
  }
}
