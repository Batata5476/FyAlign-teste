import { NextRequest, NextResponse } from 'next/server';
import { authorize } from '@/lib/auth/guard';

/**
 * Rota descontinuada (FyAlign External Planning).
 * O streaming de malhas 3D por estágio foi substituído por links externos HTTPS
 * (Nemo3D ou plataformas especializadas) gerenciados em /api/cases/:id/setups.
 */
export async function GET(
  req: NextRequest,
  { params }: { params: { id: string; stageId: string } }
) {
  const auth = await authorize(req, {
    permission: 'SETUP_READ',
    resource: { type: 'CASE', id: params.id },
  });

  if (!auth.authorized) {
    return auth.response;
  }

  return NextResponse.json(
    {
      error:
        'O visualizador 3D interno por estágios STL foi descontinuado. Utilize o link externo de planejamento disponível em GET /api/cases/:id/setups.',
      code: 'LEGACY_VIEWER_DISCONTINUED',
    },
    {
      status: 410,
      headers: {
        'Cache-Control': 'private, no-store, max-age=0',
      },
    }
  );
}
