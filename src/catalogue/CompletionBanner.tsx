import React from 'react';

type Props = { count: number };

export default function CompletionBanner({ count }: Props): React.JSX.Element {
  if (count === 0) {
    return <div className="catalogue-banner catalogue-banner--complete">All files have examples coverage.</div>;
  }
  return (
    <div className="catalogue-banner catalogue-banner--incomplete">
      <strong>{count}</strong> file{count === 1 ? '' : 's'} across <code>src/</code> lack examples coverage.
    </div>
  );
}
