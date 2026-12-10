import { createElement } from 'react'
import type { ReactNode } from 'react'
import type { TransformType } from './lib/transform'
import {
  TranslateXIcon, TranslateYIcon, TranslateZIcon,
  RotateXIcon, RotateYIcon, RotateZIcon,
  TransformMoveIcon, TransformScaleIcon, TransformRotateIcon, TransformSkewIcon,
  TransformLockIcon, TransformUnlockIcon,
} from '../../primitives/icons/index.ts'

const TRANSLATE: Record<'x' | 'y' | 'z', ReactNode> = {
  x: createElement(TranslateXIcon),
  y: createElement(TranslateYIcon),
  z: createElement(TranslateZIcon),
}
const ROTATE: Record<'x' | 'y' | 'z', ReactNode> = {
  x: createElement(RotateXIcon),
  y: createElement(RotateYIcon),
  z: createElement(RotateZIcon),
}

/** The host glyph for a transform axis, chosen by type (Rotate is curved). */
export function transformAxisIcon(type: TransformType, axis: 'x' | 'y' | 'z'): ReactNode {
  return type === 'rotate' ? ROTATE[axis] : TRANSLATE[axis]
}

const TYPE_ICONS: Record<TransformType, ReactNode> = {
  move: createElement(TransformMoveIcon),
  scale: createElement(TransformScaleIcon),
  rotate: createElement(TransformRotateIcon),
  skew: createElement(TransformSkewIcon),
}

/** The host glyph for a transform layer type (collapsed row preview). */
export function transformTypeIcon(type: TransformType): ReactNode {
  return TYPE_ICONS[type]
}

/** Padlock — locked (X & Y linked). */
export const LockIcon = createElement(TransformLockIcon)
/** Open padlock — unlocked (X & Y independent). */
export const UnlockIcon = createElement(TransformUnlockIcon)
