import React, { useState } from 'react'
import Select from './Select.tsx'
import { SoundHere } from './soundScope.jsx'
import type { CatalogueEntry } from '../catalogue/types.ts'
import type { SelectOption } from './Select.tsx'

const FONTS: SelectOption<string>[] = [
  { value: 'inter', label: 'Inter' },
  { value: 'system', label: 'System UI' },
  { value: 'mono', label: 'Monospace' },
  { value: 'serif', label: 'Serif' },
]

const GROUPED: SelectOption<string>[] = [
  { value: 'h-sans', label: 'Sans-serif', heading: true },
  { value: 'inter', label: 'Inter' },
  { value: 'dm-sans', label: 'DM Sans', indent: true },
  { value: 'h-mono', label: 'Monospace', heading: true },
  { value: 'mono', label: 'JetBrains Mono' },
  { value: 'fira', label: 'Fira Code', indent: true },
]

function Live({ initial, ...rest }: { initial: string } & Omit<React.ComponentProps<typeof Select>, 'value' | 'onChange'>) {
  const [value, setValue] = useState(initial)
  return <Select value={value} onChange={setValue} {...rest} />
}

function PreviewDemo() {
  const [value, setValue] = useState('inter')
  const [preview, setPreview] = useState<string | null>(null)
  return (
    <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
      <Select value={value} options={FONTS} onChange={setValue} onPreview={setPreview} />
      <span style={{ fontSize: 11, opacity: 0.6 }}>preview: {preview ?? '—'}</span>
    </div>
  )
}

const entry: CatalogueEntry = {
  name: 'Select',
  category: 'Popups',
  description:
    'The one select: pill or link trigger, option groups with headings, type-ahead, ' +
    'search, row actions, custom input, live preview, listbox roles, sound scope.',
  examples: [
    {
      label: 'Default',
      render: () => <Live initial="inter" options={FONTS} />,
      overlay: true,
    },
    {
      label: 'Placeholder',
      render: () => <Live initial="" options={FONTS} placeholder="Choose a font" />,
      overlay: true,
    },
    {
      label: 'Searchable',
      render: () => <Live initial="inter" options={FONTS} searchable />,
      overlay: true,
    },
    {
      label: 'Grouped with headings',
      render: () => <Live initial="inter" options={GROUPED} />,
      overlay: true,
    },
    {
      label: 'Link variant',
      render: () => <Live initial="inter" options={FONTS} variant="link" />,
      overlay: true,
    },
    {
      label: 'Disabled',
      render: () => (
        <Select value="inter" options={FONTS} onChange={() => {}} disabled />
      ),
    },
    {
      label: 'Live preview (onPreview)',
      render: () => <PreviewDemo />,
      overlay: true,
    },
    {
      label: 'Sound scope — silent (no SoundHere)',
      render: () => <Live initial="inter" options={FONTS} />,
      overlay: true,
    },
    {
      label: 'Sound scope — active (inside SoundHere)',
      render: () => <SoundHere><Live initial="inter" options={FONTS} /></SoundHere>,
      overlay: true,
    },
  ],
}

export default entry
