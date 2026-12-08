import { cleanup, fireEvent, screen, waitFor } from '@testing-library/preact'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { version } from '../../package.json'
import { AboutScreen } from '../../src/about/about-screen.tsx'
import { appVersion } from '../../src/about/app-version.ts'
import type { CreditsModule } from '../../src/about/credits-disclosure.tsx'
import { ArrivalKind, ReturnTargetKind } from '../../src/app/use-screen-history.ts'
import { t } from '../../src/i18n/t.ts'
import iconDesign from '../../../../docs/design/brand/icons.svg?raw'
import { differencesBetween, symbolOf } from '../../scripts/symbol-drawing.ts'
import { renderAnnounced } from '../support/announced.tsx'

const app = t('app.name')

afterEach(() => {
  cleanup()
})

function renderAbout(arrival = ArrivalKind.Opened) {
  const onBack = vi.fn<() => void>()
  renderAnnounced(<AboutScreen onBack={onBack} arrival={arrival} returnTo={undefined} />)

  return onBack
}

function shownTexts(): string[] {
  return [...document.querySelectorAll('.about-text, .about-credit-term, .about-credit-value')].map(
    (element) => element.textContent,
  )
}

describe('À propos (002 T116, FR-020, FR-020a, AS-5.4; 003 T078, FR-023)', () => {
  it('opens on its heading and shows the name and the version of apps/web/package.json', () => {
    renderAbout()

    expect(document.activeElement).toBe(screen.getByRole('heading', { level: 1, name: t('about.title') }))
    expect(document.querySelector('.about-name')?.textContent).toBe(app)
    expect(appVersion).toBe(version)
    expect(version).toMatch(/^0\.\d+\.\d+$/)
    expect(document.querySelector('.about-version')?.textContent).toBe(`Version ${version}`)
  })

  it('opens on the lockup: the icon as delivered, for the eye only, the name and the signature (006 T085, FR-043, FR-045)', () => {
    renderAbout()
    const lockup = document.querySelector('.about-lockup')
    const icon = lockup?.querySelector('svg')
    const drawing = { viewBox: '0 0 108 108', body: icon?.innerHTML ?? '' }

    expect(lockup).toBe(document.querySelector('.about-body')?.firstElementChild)
    expect(differencesBetween(drawing, symbolOf(iconDesign, 'icon', 'icons.svg'))).toEqual([])
    expect(icon?.getAttribute('viewBox')).toBe('8 8 92 92')
    expect(icon?.getAttribute('aria-hidden')).toBe('true')
    expect(lockup?.textContent).toBe(`${app}Avancer, maintenant.`)
  })

  it('says in one sentence where the name comes from (D59)', () => {
    renderAbout()

    expect(document.querySelector('.about-name-block')?.textContent).toBe(
      `${app} signifie «\u00A0maintenant\u00A0» en romanche.`,
    )
  })

  it('returns from a screen opened by its menu with the focus on the menu control', () => {
    renderAnnounced(
      <AboutScreen
        onBack={() => undefined}
        arrival={ArrivalKind.Returned}
        returnTo={{ kind: ReturnTargetKind.Menu }}
      />,
    )

    expect(document.activeElement).toBe(screen.getByRole('button', { name: t('menu.open') }))
  })

  it('says every sentence of the approved FR-020a text, its privacy sentence naming the saved places (owner, 2026-12-02), and names the app from its single definition', () => {
    renderAbout()

    expect(shownTexts()).toEqual(
      expect.arrayContaining([
        `${app} affiche, sans un geste, les prochains départs en temps réel autour de vous, partout en Suisse, et avec un soin particulier à Genève et dans le Grand Genève.`,
        'Un projet personnel de Thomas Mayor.',
        'Données : opentransportdata.swiss (horaires et temps réel des transports publics suisses). Couleurs des lignes TPG : tpg.ch (Transports publics genevois).',
        `${app} est un projet indépendant, sans lien avec les tpg ni les CFF.`,
        "Vie privée : votre position sert seulement à trouver les arrêts proches, le temps de la demande. Elle n'est ni enregistrée ni partagée. Vos favoris, lieux enregistrés et réglages restent sur ce téléphone. Aucun compte, aucun traceur, aucune publicité.",
      ]),
    )
    expect(shownTexts().some((text) => text.startsWith(t('attribution')))).toBe(true)
  })

  it('keeps in view, without opening anything, the holder, the licence of the code, what it does not cover, and the sources of the data (006 FR-053, FR-056a)', () => {
    renderAbout()

    expect(screen.getByRole('heading', { level: 2, name: 'Mentions légales' })).toBeDefined()
    expect(
      [...document.querySelectorAll('.about-credit')].map((credit) => [
        credit.querySelector('dt')?.textContent,
        credit.querySelector('dd')?.textContent,
      ]),
    ).toEqual([
      ['Application', '©\u00A02026 Thomas Mayor'],
      [
        'Licence du code',
        `Le code de cette app est sous licence GNU Affero General Public License, version 3 (AGPL-3.0-only), sans aucune garantie. Vous pouvez le redistribuer selon cette licence. Son texte est dans «\u00A0Licences et crédits\u00A0».`,
      ],
      [
        'Nom et identité',
        `Le nom «\u00A0${app}\u00A0», son logo et son identité graphique ne font pas partie de cette licence.`,
      ],
      ['Horaires, temps réel et arrêts', 'Source\u00A0: opentransportdata.swiss'],
      [
        'Fond de carte',
        "©\u00A0les contributeurs d'OpenStreetMap, sous licence ODbL (openstreetmap.org/copyright)\u00A0; tuiles de la Fondation OpenStreetMap",
      ],
    ])
  })

  it("leaves the app for the author's links only on a tap, in a new tab without an opener", () => {
    renderAbout()
    const links = screen.getAllByRole('link')

    expect(links.map((link) => link.getAttribute('href'))).toEqual([
      'https://github.com/ThomasMayor',
      'https://www.linkedin.com/in/thomasmayor/',
    ])
    for (const link of links) {
      expect(link.getAttribute('target')).toBe('_blank')
      expect(link.getAttribute('rel')).toBe('noopener noreferrer')
      expect(link.getAttribute('aria-label')).toContain(t('about.link.outside'))
    }

    expect(links.map((link) => link.querySelector('.external-link-sub')?.textContent)).toEqual([
      `github.com/ThomasMayor · ${t('about.link.outside')}`,
      `linkedin.com/in/thomasmayor · ${t('about.link.outside')}`,
    ])
    expect(screen.getByRole('link', { name: /^GitHub/ })).toBeDefined()
    expect(screen.getByRole('link', { name: /^LinkedIn/ })).toBeDefined()
  })

  describe('« Licences et crédits » (006 FR-056a, research R8)', () => {
    function creditsToggle() {
      return screen.getByRole('button', { name: 'Licences et crédits' })
    }

    function renderWithCredits(loadCredits: () => Promise<CreditsModule | undefined>) {
      renderAnnounced(
        <AboutScreen
          onBack={() => undefined}
          arrival={ArrivalKind.Opened}
          returnTo={undefined}
          loadCredits={loadCredits}
        />,
      )
    }

    const wholeList = 'the whole list'
    const loaded: CreditsModule = { CreditsSection: () => <p>{wholeList}</p> }

    it('loads its part only once the rider opens it, and once only', async () => {
      const loadCredits = vi.fn(() => Promise.resolve(loaded))
      renderWithCredits(loadCredits)
      expect(creditsToggle().getAttribute('aria-expanded')).toBe('false')
      expect(loadCredits).not.toHaveBeenCalled()

      fireEvent.click(creditsToggle())
      expect(creditsToggle().getAttribute('aria-expanded')).toBe('true')
      expect(screen.getByText(t('about.credits.loading'))).toBeDefined()
      expect(await screen.findByText(wholeList)).toBeDefined()

      fireEvent.click(creditsToggle())
      expect(screen.queryByText(wholeList)).toBeNull()

      fireEvent.click(creditsToggle())
      expect(screen.getByText(wholeList)).toBeDefined()
      expect(loadCredits).toHaveBeenCalledOnce()
    })

    it('says so when the part cannot be loaded, and tries again at a tap, the focus staying in the screen', async () => {
      const loadCredits = vi
        .fn<() => Promise<CreditsModule>>()
        .mockRejectedValueOnce(new Error('no network'))
        .mockResolvedValue(loaded)
      renderWithCredits(loadCredits)
      fireEvent.click(creditsToggle())
      const failed = "Cette partie n'a pas pu être chargée."
      expect(await screen.findByText(failed, { selector: '.about-text' })).toBeDefined()
      await waitFor(() => {
        expect(screen.getByRole('status').textContent).toContain(failed)
      })

      fireEvent.click(screen.getByRole('button', { name: 'Réessayer' }))
      expect(document.activeElement).toBe(creditsToggle())
      expect(await screen.findByText(wholeList)).toBeDefined()
      expect(loadCredits).toHaveBeenCalledTimes(2)
    })

    it('keeps its waiting look when the page is about to reload for a part that is gone (004 FR-016)', async () => {
      const loadCredits = vi.fn(() => Promise.resolve(undefined))
      renderWithCredits(loadCredits)
      fireEvent.click(creditsToggle())
      await waitFor(() => {
        expect(loadCredits).toHaveBeenCalledOnce()
      })
      await Promise.resolve()

      expect(screen.getByText(t('about.credits.loading'))).toBeDefined()
      expect(screen.queryByText(t('about.credits.failed'))).toBeNull()
      expect(screen.queryByRole('button', { name: t('state.action.retry') })).toBeNull()
    })

    it('loads the real section by default', async () => {
      renderAbout()
      fireEvent.click(creditsToggle())

      expect(await screen.findByRole('heading', { level: 3, name: 'Sur votre téléphone' })).toBeDefined()
    })
  })

  it('goes back through its back control', () => {
    const onBack = renderAbout()
    fireEvent.click(screen.getByRole('button', { name: t('board.back') }))

    expect(onBack).toHaveBeenCalledOnce()
  })
})
