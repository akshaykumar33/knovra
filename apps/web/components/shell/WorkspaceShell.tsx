'use client';

import { useEffect, useState } from 'react';
import { Sidebar } from './Sidebar';
import { CommandPalette } from './CommandPalette';
import type { ProjectStatus } from '@/lib/types';

export function WorkspaceShell({ status, demo, children }: { status: ProjectStatus | null; demo?: boolean; children: React.ReactNode }) {
  const [paletteOpen, setPaletteOpen] = useState(false);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setPaletteOpen((open) => !open);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  return (
    <div className="workspace">
      <Sidebar status={status} onSearch={() => setPaletteOpen(true)} />
      <main id="main" className="workspace-main" tabIndex={-1}>
        {demo && (
          <div className="callout" role="note" style={{ marginBottom: '1.5rem' }}>
            <p className="small">
              <strong>Hosted demo.</strong> You are exploring your own copy of Knovra&apos;s public source code. Records you save are kept on the
              demo server for up to 30 days and only this browser can see them. Installed normally, Knovra runs on your computer and uploads
              nothing.
            </p>
          </div>
        )}
        {children}
      </main>
      <CommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} />
    </div>
  );
}
