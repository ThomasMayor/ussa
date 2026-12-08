const swissDay = new Intl.DateTimeFormat('en', {
  timeZone: 'Europe/Zurich',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
})

export function dayKeyOf(time: number): string {
  const parts = swissDay.formatToParts(time)
  const partOf = (type: Intl.DateTimeFormatPartTypes) => parts.find((part) => part.type === type)?.value ?? ''

  return `${partOf('year')}-${partOf('month')}-${partOf('day')}`
}
