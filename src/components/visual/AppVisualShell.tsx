'use client';

import React from 'react';
import { usePathname } from 'next/navigation';
import { ThemeProvider } from '@/lib/theme/ThemeContext';
import {
  PrecisionFlowBackground,
  PrecisionFlowIntensity,
} from '@/components/visual/PrecisionFlowBackground';

function resolveIntensityFromPath(pathname: string | null): PrecisionFlowIntensity {
  if (!pathname || pathname === '/') {
    return 'medium';
  }
  if (pathname.includes('/setup')) {
    return 'geometry';
  }
  return 'subtle';
}

function PrecisionFlowHost({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const intensity = resolveIntensityFromPath(pathname);

  return (
    <>
      <PrecisionFlowBackground intensity={intensity} />
      <div className="fyalign-content-layer">{children}</div>
    </>
  );
}

export function AppVisualShell({ children }: { children: React.ReactNode }) {
  return (
    <ThemeProvider>
      <PrecisionFlowHost>{children}</PrecisionFlowHost>
    </ThemeProvider>
  );
}
