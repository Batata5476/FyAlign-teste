'use client';

import React from 'react';
import { Sun, Moon, Monitor } from 'lucide-react';
import { ThemePreference, useTheme } from '@/lib/theme/ThemeContext';

interface ThemeToggleProps {
  className?: string;
  showLabel?: boolean;
  variant?: 'compact' | 'segmented';
}

const OPTIONS: { id: ThemePreference; label: string; shortTitle: string; icon: typeof Sun }[] = [
  { id: 'light', label: 'Light', shortTitle: 'Tema Claro (Clinical)', icon: Sun },
  { id: 'dark', label: 'Dark', shortTitle: 'Tema Escuro (Depth)', icon: Moon },
  { id: 'system', label: 'Sistema', shortTitle: 'Acompanhar Sistema', icon: Monitor },
];

export function ThemeToggle({
  className = '',
  showLabel = false,
  variant = 'compact',
}: ThemeToggleProps) {
  const { preference, mounted, setPreference } = useTheme();

  if (!mounted) {
    return (
      <div
        aria-hidden="true"
        style={{
          width: variant === 'segmented' || showLabel ? '230px' : '106px',
          height: '36px',
          borderRadius: '10px',
          background: 'var(--btn-ghost-bg)',
          border: '1px solid var(--border-subtle)',
        }}
      />
    );
  }

  const withLabels = variant === 'segmented' || showLabel;

  return (
    <div
      role="group"
      aria-label="Seletor de tema FyAlign"
      className={`fyalign-theme-switcher ${className}`}
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: '2px',
        padding: '3px',
        borderRadius: '10px',
        background: 'var(--btn-ghost-bg)',
        border: '1px solid var(--border-subtle)',
        boxShadow: 'var(--shadow-sm)',
      }}
    >
      {OPTIONS.map((opt) => {
        const Icon = opt.icon;
        const active = preference === opt.id;
        return (
          <button
            key={opt.id}
            type="button"
            onClick={() => setPreference(opt.id)}
            title={opt.shortTitle}
            aria-label={opt.shortTitle}
            aria-pressed={active}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '6px',
              height: withLabels ? '32px' : '30px',
              padding: withLabels ? '0 12px' : '0 9px',
              borderRadius: '7px',
              border: active ? '1px solid var(--border-hover)' : '1px solid transparent',
              background: active ? 'var(--bg-card)' : 'transparent',
              color: active ? 'var(--cyan-primary)' : 'var(--text-muted)',
              fontSize: '0.8rem',
              fontWeight: active ? 700 : 500,
              cursor: 'pointer',
              boxShadow: active ? 'var(--shadow-sm)' : 'none',
              transition: 'background-color 0.18s ease, color 0.18s ease, border-color 0.18s ease, transform 0.12s ease',
            }}
          >
            <Icon size={15} strokeWidth={active ? 2.2 : 1.8} />
            {withLabels && <span>{opt.label}</span>}
          </button>
        );
      })}
    </div>
  );
}
