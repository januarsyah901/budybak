import { Trophy, Check, Crown } from 'lucide-react';
import type { Player } from '../game/types';
import { getSortedLeaderboard } from '../game/rules';

interface LeaderboardPanelProps {
  players: Player[];
  activePlayerId: string;
  onSelectPlayer: (playerId: string) => void;
  isOnline?: boolean;
  myPlayerId?: string;
}

export function LeaderboardPanel({
  players,
  activePlayerId,
  onSelectPlayer,
  isOnline = false,
  myPlayerId,
}: LeaderboardPanelProps) {
  const sorted = getSortedLeaderboard(players);
  const guessedCount = players.filter((p) => p.guessedCurrentRound).length;

  return (
    <aside
      aria-label="Papan Skor Pemain"
      className="comic-card rounded-2xl p-4 flex flex-col h-full min-h-0"
    >
      <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-200">
        <div className="flex items-center gap-2">
          <Trophy className="w-4 h-4 text-[#D97706] shrink-0" />
          <h2 className="text-base font-bold text-[#0F172A] whitespace-nowrap">
            Papan Skor
          </h2>
        </div>
        <span className="text-xs font-semibold text-slate-500 tabular-nums whitespace-nowrap">
          {guessedCount}/{players.length} Benar
        </span>
      </div>

      <ul className="mt-3 space-y-2 overflow-y-auto flex-1 pr-0.5" data-testid="leaderboard-list">
        {sorted.map((player, rankIdx) => {
          const isMe = isOnline && myPlayerId === player.id;
          const isSelected = isOnline ? isMe : player.id === activePlayerId;
          const isOffline = isOnline && player.online === false;
          const rankColor =
            rankIdx === 0
              ? 'text-[#B45309]'
              : rankIdx === 1
                ? 'text-slate-600'
                : rankIdx === 2
                  ? 'text-[#9A3412]'
                  : 'text-slate-400';

          return (
            <li key={player.id}>
              <button
                type="button"
                disabled={isOnline}
                onClick={() => !isOnline && onSelectPlayer(player.id)}
                className={`w-full text-left px-3 py-2.5 rounded-xl border-2 transition-all flex items-center justify-between gap-2.5 ${
                  isOnline ? 'cursor-default' : 'cursor-pointer'
                } ${
                  player.guessedCurrentRound
                    ? 'bg-[#ECFDF5] border-[#10B981]'
                    : isSelected
                      ? 'bg-[#EFF6FF] border-[#2563EB]'
                      : 'bg-[#F8FAFC] border-transparent hover:border-slate-300'
                } ${isOffline ? 'opacity-55' : ''}`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className={`font-mono text-xs font-bold w-4 tabular-nums shrink-0 ${rankColor}`}>
                    {rankIdx + 1}
                  </span>
                  <span className="text-xl leading-none shrink-0" aria-hidden="true">
                    {player.avatar}
                  </span>
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="font-mono text-[11px] font-bold text-[#2563EB] shrink-0">
                        #{player.number}
                      </span>
                      <span className="font-bold text-sm text-[#0F172A] truncate">
                        {player.name}
                      </span>
                      {player.isHost && (
                        <Crown className="w-3.5 h-3.5 text-[#D97706] shrink-0" aria-label="Host" />
                      )}
                      {isMe && (
                        <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-[#2563EB] text-white shrink-0">
                          Kamu
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-1.5 mt-0.5">
                      <span className="font-mono text-xs font-bold text-slate-700 tabular-nums">
                        {player.score} poin
                      </span>
                      {player.guessedCurrentRound && player.lastRoundPoints > 0 && (
                        <span className="font-mono text-[11px] font-bold text-[#059669] animate-score-bounce tabular-nums">
                          +{player.lastRoundPoints}
                        </span>
                      )}
                      {isOffline && (
                        <span className="text-[10px] font-semibold text-slate-500">
                          · Terputus
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                {player.guessedCurrentRound ? (
                  <span
                    title="Sudah menebak benar di ronde ini"
                    aria-label={`${player.name} berhasil menebak`}
                    className="w-7 h-7 rounded-full bg-[#10B981] text-white flex items-center justify-center shrink-0 border-2 border-[#0F172A]"
                  >
                    <Check className="w-4 h-4 stroke-[3]" />
                  </span>
                ) : (
                  <span className="text-[11px] font-semibold text-slate-400 whitespace-nowrap shrink-0">
                    {!isOnline && isSelected ? 'Aktif' : ''}
                  </span>
                )}
              </button>
            </li>
          );
        })}
      </ul>

      {!isOnline && (
        <p className="mt-3 pt-2.5 border-t border-slate-200 text-[11px] text-slate-500">
          Klik pemain untuk memilih penebak aktif di chat.
        </p>
      )}
    </aside>
  );
}
