import { Play, Home } from 'lucide-react';

interface PauseModalProps {
  onResume: () => void;
  onReturnLobby: () => void;
}

export function PauseModal({ onResume, onReturnLobby }: PauseModalProps) {
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="pause-heading"
      className="fixed inset-0 z-50 bg-[#0F172A]/60 flex items-center justify-center p-4"
    >
      <div className="comic-card w-full max-w-sm rounded-2xl p-6 bg-white text-center">
        <h2 id="pause-heading" className="text-2xl font-extrabold text-[#0F172A]">
          Permainan Dijeda
        </h2>
        <p className="mt-1.5 text-sm text-slate-600">
          Timer berhenti sementara. Ambil napas dulu sebelum rebutan tebak lagi!
        </p>

        <div className="mt-6 flex flex-col gap-3">
          <button
            type="button"
            onClick={onResume}
            className="comic-btn w-full h-11 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white font-bold text-sm flex items-center justify-center gap-2 cursor-pointer"
          >
            <Play className="w-4 h-4 fill-current" />
            <span>Lanjutkan Permainan</span>
          </button>

          <button
            type="button"
            onClick={onReturnLobby}
            className="comic-btn w-full h-11 rounded-xl bg-white hover:bg-slate-50 text-[#0F172A] font-bold text-sm flex items-center justify-center gap-2 cursor-pointer"
          >
            <Home className="w-4 h-4" />
            <span>Kembali ke Lobi</span>
          </button>
        </div>
      </div>
    </div>
  );
}
