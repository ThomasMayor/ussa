export const installedControlPrefix = '/__installed/'

export enum InstalledControl {
  Reset = 'reset',
  Online = 'online',
  DataAnswer = 'data-answer',
  Counts = 'counts',
  FileAnswer = 'file-answer',
  PageOnceWorkerServed = 'page-once-worker-served',
}

export enum InstalledDataAnswer {
  Normal = 'normal',
  Error = 'error',
}

export enum InstalledFileAnswer {
  Normal = 'normal',
  Error = 'error',
  Held = 'held',
}
