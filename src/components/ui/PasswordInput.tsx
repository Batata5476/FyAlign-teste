'use client';

import React, { useEffect, useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';

export interface PasswordInputProps
  extends Omit<React.InputHTMLAttributes<HTMLInputElement>, 'type'> {
  /** Sincronização opcional externa (ex: botão global "Mostrar/Ocultar todas") */
  externalVisible?: boolean;
}

/**
 * Campo de senha padronizado FyAlign 2.0 com botão "olho mágico" interno
 * para alternar a visualização da senha de forma acessível em Light e Dark Mode.
 */
export function PasswordInput({
  className = 'form-input',
  style,
  externalVisible,
  disabled,
  ...rest
}: PasswordInputProps) {
  const [visible, setVisible] = useState(Boolean(externalVisible));

  useEffect(() => {
    if (externalVisible !== undefined) {
      setVisible(externalVisible);
    }
  }, [externalVisible]);

  return (
    <div style={{ position: 'relative', width: '100%' }}>
      <input
        {...rest}
        type={visible ? 'text' : 'password'}
        disabled={disabled}
        className={className}
        style={{
          width: '100%',
          paddingRight: '44px',
          ...style,
        }}
      />
      <button
        type="button"
        onClick={() => setVisible((prev) => !prev)}
        disabled={disabled}
        aria-label={visible ? 'Ocultar senha' : 'Mostrar senha'}
        aria-pressed={visible}
        title={visible ? 'Ocultar senha' : 'Mostrar senha'}
        style={{
          position: 'absolute',
          right: '6px',
          top: '50%',
          transform: 'translateY(-50%)',
          width: '32px',
          height: '32px',
          borderRadius: '8px',
          border: 'none',
          background: 'transparent',
          color: visible ? 'var(--cyan-primary)' : 'var(--text-muted)',
          display: 'inline-flex',
          alignItems: 'center',
          justifyContent: 'center',
          cursor: disabled ? 'not-allowed' : 'pointer',
          transition: 'color 0.16s ease, background-color 0.16s ease',
        }}
      >
        {visible ? <EyeOff size={17} strokeWidth={2} /> : <Eye size={17} strokeWidth={2} />}
      </button>
    </div>
  );
}
