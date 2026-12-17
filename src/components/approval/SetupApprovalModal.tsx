'use client';

import React, { useEffect, useState } from 'react';
import {
  SETUP_APPROVAL_DECLARATION_TEXT,
  SETUP_APPROVAL_DECLARATION_VERSION,
} from '@/lib/setup/externalPlanning';

interface SetupApprovalModalProps {
  isOpen: boolean;
  onClose: () => void;
  caseId: string;
  setupId: string;
  setupVersion: number;
  upperCount: number;
  lowerCount: number;
  doctorCro?: string;
  doctorName?: string;
  onSuccess: () => void;
  mode: 'APPROVE' | 'REJECT';
}

export const SetupApprovalModal: React.FC<SetupApprovalModalProps> = ({
  isOpen,
  onClose,
  caseId,
  setupId,
  setupVersion,
  upperCount,
  lowerCount,
  doctorCro,
  doctorName,
  onSuccess,
  mode,
}) => {
  const [acceptTerms, setAcceptTerms] = useState(false);
  const [notes, setNotes] = useState('');
  const [rejectionReason, setRejectionReason] = useState('');
  const [requestedAdjustments, setRequestedAdjustments] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Vincula a confirmação exclusivamente à versão específica exibida (nunca reaproveita entre versões)
  useEffect(() => {
    setAcceptTerms(false);
    setErrorMsg(null);
  }, [setupId, setupVersion, isOpen, mode]);

  if (!isOpen) return null;

  const handleApprove = async () => {
    if (!acceptTerms) {
      setErrorMsg('É obrigatório assinalar o aceite da responsabilidade técnica clínica (RN-02).');
      return;
    }

    try {
      setLoading(true);
      setErrorMsg(null);
      const res = await fetch(`/api/cases/${caseId}/setups/${setupId}/approve`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          professionalAcceptance: true,
          acceptedSetupId: setupId,
          acceptedVersionNumber: setupVersion,
          declarationVersion: SETUP_APPROVAL_DECLARATION_VERSION,
          declarationText: SETUP_APPROVAL_DECLARATION_TEXT,
          clinicalNotes: notes,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Erro ao aprovar setup.');
      }

      onSuccess();
      onClose();
    } catch (err: any) {
      setErrorMsg(err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleReject = async () => {
    if (!rejectionReason.trim() || rejectionReason.trim().length < 10) {
      setErrorMsg('A justificativa técnica de ajuste deve conter pelo menos 10 caracteres explicativos.');
      return;
    }

    try {
      setLoading(true);
      setErrorMsg(null);
      const res = await fetch(`/api/cases/${caseId}/setups/${setupId}/reject`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          rejectionReason,
          requestedAdjustments,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Erro ao rejeitar setup.');
      }

      onSuccess();
      onClose();
    } catch (err: any) {
      setErrorMsg(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="approval-backdrop">
      <div className="approval-card">
        {mode === 'APPROVE' ? (
          <>
            <div className="modal-header-approve">
              <span className="badge-setup-v">Setup v{setupVersion}</span>
              <h2>Aprovação Formal de Tratamento & Início de Produção</h2>
              <p>Validação clínica do planejamento ortodôntico digital</p>
            </div>

            <div className="approval-body">
              <div className="summary-box">
                <div className="summary-item">
                  <span className="label">Alinhadores Superiores:</span>
                  <span className="value highlight">{upperCount} alinhadores</span>
                </div>
                <div className="summary-item">
                  <span className="label">Alinhadores Inferiores:</span>
                  <span className="value highlight">{lowerCount} alinhadores</span>
                </div>
                <div className="summary-item">
                  <span className="label">Cirurgião Responsável:</span>
                  <span className="value">{doctorName || 'Dr(a). Cirurgião-Dentista'}</span>
                </div>
                <div className="summary-item">
                  <span className="label">Registro Profissional CRO:</span>
                  <span className="value">{doctorCro || 'Ativo'}</span>
                </div>
              </div>

              <div className="alert-legal">
                ⚠️ <strong>Atenção (RN-03):</strong> Ao aprovar este Setup Virtual, esta versão será
                considerada imutável e uma Ordem de Produção (OP) será emitida automaticamente para o
                laboratório.
              </div>

              <div className="declaration-box">
                <div className="declaration-title">
                  Declaração de responsabilidade profissional
                </div>
                <label className="checkbox-legal">
                  <input
                    type="checkbox"
                    checked={acceptTerms}
                    onChange={(e) => setAcceptTerms(e.target.checked)}
                  />
                  <span>{SETUP_APPROVAL_DECLARATION_TEXT}</span>
                </label>
                <div className="declaration-binding">
                  Confirmação obrigatória e auditável vinculada exclusivamente ao Setup v{setupVersion}.
                </div>
              </div>

              <div className="notes-field">
                <label>Instruções ou observações finais para o laboratório (opcional):</label>
                <textarea
                  rows={2}
                  placeholder="Ex: Liberar guia de colagem de attachments junto ao alinhador #1..."
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                />
              </div>

              {errorMsg && <div className="error-box">{errorMsg}</div>}
            </div>

            <div className="approval-footer">
              <button className="btn-cancel" onClick={onClose} disabled={loading}>
                Voltar ao Setup Virtual
              </button>
              <button className="btn-confirm-approve" onClick={handleApprove} disabled={loading}>
                {loading ? 'Confirmando & Emitindo OP...' : 'Confirmar Aprovação & Emitir OP'}
              </button>
            </div>
          </>
        ) : (
          <>
            <div className="modal-header-reject">
              <span className="badge-setup-v">Setup v{setupVersion}</span>
              <h2>Solicitação de Ajuste Técnico no Setup</h2>
              <p>Aponte as alterações clínicas necessárias para a equipe de planejadores 3D</p>
            </div>

            <div className="approval-body">
              <div className="form-group">
                <label>Motivo clínico do ajuste (mínimo 10 caracteres)*:</label>
                <textarea
                  rows={3}
                  placeholder="Ex: A rotação prevista no elemento #21 parece agressiva para a velocidade biológica; favor reduzir para 1 grau por alinhador e acrescentar attachment biselado."
                  value={rejectionReason}
                  onChange={(e) => setRejectionReason(e.target.value)}
                />
              </div>

              <div className="form-group">
                <label>Ajustes adicionais sugeridos ou diretrizes de IPR:</label>
                <textarea
                  rows={2}
                  placeholder="Ex: Evitar IPR mesial no dente #33, transferir o desgaste para distal..."
                  value={requestedAdjustments}
                  onChange={(e) => setRequestedAdjustments(e.target.value)}
                />
              </div>

              {errorMsg && <div className="error-box">{errorMsg}</div>}
            </div>

            <div className="approval-footer">
              <button className="btn-cancel" onClick={onClose} disabled={loading}>
                Cancelar
              </button>
              <button className="btn-confirm-reject" onClick={handleReject} disabled={loading}>
                {loading ? 'Enviando...' : 'Rejeitar Setup & Solicitar v' + (setupVersion + 1)}
              </button>
            </div>
          </>
        )}
      </div>

      <style jsx>{`
        .approval-backdrop {
          position: fixed;
          top: 0;
          left: 0;
          right: 0;
          bottom: 0;
          background: rgba(10, 25, 47, 0.88);
          backdrop-filter: blur(10px);
          display: flex;
          align-items: center;
          justify-content: center;
          z-index: 9999;
          padding: 1rem;
        }
        .approval-card {
          width: 100%;
          max-width: 580px;
          background: var(--bg-card);
          border: 1px solid var(--border-hover);
          border-radius: 14px;
          box-shadow: var(--shadow-elevated);
          overflow: hidden;
        }
        .modal-header-approve {
          background: var(--badge-approved-bg);
          padding: 1.5rem;
          border-bottom: 1px solid var(--badge-approved-border);
        }
        .modal-header-reject {
          background: var(--badge-danger-bg);
          padding: 1.5rem;
          border-bottom: 1px solid var(--badge-danger-border);
        }
        .badge-setup-v {
          background: var(--badge-setup-bg);
          color: var(--badge-setup-text);
          border: 1px solid var(--badge-setup-border);
          font-size: 0.75rem;
          font-weight: 700;
          padding: 0.2rem 0.5rem;
          border-radius: 4px;
          display: inline-block;
          margin-bottom: 0.5rem;
        }
        h2 {
          font-size: 1.25rem;
          font-weight: 700;
          color: var(--text-main);
          margin: 0;
        }
        p {
          font-size: 0.85rem;
          color: var(--text-muted);
          margin: 0.3rem 0 0;
        }
        .approval-body {
          padding: 1.5rem;
        }
        .summary-box {
          background: var(--input-bg);
          border: 1px solid var(--border-subtle);
          border-radius: 8px;
          padding: 1rem;
          margin-bottom: 1rem;
          display: grid;
          grid-template-columns: 1fr 1fr;
          gap: 0.8rem;
        }
        .summary-item .label {
          display: block;
          font-size: 0.75rem;
          color: var(--text-muted);
        }
        .summary-item .value {
          font-size: 0.95rem;
          font-weight: 600;
          color: var(--text-main);
        }
        .summary-item .highlight {
          color: var(--emerald-success);
        }
        .alert-legal {
          background: var(--badge-warning-bg);
          border: 1px solid var(--badge-warning-border);
          border-radius: 8px;
          padding: 0.8rem;
          font-size: 0.82rem;
          color: var(--badge-warning-text);
          line-height: 1.45;
          margin-bottom: 1rem;
        }
        .declaration-box {
          background: var(--input-bg);
          border: 1px solid var(--border-subtle);
          border-radius: 10px;
          padding: 0.9rem 1rem;
          margin-bottom: 1rem;
        }
        .declaration-title {
          font-size: 0.78rem;
          font-weight: 700;
          letter-spacing: 0.02em;
          color: var(--text-main);
          margin-bottom: 0.55rem;
        }
        .checkbox-legal {
          display: flex;
          align-items: flex-start;
          gap: 0.6rem;
          font-size: 0.83rem;
          color: var(--text-secondary);
          cursor: pointer;
          margin-bottom: 0.55rem;
          line-height: 1.5;
          font-weight: 500;
        }
        .checkbox-legal input {
          margin-top: 0.2rem;
          flex-shrink: 0;
        }
        .declaration-binding {
          font-size: 0.74rem;
          color: var(--text-muted);
          padding-left: 1.45rem;
        }
        .notes-field, .form-group {
          margin-bottom: 1rem;
        }
        label {
          display: block;
          font-size: 0.8rem;
          color: var(--text-secondary);
          font-weight: 600;
          margin-bottom: 0.4rem;
        }
        textarea {
          width: 100%;
          background: var(--input-bg);
          border: 1px solid var(--input-border);
          border-radius: 8px;
          color: var(--input-text);
          padding: 0.7rem;
          font-size: 0.88rem;
          resize: vertical;
        }
        textarea:focus {
          outline: none;
          border-color: var(--cyan-primary);
          box-shadow: 0 0 0 3px var(--focus-ring);
        }
        .error-box {
          background: var(--badge-danger-bg);
          border: 1px solid var(--badge-danger-border);
          color: var(--badge-danger-text);
          padding: 0.6rem 0.8rem;
          border-radius: 6px;
          font-size: 0.8rem;
          margin-top: 0.5rem;
        }
        .approval-footer {
          padding: 1.2rem 1.5rem;
          background: var(--bg-surface);
          border-top: 1px solid var(--border-subtle);
          display: flex;
          justify-content: flex-end;
          gap: 0.8rem;
        }
        .btn-cancel {
          background: var(--btn-ghost-bg);
          border: 1px solid var(--btn-secondary-border);
          color: var(--text-main);
          padding: 0.6rem 1.2rem;
          border-radius: 8px;
          font-weight: 600;
          cursor: pointer;
        }
        .btn-confirm-approve {
          background: linear-gradient(135deg, #10b981, #059669);
          border: none;
          color: #fff;
          padding: 0.6rem 1.4rem;
          border-radius: 8px;
          font-weight: 700;
          cursor: pointer;
          box-shadow: 0 4px 12px rgba(16, 185, 129, 0.3);
        }
        .btn-confirm-reject {
          background: linear-gradient(135deg, #ef4444, #dc2626);
          border: none;
          color: #fff;
          padding: 0.6rem 1.4rem;
          border-radius: 8px;
          font-weight: 700;
          cursor: pointer;
        }
        .btn-confirm-approve:disabled, .btn-confirm-reject:disabled {
          opacity: 0.6;
          cursor: not-allowed;
        }
      `}</style>
    </div>
  );
};
