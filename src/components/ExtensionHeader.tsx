import type { ReactNode } from 'react';
import logo from '@/docs/LOGO.png';

// Use both parts of the official artwork in a horizontal header lockup.
export function ExtensionHeader({ children }: { children?: ReactNode }) {
  return (
    <header className="masthead">
      <div className="wordmark">
        <span>
          <img src={logo} alt="" />
        </span>
        <span>
          <img src={logo} alt="yoursPurely" />
        </span>
      </div>
      {children}
    </header>
  );
}
