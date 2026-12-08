const maximumRedirects = 5
const redirectStatuses: ReadonlySet<number> = new Set([301, 302, 303, 307, 308])

export async function fetchKeepingHttps(
  fetchFunction: typeof fetch,
  url: string,
  label: string,
  init: RequestInit,
): Promise<Response> {
  let address = url
  for (let redirects = 0; redirects <= maximumRedirects; redirects += 1) {
    const response = await fetchFunction(address, { ...init, redirect: 'manual' })
    const location = response.headers.get('location')
    if (!redirectStatuses.has(response.status) || location === null) {
      return response
    }

    await response.body?.cancel()
    const target = new URL(location, address)
    if (target.protocol !== 'https:') {
      throw new Error(`${label} was redirected away from HTTPS`)
    }

    address = target.href
  }

  throw new Error(`${label} was redirected too many times`)
}
