'use client';

import React, { useState } from 'react';
import { Lock, ArrowRight, UserCheck } from 'lucide-react';
import { ThemeToggle } from '@/components/ThemeToggle';
import { FyAlignArc } from '@/components/visual/FyAlignArc';
import { PasswordInput } from '@/components/ui/PasswordInput';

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
      {/* Cabeçalho Minimalista */}
      <header
        style={{
          padding: '16px 28px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '12px',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
          <FyAlignArc variant="mark" size={34} />
          <strong
            style={{
              color: 'var(--text-main)',
              fontSize: '1.15rem',
              fontWeight: 800,
              letterSpacing: '-0.03em',
            }}
          >
            FyAlign<span style={{ color: 'var(--cyan-primary)' }}>.</span>
          </strong>
        </div>

        <ThemeToggle variant="compact" />
      </header>

      {/* Container Central Limpo */}
      <main
        style={{
          flex: 1,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: '24px 20px',
        }}
      >
        <div
          className="login-split-grid"
          style={{
            width: '100%',
            maxWidth: '1020px',
            display: 'grid',
            gridTemplateColumns: '1.08fr 0.92fr',
            gap: '56px',
            alignItems: 'center',
          }}
        >
          {/* Lado Esquerdo: Identidade limpa e assinatura FyAlign Arc */}
          <div>
            <h1
              style={{
                fontSize: 'clamp(2.1rem, 3.8vw, 2.85rem)',
                fontWeight: 800,
                lineHeight: 1.12,
                letterSpacing: '-0.035em',
                color: 'var(--text-main)',
                marginBottom: '16px',
              }}
            >
              Planejamento Ortodôntico{' '}
              <span style={{ color: 'var(--cyan-primary)' }}>3D</span> de Alta Precisão.
            </h1>

            <p
              style={{
                fontSize: '1rem',
                color: 'var(--text-muted)',
                lineHeight: 1.65,
                marginBottom: '30px',
                maxWidth: '470px',
              }}
            >
              Envie exames clínicos, revise setups virtuais estágio a estágio e acompanhe cada
              tratamento em um único ambiente.
            </p>

            <div style={{ maxWidth: '380px' }}>
              <FyAlignArc variant="hero" size={380} />
            </div>
          </div>

          {/* Lado Direito: Formulário de Acesso Limpo */}
          <div className="login-card-surface" style={{ padding: '36px' }}>
            <div style={{ marginBottom: '24px' }}>
              <h2 style={{ fontSize: '1.38rem', fontWeight: 800, margin: '0 0 6px' }}>
                Entrar no FyAlign
              </h2>
              <p style={{ fontSize: '0.86rem', color: 'var(--text-muted)', margin: 0 }}>
                Acesse com seu e-mail profissional e senha.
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
                  E-mail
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
                  Senha
                </label>
                <PasswordInput
                  id="login-password"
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
                    <span>Entrar</span>
                    <ArrowRight size={17} />
                  </>
                )}
              </button>
            </form>

            {/* Acesso rápido Administrador mantido conforme solicitado */}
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
                <span>Acesso Administrador:</span>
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

      {/* Rodapé Discreto */}
      <footer
        style={{
          padding: '16px 28px',
          display: 'flex',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: '12px',
          fontSize: '0.78rem',
          color: 'var(--text-dim)',
        }}
      >
        <div>© 2026 FyAlign.</div>
        <div style={{ display: 'flex', gap: '18px' }}>
          <a href="/terms" style={{ color: 'var(--text-muted)', textDecoration: 'none' }}>
            Termos & TCLE
          </a>
          <a href="/privacy" style={{ color: 'var(--text-muted)', textDecoration: 'none' }}>
            Privacidade
          </a>
        </div>
      </footer>
    </div>
  );
}
