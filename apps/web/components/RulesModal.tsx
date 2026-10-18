'use client';

import { GAME_MODES, type GameModeId } from '@pokerverse/shared';
import { Modal } from './Modal';

const RANKINGS = [
  ['Royal Flush', 'A K Q J 10, same suit'],
  ['Straight Flush', 'Five in a row, same suit'],
  ['Four of a Kind', 'Four cards of one rank'],
  ['Full House', 'Three of a kind + a pair'],
  ['Flush', 'Five of the same suit'],
  ['Straight', 'Five in a row'],
  ['Three of a Kind', 'Three cards of one rank'],
  ['Two Pair', 'Two different pairs'],
  ['Pair', 'Two cards of one rank'],
  ['High Card', 'Nothing else: highest card plays'],
];

export function RulesModal(props: { open: boolean; onClose: () => void; mode: GameModeId }) {
  const m = GAME_MODES[props.mode];
  return (
    <Modal open={props.open} onClose={props.onClose} title={`${m.icon} How to play ${m.name}`}>
      <div className="flex max-h-[65dvh] flex-col gap-5 overflow-y-auto pr-1">
        <ol className="flex flex-col gap-2">
          {m.rules.map((r, i) => (
            <li key={i} className="flex gap-3 text-sm text-white/85">
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-gold-400 text-xs font-black text-navy-950">{i + 1}</span>
              {r}
            </li>
          ))}
        </ol>
        <div>
          <p className="mb-2 text-xs font-semibold uppercase tracking-widest text-white/50">Hand rankings (best first)</p>
          <div className="grid gap-1">
            {RANKINGS.map(([name, desc]) => (
              <div key={name} className="flex items-baseline justify-between gap-3 rounded-lg bg-white/[0.04] px-3 py-1.5">
                <span className="text-sm font-bold">{name}</span>
                <span className="text-right text-xs text-white/55">{desc}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </Modal>
  );
}
