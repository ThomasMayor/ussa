export interface CameraNavigator {
  mediaDevices?: { getUserMedia?: unknown } | undefined
}

export function canUseCamera({ mediaDevices }: CameraNavigator): boolean {
  return typeof mediaDevices?.getUserMedia === 'function'
}
