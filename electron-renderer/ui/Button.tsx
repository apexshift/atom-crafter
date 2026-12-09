import type { ComponentPropsWithRef, ReactNode } from 'react'
import './Button.css'

type Props = Omit<ComponentPropsWithRef<'button'>, 'children'> & {
  /** The icon glyph. Button controls its size and colour, so differently-authored
      SVGs render alike. Alone (no `children`) it makes an icon-only button. */
  icon?: ReactNode
  /** Text label. With `icon` it sits beside the glyph; alone it is a text button. */
  children?: ReactNode
  /** Toggled on: the same blue pill as an active field label. */
  active?: boolean
  /** Hover turns danger-red (a delete or remove control). */
  danger?: boolean
}

/**
 * The one button. Icon-only (`icon`, plus an `aria-label`) or text (`children`,
 * optionally with `icon`), drawn from `--button-*` tokens. Use it instead of a new
 * ad-hoc button class; a consumer class may add layout (flex, alignment) but not skin.
 */
export default function Button({
  icon,
  children,
  active,
  danger,
  className,
  type = 'button',
  ...rest
}: Props) {
  const iconOnly = children == null || children === false
  const classes = [
    'ui-button',
    iconOnly ? 'is-icon' : '',
    active ? 'is-active' : '',
    danger ? 'is-danger' : '',
    className,
  ]
  return (
    <button type={type} className={classes.filter(Boolean).join(' ')} {...rest}>
      {icon}
      {iconOnly ? null : children}
    </button>
  )
}
