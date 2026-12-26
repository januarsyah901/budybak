import { useEffect, useState } from 'react';
import { Users, PlusCircle, LogIn, AlertCircle, MonitorSmartphone, ArrowLeft, Heart } from 'lucide-react';
import { PLAYER_AVATARS } from '../game/curatedRounds';
import { HUB_BASE_URL, HUB_VOTE_URL } from '../game/hub';
import { fetchRoomSummary } from '../utils/multiplayer';

interface EntryScreenProps {
  initialRoomCode: string | null;
  onCreateRoom: (name: string, avatar: string) => Promise<void>;
  onJoinRoom: (code: string, name: string, avatar: string) => Promise<void>;
  onSwitchToLocal: () => void;
}

export function EntryScreen({
  initialRoomCode,
  onCreateRoom,
  onJoinRoom,
  onSwitchToLocal,
}: EntryScreenProps) {
  const [hostName, setHostName] = useState('');
  const [hostAvatarIdx, setHostAvatarIdx] = useState(0);

  const [joinCode, setJoinCode] = useState(initialRoomCode ?? '');
  const [joinName, setJoinName] = useState('');
  const [joinAvatarIdx, setJoinAvatarIdx] = useState(1);

  const [submitting, setSubmitting] = useState<'create' | 'join' | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [roomPreview, setRoomPreview] = useState<{
    roomCode: string;
    playerCount: number;
    maxPlayers: number;
    phase: string;
  } | null>(null);

  useEffect(() => {
    if (initialRoomCode) {
      setJoinCode(initialRoomCode);
    }
  }, [initialRoomCode]);

  useEffect(() => {
    const clean = joinCode.trim().toUpperCase();
    if (clean.length < 4) {
      setRoomPreview(null);
      return;
    }
    let cancelled = false;
    fetchRoomSummary(clean).then((info) => {
      if (!cancelled) {
        setRoomPreview(info);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [joinCode]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = hostName.trim();
    if (!trimmed) {
      setErrorMsg('Isi namamu dulu untuk membuat room.');
      return;
    }
    setErrorMsg(null);
    setSubmitting('create');
    try {
      await onCreateRoom(trimmed, PLAYER_AVATARS[hostAvatarIdx]);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal membuat room.');
    } finally {
      setSubmitting(null);
    }
  };

  const handleJoin = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanCode = joinCode.trim().toUpperCase();
    const trimmedName = joinName.trim();
    if (!cleanCode) {
      setErrorMsg('Masukkan kode room dari temanmu.');
      return;
    }
    if (!trimmedName) {
      setErrorMsg('Isi namamu dulu sebelum masuk room.');
      return;
    }
    setErrorMsg(null);
    setSubmitting('join');
    try {
      await onJoinRoom(cleanCode, trimmedName, PLAYER_AVATARS[joinAvatarIdx]);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal masuk room.');
    } finally {
      setSubmitting(null);
    }
  };

  return (
    <main className="w-full max-w-[1040px] mx-auto px-4 sm:px-6 pb-12 pt-3">
      <section className="text-center max-w-2xl mx-auto mb-7">
        <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#EFF6FF] border border-[#2563EB] text-xs font-bold text-[#1D4ED8] mb-3">
          <Users className="w-3.5 h-3.5" />
          <span>Online Multiplayer · Main Bareng dari HP & Laptop</span>
        </div>
        <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-[#0F172A] leading-[1.1]">
          AI yang Menggambar, Kalian yang Rebutan Tebak!
        </h1>
        <p className="mt-2.5 text-sm sm:text-base text-slate-600">
          Buat room lalu kirim link ke teman-temanmu. Gambar muncul serentak di semua layar, siapa paling cepat menebak dia yang menang!
        </p>
      </section>

      {errorMsg && (
        <div
          role="alert"
          className="max-w-2xl mx-auto mb-5 rounded-xl bg-red-50 border-2 border-[#DC2626] px-4 py-3 text-sm font-semibold text-[#B91C1C] flex items-center gap-2"
        >
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6 items-stretch">
        {/* Gabung Room (shown first on mobile if ?room= is in URL) */}
        <section
          className={`comic-card rounded-2xl p-5 sm:p-6 flex flex-col justify-between ${
            initialRoomCode ? 'order-1 md:order-2 ring-2 ring-[#2563EB]' : 'order-2'
          }`}
        >
          <div>
            <div className="flex items-center gap-2 pb-3 border-b border-slate-200">
              <LogIn className="w-5 h-5 text-[#2563EB]" />
              <h2 className="text-xl font-bold text-[#0F172A]">Gabung Room Teman</h2>
            </div>
            <p className="mt-2 text-xs sm:text-sm text-slate-600">
              Sudah dapat kode atau link undangan? Masukkan kode room dan namamu di bawah ini.
            </p>

            <form onSubmit={handleJoin} className="mt-4 space-y-4">
              <div>
                <label htmlFor="join-room-code" className="block text-xs font-bold text-slate-600 mb-1.5">
                  Kode Room
                </label>
                <input
                  id="join-room-code"
                  type="text"
                  value={joinCode}
                  onChange={(e) => setJoinCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))}
                  placeholder="Contoh: K7M9P"
                  maxLength={8}
                  autoComplete="off"
                  className="w-full h-12 px-4 rounded-xl bg-[#F8FAFC] border-2 border-[#0F172A] font-mono text-lg font-extrabold tracking-widest uppercase text-[#0F172A] placeholder:text-slate-400 placeholder:tracking-normal placeholder:font-sans placeholder:text-sm focus:outline-none focus:ring-2 focus:ring-[#2563EB]"
                />
                {roomPreview && (
                  <p className="mt-1.5 text-xs font-semibold text-[#059669]">
                    Room {roomPreview.roomCode} aktif ({roomPreview.playerCount}/{roomPreview.maxPlayers} pemain)
                    {roomPreview.phase !== 'title' ? ' · Game sedang berjalan (masuk sebagai Penonton)' : ''}
                  </p>
                )}
              </div>

              <div>
                <label htmlFor="join-player-name" className="block text-xs font-bold text-slate-600 mb-1.5">
                  Nama Kamu & Avatar
                </label>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setJoinAvatarIdx((i) => (i + 1) % PLAYER_AVATARS.length)}
                    aria-label="Ganti avatar"
                    title="Klik untuk ganti avatar"
                    className="w-12 h-12 rounded-xl bg-[#F8FAFC] border-2 border-[#0F172A] text-2xl flex items-center justify-center shrink-0 cursor-pointer active:scale-95"
                  >
                    {PLAYER_AVATARS[joinAvatarIdx]}
                  </button>
                  <input
                    id="join-player-name"
                    type="text"
                    value={joinName}
                    onChange={(e) => setJoinName(e.target.value)}
                    placeholder="Ketik namamu..."
                    maxLength={18}
                    autoFocus={Boolean(initialRoomCode)}
                    className="flex-1 min-w-0 h-12 px-4 rounded-xl bg-[#F8FAFC] border-2 border-[#0F172A] text-base font-medium text-[#0F172A] placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#2563EB]"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={submitting !== null}
                className="comic-btn w-full h-12 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] disabled:opacity-60 text-white font-extrabold text-base flex items-center justify-center gap-2 cursor-pointer"
              >
                <LogIn className="w-5 h-5" />
                <span>{submitting === 'join' ? 'Masuk ke Room...' : 'Masuk Room'}</span>
              </button>
            </form>
          </div>
        </section>

        {/* Buat Room Baru */}
        <section
          className={`comic-card rounded-2xl p-5 sm:p-6 flex flex-col justify-between ${
            initialRoomCode ? 'order-2 md:order-1' : 'order-1'
          }`}
        >
          <div>
            <div className="flex items-center gap-2 pb-3 border-b border-slate-200">
              <PlusCircle className="w-5 h-5 text-[#059669]" />
              <h2 className="text-xl font-bold text-[#0F172A]">Buat Room Baru (Host)</h2>
            </div>
            <p className="mt-2 text-xs sm:text-sm text-slate-600">
              Jadi Host, pilih tema gambar AI, dan bagikan link room ke grup WhatsApp atau Telegram.
            </p>

            <form onSubmit={handleCreate} className="mt-4 space-y-4">
              <div>
                <label htmlFor="host-player-name" className="block text-xs font-bold text-slate-600 mb-1.5">
                  Nama Host & Avatar
                </label>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setHostAvatarIdx((i) => (i + 1) % PLAYER_AVATARS.length)}
                    aria-label="Ganti avatar host"
                    title="Klik untuk ganti avatar"
                    className="w-12 h-12 rounded-xl bg-[#F8FAFC] border-2 border-[#0F172A] text-2xl flex items-center justify-center shrink-0 cursor-pointer active:scale-95"
                  >
                    {PLAYER_AVATARS[hostAvatarIdx]}
                  </button>
                  <input
                    id="host-player-name"
                    type="text"
                    value={hostName}
                    onChange={(e) => setHostName(e.target.value)}
                    placeholder="Contoh: Bang Jan"
                    maxLength={18}
                    autoFocus={!initialRoomCode}
                    className="flex-1 min-w-0 h-12 px-4 rounded-xl bg-[#F8FAFC] border-2 border-[#0F172A] text-base font-medium text-[#0F172A] placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#2563EB]"
                  />
                </div>
              </div>

              <div className="rounded-xl bg-[#F8FAFC] border border-slate-200 p-3 text-xs text-slate-600 space-y-1">
                <p className="font-bold text-[#0F172A]">Aturan Room Online:</p>
                <p>· Minimal 2 pemain, maksimal 12 pemain per room.</p>
                <p>· Refresh halaman aman, skor & sesi otomatis tersambung ulang.</p>
              </div>

              <button
                type="submit"
                disabled={submitting !== null}
                className="comic-btn w-full h-12 rounded-xl bg-[#10B981] hover:bg-[#059669] disabled:opacity-60 text-[#0F172A] font-extrabold text-base flex items-center justify-center gap-2 cursor-pointer"
              >
                <PlusCircle className="w-5 h-5" />
                <span>{submitting === 'create' ? 'Membuat Room...' : 'Buat Room Baru'}</span>
              </button>
            </form>
          </div>
        </section>
      </div>

      {/* Optional Local Hot-Seat Mode & Buddybud Hub Links */}
      <div className="mt-8 flex flex-col items-center gap-4">
        <button
          type="button"
          onClick={onSwitchToLocal}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-white border border-slate-300 hover:border-[#0F172A] text-xs font-semibold text-slate-600 hover:text-[#0F172A] cursor-pointer transition-colors"
        >
          <MonitorSmartphone className="w-4 h-4" />
          <span>Atau main Mode Lokal (1 Perangkat / Latihan Hot-Seat)</span>
        </button>

        <div className="flex flex-wrap items-center justify-center gap-3">
          <a
            href={HUB_BASE_URL}
            className="comic-btn h-11 px-4 rounded-xl bg-white hover:bg-slate-50 text-[#0F172A] font-bold text-sm inline-flex items-center gap-2 whitespace-nowrap"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Kembali ke Buddybud</span>
          </a>
          <a
            href={HUB_VOTE_URL}
            className="comic-btn h-11 px-4 rounded-xl bg-[#F59E0B] hover:bg-[#D97706] text-[#0F172A] font-extrabold text-sm inline-flex items-center gap-2 whitespace-nowrap"
          >
            <Heart className="w-4 h-4 fill-current" />
            <span>Vote Game Ini</span>
          </a>
        </div>
        <p className="text-xs font-medium text-slate-500">
          Karya Januarsyah · Buddybud Prompt Battle
        </p>
      </div>
    </main>
  );
}
