'use client';

import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { CHAT_MAX_LEN, type ChatMessage } from '@pokerverse/shared';

export function ChatPanel(props: {
  open: boolean;
  onClose: () => void;
  messages: ChatMessage[];
  myId: string | undefined;
  onSend: (text: string) => Promise<void>;
}) {
  const [text, setText] = useState('');
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: 'smooth' });
  }, [props.messages, props.open]);

  async function send(e: React.FormEvent) {
    e.preventDefault();
    const t = text.trim();
    if (!t) return;
    setText('');
    await props.onSend(t).catch(() => setText(t));
  }

  return (
    <AnimatePresence>
      {props.open && (
        <motion.aside
          initial={{ x: '100%' }}
          animate={{ x: 0 }}
          exit={{ x: '100%' }}
          transition={{ type: 'spring', damping: 28, stiffness: 280 }}
          className="fixed inset-y-0 right-0 z-50 flex w-full max-w-sm flex-col border-l border-white/10 bg-navy-950/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-xl"
        >
          <div className="flex items-center justify-between border-b border-white/10 p-3 pt-[max(0.75rem,env(safe-area-inset-top))]">
            <h2 className="font-black">Table chat</h2>
            <button onClick={props.onClose} className="rounded-full px-3 py-1 text-2xl text-white/60 hover:bg-white/10" aria-label="Close chat">
              ×
            </button>
          </div>
          <div ref={listRef} className="flex-1 space-y-2 overflow-y-auto p-3">
            {props.messages.length === 0 && <p className="text-center text-sm text-white/40">Say hi 👋</p>}
            {props.messages.map((m) => {
              const mine = m.userId === props.myId;
              return (
                <div key={m.id} className={`flex gap-2 ${mine ? 'flex-row-reverse' : ''}`}>
                  <span className="text-xl">{m.avatar}</span>
                  <div className={`max-w-[75%] rounded-2xl px-3 py-1.5 ${mine ? 'bg-gold-400 text-navy-950' : 'bg-white/10'}`}>
                    {!mine && <p className="text-[11px] font-bold text-gold-300">{m.nickname}</p>}
                    <p className="break-words text-sm">{m.text}</p>
                    <p className={`text-right text-[10px] ${mine ? 'text-navy-950/60' : 'text-white/40'}`}>
                      {new Date(m.ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
          <form onSubmit={send} className="flex gap-2 border-t border-white/10 p-3">
            <input
              type="text"
              className="input py-2 text-base"
              value={text}
              onChange={(e) => setText(e.target.value)}
              maxLength={CHAT_MAX_LEN}
              placeholder="Message…"
              aria-label="Chat message"
            />
            <button className="btn-gold px-4 py-2">Send</button>
          </form>
        </motion.aside>
      )}
    </AnimatePresence>
  );
}
