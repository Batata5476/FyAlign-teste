import '@/styles/globals.css';
import type { Metadata, Viewport } from 'next';
import { AppVisualShell } from '@/components/visual/AppVisualShell';

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 5,
};

export const metadata: Metadata = {
  title: 'FyAlign. | Precision Technology Platform',
  description:
    'Plataforma clínica B2B de alinhadores ortodônticos com planejamento 3D, Precision Flow e governança digital.',
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="pt-BR" suppressHydrationWarning>
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <script
          dangerouslySetInnerHTML={{
            __html: `
              (function() {
                try {
                  var pref = localStorage.getItem('fyalign_theme_pref') || localStorage.getItem('fyalign_theme') || 'system';
                  var resolved = pref;
                  if (pref === 'system') {
                    resolved = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
                  }
                  if (resolved !== 'dark' && resolved !== 'light') resolved = 'light';
                  document.documentElement.setAttribute('data-theme', resolved);
                  document.documentElement.style.colorScheme = resolved;
                } catch (e) {}
              })();
            `,
          }}
        />
      </head>
      <body>
        <AppVisualShell>{children}</AppVisualShell>
      </body>
    </html>
  );
}
