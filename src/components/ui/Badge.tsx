import type { ReactNode } from 'react';

type BadgeTone = 'neutral' | 'accent' | 'success' | 'danger';

interface BadgeProps {
  tone?: BadgeTone;
  children: ReactNode;
}

const TONE_STYLES: Record<BadgeTone, React.CSSProperties> = {
  neutral: {
    backgroundColor: 'var(--bg-subtle)',
    color: 'var(--text-secondary)',
  },
  accent: {
    backgroundColor: 'var(--accent-soft)',
    color: 'var(--accent)',
  },
  success: {
    backgroundColor: 'var(--success-soft)',
    color: 'var(--success)',
  },
  danger: {
    backgroundColor: 'var(--danger-soft)',
    color: 'var(--danger)',
  },
};

export function Badge({ tone = 'neutral', children }: BadgeProps) {
  return (
    <span
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        padding: '2px 8px',
        borderRadius: 999,
        fontSize: 11,
        fontWeight: 600,
        letterSpacing: '0.01em',
        ...TONE_STYLES[tone],
      }}
    >
      {children}
    </span>
  );
}
