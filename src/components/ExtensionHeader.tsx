import { getBrowserCapabilities } from '@/lib/browser/capabilities';
import { env } from '@/lib/env';
import { Badge } from './ui/Badge';

interface ExtensionHeaderProps {
  surface: 'Popup' | 'Side Panel' | 'Dashboard';
}

export function ExtensionHeader({ surface }: ExtensionHeaderProps) {
  const { browser } = getBrowserCapabilities();
  const browserLabel = browser === 'safari' ? 'Safari' : browser === 'chrome' ? 'Chrome' : 'Web';

  return (
    <header className="row-between">
      <div className="row">
        <div
          aria-hidden="true"
          style={{
            width: 24,
            height: 24,
            borderRadius: 7,
            backgroundColor: 'var(--accent)',
            color: '#fff',
            display: 'grid',
            placeItems: 'center',
            fontWeight: 700,
            fontSize: 13,
          }}
        >
          P
        </div>
        <div>
          <div style={{ fontWeight: 700, fontSize: 14, lineHeight: 1.2 }}>{env.VITE_APP_NAME}</div>
          <div className="muted" style={{ fontSize: 11 }}>
            {surface}
          </div>
        </div>
      </div>

      <Badge tone="accent">{browserLabel}</Badge>
    </header>
  );
}
