// PROTOTYPE — throwaway. Three Welcome starter layouts for issue "Welcome card
// for Atom Design System starter". Switch with ?variant=A|B|C. Do not ship.
// "Three variants of the Welcome actions, switchable via ?variant=, on the existing welcome screen."

import { useEffect, useState } from 'react'
import './welcome-actions-prototype.css'

export type WelcomePrototypeHandlers = {
  openExisting: () => void
  startFromLumos: () => void
  startWordpress: () => void
  createEmpty: () => void
}

type VariantId = 'A' | 'B' | 'C' | 'D' | 'E' | 'F'

const VARIANTS: { id: VariantId; name: string }[] = [
  { id: 'A', name: 'Peer grid' },
  { id: 'B', name: 'Two primaries' },
  { id: 'C', name: 'Starter rail' },
  { id: 'D', name: 'Stacki, Lumos face' },
  { id: 'E', name: 'Stacki, Design System face' },
  { id: 'F', name: 'Stacki, no face starter' },
]

function readVariant(): VariantId {
  const raw = new URLSearchParams(window.location.search).get('variant')
  if (raw === 'B' || raw === 'C' || raw === 'D' || raw === 'E' || raw === 'F') return raw
  return 'A'
}

function writeVariant(id: VariantId) {
  const url = new URL(window.location.href)
  url.searchParams.set('variant', id)
  window.history.replaceState(null, '', url)
}

type Card = {
  title: string
  promise: string
  onClick: () => void
}

export function WelcomeActionsPrototype({
  openExisting,
  startFromLumos,
  startWordpress,
  createEmpty,
}: WelcomePrototypeHandlers) {
  const [variant, setVariant] = useState<VariantId>(readVariant)
  const [last, setLast] = useState('none')

  const set = (id: VariantId) => {
    writeVariant(id)
    setVariant(id)
  }

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target
      if (target instanceof HTMLElement) {
        const tag = target.tagName
        if (tag === 'INPUT' || tag === 'TEXTAREA' || target.isContentEditable) return
      }
      const index = VARIANTS.findIndex((item) => item.id === variant)
      if (event.key === 'ArrowRight') {
        event.preventDefault()
        set(VARIANTS[(index + 1) % VARIANTS.length].id)
      } else if (event.key === 'ArrowLeft') {
        event.preventDefault()
        set(VARIANTS[(index - 1 + VARIANTS.length) % VARIANTS.length].id)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [variant])

  const atom = () => setLast('Atom Design System (stub — no project created)')
  const cards: Card[] = [
    { title: 'Atom Design System', promise: 'Tokens and type in the project from the first file.', onClick: atom },
    { title: 'Lumos', promise: 'Start from the Lumos framework scaffolder.', onClick: startFromLumos },
    { title: 'WordPress Headless', promise: 'Astro site wired to a public WordPress REST API.', onClick: startWordpress },
    { title: 'Empty Astro', promise: 'A blank Astro project. No design system.', onClick: createEmpty },
  ]

  const current = VARIANTS.find((item) => item.id === variant) ?? VARIANTS[0]

  return (
    <>
      {variant === 'A' && <VariantPeerGrid cards={cards} openExisting={openExisting} />}
      {variant === 'B' && (
        <VariantTwoPrimaries
          openExisting={openExisting}
          startFromLumos={startFromLumos}
          atom={atom}
          startWordpress={startWordpress}
          createEmpty={createEmpty}
        />
      )}
      {variant === 'C' && <VariantStarterRail cards={cards} openExisting={openExisting} />}
      {variant === 'D' && (
        <VariantStackiSplit
          tone="accent"
          face="Start from Lumos"
          onFace={startFromLumos}
          openExisting={openExisting}
          items={[
            { label: 'Start from Lumos', onClick: startFromLumos },
            { label: 'Atom Design System', onClick: atom },
            { label: 'WordPress Headless', onClick: startWordpress },
            { label: 'Empty Astro', onClick: createEmpty },
          ]}
        />
      )}
      {variant === 'E' && (
        <VariantStackiSplit
          tone="accent"
          face="Atom Design System"
          onFace={atom}
          openExisting={openExisting}
          items={[
            { label: 'Atom Design System', onClick: atom },
            { label: 'Start from Lumos', onClick: startFromLumos },
            { label: 'WordPress Headless', onClick: startWordpress },
            { label: 'Empty Astro', onClick: createEmpty },
          ]}
        />
      )}
      {variant === 'F' && (
        <VariantStackiSplit
          tone="plain"
          face="Start a project"
          onFace={() => setLast('Start menu only — pick a starter')}
          openExisting={openExisting}
          items={[
            { label: 'Atom Design System', onClick: atom },
            { label: 'Start from Lumos', onClick: startFromLumos },
            { label: 'WordPress Headless', onClick: startWordpress },
            { label: 'Empty Astro', onClick: createEmpty },
          ]}
        />
      )}
      <p className="welcome-proto-state">Last pick: {last}</p>
      <div className="welcome-proto-switcher" role="toolbar" aria-label="Prototype variants">
        <button type="button" onClick={() => set(VARIANTS[(VARIANTS.findIndex((item) => item.id === variant) - 1 + VARIANTS.length) % VARIANTS.length].id)}>←</button>
        <span>{current.id} ({current.name})</span>
        <button type="button" onClick={() => set(VARIANTS[(VARIANTS.findIndex((item) => item.id === variant) + 1) % VARIANTS.length].id)}>→</button>
      </div>
    </>
  )
}

function VariantPeerGrid({ cards, openExisting }: { cards: Card[]; openExisting: () => void }) {
  return (
    <div className="welcome-proto welcome-proto-grid">
      <button type="button" className="quiet" onClick={openExisting}>Open project…</button>
      <div className="welcome-proto-cards">
        {cards.map((card) => (
          <button key={card.title} type="button" className="welcome-proto-card" onClick={card.onClick}>
            <span className="welcome-proto-card-title">{card.title}</span>
            <span className="welcome-proto-card-promise">{card.promise}</span>
          </button>
        ))}
      </div>
    </div>
  )
}

function VariantTwoPrimaries({
  openExisting,
  startFromLumos,
  atom,
  startWordpress,
  createEmpty,
}: {
  openExisting: () => void
  startFromLumos: () => void
  atom: () => void
  startWordpress: () => void
  createEmpty: () => void
}) {
  return (
    <div className="welcome-proto welcome-proto-primaries">
      <div className="actions-row">
        <button type="button" onClick={openExisting}>Open Project…</button>
        <button type="button" className="primary" onClick={startFromLumos}>Start from Lumos…</button>
        <button type="button" className="primary" onClick={atom}>Atom Design System…</button>
      </div>
      <p className="welcome-proto-inline">Tokens and type in the project from the first file. Lumos stays the framework start.</p>
      <button type="button" className="quiet" onClick={startWordpress}>WordPress Headless…</button>
      <button type="button" className="quiet" onClick={createEmpty}>Empty Astro project…</button>
    </div>
  )
}

function VariantStackiSplit({
  tone,
  face,
  onFace,
  openExisting,
  items,
}: {
  tone: 'accent' | 'plain'
  face: string
  onFace: () => void
  openExisting: () => void
  items: { label: string; onClick: () => void }[]
}) {
  const [open, setOpen] = useState(false)
  return (
    <div className="welcome-proto welcome-proto-stacki">
      <button type="button" className="welcome-proto-split is-open-side" onClick={openExisting}>
        Open Project…
      </button>
      <div className="welcome-proto-split-wrap">
        <div className={`welcome-proto-split ${tone === 'accent' ? 'is-accent' : 'is-plain'}`}>
          <button type="button" className="welcome-proto-split-face" onClick={onFace}>{face}</button>
          <button
            type="button"
            className="welcome-proto-split-chevron"
            aria-expanded={open}
            aria-label="Other ways to start"
            onClick={() => setOpen((value) => !value)}
          >
            ▾
          </button>
        </div>
        {open && (
          <div className="welcome-proto-menu" role="menu">
            {items.map((item) => (
              <button
                key={item.label}
                type="button"
                role="menuitem"
                className={item.label === face ? 'is-current' : ''}
                onClick={() => { setOpen(false); item.onClick() }}
              >
                {item.label}
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}

function VariantStarterRail({ cards, openExisting }: { cards: Card[]; openExisting: () => void }) {
  return (
    <div className="welcome-proto welcome-proto-rail">
      <button type="button" className="primary welcome-proto-open" onClick={openExisting}>Open Project…</button>
      <div className="welcome-proto-rail-row">
        {cards.map((card) => (
          <button key={card.title} type="button" className="welcome-proto-tile" onClick={card.onClick}>
            <span className="welcome-proto-card-title">{card.title}</span>
            <span className="welcome-proto-card-promise">{card.promise}</span>
          </button>
        ))}
      </div>
    </div>
  )
}
