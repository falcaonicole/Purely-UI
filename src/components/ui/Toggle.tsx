import { useId } from 'react';

interface ToggleProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: string;
  description?: string;
  disabled?: boolean;
}

export function Toggle({ checked, onChange, label, description, disabled }: ToggleProps) {
  const id = useId();
  return (
    <label className="toggle">
      <span>
        <strong>{label}</strong>
        {description && (
          <span className="muted" id={id}>
            {description}
          </span>
        )}
      </span>
      <button
        type="button"
        role="switch"
        aria-label={label}
        aria-describedby={description ? id : undefined}
        aria-checked={checked}
        disabled={disabled}
        onClick={() => onChange(!checked)}
      />
    </label>
  );
}
