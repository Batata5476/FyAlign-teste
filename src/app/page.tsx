'use client';

import React, { useState } from 'react';
import { Shield, Activity, Lock, ArrowRight, UserCheck, Compass } from 'lucide-react';
import { ThemeToggle } from '@/components/ThemeToggle';
import { FyAlignArc } from '@/components/visual/FyAlignArc';

export default function LoginPage() {
  const [email, setEmail] = useState('admin@fyalign.com');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');

  const handleLogin = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setLoading(true);
    setErrorMessage('');

    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
      });

      const data = await res.json();

      if (!res.ok) {
        throw new Error(data.error || 'Falha no login');
      }

      window.location.href = '/dashboard';
    } catch (err: any) {
      setErrorMessage(err.message || 'Erro ao realizar login');
    } finally {
      setLoading(false);
    }
  };

  const handleQuickLogin = (quickEmail: string) => {
    setEmail(quickEmail);
    setPassword('Password@123');
  };

  return (
    <div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column', position: 'relative' }}>
      {/* Top Bar — FyAlign 2.0 Precision Tech */}
      <header
        style={{
          background: 'var(--bg-login-card)',
          backdropFilter: 'blur(14px)',
          WebkitBackdropFilter: 'blur(14px)',
          borderBottom: '1px solid var(--border-subtle)',
          padding: '12px 24px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: '12px',
          fontSize: '0.8rem',
          color: 'var(--text-muted)',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
          <FyAlignArc variant="mark" size={32} />
          <div style={{ display: 'flex', alignItems: 'baseline', gap: '10px', flexWrap: 'wrap' }}>
            <strong
              style={{
                color: 'var(--text-main)',
                fontSize: '1.05rem',
                fontWeight: 800,
                letterSpacing: '-0.03em',
              }}
            >
              FyAlign<span style={{ color: 'var(--cyan-primary)' }}>.</span>
            </strong>
            <span
              style={{
                fontSize: '0.7rem',
                fontWeight: 700,
                letterSpacing: '0.1em',
                textTransform: 'uppercase',
                color: 'var(--cyan-primary)',
                padding: '2px 8px',
                borderRadius: '999px',
                background: 'var(--badge-setup-bg)',
                border: '1px solid var(--badge-setup-border)',
              }}
            >
              Precision Technology Platform
            </span>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
          <span style={{ fontSize: '0.75rem', fontWeight: 500, color: 'var(--text-dim)' }}>
            Clinical • Digital • LGPD
          </span>
          <ThemeToggle variant="compact" />
        </div>
      </header>

      {/* Main Split Container */}
      <main
        style={{
          flex: 1,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: '32px 20px',
        }}
      >
        <div
          className="login-split-grid"
          style={{
            width: '100%',
            maxWidth: '1080px',
            display: 'grid',
            gridTemplateColumns: '1.12fr 0.88fr',
            gap: '48px',
            alignItems: 'center',
          }}
        >
          {/* Lado Esquerdo: Identidade FyAlign 2.0 + FyAlign Arc */}
          <div>
            <div
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '8px',
                padding: '5px 12px',
                borderRadius: '999px',
                background: 'var(--bg-card)',
                border: '1px solid var(--border-card)',
                fontSize: '0.74rem',
                fontWeight: 600,
                color: 'var(--text-secondary)',
                marginBottom: '20px',
                boxShadow: 'var(--shadow-sm)',
              }}
            >
              <Compass size={14} color="var(--cyan-primary)" />
              <span>Technology in motion. Precision in every detail.</span>
            </div>

            <h1
              style={{
                fontSize: 'clamp(2rem, 3.6vw, 2.75rem)',
                fontWeight: 800,
                lineHeight: 1.12,
                letterSpacing: '-0.03em',
                color: 'var(--text-main)',
                marginBottom: '16px',
              }}
            >
              Engenharia Ortodôntica e Planejamento{' '}
              <span style={{ color: 'var(--cyan-primary)' }}>3D</span> de Alta Precisão.
            </h1>

            <p
              style={{
                fontSize: '1rem',
                color: 'var(--text-muted)',
                lineHeight: 1.62,
                marginBottom: '26px',
                maxWidth: '540px',
              }}
            >
              Plataforma B2B para ortodontistas e laboratório central. Envie exames clínicos,
              analise setups virtuais estágio a estágio e acompanhe a produção com rastreabilidade completa.
            </p>

            {/* Diagrama técnico proprietário FyAlign Arc */}
            <div
              className="glass-panel"
              style={{
                padding: '18px 20px 14px',
                marginBottom: '20px',
              }}
            >
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  marginBottom: '8px',
                  gap: '8px',
                  flexWrap: 'wrap',
                }}
              >
                <span
                  style={{
                    fontSize: '0.72rem',
                    fontWeight: 700,
                    letterSpacing: '0.08em',
                    textTransform: 'uppercase',
                    color: 'var(--cyan-primary)',
                  }}
                >
                  FyAlign Arc • Referência Biomecânica
                </span>
                <span
                  style={{
                    fontSize: '0.72rem',
                    fontFamily: 'monospace',
                    color: 'var(--text-dim)',
                  }}
                >
                  PRECISION • FLOW • CLINICAL • INTELLIGENCE
                </span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'center' }}>
                <FyAlignArc variant="hero" size={380} />
              </div>
            </div>

            {/* Pilares Clínicos */}
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '14px' }}>
              <div className="glass-panel" style={{ padding: '16px' }}>
                <Activity size={20} color="var(--cyan-primary)" style={{ marginBottom: '8px' }} />
                <h4 style={{ fontSize: '0.92rem', fontWeight: 700, marginBottom: '4px' }}>
                  Fluxo 3D Calibrado
                </h4>
                <p style={{ fontSize: '0.79rem', color: 'var(--text-muted)', lineHeight: 1.45 }}>
                  Upload segmentado para malhas .STL, .PLY e .OBJ sem gargalos de tamanho.
                </p>
              </div>

              <div className="glass-panel" style={{ padding: '16px' }}>
                <Shield size={20} color="var(--emerald-success)" style={{ marginBottom: '8px' }} />
                <h4 style={{ fontSize: '0.92rem', fontWeight: 700, marginBottom: '4px' }}>
                  Governança & LGPD
                </h4>
                <p style={{ fontSize: '0.79rem', color: 'var(--text-muted)', lineHeight: 1.45 }}>
                  RBAC granular por vínculo, anonimização e trilha de auditoria imutável.
                </p>
              </div>
            </div>
          </div>

          {/* Lado Direito: Formulário Limpo e Opaco (zero interferência visual) */}
          <div className="login-card-surface" style={{ padding: '36px' }}>
            <div style={{ marginBottom: '24px' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '10px' }}>
                <h2 style={{ fontSize: '1.38rem', fontWeight: 800, margin: 0 }}>
                  Acesso à Plataforma
                </h2>
                <FyAlignArc variant="mark" size={34} />
              </div>
              <p style={{ fontSize: '0.86rem', color: 'var(--text-muted)', lineHeight: 1.45 }}>
                Entre com o e-mail profissional e senha cadastrados na sua organização.
              </p>
            </div>

            {errorMessage && (
              <div
                role="alert"
                style={{
                  background: 'var(--badge-danger-bg)',
                  border: '1px solid var(--badge-danger-border)',
                  padding: '12px 14px',
                  borderRadius: 'var(--radius-sm)',
                  color: 'var(--badge-danger-text)',
                  fontSize: '0.84rem',
                  fontWeight: 500,
                  marginBottom: '18px',
                }}
              >
                {errorMessage}
              </div>
            )}

            <form onSubmit={handleLogin} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              <div>
                <label
                  htmlFor="login-email"
                  style={{
                    display: 'block',
                    fontSize: '0.82rem',
                    fontWeight: 600,
                    color: 'var(--text-secondary)',
                    marginBottom: '6px',
                  }}
                >
                  E-mail Profissional
                </label>
                <input
                  id="login-email"
                  type="email"
                  className="form-input"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="nome@clinica.com.br"
                  autoComplete="email"
                  required
                />
              </div>

              <div>
                <label
                  htmlFor="login-password"
                  style={{
                    display: 'block',
                    fontSize: '0.82rem',
                    fontWeight: 600,
                    color: 'var(--text-secondary)',
                    marginBottom: '6px',
                  }}
                >
                  Senha de Acesso
                </label>
                <input
                  id="login-password"
                  type="password"
                  className="form-input"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••••••"
                  autoComplete="current-password"
                  required
                />
              </div>

              <button
                type="submit"
                className="btn-primary"
                style={{ width: '100%', padding: '13px', marginTop: '6px' }}
                disabled={loading}
              >
                {loading ? (
                  'Validando credenciais...'
                ) : (
                  <>
                    <span>Entrar no Portal</span>
                    <ArrowRight size={17} />
                  </>
                )}
              </button>
            </form>

            {/* Acesso Inicial Administrador */}
            <div style={{ marginTop: '24px', paddingTop: '18px', borderTop: '1px solid var(--border-subtle)' }}>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '6px',
                  marginBottom: '10px',
                  fontSize: '0.78rem',
                  color: 'var(--text-muted)',
                  fontWeight: 500,
                }}
              >
                <UserCheck size={14} color="var(--cyan-primary)" />
                <span>Acesso Inicial (Administrador Matriz):</span>
              </div>

              <button
                type="button"
                className="btn-secondary"
                style={{
                  fontSize: '0.8rem',
                  padding: '10px 12px',
                  justifyContent: 'flex-start',
                  width: '100%',
                }}
                onClick={() => handleQuickLogin('admin@fyalign.com')}
              >
                <Lock size={14} color="var(--cyan-primary)" />
                <span>Preencher Administrador Geral (admin@fyalign.com)</span>
              </button>
            </div>
          </div>
        </div>
      </main>

      {/* Footer */}
      <footer
        style={{
          padding: '16px 24px',
          borderTop: '1px solid var(--border-subtle)',
          background: 'var(--bg-login-card)',
          display: 'flex',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: '12px',
          fontSize: '0.8rem',
          color: 'var(--text-dim)',
        }}
      >
        <div>© 2026 FyAlign. Precision Technology Platform — Portal Odontológico B2B.</div>
        <div style={{ display: 'flex', gap: '16px', flexWrap: 'wrap' }}>
          <a href="/terms" style={{ color: 'var(--text-muted)', textDecoration: 'none' }}>
            Termo de Consentimento TCLE
          </a>
          <a href="/privacy" style={{ color: 'var(--text-muted)', textDecoration: 'none' }}>
            Privacidade & LGPD
          </a>
          <span>Suporte Técnico: 0800 900 FYALIGN</span>
        </div>
      </footer>
    </div>
  );
}
