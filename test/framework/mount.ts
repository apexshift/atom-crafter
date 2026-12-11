import { act, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';

export function mount(ui: ReactNode) {
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root: Root = createRoot(container);
  act(() => {
    root.render(ui);
  });
  return {
    rerender(next: ReactNode) {
      act(() => {
        root.render(next);
      });
    },
    unmount() {
      act(() => {
        root.unmount();
      });
      container.remove();
    },
  };
}

export async function settle(): Promise<void> {
  await act(async () => {
    await Promise.resolve();
  });
}
