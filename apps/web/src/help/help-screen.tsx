import { never } from '@nearby-departures/core'
import { useCallback, useId, useLayoutEffect, useRef, useState } from 'preact/hooks'
import { screenArrivalElement } from '../app/return-target.ts'
import type { ArrivalKind, ReturnTarget } from '../app/use-screen-history.ts'
import { t } from '../i18n/t.ts'
import { ChevronIcon } from '../ui/icons.tsx'
import { ScreenHeader } from '../ui/screen-header.tsx'
import { helpChapterContent } from './help-chapter-content.ts'
import { HelpChapter, helpChapters, type HelpItem, HelpItemKind } from './help-chapters.ts'
import { HelpSampleView } from './help-samples.tsx'
import { HelpTextView } from './help-text.tsx'
import { ComponentMark, componentMarkOf } from '../ui/dom-marks.ts'

function HelpItemView({ item }: { item: HelpItem }) {
  switch (item.kind) {
    case HelpItemKind.Text:
      return (
        <div className="help-item">
          {item.term === undefined ? null : (
            <h3 className="help-term">
              <HelpTextView text={item.term} />
            </h3>
          )}
          <p className="help-text">
            <HelpTextView text={item.text} />
          </p>
        </div>
      )
    case HelpItemKind.Sample:
      return <HelpSampleView sample={item.sample} />
    default:
      return never(item)
  }
}

function itemKeyOf(item: HelpItem): string {
  switch (item.kind) {
    case HelpItemKind.Text:
      return item.text.key
    case HelpItemKind.Sample:
      return item.sample
    default:
      return never(item)
  }
}

function scrollToTopOf(scroller: HTMLElement, section: HTMLElement): void {
  scroller.scrollTop += section.getBoundingClientRect().top - scroller.getBoundingClientRect().top
}

interface ChapterProps {
  chapter: HelpChapter
  open: boolean
  onToggle: () => void
  onOpened: (section: HTMLElement) => void
}

function Chapter({ chapter, open, onToggle, onOpened }: ChapterProps) {
  const bodyId = useId()
  const sectionRef = useRef<HTMLElement>(null)
  const content = helpChapterContent(chapter)

  useLayoutEffect(() => {
    if (open && sectionRef.current !== null) {
      onOpened(sectionRef.current)
    }
  }, [open, onOpened])

  return (
    <section className="help-chapter" data-chapter={chapter} ref={sectionRef}>
      <h2 className="help-chapter-title">
        <button
          type="button"
          className="help-chapter-toggle"
          aria-expanded={open}
          aria-controls={bodyId}
          onClick={onToggle}
        >
          <span className="help-chapter-name">
            <HelpTextView text={content.title} />
          </span>
          <ChevronIcon up={open} size={20} />
        </button>
      </h2>
      <div className="help-chapter-body" id={bodyId} hidden={!open}>
        {open ? (
          <>
            <p className="help-lead">
              <HelpTextView text={content.lead} />
            </p>
            {content.items.map((item) => (
              <HelpItemView key={itemKeyOf(item)} item={item} />
            ))}
          </>
        ) : null}
      </div>
    </section>
  )
}

export interface HelpScreenProps {
  onBack: () => void
  arrival: ArrivalKind
  returnTo: ReturnTarget | undefined
}

export function HelpScreen({ onBack, arrival, returnTo }: HelpScreenProps) {
  const main = useRef<HTMLElement>(null)
  const body = useRef<HTMLDivElement>(null)
  const arrivedWith = useRef({ arrival, returnTo })
  const [openChapter, setOpenChapter] = useState<HelpChapter | undefined>(undefined)

  useLayoutEffect(() => {
    if (main.current !== null) {
      screenArrivalElement(main.current, arrivedWith.current.arrival, arrivedWith.current.returnTo)?.focus()
    }
  }, [])

  const showChapterTop = useCallback((section: HTMLElement) => {
    if (body.current !== null) {
      scrollToTopOf(body.current, section)
    }
  }, [])

  return (
    <main className="help-screen" ref={main} {...componentMarkOf(ComponentMark.Screen)}>
      <ScreenHeader title={t('help.title')} onBack={onBack} />
      <div className="help-body" ref={body}>
        <p className="help-intro">{t('help.intro')}</p>
        {helpChapters.map((chapter) => (
          <Chapter
            key={chapter}
            chapter={chapter}
            open={chapter === openChapter}
            onOpened={showChapterTop}
            onToggle={() => {
              setOpenChapter((current) => (current === chapter ? undefined : chapter))
            }}
          />
        ))}
      </div>
    </main>
  )
}
