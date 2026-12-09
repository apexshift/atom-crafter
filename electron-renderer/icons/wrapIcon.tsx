import type { ComponentType, SVGProps } from 'react';

export type IconProps = SVGProps<SVGSVGElement> & {
  size?: number;
};

/** Thin SVGR wrapper: `size` sets width and height; the file supplies the default.
 *  Decorative (`aria-hidden`). `display:block` / `flex-shrink:0` so the glyph is not inline. */
export function wrapIcon(Svg: ComponentType<SVGProps<SVGSVGElement>>) {
  return function Icon({ size, className, style, ...rest }: IconProps) {
    return (
      <Svg
        aria-hidden="true"
        className={className}
        style={{ display: 'block', flexShrink: 0, ...style }}
        {...rest}
        {...(size != null ? { width: size, height: size } : {})}
      />
    );
  };
}
