import { useCallback, useEffect, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { Proposal } from '../lib/coachLogic';

export type Msg = { id: string; role: 'user' | 'coach'; text: string; proposal?: Proposal };
export type Chat = { id: string; title: string; updated: number; messages: Msg[] };
export const mid = () => `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

/** Chat history is stored on this phone only, per account. Max 20 chats, 60 messages each. */
export function useChats(key: string) {
  const [chats, setChats] = useState<Chat[]>([]);
  const [activeId, setActive] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    setReady(false); setChats([]); setActive(null);
    AsyncStorage.getItem(key).then((r) => { if (r) { const j = JSON.parse(r); setChats(j.chats ?? []); setActive(j.activeId ?? null); } }).catch(() => {}).finally(() => setReady(true));
  }, [key]);
  useEffect(() => { if (ready) AsyncStorage.setItem(key, JSON.stringify({ chats, activeId })).catch(() => {}); }, [chats, activeId, ready, key]);
  const create = useCallback((): string => { const id = mid(); setChats((c) => [{ id, title: 'New chat', updated: Date.now(), messages: [] }, ...c].slice(0, 20)); setActive(id); return id; }, []);
  const add = useCallback((id: string, m: Msg) => setChats((c) => c.map((ch) => ch.id !== id ? ch : { ...ch, updated: Date.now(), title: ch.messages.length === 0 && m.role === 'user' ? m.text.slice(0, 40) : ch.title, messages: [...ch.messages, m].slice(-60) })), []);
  const setProposal = useCallback((id: string, msgId: string, status: Proposal['status']) => setChats((c) => c.map((ch) => ch.id !== id ? ch : { ...ch, messages: ch.messages.map((m) => m.id === msgId && m.proposal ? { ...m, proposal: { ...m.proposal, status } } : m) })), []);
  const remove = useCallback((id: string) => { setChats((c) => c.filter((x) => x.id !== id)); setActive((a) => (a === id ? null : a)); }, []);
  return { chats, active: chats.find((c) => c.id === activeId) ?? null, ready, create, add, setProposal, remove, select: setActive };
}
