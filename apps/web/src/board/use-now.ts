import { useEffect, useState } from 'preact/hooks'

const clockTickMilliseconds = 15_000

export function useNow(
  nextWakeOf: (now: number) => number | undefined = () => undefined,
  tickMilliseconds = clockTickMilliseconds,
): number {
  const [now, setNow] = useState(Date.now)
  const wakeAt = nextWakeOf(now)

  useEffect(() => {
    function tick(): void {
      setNow(Date.now())
    }

    const timer = setInterval(tick, tickMilliseconds)
    window.addEventListener('visibilitychange', tick)
    return () => {
      clearInterval(timer)
      window.removeEventListener('visibilitychange', tick)
    }
  }, [tickMilliseconds])

  useEffect(() => {
    if (wakeAt === undefined) {
      return
    }

    const timer = setTimeout(
      () => {
        setNow(Date.now())
      },
      Math.max(0, wakeAt - Date.now()),
    )
    return () => {
      clearTimeout(timer)
    }
  }, [wakeAt])

  return now
}
