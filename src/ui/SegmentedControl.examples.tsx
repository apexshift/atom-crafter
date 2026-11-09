import React, { useState } from 'react'
import SegmentedControl, { type SegmentedFieldOption } from './SegmentedControl.tsx'
import type { CatalogueEntry } from '../catalogue/types.ts'

// ── Static fill-mode example ──────────────────────────────────────────────────
function Live({
  initial,
  options,
  ...rest
}: { initial: string; options: ReadonlyArray<{ value: string; label: string; ariaLabel?: string }> } & Omit<React.ComponentProps<typeof SegmentedControl>, 'value' | 'onChange' | 'variant' | 'options'>) {
  const [value, setValue] = useState(initial)
  return <SegmentedControl value={value} options={options} onChange={setValue} {...rest} />
}

const DISPLAY_OPTS = [
  { value: 'block',  label: 'Block',  menuLabel: 'Block'  },
  { value: 'flex',   label: 'Flex',   menuLabel: 'Flex'   },
  { value: 'grid',   label: 'Grid',   menuLabel: 'Grid'   },
  { value: 'inline', label: 'Inline', menuLabel: 'Inline' },
] as const satisfies ReadonlyArray<SegmentedFieldOption>

const FLOW_OPTS = [
  { value: 'row',    label: '→', ariaLabel: 'Row',    menuLabel: 'Row'    },
  { value: 'column', label: '↓', ariaLabel: 'Column', menuLabel: 'Column' },
] as const satisfies ReadonlyArray<SegmentedFieldOption>

function FieldDemo() {
  const [value, setValue] = useState('')
  const [important, setImportant] = useState(false)
  return (
    <SegmentedControl
      variant="field"
      value={value}
      important={important}
      options={DISPLAY_OPTS}
      fallback="block"
      busy={false}
      ariaLabel="Display"
      onCommit={(v, imp) => { setValue(v); setImportant(imp) }}
    />
  )
}

// Starts in custom mode; `variablePicker` adds the variable dot to the field.
function VariableFieldDemo() {
  const [value, setValue] = useState('var(--display)')
  return (
    <div style={{ width: 240 }}>
      <SegmentedControl
        variant="field"
        value={value}
        important={false}
        options={DISPLAY_OPTS}
        prop="display"
        fallback="block"
        variablePicker
        busy={false}
        ariaLabel="Display"
        onCommit={(v) => setValue(v)}
        onClear={() => setValue('')}
      />
    </div>
  )
}

const entry: CatalogueEntry = {
  name: 'SegmentedControl',
  category: 'Controls',
  description:
    'Segmented tab control with a sliding indicator. Zoom-correct via offsetLeft/offsetWidth. ' +
    'fill (default) or hug widthMode. variant="field" adds a dropdown for !important and custom values; ' +
    'variablePicker offers project variables on the custom field. The menu opens upwards near the bottom of the panel.',
  examples: [
    {
      label: 'Fill (default)',
      render: () => (
        <div style={{ width: 240 }}>
          <Live initial="block" options={[
            { value: 'block',  label: 'Block'  },
            { value: 'flex',   label: 'Flex'   },
            { value: 'grid',   label: 'Grid'   },
            { value: 'inline', label: 'Inline' },
          ]} />
        </div>
      ),
    },
    {
      label: 'Hug (content-width)',
      render: () => (
        <Live
          initial="row"
          widthMode="hug"
          options={[
            { value: 'row',    label: '→', ariaLabel: 'Row'    },
            { value: 'column', label: '↓', ariaLabel: 'Column' },
          ]}
        />
      ),
    },
    {
      label: 'Disabled',
      render: () => (
        <div style={{ width: 240 }}>
          <SegmentedControl
            value="flex"
            onChange={() => {}}
            disabled
            options={[
              { value: 'block', label: 'Block' },
              { value: 'flex',  label: 'Flex'  },
              { value: 'grid',  label: 'Grid'  },
            ]}
          />
        </div>
      ),
    },
    {
      label: 'Field variant',
      render: () => (
        <div style={{ width: 240 }}>
          <FieldDemo />
        </div>
      ),
      overlay: true,
    },
    {
      label: 'Field variant, custom value with variables',
      render: () => <VariableFieldDemo />,
      overlay: true,
    },
    {
      label: 'Field variant, flow icons (hug)',
      render: () => {
        const [value, setValue] = useState('row')
        const [imp, setImp] = useState(false)
        return (
          <SegmentedControl
            variant="field"
            value={value}
            important={imp}
            options={FLOW_OPTS}
            fallback="row"
            busy={false}
            widthMode="hug"
            ariaLabel="Flex direction"
            onCommit={(v, i) => { setValue(v); setImp(i) }}
          />
        )
      },
      overlay: true,
    },
  ],
}

export default entry
