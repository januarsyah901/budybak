import type { RoundItem, ThemePackId, ThemePackMeta } from './types';

export const THEME_PACKS: ThemePackMeta[] = [
  {
    id: 'random',
    title: 'Random Ternyeleneh',
    subtitle: 'Campuran paling absurd, kocak, dan nggak masuk akal khas tongkrongan.',
    examples: 'Powerbank Tidur · Ayam Wisuda · Otak Buffering',
    accentBg: 'bg-[#EFF6FF]',
    accentText: 'text-[#1D4ED8]',
  },
  {
    id: 'anak_kos',
    title: 'Derita Anak Kos & Kuliah',
    subtitle: 'Tanggal tua, revisi dosen, kopi dingin, dan sinyal wifi sekarat.',
    examples: 'Kucing Skripsi · Dompet Menangis · Otak Buffering',
    accentBg: 'bg-[#FEF3C7]',
    accentText: 'text-[#B45309]',
  },
  {
    id: 'plesetan_benda',
    title: 'Plesetan Benda Sehari-hari',
    subtitle: 'Benda biasa yang tiba-tiba hidup dan bertingkah di luar nalar.',
    examples: 'Keyboard Berjalan · Powerbank Tidur · Dompet Menangis',
    accentBg: 'bg-[#ECFDF5]',
    accentText: 'text-[#047857]',
  },
];

export const PLAYER_AVATARS = [
  '🦊', '🐱', '🐸', '🐼', '🦁', '🐙', '🦄', '🐧',
  '🐯', '🐵', '🐶', '🐰', '🦖', '🦉', '🐝', '🦩',
];

export const DEFAULT_PLAYERS_SEED = [
  { name: 'Budi', avatar: '🦊' },
  { name: 'Sinta', avatar: '🐱' },
  { name: 'Reza', avatar: '🐸' },
  { name: 'Dinda', avatar: '🐼' },
];

/**
 * 6 bespoke studio-generated cartoon illustrations (zero text inside images)
 * saved during asset generation. Used for instant quick-play, ?autostart=1,
 * and blended into theme decks when desired.
 */
export const STUDIO_CURATED_ROUNDS: RoundItem[] = [
  {
    id: 'studio-powerbank-tidur',
    phrase: 'Powerbank Tidur',
    synonyms: ['power bank tidur', 'powerbank bobo', 'powerbank ngantuk'],
    themePack: 'plesetan_benda',
    imageUrl: '/src/assets/images/powerbank_tidur_1798205911466.jpg',
    imageSource: 'studio',
    visualScene: 'Powerbank lucu pakai topi tidur selimutan di kasur empuk.',
  },
  {
    id: 'studio-dompet-menangis',
    phrase: 'Dompet Menangis',
    synonyms: ['dompet nangis', 'dompet sedih', 'dompet kosong nangis'],
    themePack: 'anak_kos',
    imageUrl: '/src/assets/images/dompet_menangis_1798205911651.jpg',
    imageSource: 'studio',
    visualScene: 'Dompet kulit kosong mewek banjir air mata sampai ngengat terbang keluar.',
  },
  {
    id: 'studio-kucing-skripsi',
    phrase: 'Kucing Skripsi',
    synonyms: ['kucing ngerjain skripsi', 'kucing revisi', 'kucing begadang'],
    themePack: 'anak_kos',
    imageUrl: '/src/assets/images/kucing_skripsi_1798205910963.jpg',
    imageSource: 'studio',
    visualScene: 'Kucing oyen berkacamata tepar di atas laptop dikepung tumpukan kertas dan es kopi.',
  },
  {
    id: 'studio-ayam-wisuda',
    phrase: 'Ayam Wisuda',
    synonyms: ['ayam lulus', 'ayam sarjana', 'ayam pakai toga'],
    themePack: 'random',
    imageUrl: '/src/assets/images/ayam_wisuda_1798205912080.jpg',
    imageSource: 'studio',
    visualScene: 'Ayam jago bangga pakai toga wisuda angkat ijazah di panggung penuh konfeti.',
  },
  {
    id: 'studio-otak-buffering',
    phrase: 'Otak Buffering',
    synonyms: ['otak loading', 'otak lemot', 'otak ngehang', 'otak lag'],
    themePack: 'anak_kos',
    imageUrl: '/src/assets/images/otak_buffering_1798205917902.jpg',
    imageSource: 'studio',
    visualScene: 'Otak pink bengong di kursi kayu dengan lingkaran loading berputar di atas kepala.',
  },
  {
    id: 'studio-keyboard-berjalan',
    phrase: 'Keyboard Berjalan',
    synonyms: ['keyboard jalan', 'keyboard lari', 'keyboard jogging'],
    themePack: 'plesetan_benda',
    imageUrl: '/src/assets/images/keyboard_berjalan_1798205915537.jpg',
    imageSource: 'studio',
    visualScene: 'Keyboard warna-warni punya kaki pakai sepatu kets merah asyik jogging di trotoar.',
  },
];

/**
 * Pick curated studio rounds prioritized by the chosen theme pack.
 */
export function getCuratedRoundsForTheme(themePack: ThemePackId, count: number): RoundItem[] {
  const prioritized =
    themePack === 'random'
      ? [...STUDIO_CURATED_ROUNDS]
      : [
          ...STUDIO_CURATED_ROUNDS.filter((r) => r.themePack === themePack),
          ...STUDIO_CURATED_ROUNDS.filter((r) => r.themePack !== themePack),
        ];
  return prioritized.slice(0, Math.min(count, prioritized.length));
}
