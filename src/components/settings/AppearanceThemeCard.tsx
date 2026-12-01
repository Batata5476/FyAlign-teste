'use client';

import React from 'react';
import { Palette, CheckCircle2 } from 'lucide-react';
import { ThemeToggle } from '@/components/ThemeToggle';
import { FyAlignArc } from '@/components/visual/FyAlignArc';
import { useTheme } from '@/lib/theme/ThemeContext';

/**
 * Card dedicado de Aparência & Identidade Visual FyAlign 2.0 nas Configurações da Conta.
 * Inclui seletor Light / Dark / Sistema com persistência individual por usuário
 * e prévia ilustrativa ao vivo do Painel de Tratamentos.
 */
export function AppearanceThemeCard() {
  const { preference, resolvedTheme } = useTheme();

  const isDarkPreview = resolvedTheme === 'dark';

  return (
    <div className="card-glass" style={{ padding: '24px', borderRadius: 'var(--radius-lg)' }}>
      <div
        style={{
          display: 'flex',
          alignItems: 'flex-start',
          justifyContent: 'space-between',
          gap: '16px',
          flexWrap: 'wrap',
          marginBottom: '20px',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
          <Palette size={20} color="var(--cyan-primary)" />
          <div>
            <h2 style={{ fontSize: '1.08rem', fontWeight: 700, color: 'var(--text-main)', margin: 0 }}>
              Aparência & Tema FyAlign 2.0
            </h2>
            <p style={{ fontSize: '0.82rem', color: 'var(--text-muted)', margin: '3px 0 0' }}>
              Sua preferência é salva individualmente e aplicada sem reiniciar o Precision Flow.
            </p>
          </div>
        </div>

        <ThemeToggle variant="segmented" />
      </div>

      {/* Resumo do modo ativo + Prévia ilustrativa */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))',
          gap: '18px',
          alignItems: 'stretch',
        }}
      >
        {/* Prévia ilustrativa do tema selecionado */}
        <div
          style={{
            borderRadius: '12px',
            padding: '18px',
            background: isDarkPreview ? '#06101f' : '#f2f6fb',
            border: isDarkPreview
              ? '1px solid rgba(148, 179, 214, 0.24)'
              : '1px solid #cad7e6',
            color: isDarkPreview ? '#f0f6fc' : '#0b1b34',
            transition: 'background-color 0.25s ease, border-color 0.25s ease, color 0.25s ease',
          }}
        >
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              marginBottom: '12px',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <FyAlignArc variant="mark" size={26} />
              <strong style={{ fontSize: '0.96rem', fontWeight: 800, letterSpacing: '-0.02em' }}>
                FyAlign<span style={{ color: isDarkPreview ? '#14d4d8' : '#007d82' }}>.</span>
              </strong>
            </div>
            <span
              style={{
                fontSize: '0.68rem',
                fontWeight: 700,
                letterSpacing: '0.06em',
                textTransform: 'uppercase',
                padding: '2px 8px',
                borderRadius: '999px',
                background: isDarkPreview ? 'rgba(20, 212, 216, 0.14)' : '#e0f4f5',
                color: isDarkPreview ? '#67e8f9' : '#00666c',
              }}
            >
              {isDarkPreview ? 'Dark • Depth' : 'Light • Clinical'}
            </span>
          </div>

          <div
            style={{
              background: isDarkPreview ? '#0e1e36' : '#ffffff',
              border: isDarkPreview
                ? '1px solid rgba(148, 179, 214, 0.18)'
                : '1px solid #dce5f0',
              borderRadius: '10px',
              padding: '14px',
            }}
          >
            <div style={{ fontSize: '0.88rem', fontWeight: 700, marginBottom: '2px' }}>
              Painel de tratamentos
            </div>
            <div
              style={{
                fontSize: '0.76rem',
                color: isDarkPreview ? '#9fb3cc' : '#4b607e',
                marginBottom: '12px',
              }}
            >
              Acompanhe seus tratamentos ortodônticos.
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
              <div
                style={{
                  padding: '10px 12px',
                  borderRadius: '8px',
                  background: isDarkPreview ? '#081426' : '#f2f6fb',
                  border: isDarkPreview
                    ? '1px solid rgba(148, 179, 214, 0.14)'
                    : '1px solid #dce5f0',
                }}
              >
                <div
                  style={{
                    fontSize: '1.25rem',
                    fontWeight: 800,
                    color: isDarkPreview ? '#14d4d8' : '#007d82',
                  }}
                >
                  12
                </div>
                <div style={{ fontSize: '0.72rem', color: isDarkPreview ? '#9fb3cc' : '#4b607e' }}>
                  Ativos
                </div>
              </div>

              <div
                style={{
                  padding: '10px 12px',
                  borderRadius: '8px',
                  background: isDarkPreview ? '#081426' : '#f2f6fb',
                  border: isDarkPreview
                    ? '1px solid rgba(148, 179, 214, 0.14)'
                    : '1px solid #dce5f0',
                }}
              >
                <div
                  style={{
                    fontSize: '1.25rem',
                    fontWeight: 800,
                    color: isDarkPreview ? '#fbbf24' : '#92400e',
                  }}
                >
                  04
                </div>
                <div style={{ fontSize: '0.72rem', color: isDarkPreview ? '#9fb3cc' : '#4b607e' }}>
                  Pendentes
                </div>
              </div>
            </div>
          </div>

          <div
            style={{
              marginTop: '10px',
              fontSize: '0.72rem',
              color: isDarkPreview ? '#7f95b2' : '#5d7290',
            }}
          >
            Prévia ilustrativa do tema selecionado.
          </div>
        </div>

        {/* Informações da diretriz visual ativa */}
        <div
          style={{
            borderRadius: '12px',
            padding: '18px',
            background: 'var(--btn-ghost-bg)',
            border: '1px solid var(--border-subtle)',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
            gap: '12px',
          }}
        >
          <div>
            <div
              style={{
                fontSize: '0.74rem',
                fontWeight: 700,
                textTransform: 'uppercase',
                letterSpacing: '0.07em',
                color: 'var(--cyan-primary)',
                marginBottom: '6px',
              }}
            >
              Configuração Ativa
            </div>
            <div style={{ fontSize: '0.96rem', fontWeight: 700, color: 'var(--text-main)' }}>
              {preference === 'system'
                ? `Sistema (${resolvedTheme === 'dark' ? 'Dark ativo' : 'Light ativo'})`
                : preference === 'dark'
                ? 'Dark Theme — Depth • Focus • Technology'
                : 'Light Theme — Clinical • Clean • Precise'}
            </div>
            <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginTop: '6px', lineHeight: 1.5 }}>
              {preference === 'system'
                ? 'A interface acompanha automaticamente a aparência definida no seu sistema operacional.'
                : 'Superfícies sólidas, contraste WCAG calibrado e adaptação contínua do Precision Flow e FyAlign Arc.'}
            </p>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '7px' }}>
              <CheckCircle2 size={14} color="var(--success-text)" />
              <span>Precision Flow contínuo sem reinício ao trocar de tema</span>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '7px' }}>
              <CheckCircle2 size={14} color="var(--success-text)" />
              <span>Respeita automaticamente <code>prefers-reduced-motion</code></span>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '7px' }}>
              <CheckCircle2 size={14} color="var(--success-text)" />
              <span>Atalho rápido disponível também no cabeçalho superior</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
