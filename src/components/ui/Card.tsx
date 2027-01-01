import type { HTMLAttributes } from 'react';

export function Card({
  className = '',
  padding,
  style,
  ...props
}: HTMLAttributes<HTMLDivElement> & { padding?: number }) {
  return <div className={`card ${className}`} style={{ padding, ...style }} {...props} />;
}
