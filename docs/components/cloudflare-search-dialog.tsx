'use client';

import { useEffect, useRef, useState, type HTMLAttributes, type ReactNode, type Ref } from 'react';
import { createPortal } from 'react-dom';
import { useTheme } from 'next-themes';
import type { SearchModalSnippet } from '@cloudflare/ai-search-snippet/search';
import type { SharedProps } from 'fumadocs-ui/components/dialog/search';

declare module 'react' {
  namespace JSX {
    interface IntrinsicElements {
      'search-modal-snippet': HTMLAttributes<HTMLElement> & {
        ref?: Ref<SearchModalSnippet>;
        'api-url': string;
        'disable-analytics': 'true';
        'hide-branding': 'true';
        'hide-thumbnails': 'true';
        placeholder: string;
        theme: 'light' | 'dark';
      };
    }
  }
}

export function CloudflareSearchDialog({
  open, onOpenChange, apiUrl, fallback,
}: SharedProps & { apiUrl: string; fallback: ReactNode }) {
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');
  const modalRef = useRef<SearchModalSnippet>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const { resolvedTheme } = useTheme();

  useEffect(() => {
    let active = true;
    import('@cloudflare/ai-search-snippet/search')
      .then(() => { if (active) setState('ready'); })
      .catch(() => { if (active) setState('error'); });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    const modal = modalRef.current;
    const dialog = dialogRef.current;
    if (!open || !modal || !dialog) return;
    const trigger = document.activeElement;
    const close = () => onOpenChange(false);
    modal.addEventListener('close', close);
    dialog.showModal();
    modal.open();
    return () => {
      modal.removeEventListener('close', close);
      modal.close();
      dialog.close();
      if (trigger instanceof HTMLElement && trigger.isConnected) trigger.focus();
    };
  }, [open, onOpenChange, state]);

  // Fumadocs owns Cmd/Ctrl+K. Only mount the snippet while open so its own
  // global shortcut cannot compete with the provider's toggle handler.
  if (state !== 'ready') return fallback;
  if (!open) return null;
  return createPortal(
    <dialog
      ref={dialogRef}
      aria-label="Search Composio docs"
      className="fixed inset-0 m-0 h-dvh max-h-none w-screen max-w-none border-0 bg-transparent p-0 text-inherit outline-none backdrop:bg-transparent"
      onCancel={() => onOpenChange(false)}
    >
      <search-modal-snippet
      ref={modalRef}
      api-url={apiUrl}
      placeholder="Search Composio docs"
      theme={resolvedTheme === 'dark' ? 'dark' : 'light'}
      disable-analytics="true"
      hide-branding="true"
      hide-thumbnails="true"
      />
    </dialog>,
    document.body,
  );
}
