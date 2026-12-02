import { useEffect } from 'react';

export function EffectProbe(): null {
  useEffect(() => undefined, []);
  return null;
}
