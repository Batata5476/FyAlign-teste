'use client';

import React, { useState } from 'react';
import {
  X,
  ExternalLink,
  Plus,
  Trash2,
  AlertCircle,
  CheckCircle2,
  ShieldCheck,
  Layers,
  Globe,
} from 'lucide-react';
import { FyAlignArc } from '@/components/visual/FyAlignArc';
import {
  ExternalPlatform,
  validateAndNormalizeExternalViewerUrl,
} from '@/lib/setup/externalPlanning';

interface IPRRow {
  stage: string;
  teeth: string;
  amountMm: string;
}

interface AttachmentRow {
  stage: string;
  toothFdi: string;
  type: string;
}

interface ExternalSetupLinkModalProps {
  isOpen: boolean;
  onClose: () => void;
  caseId: string;
  caseCode: string;
  nextVersion: number;
  onSuccess: () => void;
}

export function ExternalSetupLinkModal({
  isOpen,
  onClose,
  caseId,
  caseCode,
  nextVersion,
  onSuccess,
}: ExternalSetupLinkModalProps) {
  const [platform, setPlatform] = useState<ExternalPlatform>('NEMO3D');
  const [customPlatformName, setCustomPlatformName] = useState('');
  const [viewerUrl, setViewerUrl] = useState('');
  const [upperAligners, setUpperAligners] = useState('20');
  const [lowerAligners, setLowerAligners] = useState('20');
  const [iprRows, setIprRows] = useState<IPRRow[]>([]);
  const [attachmentRows, setAttachmentRows] = useState<AttachmentRow[]>([]);
  const [plannerComments, setPlannerComments] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  if (!isOpen) return null;

  const urlPreviewValidation = viewerUrl.trim()
    ? validateAndNormalizeExternalViewerUrl(viewerUrl)
    : null;

  const addIprRow = () => {
    setIprRows((prev) => [...prev, { stage: '1', teeth: '', amountMm: '0.2' }]);
  };

  const removeIprRow = (index: number) => {
    setIprRows((prev) => prev.filter((_, i) => i !== index));
  };

  const updateIprRow = (index: number, field: keyof IPRRow, value: string) => {
    setIprRows((prev) =>
      prev.map((row, i) => (i === index ? { ...row, [field]: value } : row))
    );
  };

  const addAttachmentRow = () => {
    setAttachmentRows((prev) => [
      ...prev,
      { stage: '1', toothFdi: '', type: 'Retangular Vertical' },
    ]);
  };

  const removeAttachmentRow = (index: number) => {
    setAttachmentRows((prev) => prev.filter((_, i) => i !== index));
  };

  const updateAttachmentRow = (
    index: number,
    field: keyof AttachmentRow,
    value: string
  ) => {
    setAttachmentRows((prev) =>
      prev.map((row, i) => (i === index ? { ...row, [field]: value } : row))
    );
  };

  const resetForm = () => {
    setPlatform('NEMO3D');
    setCustomPlatformName('');
    setViewerUrl('');
    setUpperAligners('20');
    setLowerAligners('20');
    setIprRows([]);
    setAttachmentRows([]);
    setPlannerComments('');
    setErrorMsg(null);
  };

  const handleClose = () => {
    if (submitting) return;
    setErrorMsg(null);
    onClose();
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (platform === 'OTHER' && customPlatformName.trim().length < 2) {
      setErrorMsg('Informe o nome da plataforma externa (mínimo 2 caracteres).');
      return;
    }

    const urlCheck = validateAndNormalizeExternalViewerUrl(viewerUrl);
    if (!urlCheck.valid || !urlCheck.normalizedUrl) {
      setErrorMsg(urlCheck.error || 'Informe um link HTTPS válido.');
      return;
    }

    const upperCount = Number(upperAligners);
    const lowerCount = Number(lowerAligners);
    if (
      !Number.isInteger(upperCount) ||
      upperCount < 0 ||
      !Number.isInteger(lowerCount) ||
      lowerCount < 0 ||
      (upperCount === 0 && lowerCount === 0)
    ) {
      setErrorMsg('Informe quantidades válidas de alinhadores (ao menos 1 superior ou inferior).');
      return;
    }

    const iprSchedule = iprRows
      .filter((r) => r.teeth.trim().length > 0)
      .map((r) => ({
        stage: Number(r.stage) || 0,
        teeth: r.teeth.trim(),
        amountMm: Number(r.amountMm.replace(',', '.')) || 0,
      }));

    const attachmentSchedule = attachmentRows
      .filter((r) => r.toothFdi.trim().length > 0)
      .map((r) => ({
        stage: Number(r.stage) || 0,
        toothFdi: r.toothFdi.trim(),
        type: r.type.trim(),
      }));

    setSubmitting(true);
    try {
      const res = await fetch(`/api/cases/${caseId}/setups`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          externalPlatform: platform,
          externalPlatformName: platform === 'OTHER' ? customPlatformName.trim() : null,
          externalViewerUrl: urlCheck.normalizedUrl,
          upperAlignersCount: upperCount,
          lowerAlignersCount: lowerCount,
          iprSchedule,
          attachmentSchedule,
          plannerComments: plannerComments.trim() || null,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Falha ao publicar planejamento externo.');
      }

      resetForm();
      onSuccess();
      onClose();
    } catch (err: any) {
      setErrorMsg(err.message || 'Erro de comunicação ao publicar setup.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 1000,
        background: 'rgba(6, 16, 31, 0.72)',
        backdropFilter: 'blur(6px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '16px',
      }}
    >
      <div
        className="glass-panel-elevated"
        style={{
          width: '100%',
          maxWidth: '720px',
          maxHeight: '92vh',
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
        }}
      >
        {/* Cabeçalho */}
        <div
          style={{
            padding: '18px 24px',
            borderBottom: '1px solid var(--border-subtle)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '12px',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
            <FyAlignArc variant="mark" size={34} />
            <div>
              <h3 style={{ fontSize: '1.08rem', fontWeight: 700, margin: 0, color: 'var(--text-main)' }}>
                Publicar Setup Virtual — v{nextVersion}
              </h3>
              <p style={{ fontSize: '0.79rem', color: 'var(--text-muted)', margin: '2px 0 0' }}>
                Caso <strong style={{ color: 'var(--cyan-primary)' }}>{caseCode}</strong> · Planejamento externo versionado
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleClose}
            disabled={submitting}
            aria-label="Fechar modal"
            style={{
              background: 'transparent',
              border: 'none',
              color: 'var(--text-muted)',
              cursor: 'pointer',
              padding: '6px',
              borderRadius: '8px',
            }}
          >
            <X size={20} />
          </button>
        </div>

        {/* Corpo com scroll */}
        <form
          onSubmit={handleSubmit}
          style={{
            display: 'flex',
            flexDirection: 'column',
            flex: 1,
            minHeight: 0,
          }}
        >
          <div
            style={{
              padding: '22px 24px',
              overflowY: 'auto',
              display: 'flex',
              flexDirection: 'column',
              gap: '20px',
              flex: 1,
            }}
          >
            {/* Aviso de imutabilidade de versão */}
            <div
              style={{
                display: 'flex',
                alignItems: 'flex-start',
                gap: '10px',
                padding: '11px 14px',
                borderRadius: 'var(--radius-sm)',
                background: 'var(--info-bg)',
                border: '1px solid var(--info-border)',
                fontSize: '0.8rem',
                color: 'var(--info-text)',
                lineHeight: 1.45,
              }}
            >
              <ShieldCheck size={16} style={{ flexShrink: 0, marginTop: '1px' }} />
              <span>
                Esta publicação criará uma <strong>nova versão imutável (v{nextVersion})</strong>, preservando o histórico das versões anteriores e notificando o cirurgião-dentista para revisão externa.
              </span>
            </div>

            {errorMsg && (
              <div
                role="alert"
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '8px',
                  padding: '11px 14px',
                  borderRadius: 'var(--radius-sm)',
                  background: 'var(--badge-danger-bg)',
                  border: '1px solid var(--badge-danger-border)',
                  color: 'var(--badge-danger-text)',
                  fontSize: '0.83rem',
                  fontWeight: 500,
                }}
              >
                <AlertCircle size={16} style={{ flexShrink: 0 }} />
                <span>{errorMsg}</span>
              </div>
            )}

            {/* Plataforma Externa */}
            <div>
              <label
                style={{
                  display: 'block',
                  fontSize: '0.82rem',
                  fontWeight: 600,
                  color: 'var(--text-secondary)',
                  marginBottom: '8px',
                }}
              >
                Plataforma de Planejamento *
              </label>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                {(
                  [
                    {
                      id: 'NEMO3D' as ExternalPlatform,
                      title: 'Nemo3D',
                      desc: 'Planejamento via NemoSmile / Nemo3D',
                    },
                    {
                      id: 'OTHER' as ExternalPlatform,
                      title: 'Outra plataforma',
                      desc: 'Integração por URL HTTPS personalizada',
                    },
                  ]
                ).map((item) => {
                  const selected = platform === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setPlatform(item.id)}
                      style={{
                        textAlign: 'left',
                        padding: '12px 14px',
                        borderRadius: 'var(--radius-sm)',
                        border: selected
                          ? '1.5px solid var(--cyan-primary)'
                          : '1px solid var(--border-card)',
                        background: selected ? 'var(--badge-setup-bg)' : 'var(--input-bg)',
                        cursor: 'pointer',
                        transition: 'border-color 0.16s ease, background-color 0.16s ease',
                      }}
                    >
                      <div
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          marginBottom: '3px',
                        }}
                      >
                        <span
                          style={{
                            fontSize: '0.9rem',
                            fontWeight: 700,
                            color: selected ? 'var(--cyan-primary)' : 'var(--text-main)',
                          }}
                        >
                          {item.title}
                        </span>
                        <Globe
                          size={15}
                          color={selected ? 'var(--cyan-primary)' : 'var(--text-dim)'}
                        />
                      </div>
                      <span style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>
                        {item.desc}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Nome da plataforma quando OTHER */}
            {platform === 'OTHER' && (
              <div>
                <label
                  htmlFor="ext-platform-name"
                  style={{
                    display: 'block',
                    fontSize: '0.82rem',
                    fontWeight: 600,
                    color: 'var(--text-secondary)',
                    marginBottom: '6px',
                  }}
                >
                  Nome da Plataforma *
                </label>
                <input
                  id="ext-platform-name"
                  type="text"
                  required
                  className="form-input"
                  value={customPlatformName}
                  onChange={(e) => setCustomPlatformName(e.target.value)}
                  placeholder="Ex: ArchForm, OnyxCeph, 3Shape Clear Aligner Studio"
                  maxLength={80}
                />
              </div>
            )}

            {/* Link HTTPS do planejamento */}
            <div>
              <label
                htmlFor="ext-viewer-url"
                style={{
                  display: 'block',
                  fontSize: '0.82rem',
                  fontWeight: 600,
                  color: 'var(--text-secondary)',
                  marginBottom: '6px',
                }}
              >
                Link do Planejamento (HTTPS) *
              </label>
              <input
                id="ext-viewer-url"
                type="url"
                required
                className="form-input"
                value={viewerUrl}
                onChange={(e) => setViewerUrl(e.target.value)}
                placeholder="https://nemo3d.com/plan/..."
              />
              {urlPreviewValidation && (
                <div
                  style={{
                    marginTop: '6px',
                    fontSize: '0.76rem',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '6px',
                    color: urlPreviewValidation.valid
                      ? 'var(--success-text)'
                      : 'var(--danger-text)',
                  }}
                >
                  {urlPreviewValidation.valid ? (
                    <>
                      <CheckCircle2 size={13} />
                      <span>Link HTTPS válido e pronto para publicação.</span>
                    </>
                  ) : (
                    <>
                      <AlertCircle size={13} />
                      <span>{urlPreviewValidation.error}</span>
                    </>
                  )}
                </div>
              )}
            </div>

            {/* Quantidades de alinhadores */}
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '14px' }}>
              <div>
                <label
                  htmlFor="ext-upper-count"
                  style={{
                    display: 'block',
                    fontSize: '0.82rem',
                    fontWeight: 600,
                    color: 'var(--text-secondary)',
                    marginBottom: '6px',
                  }}
                >
                  Alinhadores Superiores *
                </label>
                <input
                  id="ext-upper-count"
                  type="number"
                  min={0}
                  max={200}
                  required
                  className="form-input"
                  value={upperAligners}
                  onChange={(e) => setUpperAligners(e.target.value)}
                />
              </div>

              <div>
                <label
                  htmlFor="ext-lower-count"
                  style={{
                    display: 'block',
                    fontSize: '0.82rem',
                    fontWeight: 600,
                    color: 'var(--text-secondary)',
                    marginBottom: '6px',
                  }}
                >
                  Alinhadores Inferiores *
                </label>
                <input
                  id="ext-lower-count"
                  type="number"
                  min={0}
                  max={200}
                  required
                  className="form-input"
                  value={lowerAligners}
                  onChange={(e) => setLowerAligners(e.target.value)}
                />
              </div>
            </div>

            {/* Cronograma de IPR */}
            <div
              style={{
                padding: '14px',
                borderRadius: 'var(--radius-sm)',
                border: '1px solid var(--border-subtle)',
                background: 'var(--btn-ghost-bg)',
              }}
            >
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  marginBottom: iprRows.length > 0 ? '10px' : 0,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '7px' }}>
                  <Layers size={15} color="var(--cyan-primary)" />
                  <span style={{ fontSize: '0.84rem', fontWeight: 700, color: 'var(--text-main)' }}>
                    Cronograma de IPR (Opcional)
                  </span>
                </div>
                <button
                  type="button"
                  onClick={addIprRow}
                  className="btn-secondary"
                  style={{ padding: '5px 10px', fontSize: '0.76rem' }}
                >
                  <Plus size={13} />
                  <span>Adicionar IPR</span>
                </button>
              </div>

              {iprRows.map((row, idx) => (
                <div
                  key={idx}
                  style={{
                    display: 'grid',
                    gridTemplateColumns: '90px 1fr 100px 36px',
                    gap: '8px',
                    marginTop: '8px',
                    alignItems: 'center',
                  }}
                >
                  <input
                    type="number"
                    min={0}
                    className="form-input"
                    style={{ minHeight: '38px', padding: '6px 10px', fontSize: '0.82rem' }}
                    placeholder="Estágio"
                    value={row.stage}
                    onChange={(e) => updateIprRow(idx, 'stage', e.target.value)}
                  />
                  <input
                    type="text"
                    className="form-input"
                    style={{ minHeight: '38px', padding: '6px 10px', fontSize: '0.82rem' }}
                    placeholder="Contato (ex: 11-21)"
                    value={row.teeth}
                    onChange={(e) => updateIprRow(idx, 'teeth', e.target.value)}
                  />
                  <input
                    type="number"
                    step="0.1"
                    min="0.1"
                    max="1.0"
                    className="form-input"
                    style={{ minHeight: '38px', padding: '6px 10px', fontSize: '0.82rem' }}
                    placeholder="mm"
                    value={row.amountMm}
                    onChange={(e) => updateIprRow(idx, 'amountMm', e.target.value)}
                  />
                  <button
                    type="button"
                    onClick={() => removeIprRow(idx)}
                    aria-label="Remover IPR"
                    style={{
                      background: 'transparent',
                      border: 'none',
                      color: 'var(--danger-text)',
                      cursor: 'pointer',
                      padding: '6px',
                    }}
                  >
                    <Trash2 size={15} />
                  </button>
                </div>
              ))}
            </div>

            {/* Cronograma de Attachments */}
            <div
              style={{
                padding: '14px',
                borderRadius: 'var(--radius-sm)',
                border: '1px solid var(--border-subtle)',
                background: 'var(--btn-ghost-bg)',
              }}
            >
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  marginBottom: attachmentRows.length > 0 ? '10px' : 0,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '7px' }}>
                  <Layers size={15} color="var(--cyan-primary)" />
                  <span style={{ fontSize: '0.84rem', fontWeight: 700, color: 'var(--text-main)' }}>
                    Cronograma de Attachments (Opcional)
                  </span>
                </div>
                <button
                  type="button"
                  onClick={addAttachmentRow}
                  className="btn-secondary"
                  style={{ padding: '5px 10px', fontSize: '0.76rem' }}
                >
                  <Plus size={13} />
                  <span>Adicionar Attachment</span>
                </button>
              </div>

              {attachmentRows.map((row, idx) => (
                <div
                  key={idx}
                  style={{
                    display: 'grid',
                    gridTemplateColumns: '90px 95px 1fr 36px',
                    gap: '8px',
                    marginTop: '8px',
                    alignItems: 'center',
                  }}
                >
                  <input
                    type="number"
                    min={0}
                    className="form-input"
                    style={{ minHeight: '38px', padding: '6px 10px', fontSize: '0.82rem' }}
                    placeholder="Estágio"
                    value={row.stage}
                    onChange={(e) => updateAttachmentRow(idx, 'stage', e.target.value)}
                  />
                  <input
                    type="text"
                    className="form-input"
                    style={{ minHeight: '38px', padding: '6px 10px', fontSize: '0.82rem' }}
                    placeholder="FDI (ex: 14)"
                    value={row.toothFdi}
                    onChange={(e) => updateAttachmentRow(idx, 'toothFdi', e.target.value)}
                  />
                  <input
                    type="text"
                    className="form-input"
                    style={{ minHeight: '38px', padding: '6px 10px', fontSize: '0.82rem' }}
                    placeholder="Tipo (ex: Retangular Vertical)"
                    value={row.type}
                    onChange={(e) => updateAttachmentRow(idx, 'type', e.target.value)}
                  />
                  <button
                    type="button"
                    onClick={() => removeAttachmentRow(idx)}
                    aria-label="Remover attachment"
                    style={{
                      background: 'transparent',
                      border: 'none',
                      color: 'var(--danger-text)',
                      cursor: 'pointer',
                      padding: '6px',
                    }}
                  >
                    <Trash2 size={15} />
                  </button>
                </div>
              ))}
            </div>

            {/* Observações do planejador */}
            <div>
              <label
                htmlFor="ext-planner-comments"
                style={{
                  display: 'block',
                  fontSize: '0.82rem',
                  fontWeight: 600,
                  color: 'var(--text-secondary)',
                  marginBottom: '6px',
                }}
              >
                Observações do Planejador (Opcional)
              </label>
              <textarea
                id="ext-planner-comments"
                className="form-input"
                rows={3}
                value={plannerComments}
                onChange={(e) => setPlannerComments(e.target.value)}
                placeholder="Ex: Alinhamento anterior com IPR no estágio 3; attachments em pré-molares para retenção e extrusão controlada."
                style={{ resize: 'vertical' }}
              />
            </div>
          </div>

          {/* Rodapé */}
          <div
            style={{
              padding: '16px 24px',
              borderTop: '1px solid var(--border-subtle)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'flex-end',
              gap: '10px',
            }}
          >
            <button
              type="button"
              onClick={handleClose}
              disabled={submitting}
              className="btn-secondary"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="btn-primary"
            >
              <ExternalLink size={16} />
              <span>{submitting ? 'Publicando...' : `Publicar Setup v${nextVersion}`}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
