import React from 'react';
import type { ReactNode } from 'react';

// One broken example shows an error card here and never blanks the page.

type Props = { children: ReactNode };
type State = { error: Error | null };

export default class ExampleBoundary extends React.Component<Props, State> {
  override state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  override render(): ReactNode {
    const { error } = this.state;
    if (error) {
      return (
        <div className="catalogue-error" role="alert">
          This example threw: {error.message}
        </div>
      );
    }
    return this.props.children;
  }
}
