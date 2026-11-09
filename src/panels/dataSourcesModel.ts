// consumer: DataSourcesPanel and its views — error kinds and URL check.
// Shared vocabulary for the Data Sources panel's views: connection error kinds
// and their messages, and the URL check every "connect" path runs first.

export type WpErrorKind = 'invalid-url' | 'host-unreachable' | 'not-wordpress' | 'no-public-types';

export type ContentTypeRef = { restBase: string; label: string };

export function errorMessage(kind: WpErrorKind): string {
  switch (kind) {
    case 'invalid-url': return 'Invalid URL format.';
    case 'host-unreachable': return 'Host is unreachable. Check the URL and try again.';
    case 'not-wordpress': return 'WordPress was not detected at that URL.';
    case 'no-public-types': return 'No public content types found on this site.';
  }
}

export function isValidUrl(raw: string): boolean {
  try {
    const u = new URL(raw);
    return u.protocol === 'http:' || u.protocol === 'https:';
  } catch {
    return false;
  }
}
