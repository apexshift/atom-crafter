import type { ComponentPropsWithRef } from 'react'
import './PopupSurface.css'

/**
 * The one popup skin: a fixed-position, scrolling, bordered panel drawn from `--popup-*`
 * tokens. The caller supplies `style` (left/top/width) and the content; a consumer class
 * may add sizing or stacking but not skin. Dropdown, ClassInput, the bind menus and the
 * class-suggest list are all consumers.
 */
export default function PopupSurface({ className, ...rest }: ComponentPropsWithRef<'div'>) {
  return <div className={['popup-surface', className].filter(Boolean).join(' ')} {...rest} />
}
