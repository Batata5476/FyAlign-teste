'use client';

import React, { useId } from 'react';

export type FyAlignArcVariant = 'mark' | 'loader' | 'empty' | 'hero' | 'divider';

interface FyAlignArcProps {
  variant?: FyAlignArcVariant;
  size?: number;
  label?: string;
  className?: string;
}

/**
 * FyAlignArc — Assinatura geométrica proprietária inspirada no arco ortodôntico.
 * Adapta automaticamente suas cores ao tema Light (Teal + Azul) e Dark (Ciano + Azul)
 * através dos tokens --arc-start, --arc-end, --arc-node e --arc-guide.
 */
export function FyAlignArc({
  variant = 'mark',
  size,
  label,
  className = '',
}: FyAlignArcProps) {
  const uid = useId().replace(/:/g, '');
  const gradId = `fyalign-arc-grad-${uid}`;

  if (variant === 'mark') {
    const dim = size || 38;
    return (
      <svg
        width={dim}
        height={dim}
        viewBox="0 0 40 40"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className={className}
        aria-hidden="true"
      >
        <defs>
          <linearGradient id={gradId} x1="6" y1="30" x2="34" y2="10" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="var(--arc-start)" />
            <stop offset="100%" stopColor="var(--arc-end)" />
          </linearGradient>
        </defs>
        {/* Fundo arquitetônico sutil */}
        <rect
          x="1"
          y="1"
          width="38"
          height="38"
          rx="10"
          fill="var(--bg-card)"
          stroke="var(--border-card)"
          strokeWidth="1.2"
        />
        {/* Eixo sagital discreto */}
        <line
          x1="20"
          y1="7"
          x2="20"
          y2="33"
          stroke="var(--arc-guide)"
          strokeWidth="1"
          strokeDasharray="2 2.5"
        />
        {/* Arco ortodôntico */}
        <path
          d="M9 28.5C9.8 17.2 14 11 20 11C26 11 30.2 17.2 31 28.5"
          stroke={`url(#${gradId})`}
          strokeWidth="2.4"
          strokeLinecap="round"
        />
        {/* Pontos de referência biomecânica */}
        <circle cx="9.8" cy="25.5" r="2" fill="var(--arc-start)" />
        <circle cx="14.2" cy="14.6" r="2" fill="var(--arc-node)" />
        <circle cx="20" cy="11" r="2.4" fill="var(--arc-node)" />
        <circle cx="25.8" cy="14.6" r="2" fill="var(--arc-node)" />
        <circle cx="30.2" cy="25.5" r="2" fill="var(--arc-end)" />
      </svg>
    );
  }

  if (variant === 'divider') {
    return (
      <svg
        width={size || 160}
        height="18"
        viewBox="0 0 160 18"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className={className}
        aria-hidden="true"
      >
        <defs>
          <linearGradient id={gradId} x1="4" y1="14" x2="156" y2="14" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="var(--arc-start)" stopOpacity="0.15" />
            <stop offset="50%" stopColor="var(--arc-start)" stopOpacity="0.95" />
            <stop offset="100%" stopColor="var(--arc-end)" stopOpacity="0.15" />
          </linearGradient>
        </defs>
        <path
          d="M4 15C40 3.5 120 3.5 156 15"
          stroke={`url(#${gradId})`}
          strokeWidth="1.6"
          strokeLinecap="round"
        />
        <circle cx="48" cy="8.2" r="2" fill="var(--arc-start)" />
        <circle cx="80" cy="6" r="2.5" fill="var(--arc-node)" />
        <circle cx="112" cy="8.2" r="2" fill="var(--arc-end)" />
      </svg>
    );
  }

  if (variant === 'loader') {
    const width = size || 120;
    const height = Math.round(width * 0.54);
    return (
      <div
        className={className}
        style={{
          display: 'inline-flex',
          flexDirection: 'column',
          alignItems: 'center',
          gap: '10px',
        }}
        role="status"
        aria-live="polite"
      >
        <svg
          width={width}
          height={height}
          viewBox="0 0 120 65"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
        >
          <defs>
            <linearGradient id={gradId} x1="12" y1="54" x2="108" y2="14" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="var(--arc-start)" />
              <stop offset="100%" stopColor="var(--arc-end)" />
            </linearGradient>
          </defs>
          {/* Trilha de referência */}
          <path
            d="M14 54C18 22 36 10 60 10C84 10 102 22 106 54"
            stroke="var(--arc-guide)"
            strokeWidth="2.5"
            strokeLinecap="round"
          />
          {/* Impulso animado ao longo do arco */}
          <path
            d="M14 54C18 22 36 10 60 10C84 10 102 22 106 54"
            stroke={`url(#${gradId})`}
            strokeWidth="3"
            strokeLinecap="round"
            className="fyalign-arc-animated-path"
          />
          {/* Eixo de simetria */}
          <line x1="60" y1="4" x2="60" y2="58" stroke="var(--arc-guide)" strokeWidth="1" strokeDasharray="3 4" />
          {/* Pontos de referência */}
          <circle cx="22" cy="36" r="2.6" fill="var(--arc-start)" className="fyalign-arc-node-pulse" />
          <circle cx="40" cy="16" r="2.6" fill="var(--arc-node)" className="fyalign-arc-node-pulse" />
          <circle cx="60" cy="10" r="3.4" fill="var(--arc-node)" />
          <circle cx="80" cy="16" r="2.6" fill="var(--arc-node)" className="fyalign-arc-node-pulse" />
          <circle cx="98" cy="36" r="2.6" fill="var(--arc-end)" className="fyalign-arc-node-pulse" />
        </svg>
        {label && (
          <span style={{ fontSize: '0.86rem', color: 'var(--text-muted)', fontWeight: 500 }}>
            {label}
          </span>
        )}
      </div>
    );
  }

  if (variant === 'hero') {
    const width = size || 320;
    const height = Math.round(width * 0.44);
    return (
      <svg
        width="100%"
        viewBox="0 0 360 156"
        style={{ maxWidth: `${width}px`, height: 'auto', display: 'block' }}
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className={className}
        aria-hidden="true"
      >
        <defs>
          <linearGradient id={gradId} x1="32" y1="130" x2="328" y2="26" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="var(--arc-start)" />
            <stop offset="100%" stopColor="var(--arc-end)" />
          </linearGradient>
        </defs>
        {/* Linhas transversais técnicas de simetria ortodôntica */}
        <line x1="180" y1="10" x2="180" y2="146" stroke="var(--arc-guide)" strokeWidth="1" strokeDasharray="3 4" />
        <line x1="72" y1="54" x2="288" y2="54" stroke="var(--arc-guide)" strokeWidth="1" strokeDasharray="3 4" />
        <line x1="48" y1="96" x2="312" y2="96" stroke="var(--arc-guide)" strokeWidth="1" strokeDasharray="3 4" />
        <line x1="34" y1="130" x2="326" y2="130" stroke="var(--arc-guide)" strokeWidth="1" />

        {/* Arco secundário (referência inicial) */}
        <path
          d="M52 132C62 66 112 34 180 34C248 34 298 66 308 132"
          stroke="var(--arc-guide)"
          strokeWidth="1.4"
          strokeDasharray="4 4"
        />

        {/* Arco principal FyAlign (alinhamento ideal) */}
        <path
          d="M36 130C50 54 104 20 180 20C256 20 310 54 324 130"
          stroke={`url(#${gradId})`}
          strokeWidth="2.8"
          strokeLinecap="round"
        />

        {/* Pontos de referência (dentes/estágios biomecânicos) */}
        {[
          { x: 46, y: 108, r: 3.5 },
          { x: 66, y: 74, r: 3.5 },
          { x: 97, y: 45, r: 3.8 },
          { x: 136, y: 27, r: 4 },
          { x: 180, y: 20, r: 4.8 },
          { x: 224, y: 27, r: 4 },
          { x: 263, y: 45, r: 3.8 },
          { x: 294, y: 74, r: 3.5 },
          { x: 314, y: 108, r: 3.5 },
        ].map((pt, idx) => (
          <g key={idx}>
            <circle cx={pt.x} cy={pt.y} r={pt.r + 3.5} fill="var(--arc-start)" fillOpacity="0.14" />
            <circle cx={pt.x} cy={pt.y} r={pt.r} fill={idx === 4 ? 'var(--arc-node)' : 'var(--arc-start)'} />
          </g>
        ))}

        {/* Marcações de precisão nas extremidades */}
        <text x="186" y="14" fill="var(--text-dim)" fontSize="9" fontFamily="monospace" fontWeight="600">
          AXIS 0.00°
        </text>
        <text x="38" y="144" fill="var(--text-dim)" fontSize="8.5" fontFamily="monospace">
          Q1/Q4
        </text>
        <text x="292" y="144" fill="var(--text-dim)" fontSize="8.5" fontFamily="monospace">
          Q2/Q3
        </text>
      </svg>
    );
  }

  // variant === 'empty'
  const width = size || 132;
  const height = Math.round(width * 0.56);
  return (
    <svg
      width={width}
      height={height}
      viewBox="0 0 132 74"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={gradId} x1="16" y1="60" x2="116" y2="14" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="var(--arc-start)" />
          <stop offset="100%" stopColor="var(--arc-end)" />
        </linearGradient>
      </defs>
      <line x1="66" y1="6" x2="66" y2="68" stroke="var(--arc-guide)" strokeWidth="1" strokeDasharray="3 3" />
      <line x1="26" y1="42" x2="106" y2="42" stroke="var(--arc-guide)" strokeWidth="1" strokeDasharray="3 3" />
      <path
        d="M18 60C24 25 42 13 66 13C90 13 108 25 114 60"
        stroke={`url(#${gradId})`}
        strokeWidth="2.4"
        strokeLinecap="round"
      />
      <circle cx="26" cy="42" r="2.8" fill="var(--arc-start)" />
      <circle cx="44" cy="21" r="2.8" fill="var(--arc-node)" />
      <circle cx="66" cy="13" r="3.6" fill="var(--arc-node)" />
      <circle cx="88" cy="21" r="2.8" fill="var(--arc-node)" />
      <circle cx="106" cy="42" r="2.8" fill="var(--arc-end)" />
    </svg>
  );
}
