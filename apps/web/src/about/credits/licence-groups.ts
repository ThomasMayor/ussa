import { conjunctionText } from '../../i18n/list.ts'
import { t } from '../../i18n/t.ts'

export interface CreditedPackage {
  name: string
  version?: string
  licences: readonly string[]
  holders: readonly string[]
  text: number
}

export interface LicenceGroup {
  licence: string
  text: number
  packages: CreditedPackage[]
}

export function licenceGroupsOf(packages: readonly CreditedPackage[]): LicenceGroup[] {
  const groups = new Map<number, LicenceGroup>()

  for (const credited of packages) {
    const group = groups.get(credited.text) ?? {
      licence: conjunctionText(credited.licences),
      text: credited.text,
      packages: [],
    }
    group.packages.push(credited)
    groups.set(credited.text, group)
  }

  return [...groups.values()].sort((first, second) => second.packages.length - first.packages.length)
}

export function licenceTextTitle({ licence, packages }: LicenceGroup): string {
  const name = packages[0]?.name ?? ''
  const others = packages.length - 1

  if (others === 0) {
    return t('credits.text.one', { licence, name })
  }

  return others === 1
    ? t('credits.text.two', { licence, name })
    : t('credits.text.more', { licence, name, n: String(others) })
}
