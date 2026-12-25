import { Volume2, VolumeX, Pause, Home, LogOut, Wifi, WifiOff } from 'lucide-react';

interface BrandEmblemProps {
  compact?: boolean;
  muted: boolean;
  onToggleMute: () => void;
  showGameActions?: boolean;
  canControlGame?: boolean;
  onPause?: () => void;
  onReturnLobby?: () => void;
  roomCode?: string | null;
  connectionStatus?: 'connected' | 'reconnecting' | 'offline';
  onLeaveRoom?: () => void;
}

export function BrandEmblem({
  compact = false,
  muted,
  onToggleMute,
  showGameActions = false,
  canControlGame = true,
  onPause,
  onReturnLobby,
  roomCode = null,
  connectionStatus,
  onLeaveRoom,
}: BrandEmblemProps) {
  return (
    <header className="w-full max-w-[1440px] mx-auto px-4 sm:px-6 pt-3 pb-2 flex items-center justify-between gap-4">
      <div className="flex items-center gap-3 min-w-0">
        {/* Custom bespoke SVG comic mascot emblem */}
        <svg
          viewBox="0 0 48 48"
          className={`${compact ? 'w-10 h-10' : 'w-12 h-12'} shrink-0`}
          aria-hidden="true"
        >
          <rect
            x="3"
            y="4"
            width="42"
            height="40"
            rx="12"
            fill="#2563EB"
            stroke="#0F172A"
            strokeWidth="3"
          />
          <rect x="7" y="8" width="34" height="24" rx="7" fill="#FFFFFF" stroke="#0F172A" strokeWidth="2.5" />
          {/* Googly comic AI artist eyes */}
          <circle cx="18.5" cy="19.5" r="5" fill="#F8FAFC" stroke="#0F172A" strokeWidth="2.2" />
          <circle cx="29.5" cy="19.5" r="5" fill="#F8FAFC" stroke="#0F172A" strokeWidth="2.2" />
          <circle cx="20" cy="19" r="2.2" fill="#0F172A" />
          <circle cx="28.2" cy="20.4" r="2.2" fill="#0F172A" />
          {/* Playful grin */}
          <path
            d="M17 26.5 C20.5 30, 27.5 30, 31 26.5"
            fill="none"
            stroke="#0F172A"
            strokeWidth="2.4"
            strokeLinecap="round"
          />
          {/* Paintbrush accent at top-right */}
          <path
            d="M36 5 L43 12 L38 17 L31 10 Z"
            fill="#F59E0B"
            stroke="#0F172A"
            strokeWidth="2.2"
            strokeLinejoin="round"
          />
          <circle cx="14" cy="38" r="2.5" fill="#F59E0B" stroke="#0F172A" strokeWidth="1.8" />
          <circle cx="24" cy="38" r="2.5" fill="#10B981" stroke="#0F172A" strokeWidth="1.8" />
          <circle cx="34" cy="38" r="2.5" fill="#F43F5E" stroke="#0F172A" strokeWidth="1.8" />
        </svg>

        <div className="min-w-0">
          <div className="flex items-baseline gap-2 flex-wrap">
            <span
              className={`font-extrabold tracking-tight text-[#0F172A] leading-none whitespace-nowrap ${
                compact ? 'text-lg sm:text-xl' : 'text-xl sm:text-2xl'
              }`}
              style={{ fontFamily: 'var(--font-display)' }}
            >
              BUDYBAK
            </span>
            <span className="text-xs sm:text-sm font-semibold text-[#2563EB] whitespace-nowrap">
              Tebak Gambar Nyeleneh
            </span>
          </div>
        </div>
      </div>

      <div className="flex items-center gap-2 shrink-0">
        {roomCode && (
          <div className="hidden sm:flex items-center gap-2 h-10 px-3 rounded-xl bg-white border-2 border-[#0F172A] text-xs font-bold">
            <span className="text-slate-500">Room</span>
            <span className="font-mono text-sm font-extrabold text-[#2563EB] tracking-wider">
              {roomCode}
            </span>
            {connectionStatus === 'connected' ? (
              <Wifi className="w-3.5 h-3.5 text-[#059669]" aria-label="Terhubung" />
            ) : (
              <WifiOff className="w-3.5 h-3.5 text-[#DC2626] animate-pulse" aria-label="Menghubungkan ulang" />
            )}
          </div>
        )}
        {showGameActions && canControlGame && onPause && (
          <button
            type="button"
            onClick={(e) => {
              e.currentTarget.blur();
              onPause();
            }}
            aria-label="Jeda permainan"
            className="comic-btn h-10 px-3 bg-white hover:bg-slate-50 text-[#0F172A] rounded-xl flex items-center gap-1.5 text-sm font-semibold whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Pause className="w-4 h-4" />
            <span className="hidden sm:inline">Jeda</span>
          </button>
        )}
        {showGameActions && canControlGame && onReturnLobby && (
          <button
            type="button"
            onClick={(e) => {
              e.currentTarget.blur();
              onReturnLobby();
            }}
            aria-label="Kembali ke lobi"
            className="comic-btn h-10 px-3 bg-white hover:bg-slate-50 text-[#0F172A] rounded-xl flex items-center gap-1.5 text-sm font-semibold whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Home className="w-4 h-4" />
            <span className="hidden sm:inline">Lobi</span>
          </button>
        )}
        {roomCode && onLeaveRoom && (
          <button
            type="button"
            onClick={(e) => {
              e.currentTarget.blur();
              onLeaveRoom();
            }}
            aria-label="Keluar dari room"
            title="Keluar dari room"
            className="comic-btn h-10 px-3 bg-white hover:bg-red-50 text-[#DC2626] rounded-xl flex items-center gap-1.5 text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0 cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
            <span className="hidden sm:inline">Keluar</span>
          </button>
        )}
        <button
          type="button"
          onClick={(e) => {
            e.currentTarget.blur();
            onToggleMute();
          }}
          aria-label={muted ? 'Nyalakan suara' : 'Matikan suara'}
          title={muted ? 'Nyalakan suara' : 'Matikan suara'}
          className={`comic-btn h-10 w-10 rounded-xl flex items-center justify-center shrink-0 cursor-pointer ${
            muted ? 'bg-slate-200 text-slate-600' : 'bg-[#FEF3C7] text-[#0F172A]'
          }`}
        >
          {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
        </button>
      </div>
    </header>
  );
}
