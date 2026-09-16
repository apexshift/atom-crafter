import type { ComponentType, SVGProps } from 'react';

export type IconProps = SVGProps<SVGSVGElement> & {
  size?: number;
};

/** Thin SVGR wrapper: `size` sets width and height; the file supplies the default. */
export function wrapIcon(Svg: ComponentType<SVGProps<SVGSVGElement>>) {
  return function Icon({ size, className, style, ...rest }: IconProps) {
    return (
      <Svg
        className={className}
        style={style}
        {...rest}
        {...(size != null ? { width: size, height: size } : {})}
      />
    );
  };
}
