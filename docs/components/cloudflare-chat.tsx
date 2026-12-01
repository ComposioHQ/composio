'use client';

import { useEffect, useRef, useState } from 'react';
import type { EveMessage } from 'eve/react';
import { getCloudflareAnswer, type ChatTurn } from '@/lib/cloudflare-chat';
import { DocsChat, type DocsChatAgent } from './eve-chat';

export function CloudflareChat({ apiUrl }: { apiUrl: string }) {
  const [messages, setMessages] = useState<EveMessage[]>([]);
  const [status, setStatus] = useState<DocsChatAgent['status']>('ready');
  const requestRef = useRef<AbortController | null>(null);

  useEffect(() => () => requestRef.current?.abort(), []);

  function stop() {
    requestRef.current?.abort();
    requestRef.current = null;
    setStatus('ready');
  }

  async function send({ message }: { message: string }) {
    if (requestRef.current) return;
    const controller = new AbortController();
    requestRef.current = controller;
    const next: EveMessage[] = [...messages, {
      id: crypto.randomUUID(), role: 'user', parts: [{ type: 'text', text: message }],
    }];
    const history: ChatTurn[] = next.map(({ role, parts }) => ({
      role,
      content: parts.flatMap((part) => part.type === 'text' ? [part.text] : []).join('\n'),
    }));
    setMessages(next);
    setStatus('submitted');
    try {
      const text = await getCloudflareAnswer(apiUrl, history, controller.signal);
      if (controller.signal.aborted) return;
      setMessages([...next, {
        id: crypto.randomUUID(), role: 'assistant', parts: [{ type: 'text', text }],
      }]);
      setStatus('ready');
    } catch {
      if (!controller.signal.aborted) setStatus('error');
    } finally {
      if (requestRef.current === controller) requestRef.current = null;
    }
  }

  return <DocsChat agent={{
    data: { messages }, status, send, stop,
    reset: () => { stop(); setMessages([]); },
  }} />;
}
