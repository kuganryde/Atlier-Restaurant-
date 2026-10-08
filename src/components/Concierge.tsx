import { useEffect, useRef, useState, type FormEvent } from 'react';
import { MessageSquare, Send, X } from 'lucide-react';
import { api, ApiError } from '../lib/api.ts';

interface Msg { role: 'user' | 'model'; content: string }
const GREETING: Msg = { role: 'model', content: 'Good evening. I can help with hours, the tasting menus and how to book. What would you like to know?' };

export function Concierge() {
  const [open, setOpen] = useState(false);
  const [msgs, setMsgs] = useState<Msg[]>([GREETING]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const end = useRef<HTMLDivElement>(null);

  useEffect(() => { end.current?.scrollIntoView({ block: 'end' }); }, [msgs, open]);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  async function send(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const text = String(new FormData(form).get('q') ?? '').trim();
    if (!text || busy) return;
    const next = [...msgs, { role: 'user' as const, content: text }];
    setMsgs(next); form.reset(); setBusy(true); setError('');
    try {
      // The greeting is UI-only; the API wants a conversation that starts with the guest.
      const { text: reply } = await api.post<{ text: string }>('/api/chat', { messages: next.slice(1) });
      setMsgs([...next, { role: 'model', content: reply || 'Sorry, I have nothing to add there.' }]);
    } catch (err) {
      setError((err as ApiError).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      {open && (
        <section aria-label="Concierge chat" className="fixed bottom-24 right-4 z-50 flex h-[min(520px,calc(100dvh-8rem))] w-[min(380px,calc(100vw-2rem))] flex-col overflow-hidden rounded-2xl border border-line-gold bg-[#161412] shadow-2xl">
          <header className="flex items-center justify-between border-b border-line px-4 py-3">
            <h2 className="font-display text-xl">Concierge</h2>
            <button type="button" onClick={() => setOpen(false)} aria-label="Close chat" className="flex size-11 items-center justify-center text-muted hover:text-ivory"><X size={18} /></button>
          </header>
          <div className="flex-1 space-y-3 overflow-y-auto p-4" role="log" aria-live="polite">
            {msgs.map((m, i) => (
              <p key={i} className={`max-w-[85%] whitespace-pre-wrap rounded-2xl px-3.5 py-2.5 text-sm leading-relaxed ${m.role === 'user' ? 'ml-auto bg-[#e6d3b3] text-[#1a1109]' : 'bg-[#221e1a] text-body'}`}>{m.content}</p>
            ))}
            {busy && <p className="text-sm text-muted">Typing…</p>}
            {error && <p role="alert" className="text-sm text-[#f0a58a]">{error}</p>}
            <div ref={end} />
          </div>
          <form onSubmit={send} className="flex gap-2 border-t border-line p-3">
            <label htmlFor="chat-q" className="sr-only">Your message</label>
            <input id="chat-q" name="q" maxLength={1000} autoComplete="off" placeholder="Ask about hours, menus, booking…" className="min-h-11 min-w-0 flex-1 rounded-full border border-[#3a332b] bg-[#0f0e0c] px-4 text-sm placeholder:text-faint" />
            <button type="submit" disabled={busy} aria-label="Send" className="btn-ochre flex size-11 flex-none items-center justify-center rounded-full"><Send size={16} /></button>
          </form>
        </section>
      )}
      <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-label={open ? 'Close concierge chat' : 'Open concierge chat'} className="btn-ochre fixed bottom-5 right-4 z-50 flex size-14 items-center justify-center rounded-full">
        <MessageSquare size={22} />
      </button>
    </>
  );
}
