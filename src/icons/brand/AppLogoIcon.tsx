import { createElement, type SVGProps } from 'react';
import AppLogoSvg from './app-logo.svg?react';

export function AppLogoIcon({ width = 260, className, style, ...rest }: SVGProps<SVGSVGElement> & { width?: number }) {
  return createElement(AppLogoSvg, {
    className,
    style: { display: 'block', height: 'auto', ...style },
    width,
    ...rest,
  });
}
