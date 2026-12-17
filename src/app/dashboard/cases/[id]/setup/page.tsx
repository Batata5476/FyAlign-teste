'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { useRouter, useParams } from 'next/navigation';
import { CaseChatModal } from '@/components/chat/CaseChatModal';
import { SetupApprovalModal } from '@/components/approval/SetupApprovalModal';
import { ExternalSetupLinkModal } from '@/components/setup/ExternalSetupLinkModal';
import { FyAlignArc } from '@/components/visual/FyAlignArc';
import { useAuth } from '@/lib/auth/AuthContext';
import {
  formatDisplayExternalUrl,
  getExternalPlatformLabel,
  validateAndNormalizeExternalViewerUrl,
} from '@/lib/setup/externalPlanning';
import {
  ArrowLeft,
  CheckCircle2,
  Clock,
  MessageSquare,
  AlertCircle,
  RotateCcw,
  History,
  ExternalLink,
  ShieldCheck,
  Plus,
  Layers,
  FileText,
  Globe,
} from 'lucide-react';

export default function CaseSetupExternalPage() {
  const router = useRouter();
  const params = useParams();
  const caseId = params.id as string;
  const { can, canAny } = useAuth();

  const canPublishSetup = canAny(['SETUP_CREATE', 'SETUP_PUBLISH']);
  const canRequestRevision = canAny(['SETUP_REJECT', 'SETUP_REVISION_REQUEST']);
  const canApproveSetupAction = can('SETUP_APPROVE');

  const [loading, setLoading] = useState(true);
  const [setupData, setSetupData] = useState<any>(null);
  const [selectedSetupIndex, setSelectedSetupIndex] = useState(0);

  // Modais
  const [chatOpen, setChatOpen] = useState(false);
  const [approvalModalMode, setApprovalModalMode] = useState<'APPROVE' | 'REJECT' | null>(null);
  const [publishModalOpen, setPublishModalOpen] = useState(false);

  const loadSetup = useCallback(async () => {
    try {
      const res = await fetch(`/api/cases/${caseId}/setups`);
      if (res.ok) {
        const data = await res.json();
        setSetupData(data);
        setSelectedSetupIndex(0);
      }
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  }, [caseId]);

  useEffect(() => {
    if (caseId) {
      loadSetup();
    }
  }, [caseId, loadSetup]);

  if (loading) {
    return (
      <div style={{ textAlign: 'center', padding: '72px 0' }}>
        <FyAlignArc
          variant="loader"
          size={128}
          label="Carregando Setup Virtual e histórico de planejamento..."
        />
      </div>
    );
  }

  if (!setupData || !setupData.setups || setupData.setups.length === 0) {
    return (
      <div
        className="glass-panel"
        style={{
          textAlign: 'center',
          padding: '56px 24px',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          gap: '14px',
        }}
      >
        <FyAlignArc variant="empty" size={136} />
        <p style={{ color: 'var(--text-main)', fontWeight: 700, margin: 0, fontSize: '1.08rem' }}>
          Nenhum Setup Virtual publicado para este caso no momento.
        </p>
        <p
          style={{
            color: 'var(--text-muted)',
            margin: '0 0 8px',
            fontSize: '0.86rem',
            maxWidth: '520px',
          }}
        >
          Quando o planejamento 3D estiver disponível no Nemo3D ou em outra plataforma externa, o
          laboratório publicará o link HTTPS aqui para revisão e aprovação clínica.
        </p>
        <div style={{ display: 'flex', gap: '12px', justifyContent: 'center', flexWrap: 'wrap' }}>
          <button
            onClick={() => router.push(`/dashboard/cases/${caseId}`)}
            className="btn-secondary"
          >
            <ArrowLeft size={15} />
            <span>Voltar para Ficha 360°</span>
          </button>
          {canPublishSetup && (
            <button
              id="btn-publish-external-setup-empty"
              onClick={() => setPublishModalOpen(true)}
              className="btn-primary"
            >
              <Plus size={16} />
              <span>Publicar Setup v1 (Link Externo)</span>
            </button>
          )}
        </div>

        {canPublishSetup && (
          <ExternalSetupLinkModal
            isOpen={publishModalOpen}
            onClose={() => setPublishModalOpen(false)}
            caseId={caseId}
            caseCode={setupData?.caseCode || 'Caso'}
            nextVersion={1}
            onSuccess={loadSetup}
          />
        )}
      </div>
    );
  }

  const activeSetup = setupData.setups[selectedSetupIndex] || setupData.setups[0];
  const latestVersionNumber = setupData.setups[0]?.versionNumber || activeSetup.versionNumber;
  const isLatestVersion = selectedSetupIndex === 0;
  const isApproved = activeSetup.status === 'APPROVED';
  const isRejected = activeSetup.status === 'REJECTED';
  const isAwaitingDecision = activeSetup.status === 'PUBLISHED';

  const platformLabel =
    activeSetup.externalPlatformLabel ||
    getExternalPlatformLabel(activeSetup.externalPlatform, activeSetup.externalPlatformName);

  const safeExternalUrlCheck = activeSetup.externalViewerUrl
    ? validateAndNormalizeExternalViewerUrl(activeSetup.externalViewerUrl)
    : { valid: false };
  const safeExternalUrl = safeExternalUrlCheck.valid
    ? safeExternalUrlCheck.normalizedUrl
    : null;

  const iprList = Array.isArray(activeSetup.iprSchedule) ? activeSetup.iprSchedule : [];
  const attList = Array.isArray(activeSetup.attachmentSchedule)
    ? activeSetup.attachmentSchedule
      : [];

  const patientDisplay =
    setupData.patient?.fullName || setupData.patient?.patientCode || 'Paciente';

  return (
    <div style={{ maxWidth: '1080px', margin: '0 auto', display: 'flex', flexDirection: 'column', gap: '20px' }}>
      {/* Barra Superior de Navegação e Ações do Laboratório */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: '12px',
        }}
      >
        <button
          onClick={() => router.push(`/dashboard/cases/${caseId}`)}
          className="btn-secondary"
          style={{ padding: '8px 14px', fontSize: '0.84rem' }}
        >
          <ArrowLeft size={15} />
          <span>Voltar para Ficha 360°</span>
        </button>

        <div style={{ display: 'flex', gap: '10px', alignItems: 'center', flexWrap: 'wrap' }}>
          {/* Seletor de Versão Histórica */}
          {setupData.setups.length > 1 && (
            <div
              className="glass-panel"
              style={{
                padding: '6px 12px',
                display: 'flex',
                alignItems: 'center',
                gap: '8px',
                borderRadius: 'var(--radius-sm)',
              }}
            >
              <History size={15} color="var(--cyan-primary)" />
              <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)', fontWeight: 600 }}>
                Versão:
              </span>
              <select
                value={selectedSetupIndex}
                onChange={(e) => setSelectedSetupIndex(Number(e.target.value))}
                style={{
                  background: 'transparent',
                  color: 'var(--cyan-primary)',
                  border: 'none',
                  fontSize: '0.84rem',
                  fontWeight: 700,
                  cursor: 'pointer',
                  outline: 'none',
                }}
              >
                {setupData.setups.map((s: any, idx: number) => (
                  <option key={s.id} value={idx}>
                    v{s.versionNumber} · {s.status}
                  </option>
                ))}
              </select>
            </div>
          )}

          <button
            type="button"
            onClick={() => setChatOpen(true)}
            className="btn-secondary"
            style={{ padding: '8px 14px', fontSize: '0.84rem' }}
          >
            <MessageSquare size={15} color="var(--cyan-primary)" />
            <span>Chat Clínico</span>
          </button>

          {canPublishSetup && (
            <button
              id="btn-publish-external-setup"
              type="button"
              onClick={() => setPublishModalOpen(true)}
              className="btn-primary"
              style={{ padding: '8px 16px', fontSize: '0.84rem' }}
            >
              <Plus size={15} />
              <span>Publicar Nova Versão (v{latestVersionNumber + 1})</span>
            </button>
          )}
        </div>
      </div>

      {/* Cabeçalho Principal — Identidade FyAlign / Planejamento */}
      <div className="glass-panel" style={{ padding: '24px 28px' }}>
        <div
          style={{
            display: 'flex',
            alignItems: 'flex-start',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '16px',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'flex-start', gap: '14px' }}>
            <FyAlignArc variant="mark" size={40} />
            <div>
              <div
                style={{
                  fontSize: '0.7rem',
                  fontWeight: 700,
                  letterSpacing: '0.16em',
                  textTransform: 'uppercase',
                  color: 'var(--cyan-primary)',
                  marginBottom: '4px',
                }}
              >
                FYALIGN / PLANEJAMENTO
              </div>
              <h1 style={{ fontSize: '1.6rem', fontWeight: 800, margin: '0 0 4px', color: 'var(--text-main)' }}>
                Setup Virtual
              </h1>
              <p style={{ fontSize: '0.9rem', color: 'var(--text-muted)', margin: 0 }}>
                Caso{' '}
                <strong style={{ color: 'var(--text-main)', fontFamily: 'monospace' }}>
                  {setupData.caseCode}
                </strong>{' '}
                · Setup v{activeSetup.versionNumber} · Paciente:{' '}
                <strong style={{ color: 'var(--text-main)' }}>{patientDisplay}</strong>
              </p>
              <p style={{ fontSize: '0.8rem', color: 'var(--text-dim)', margin: '4px 0 0' }}>
                Responsável clínico: Dr(a). {setupData.doctor?.fullName || 'Não informado'}
                {setupData.doctor?.professionalIdCro
                  ? ` (${setupData.doctor.professionalIdCro})`
                  : ''}
              </p>
            </div>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: '8px' }}>
            {isApproved ? (
              <span className="badge badge-approved">
                <CheckCircle2 size={13} /> Aprovado
              </span>
            ) : isRejected ? (
              <span className="badge badge-danger">
                <AlertCircle size={13} /> Ajuste solicitado
              </span>
            ) : (
              <span className="badge badge-warning">
                <Clock size={13} /> Aguardando aprovação
              </span>
            )}
            <span className="badge badge-setup-ready" style={{ boxShadow: 'none' }}>
              <Globe size={12} /> Planejamento externo
            </span>
          </div>
        </div>

        {!isLatestVersion && (
          <div
            style={{
              marginTop: '16px',
              padding: '10px 14px',
              borderRadius: 'var(--radius-sm)',
              background: 'var(--badge-warning-bg)',
              border: '1px solid var(--badge-warning-border)',
              color: 'var(--badge-warning-text)',
              fontSize: '0.82rem',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: '8px',
            }}
          >
            <span>
              Você está consultando a versão histórica <strong>v{activeSetup.versionNumber}</strong>. A versão mais recente é a <strong>v{latestVersionNumber}</strong>.
            </span>
            <button
              type="button"
              onClick={() => setSelectedSetupIndex(0)}
              className="btn-secondary"
              style={{ padding: '4px 10px', fontSize: '0.76rem' }}
            >
              Ir para v{latestVersionNumber}
            </button>
          </div>
        )}
      </div>

      {/* Card Principal: Plataforma de Planejamento Externo */}
      <div className="glass-panel" style={{ padding: '24px 28px' }}>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '12px',
            marginBottom: '16px',
          }}
        >
          <span
            style={{
              fontSize: '0.75rem',
              fontWeight: 700,
              letterSpacing: '0.08em',
              textTransform: 'uppercase',
              color: 'var(--text-muted)',
            }}
          >
            Plataforma de Planejamento
          </span>
          <span
            style={{
              fontSize: '0.74rem',
              fontWeight: 700,
              padding: '3px 10px',
              borderRadius: '999px',
              background: 'var(--badge-approved-bg)',
              color: 'var(--badge-approved-text)',
              border: '1px solid var(--badge-approved-border)',
            }}
          >
            Publicado
            {activeSetup.externalPublishedAt
              ? ` · ${new Date(activeSetup.externalPublishedAt).toLocaleDateString('pt-BR')}`
              : ''}
          </span>
        </div>

        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '20px',
            padding: '20px',
            borderRadius: 'var(--radius-md)',
            background: 'var(--btn-ghost-bg)',
            border: '1px solid var(--border-subtle)',
          }}
        >
          <div style={{ minWidth: 0, flex: '1 1 300px' }}>
            <h2
              style={{
                fontSize: '1.35rem',
                fontWeight: 800,
                color: 'var(--text-main)',
                margin: '0 0 4px',
              }}
            >
              {platformLabel}
            </h2>
            <p style={{ fontSize: '0.86rem', color: 'var(--text-muted)', margin: '0 0 10px' }}>
              Planejamento disponibilizado pelo laboratório
              {activeSetup.externalPublishedBy?.fullName
                ? ` por ${activeSetup.externalPublishedBy.fullName}`
                : ''}
              .
            </p>
            {safeExternalUrl ? (
              <div
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px',
                  fontFamily: 'monospace',
                  fontSize: '0.8rem',
                  color: 'var(--cyan-primary)',
                  padding: '5px 10px',
                  borderRadius: '6px',
                  background: 'var(--bg-card)',
                  border: '1px solid var(--border-subtle)',
                  maxWidth: '100%',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                }}
              >
                <Globe size={13} />
                <span>{formatDisplayExternalUrl(safeExternalUrl)}</span>
              </div>
            ) : (
              <div
                style={{
                  fontSize: '0.82rem',
                  color: 'var(--warning-text)',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '6px',
                }}
              >
                <AlertCircle size={14} />
                <span>
                  Versão anterior sem link externo vinculado. Publique uma nova versão com link HTTPS.
                </span>
              </div>
            )}
          </div>

          {safeExternalUrl && (
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: '6px' }}>
              <a
                href={safeExternalUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="btn-primary"
                style={{ padding: '12px 22px', fontSize: '0.92rem' }}
              >
                <span>Abrir planejamento 3D</span>
                <ExternalLink size={16} />
              </a>
              <span style={{ fontSize: '0.73rem', color: 'var(--text-dim)' }}>
                Abre em nova aba na plataforma externa
              </span>
            </div>
          )}
        </div>
      </div>

      {/* Métricas de Alinhadores (Superior e Inferior) */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '16px' }}>
        <div className="glass-panel" style={{ padding: '20px 24px' }}>
          <span
            style={{
              fontSize: '0.78rem',
              fontWeight: 600,
              color: 'var(--text-muted)',
              textTransform: 'uppercase',
              letterSpacing: '0.05em',
            }}
          >
            Alinhadores superiores
          </span>
          <div
            style={{
              fontSize: '2.25rem',
              fontWeight: 800,
              color: 'var(--cyan-primary)',
              marginTop: '6px',
              lineHeight: 1.1,
            }}
          >
            {activeSetup.upperAlignersCount ?? 0}
          </div>
          <span style={{ fontSize: '0.78rem', color: 'var(--text-dim)' }}>
            Estágios planejados (Maxila)
          </span>
        </div>

        <div className="glass-panel" style={{ padding: '20px 24px' }}>
          <span
            style={{
              fontSize: '0.78rem',
              fontWeight: 600,
              color: 'var(--text-muted)',
              textTransform: 'uppercase',
              letterSpacing: '0.05em',
            }}
          >
            Alinhadores inferiores
          </span>
          <div
            style={{
              fontSize: '2.25rem',
              fontWeight: 800,
              color: 'var(--blue-vibrant)',
              marginTop: '6px',
              lineHeight: 1.1,
            }}
          >
            {activeSetup.lowerAlignersCount ?? 0}
          </div>
          <span style={{ fontSize: '0.78rem', color: 'var(--text-dim)' }}>
            Estágios planejados (Mandíbula)
          </span>
        </div>
      </div>

      {/* Informações Clínicas (IPR, Attachments e Observações) */}
      <div className="glass-panel" style={{ padding: '24px 28px', display: 'flex', flexDirection: 'column', gap: '20px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <FileText size={18} color="var(--cyan-primary)" />
          <h3 style={{ fontSize: '1.05rem', fontWeight: 700, margin: 0, color: 'var(--text-main)' }}>
            Informações Clínicas
          </h3>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '18px' }}>
          {/* Cronograma de IPR */}
          <div
            style={{
              padding: '16px',
              borderRadius: 'var(--radius-sm)',
              background: 'var(--btn-ghost-bg)',
              border: '1px solid var(--border-subtle)',
            }}
          >
            <h4
              style={{
                fontSize: '0.84rem',
                fontWeight: 700,
                color: 'var(--text-main)',
                margin: '0 0 10px',
                display: 'flex',
                alignItems: 'center',
                gap: '6px',
              }}
            >
              <Layers size={14} color="var(--cyan-primary)" />
              Cronograma de IPR ({iprList.length})
            </h4>
            {iprList.length === 0 ? (
              <p style={{ fontSize: '0.82rem', color: 'var(--text-muted)', margin: 0 }}>
                Nenhum desgaste interproximal (IPR) previsto nesta versão.
              </p>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                {iprList.map((item: any, i: number) => (
                  <div
                    key={i}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      padding: '8px 10px',
                      borderRadius: '6px',
                      background: 'var(--bg-card)',
                      border: '1px solid var(--border-subtle)',
                      fontSize: '0.82rem',
                    }}
                  >
                    <span style={{ fontWeight: 700, color: 'var(--text-main)' }}>
                      Contato {item.teeth}
                    </span>
                    <span style={{ color: 'var(--cyan-primary)', fontWeight: 700 }}>
                      {item.amountMm} mm · Estágio {item.stage}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Cronograma de Attachments */}
          <div
            style={{
              padding: '16px',
              borderRadius: 'var(--radius-sm)',
              background: 'var(--btn-ghost-bg)',
              border: '1px solid var(--border-subtle)',
            }}
          >
            <h4
              style={{
                fontSize: '0.84rem',
                fontWeight: 700,
                color: 'var(--text-main)',
                margin: '0 0 10px',
                display: 'flex',
                alignItems: 'center',
                gap: '6px',
              }}
            >
              <Layers size={14} color="var(--cyan-primary)" />
              Cronograma de Attachments ({attList.length})
            </h4>
            {attList.length === 0 ? (
              <p style={{ fontSize: '0.82rem', color: 'var(--text-muted)', margin: 0 }}>
                Nenhum attachment previsto nesta versão.
              </p>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                {attList.map((item: any, i: number) => (
                  <div
                    key={i}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      padding: '8px 10px',
                      borderRadius: '6px',
                      background: 'var(--bg-card)',
                      border: '1px solid var(--border-subtle)',
                      fontSize: '0.82rem',
                    }}
                  >
                    <span style={{ fontWeight: 700, color: 'var(--text-main)' }}>
                      Dente #{item.toothFdi} · {item.type}
                    </span>
                    <span style={{ color: 'var(--text-muted)', fontWeight: 600 }}>
                      Estágio {item.stage}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Observações do planejador */}
        <div
          style={{
            padding: '16px',
            borderRadius: 'var(--radius-sm)',
            background: 'var(--btn-ghost-bg)',
            border: '1px solid var(--border-subtle)',
          }}
        >
          <h4 style={{ fontSize: '0.84rem', fontWeight: 700, color: 'var(--text-main)', margin: '0 0 6px' }}>
            Observações do Planejador
          </h4>
          <p
            style={{
              fontSize: '0.85rem',
              color: 'var(--text-secondary)',
              lineHeight: 1.55,
              margin: 0,
              whiteSpace: 'pre-wrap',
            }}
          >
            {activeSetup.plannerComments || 'Nenhuma observação técnica adicional informada para esta versão.'}
          </p>
        </div>
      </div>

      {/* Card Decisão Clínica */}
      <div className="glass-panel" style={{ padding: '24px 28px' }}>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '12px',
            marginBottom: '12px',
          }}
        >
          <h3 style={{ fontSize: '1.05rem', fontWeight: 700, margin: 0, color: 'var(--text-main)' }}>
            Decisão Clínica
          </h3>
          <span
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
              fontSize: '0.76rem',
              fontWeight: 600,
              padding: '4px 10px',
              borderRadius: '999px',
              background: 'var(--info-bg)',
              color: 'var(--info-text)',
              border: '1px solid var(--info-border)',
            }}
          >
            <ShieldCheck size={13} />
            Aprovação vinculada ao CRO
          </span>
        </div>

        {isApproved ? (
          <div
            style={{
              padding: '14px 16px',
              borderRadius: 'var(--radius-sm)',
              background: 'var(--badge-approved-bg)',
              border: '1px solid var(--badge-approved-border)',
              color: 'var(--badge-approved-text)',
              fontSize: '0.86rem',
              display: 'flex',
              alignItems: 'center',
              gap: '10px',
            }}
          >
            <CheckCircle2 size={18} style={{ flexShrink: 0 }} />
            <div>
              <strong>Setup v{activeSetup.versionNumber} aprovado clinicamente.</strong>{' '}
              {activeSetup.approvedByDoctor?.fullName
                ? `Responsável: ${activeSetup.approvedByDoctor.fullName}${
                    activeSetup.approvedByDoctor.professionalIdCro
                      ? ` (${activeSetup.approvedByDoctor.professionalIdCro})`
                      : ''
                  }`
                : ''}
              {activeSetup.approvedAt
                ? ` em ${new Date(activeSetup.approvedAt).toLocaleString('pt-BR')}.`
                : '.'}
            </div>
          </div>
        ) : isRejected ? (
          <div
            style={{
              padding: '14px 16px',
              borderRadius: 'var(--radius-sm)',
              background: 'var(--badge-danger-bg)',
              border: '1px solid var(--badge-danger-border)',
              color: 'var(--badge-danger-text)',
              fontSize: '0.86rem',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: '10px',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <AlertCircle size={18} style={{ flexShrink: 0 }} />
              <span>
                Ajustes solicitados para o Setup v{activeSetup.versionNumber}. Consulte os detalhes no Chat Clínico e aguarde a próxima versão.
              </span>
            </div>
            <button
              type="button"
              onClick={() => setChatOpen(true)}
              className="btn-secondary"
              style={{ padding: '6px 12px', fontSize: '0.8rem' }}
            >
              Ver Chat Clínico
            </button>
          </div>
        ) : (
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: '16px',
            }}
          >
            <p
              style={{
                fontSize: '0.86rem',
                color: 'var(--text-muted)',
                margin: 0,
                maxWidth: '580px',
                lineHeight: 1.5,
              }}
            >
              O profissional deve acessar e revisar o planejamento na plataforma externa antes de
              emitir sua decisão. A aprovação gera automaticamente a Ordem de Produção vinculada ao
              caso.
            </p>

            <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
              {canRequestRevision && isAwaitingDecision && (
                <button
                  type="button"
                  onClick={() => setApprovalModalMode('REJECT')}
                  className="btn-secondary"
                  style={{
                    borderColor: 'var(--badge-danger-border)',
                    color: 'var(--badge-danger-text)',
                  }}
                >
                  <RotateCcw size={15} />
                  <span>Solicitar ajustes</span>
                </button>
              )}

              {canApproveSetupAction && isAwaitingDecision && (
                <button
                  type="button"
                  onClick={() => setApprovalModalMode('APPROVE')}
                  className="btn-primary"
                >
                  <CheckCircle2 size={15} />
                  <span>Aprovar Setup</span>
                </button>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Modal de Chat Clínico */}
      <CaseChatModal
        isOpen={chatOpen}
        onClose={() => setChatOpen(false)}
        caseId={caseId}
        caseCode={setupData.caseCode}
        patientName={
          setupData.patient?.fullName ||
          setupData.patient?.patientCode ||
          'Paciente Protegido (LGPD)'
        }
      />

      {/* Modal de Aprovação / Solicitação de Ajustes */}
      {approvalModalMode && (
        <SetupApprovalModal
          isOpen={!!approvalModalMode}
          mode={approvalModalMode}
          onClose={() => setApprovalModalMode(null)}
          caseId={caseId}
          setupId={activeSetup.id}
          setupVersion={activeSetup.versionNumber}
          upperCount={activeSetup.upperAlignersCount || 0}
          lowerCount={activeSetup.lowerAlignersCount || 0}
          doctorCro={setupData.doctor?.professionalIdCro || undefined}
          doctorName={setupData.doctor?.fullName || undefined}
          onSuccess={() => {
            setApprovalModalMode(null);
            loadSetup();
          }}
        />
      )}

      {/* Modal de Publicação de Novo Link Externo */}
      {canPublishSetup && (
        <ExternalSetupLinkModal
          isOpen={publishModalOpen}
          onClose={() => setPublishModalOpen(false)}
          caseId={caseId}
          caseCode={setupData.caseCode}
          nextVersion={latestVersionNumber + 1}
          onSuccess={loadSetup}
        />
      )}
    </div>
  );
}
