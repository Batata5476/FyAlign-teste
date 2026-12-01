'use client';

import React, { useEffect, useRef } from 'react';
import { ResolvedTheme, useTheme } from '@/lib/theme/ThemeContext';

export type PrecisionFlowIntensity = 'medium' | 'subtle' | 'geometry';

interface PrecisionFlowBackgroundProps {
  intensity?: PrecisionFlowIntensity;
}

interface ParticleNode {
  // Posição âncora normalizada (0..1) em malha organizada
  normX: number;
  normY: number;
  // Deslocamento dinâmico suave a partir da âncora
  offsetX: number;
  offsetY: number;
  vx: number;
  vy: number;
  // Profundidade pseudo-3D (0.35..1.0)
  depth: number;
  radius: number;
  phase: number;
  speed: number;
  shimmerPhase: number;
}

interface RGB {
  r: number;
  g: number;
  b: number;
}

interface ThemePalette {
  particlePrimary: RGB;
  particleSecondary: RGB;
  lineColor: RGB;
  cursorHalo: RGB;
  geometryGrid: RGB;
  particleAlphaScale: number;
  lineAlphaScale: number;
}

const LIGHT_PALETTE: ThemePalette = {
  // Teal translúcido e azul oceano sobre fundo azul-gelo
  particlePrimary: { r: 0, g: 125, b: 130 },
  particleSecondary: { r: 2, g: 132, b: 199 },
  lineColor: { r: 0, g: 125, b: 130 },
  cursorHalo: { r: 0, g: 125, b: 130 },
  geometryGrid: { r: 11, g: 27, b: 52 },
  particleAlphaScale: 0.72,
  lineAlphaScale: 0.56,
};

const DARK_PALETTE: ThemePalette = {
  // Ciano suave e azul luminoso sobre navy profundo
  particlePrimary: { r: 20, g: 212, b: 216 },
  particleSecondary: { r: 56, g: 189, b: 248 },
  lineColor: { r: 56, g: 189, b: 248 },
  cursorHalo: { r: 20, g: 212, b: 216 },
  geometryGrid: { r: 148, g: 179, b: 214 },
  particleAlphaScale: 0.88,
  lineAlphaScale: 0.68,
};

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function lerpRGB(current: RGB, target: RGB, t: number): RGB {
  return {
    r: lerp(current.r, target.r, t),
    g: lerp(current.g, target.g, t),
    b: lerp(current.b, target.b, t),
  };
}

function clonePalette(p: ThemePalette): ThemePalette {
  return {
    particlePrimary: { ...p.particlePrimary },
    particleSecondary: { ...p.particleSecondary },
    lineColor: { ...p.lineColor },
    cursorHalo: { ...p.cursorHalo },
    geometryGrid: { ...p.geometryGrid },
    particleAlphaScale: p.particleAlphaScale,
    lineAlphaScale: p.lineAlphaScale,
  };
}

function getIntensityWeight(mode: PrecisionFlowIntensity): {
  presence: number;
  cursorStrength: number;
  geometryPresence: number;
} {
  if (mode === 'medium') {
    return { presence: 0.92, cursorStrength: 1.0, geometryPresence: 0.25 };
  }
  if (mode === 'geometry') {
    return { presence: 0.34, cursorStrength: 0.28, geometryPresence: 0.95 };
  }
  return { presence: 0.3, cursorStrength: 0.22, geometryPresence: 0.08 };
}

/**
 * PrecisionFlowBackground — Motor proprietário visual do FyAlign 2.0.
 *
 * Regras estruturais:
 * - Puramente visual, sem dependências de negócio.
 * - Um único motor contínuo em requestAnimationFrame que NUNCA reinicia ao trocar o tema.
 * - Transição suave de paleta e intensidade via interpolação (lerp).
 * - Pausa automaticamente com aba em segundo plano e respeita prefers-reduced-motion.
 */
export function PrecisionFlowBackground({
  intensity = 'subtle',
}: PrecisionFlowBackgroundProps) {
  const { resolvedTheme } = useTheme();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  // Refs mutáveis lidas dentro do loop rAF para nunca reiniciar a simulação
  const targetThemeRef = useRef<ResolvedTheme>(resolvedTheme);
  const targetIntensityRef = useRef<PrecisionFlowIntensity>(intensity);

  useEffect(() => {
    targetThemeRef.current = resolvedTheme;
  }, [resolvedTheme]);

  useEffect(() => {
    targetIntensityRef.current = intensity;
  }, [intensity]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d', { alpha: true });
    if (!ctx) return;

    const reducedMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    const coarsePointerQuery = window.matchMedia('(pointer: coarse)');

    let isReducedMotion = reducedMotionQuery.matches;
    let isMobile = window.innerWidth < 768 || coarsePointerQuery.matches;
    let isDocumentHidden = document.hidden;

    let width = window.innerWidth;
    let height = window.innerHeight;
    let dpr = Math.min(window.devicePixelRatio || 1, 2);

    // Estado interpolado da paleta e intensidade
    let currentPalette: ThemePalette = clonePalette(
      targetThemeRef.current === 'dark' ? DARK_PALETTE : LIGHT_PALETTE
    );
    const initWeights = getIntensityWeight(targetIntensityRef.current);
    let currentPresence = initWeights.presence;
    let currentCursorStrength = initWeights.cursorStrength;
    let currentGeometryPresence = initWeights.geometryPresence;

    // Cursor suave (desabilitado no mobile)
    const pointer = { x: -9999, y: -9999, active: false };

    // Campo organizado de partículas (estrutura tridimensional harmônica, não caos aleatório)
    let particles: ParticleNode[] = [];

    const buildOrganizedField = () => {
      const cores = navigator.hardwareConcurrency || 4;
      const areaFactor = Math.min(1, (width * height) / (1440 * 900));
      const baseCols = isMobile ? 6 : cores <= 4 ? 9 : 11;
      const baseRows = isMobile ? 4 : cores <= 4 ? 6 : 7;

      const cols = Math.max(5, Math.round(baseCols * (0.75 + areaFactor * 0.25)));
      const rows = Math.max(4, Math.round(baseRows * (0.75 + areaFactor * 0.25)));

      const nextParticles: ParticleNode[] = [];
      let seed = 1337;
      const rand = () => {
        seed = (seed * 16807) % 2147483647;
        return (seed - 1) / 2147483646;
      };

      for (let row = 0; row < rows; row++) {
        for (let col = 0; col < cols; col++) {
          // Distribuição em malha com leve curvatura ortodôntica e micro-variação orgânica
          const u = (col + 0.5) / cols;
          const v = (row + 0.5) / rows;
          const archCurve = Math.sin(u * Math.PI) * 0.045;
          const jitterX = (rand() - 0.5) * (0.42 / cols);
          const jitterY = (rand() - 0.5) * (0.42 / rows);

          const depth = 0.38 + rand() * 0.62;
          nextParticles.push({
            normX: Math.min(0.98, Math.max(0.02, u + jitterX)),
            normY: Math.min(0.98, Math.max(0.02, v - archCurve + jitterY)),
            offsetX: 0,
            offsetY: 0,
            vx: 0,
            vy: 0,
            depth,
            radius: 1.15 + depth * 1.65,
            phase: u * Math.PI * 2 + v * Math.PI + rand() * 1.4,
            speed: 0.35 + depth * 0.45,
            shimmerPhase: rand() * Math.PI * 2,
          });
        }
      }
      particles = nextParticles;
    };

    const resizeCanvas = () => {
      width = window.innerWidth;
      height = window.innerHeight;
      isMobile = width < 768 || coarsePointerQuery.matches;
      dpr = Math.min(window.devicePixelRatio || 1, 2);

      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      buildOrganizedField();
      if (isReducedMotion) {
        renderFrame(performance.now(), true);
      }
    };

    const drawPrecisionGeometry = (
      palette: ThemePalette,
      geoAlpha: number
    ) => {
      if (geoAlpha <= 0.02) return;
      const g = palette.geometryGrid;
      const p = palette.particlePrimary;

      ctx.save();
      // Grade técnica discreta de referência
      const step = isMobile ? 72 : 96;
      ctx.strokeStyle = `rgba(${g.r | 0}, ${g.g | 0}, ${g.b | 0}, ${(0.045 * geoAlpha).toFixed(3)})`;
      ctx.lineWidth = 1;

      ctx.beginPath();
      for (let x = step; x < width; x += step) {
        ctx.moveTo(x, 0);
        ctx.lineTo(x, height);
      }
      for (let y = step; y < height; y += step) {
        ctx.moveTo(0, y);
        ctx.lineTo(width, y);
      }
      ctx.stroke();

      // Arco ortodôntico estrutural sutil no plano de fundo
      const cx = width * 0.52;
      const cy = height * 0.56;
      const rx = Math.min(width * 0.34, 460);
      const ry = Math.min(height * 0.36, 300);

      ctx.strokeStyle = `rgba(${p.r | 0}, ${p.g | 0}, ${p.b | 0}, ${(0.11 * geoAlpha).toFixed(3)})`;
      ctx.lineWidth = 1.25;
      ctx.beginPath();
      ctx.moveTo(cx - rx, cy + ry * 0.55);
      ctx.bezierCurveTo(
        cx - rx * 0.72,
        cy - ry * 0.85,
        cx + rx * 0.72,
        cy - ry * 0.85,
        cx + rx,
        cy + ry * 0.55
      );
      ctx.stroke();

      // Eixo sagital central e marcas transversais de precisão
      ctx.setLineDash([4, 6]);
      ctx.strokeStyle = `rgba(${p.r | 0}, ${p.g | 0}, ${p.b | 0}, ${(0.08 * geoAlpha).toFixed(3)})`;
      ctx.beginPath();
      ctx.moveTo(cx, cy - ry * 0.72);
      ctx.lineTo(cx, cy + ry * 0.62);
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.restore();
    };

    const renderFrame = (timestamp: number, staticOnly = false) => {
      const targetPal = targetThemeRef.current === 'dark' ? DARK_PALETTE : LIGHT_PALETTE;
      const lerpRate = staticOnly ? 1 : 0.08;

      currentPalette = {
        particlePrimary: lerpRGB(currentPalette.particlePrimary, targetPal.particlePrimary, lerpRate),
        particleSecondary: lerpRGB(currentPalette.particleSecondary, targetPal.particleSecondary, lerpRate),
        lineColor: lerpRGB(currentPalette.lineColor, targetPal.lineColor, lerpRate),
        cursorHalo: lerpRGB(currentPalette.cursorHalo, targetPal.cursorHalo, lerpRate),
        geometryGrid: lerpRGB(currentPalette.geometryGrid, targetPal.geometryGrid, lerpRate),
        particleAlphaScale: lerp(currentPalette.particleAlphaScale, targetPal.particleAlphaScale, lerpRate),
        lineAlphaScale: lerp(currentPalette.lineAlphaScale, targetPal.lineAlphaScale, lerpRate),
      };

      const targetW = getIntensityWeight(targetIntensityRef.current);
      currentPresence = lerp(currentPresence, targetW.presence, lerpRate);
      currentCursorStrength = lerp(currentCursorStrength, targetW.cursorStrength, lerpRate);
      currentGeometryPresence = lerp(currentGeometryPresence, targetW.geometryPresence, lerpRate);

      ctx.clearRect(0, 0, width, height);

      // Camada de geometria técnica (mais evidente no modo 3D/Setup e sutil no Login)
      drawPrecisionGeometry(currentPalette, currentGeometryPresence);

      const t = timestamp * 0.00055;
      const motionScale = staticOnly ? 0 : isMobile ? 0.45 : 1;
      const maxLinkDist = isMobile ? 105 : 148;
      const maxLinkDistSq = maxLinkDist * maxLinkDist;
      const cursorRadius = 175 * (0.65 + currentCursorStrength * 0.35);
      const cursorRadiusSq = cursorRadius * cursorRadius;

      // Halo atmosférico suave ao redor do cursor (apenas desktop e quando presença é relevante)
      if (!isMobile && !staticOnly && pointer.active && currentCursorStrength > 0.35) {
        const halo = currentPalette.cursorHalo;
        const grad = ctx.createRadialGradient(
          pointer.x,
          pointer.y,
          0,
          pointer.x,
          pointer.y,
          cursorRadius * 1.15
        );
        const haloAlpha = 0.075 * currentCursorStrength * currentPresence;
        grad.addColorStop(0, `rgba(${halo.r | 0}, ${halo.g | 0}, ${halo.b | 0}, ${haloAlpha.toFixed(3)})`);
        grad.addColorStop(1, `rgba(${halo.r | 0}, ${halo.g | 0}, ${halo.b | 0}, 0)`);
        ctx.fillStyle = grad;
        ctx.fillRect(
          pointer.x - cursorRadius * 1.15,
          pointer.y - cursorRadius * 1.15,
          cursorRadius * 2.3,
          cursorRadius * 2.3
        );
      }

      // Atualiza física suave de cada partícula
      const coords: { x: number; y: number; depth: number; alpha: number; nearCursor: number }[] =
        new Array(particles.length);

      for (let i = 0; i < particles.length; i++) {
        const p = particles[i];
        const anchorX = p.normX * width;
        const anchorY = p.normY * height;

        // Onda orgânica organizada
        const waveAmpX = (10 + p.depth * 14) * motionScale;
        const waveAmpY = (8 + p.depth * 11) * motionScale;
        const driftX = Math.sin(t * p.speed + p.phase) * waveAmpX;
        const driftY = Math.cos(t * p.speed * 0.85 + p.phase * 1.15) * waveAmpY;

        let nearCursor = 0;

        if (!isMobile && !staticOnly && pointer.active && currentCursorStrength > 0.05) {
          const curX = anchorX + driftX + p.offsetX;
          const curY = anchorY + driftY + p.offsetY;
          const dx = curX - pointer.x;
          const dy = curY - pointer.y;
          const distSq = dx * dx + dy * dy;

          if (distSq < cursorRadiusSq && distSq > 0.001) {
            const dist = Math.sqrt(distSq);
            const falloff = 1 - dist / cursorRadius;
            nearCursor = falloff;
            const push = falloff * falloff * 1.15 * currentCursorStrength * (0.6 + p.depth * 0.5);
            p.vx += (dx / dist) * push;
            p.vy += (dy / dist) * push;
          }
        }

        // Retorno elástico suave à posição original da malha
        if (!staticOnly) {
          p.vx += -p.offsetX * 0.032;
          p.vy += -p.offsetY * 0.032;
          p.vx *= 0.88;
          p.vy *= 0.88;
          p.offsetX += p.vx;
          p.offsetY += p.vy;
        }

        const x = anchorX + driftX + p.offsetX;
        const y = anchorY + driftY + p.offsetY;
        const shimmer = staticOnly
          ? 0.78
          : 0.65 + 0.35 * Math.sin(t * 2.1 + p.shimmerPhase);
        const alpha =
          (0.18 + p.depth * 0.42) *
          shimmer *
          currentPresence *
          currentPalette.particleAlphaScale;

        coords[i] = { x, y, depth: p.depth, alpha, nearCursor };
      }

      // Conexões ocasionais entre partículas próximas (máximo 2 conexões por nó para manter leveza)
      const lc = currentPalette.lineColor;
      ctx.lineWidth = 0.85;
      for (let i = 0; i < particles.length; i++) {
        const a = coords[i];
        let links = 0;
        for (let j = i + 1; j < particles.length && links < 2; j++) {
          const b = coords[j];
          const dx = a.x - b.x;
          const dy = a.y - b.y;
          const distSq = dx * dx + dy * dy;
          if (distSq < maxLinkDistSq) {
            const closeness = 1 - Math.sqrt(distSq) / maxLinkDist;
            const boost = 1 + (a.nearCursor + b.nearCursor) * 0.85;
            const lineAlpha =
              closeness *
              closeness *
              0.24 *
              currentPresence *
              currentPalette.lineAlphaScale *
              boost;

            if (lineAlpha > 0.012) {
              ctx.strokeStyle = `rgba(${lc.r | 0}, ${lc.g | 0}, ${lc.b | 0}, ${Math.min(0.45, lineAlpha).toFixed(3)})`;
              ctx.beginPath();
              ctx.moveTo(a.x, a.y);
              ctx.lineTo(b.x, b.y);
              ctx.stroke();
              links++;
            }
          }
        }
      }

      // Renderização das partículas
      const primary = currentPalette.particlePrimary;
      const secondary = currentPalette.particleSecondary;

      for (let i = 0; i < particles.length; i++) {
        const p = particles[i];
        const c = coords[i];
        const mix = p.depth > 0.68 ? 0.25 : 0.75;
        const r = lerp(primary.r, secondary.r, mix) | 0;
        const g = lerp(primary.g, secondary.g, mix) | 0;
        const b = lerp(primary.b, secondary.b, mix) | 0;
        const finalAlpha = Math.min(0.85, c.alpha + c.nearCursor * 0.28 * currentPresence);
        const radius = p.radius * (1 + c.nearCursor * 0.35);

        ctx.fillStyle = `rgba(${r}, ${g}, ${b}, ${finalAlpha.toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(c.x, c.y, radius, 0, Math.PI * 2);
        ctx.fill();
      }
    };

    let rafId: number | null = null;

    const tick = (now: number) => {
      if (isDocumentHidden || isReducedMotion) {
        rafId = null;
        return;
      }
      renderFrame(now, false);
      rafId = window.requestAnimationFrame(tick);
    };

    const startLoop = () => {
      if (isReducedMotion) {
        renderFrame(performance.now(), true);
        return;
      }
      if (!isDocumentHidden && rafId === null) {
        rafId = window.requestAnimationFrame(tick);
      }
    };

    const stopLoop = () => {
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
        rafId = null;
      }
    };

    const onVisibilityChange = () => {
      isDocumentHidden = document.hidden;
      if (isDocumentHidden) {
        stopLoop();
      } else {
        startLoop();
      }
    };

    const onPointerMove = (e: PointerEvent) => {
      if (isMobile || e.pointerType === 'touch') return;
      pointer.x = e.clientX;
      pointer.y = e.clientY;
      pointer.active = true;
    };

    const onPointerLeave = () => {
      pointer.active = false;
    };

    const onReducedMotionChange = (e: MediaQueryListEvent) => {
      isReducedMotion = e.matches;
      if (isReducedMotion) {
        stopLoop();
        renderFrame(performance.now(), true);
      } else {
        startLoop();
      }
    };

    // Observa mudanças de tema em modo reduced-motion para re-pintar o frame estático
    const themeObserver = new MutationObserver(() => {
      if (isReducedMotion) {
        renderFrame(performance.now(), true);
      }
    });
    themeObserver.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-theme'],
    });

    resizeCanvas();
    startLoop();

    window.addEventListener('resize', resizeCanvas, { passive: true });
    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('pointermove', onPointerMove, { passive: true });
    window.addEventListener('pointerleave', onPointerLeave, { passive: true });
    if (typeof reducedMotionQuery.addEventListener === 'function') {
      reducedMotionQuery.addEventListener('change', onReducedMotionChange);
    }

    return () => {
      stopLoop();
      themeObserver.disconnect();
      window.removeEventListener('resize', resizeCanvas);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerleave', onPointerLeave);
      if (typeof reducedMotionQuery.removeEventListener === 'function') {
        reducedMotionQuery.removeEventListener('change', onReducedMotionChange);
      }
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      data-precision-flow={intensity}
      style={{
        position: 'fixed',
        inset: 0,
        width: '100vw',
        height: '100vh',
        pointerEvents: 'none',
        zIndex: 0,
      }}
    />
  );
}
