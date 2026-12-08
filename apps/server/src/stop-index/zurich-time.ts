const zurichFormat = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Europe/Zurich',
  year: 'numeric',
  month: 'numeric',
  day: 'numeric',
  hour: 'numeric',
  minute: 'numeric',
  second: 'numeric',
  hourCycle: 'h23',
})

interface WallClock {
  year: number
  month: number
  day: number
  hour: number
  minute: number
  second: number
}

function zurichWallClock(epochMilliseconds: number): WallClock {
  const parts = zurichFormat.formatToParts(epochMilliseconds)
  const value = (type: Intl.DateTimeFormatPartTypes): number =>
    Number(parts.find((part) => part.type === type)?.value ?? Number.NaN)
  return {
    year: value('year'),
    month: value('month'),
    day: value('day'),
    hour: value('hour'),
    minute: value('minute'),
    second: value('second'),
  }
}

function zurichOffsetMilliseconds(epochMilliseconds: number): number {
  const clock = zurichWallClock(epochMilliseconds)
  const wallClockAsUtc = Date.UTC(clock.year, clock.month - 1, clock.day, clock.hour, clock.minute, clock.second)
  return wallClockAsUtc - Math.floor(epochMilliseconds / 1000) * 1000
}

function zurichEpoch(year: number, month: number, day: number, hour: number): number {
  const wallClockAsUtc = Date.UTC(year, month - 1, day, hour)
  const firstGuess = wallClockAsUtc - zurichOffsetMilliseconds(wallClockAsUtc)
  return wallClockAsUtc - zurichOffsetMilliseconds(firstGuess)
}

export function nextZurichHour(now: number, hour: number): number {
  const today = zurichWallClock(now)
  const todayAtHour = zurichEpoch(today.year, today.month, today.day, hour)
  if (todayAtHour > now) {
    return todayAtHour
  }

  const tomorrow = new Date(Date.UTC(today.year, today.month - 1, today.day + 1))
  return zurichEpoch(tomorrow.getUTCFullYear(), tomorrow.getUTCMonth() + 1, tomorrow.getUTCDate(), hour)
}
