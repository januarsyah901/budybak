import { sanitizeSvgMarkup, svgToDataUri } from '../game/rules.ts';
import type { RoundItem, ThemePackId } from '../game/types.ts';

interface FallbackSpec {
  id: string;
  phrase: string;
  synonyms: string[];
  themePack: ThemePackId;
  visualScene: string;
  svg: string;
}

const FALLBACK_SPECS: FallbackSpec[] = [
  {
    id: 'fb-kulkas-galau',
    phrase: 'Kulkas Galau',
    synonyms: ['kulkas sedih', 'kulkas nangis', 'kulkas melamun'],
    themePack: 'plesetan_benda',
    visualScene: 'Kulkas biru duduk di dekat jendela sambil menatap hujan dan memeluk bantal.',
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 600">
      <rect width="800" height="600" fill="#DBEAFE"/>
      <rect x="460" y="70" width="260" height="240" rx="18" fill="#1E3A8A" stroke="#0F172A" stroke-width="5"/>
      <line x1="590" y1="70" x2="590" y2="310" stroke="#0F172A" stroke-width="5"/>
      <line x1="460" y1="190" x2="720" y2="190" stroke="#0F172A" stroke-width="5"/>
      <path d="M510 110 L495 140 M560 120 L545 150 M650 110 L635 140 M680 215 L665 245 M530 220 L515 250" stroke="#93C5FD" stroke-width="5" stroke-linecap="round"/>
      <rect x="0" y="470" width="800" height="130" fill="#FDE68A" stroke="#0F172A" stroke-width="5"/>
      <rect x="170" y="130" width="210" height="340" rx="26" fill="#60A5FA" stroke="#0F172A" stroke-width="5" stroke-linejoin="round"/>
      <line x1="170" y1="255" x2="380" y2="255" stroke="#0F172A" stroke-width="5"/>
      <rect x="342" y="168" width="12" height="58" rx="6" fill="#F8FAFC" stroke="#0F172A" stroke-width="4"/>
      <rect x="342" y="285" width="12" height="75" rx="6" fill="#F8FAFC" stroke="#0F172A" stroke-width="4"/>
      <circle cx="242" cy="192" r="18" fill="#FFFFFF" stroke="#0F172A" stroke-width="5"/>
      <circle cx="304" cy="192" r="18" fill="#FFFFFF" stroke="#0F172A" stroke-width="5"/>
      <circle cx="246" cy="198" r="7" fill="#0F172A"/>
      <circle cx="300" cy="198" r="7" fill="#0F172A"/>
      <path d="M236 232 Q273 212 310 232" fill="none" stroke="#0F172A" stroke-width="5" stroke-linecap="round"/>
      <path d="M225 212 Q216 235 224 245" fill="none" stroke="#38BDF8" stroke-width="5" stroke-linecap="round"/>
      <path d="M322 212 Q330 235 322 245" fill="none" stroke="#38BDF8" stroke-width="5" stroke-linecap="round"/>
    </svg>`,
  },
  {
    id: 'fb-sandal-terbang',
    phrase: 'Sandal Terbang',
    synonyms: ['sendal terbang', 'sandal melayang', 'sendal melayang'],
    themePack: 'random',
    visualScene: 'Sandal jepit bersayap putih terbang tinggi di langit berawan.',
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 600">
      <rect width="800" height="600" fill="#BAE6FD"/>
      <circle cx="140" cy="120" r="55" fill="#FACC15" stroke="#0F172A" stroke-width="5"/>
      <ellipse cx="220" cy="450" rx="110" ry="40" fill="#FFFFFF" stroke="#0F172A" stroke-width="5"/>
      <ellipse cx="620" cy="180" rx="100" ry="38" fill="#FFFFFF" stroke="#0F172A" stroke-width="5"/>
      <path d="M250 280 C160 220 130 290 190 330 C160 350 210 385 275 340 Z" fill="#FFFFFF" stroke="#0F172A" stroke-width="5" stroke-linejoin="round"/>
      <path d="M525 260 C625 190 660 270 595 315 C625 340 570 375 505 330 Z" fill="#FFFFFF" stroke="#0F172A" stroke-width="5" stroke-linejoin="round"/>
      <ellipse cx="395" cy="310" rx="125" ry="62" transform="rotate(-14 395 310)" fill="#F97316" stroke="#0F172A" stroke-width="5"/>
      <path d="M330 290 Q415 245 480 295" fill="none" stroke="#FEF08A" stroke-width="10" stroke-linecap="round"/>
      <path d="M330 290 Q415 245 480 295" fill="none" stroke="#0F172A" stroke-width="5" stroke-linecap="round"/>
      <circle cx="355" cy="318" r="14" fill="#FFFFFF" stroke="#0F172A" stroke-width="4"/>
      <circle cx="400" cy="308" r="14" fill="#FFFFFF" stroke="#0F172A" stroke-width="4"/>
      <circle cx="359" cy="318" r="6" fill="#0F172A"/>
      <circle cx="404" cy="308" r="6" fill="#0F172A"/>
      <path d="M362 344 Q388 355 412 336" fill="none" stroke="#0F172A" stroke-width="5" stroke-linecap="round"/>
    </svg>`,
  },
  {
    id: 'fb-wifi-sekarat',
    phrase: 'Wifi Sekarat',
    synonyms: ['sinyal sekarat', 'wifi lemot', 'sinyal hilang'],
    themePack: 'anak_kos',
    visualScene: 'Ikon sinyal wifi terbaring di ranjang rumah sakit memakai perban dengan satu bar merah berkedip.',
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 600">
      <rect width="800" height="600" fill="#FEF3C7"/>
      <rect x="130" y="340" width="540" height="140" rx="20" fill="#FFFFFF" stroke="#0F172A" stroke-width="5"/>
      <rect x="115" y="290" width="35" height="220" rx="10" fill="#64748B" stroke="#0F172A" stroke-width="5"/>
      <rect x="650" y="320" width="35" height="190" rx="10" fill="#64748B" stroke="#0F172A" stroke-width="5"/>
      <rect x="170" y="315" width="120" height="45" rx="18" fill="#BAE6FD" stroke="#0F172A" stroke-width="5"/>
      <path d="M320 285 Q410 190 500 285" fill="none" stroke="#CBD5E1" stroke-width="18" stroke-linecap="round"/>
      <path d="M350 315 Q410 245 470 315" fill="none" stroke="#CBD5E1" stroke-width="18" stroke-linecap="round"/>
      <circle cx="410" cy="340" r="26" fill="#EF4444" stroke="#0F172A" stroke-width="5"/>
      <circle cx="399" cy="336" r="6" fill="#FFFFFF"/>
      <circle cx="421" cy="336" r="6" fill="#FFFFFF"/>
      <path d="M398 352 Q410 344 422 352" fill="none" stroke="#0F172A" stroke-width="4" stroke-linecap="round"/>
      <rect x="570" y="130" width="140" height="100" rx="14" fill="#0F172A" stroke="#0F172A" stroke-width="5"/>
      <polyline points="585,180 615,180 630,150 645,210 660,180 695,180" fill="none" stroke="#22C55E" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>
    </svg>`,
  },
  {
    id: 'fb-kipas-pensiun',
    phrase: 'Kipas Pensiun',
    synonyms: ['kipas angin pensiun', 'kipas santai', 'kipas liburan'],
    themePack: 'plesetan_benda',
    visualScene: 'Kipas angin berkumis memakai topi pantai dan kacamata hitam duduk santai di kursi malas.',
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 600">
      <rect width="800" height="600" fill="#ECFDF5"/>
      <rect x="0" y="450" width="800" height="150" fill="#FDE047" stroke="#0F172A" stroke-width="5"/>
      <path d="M220 440 L340 440 L460 360 L540 360" fill="none" stroke="#B45309" stroke-width="14" stroke-linecap="round" stroke-linejoin="round"/>
      <circle cx="380" cy="230" r="115" fill="#93C5FD" stroke="#0F172A" stroke-width="5"/>
      <circle cx="380" cy="230" r="88" fill="#EFF6FF" stroke="#0F172A" stroke-width="4"/>
      <rect x="364" y="345" width="32" height="90" fill="#64748B" stroke="#0F172A" stroke-width="5"/>
      <rect x="315" y="425" width="130" height="24" rx="12" fill="#334155" stroke="#0F172A" stroke-width="5"/>
      <rect x="322" y="198" width="48" height="28" rx="8" fill="#0F172A"/>
      <rect x="390" y="198" width="48" height="28" rx="8" fill="#0F172A"/>
      <line x1="370" y1="212" x2="390" y2="212" stroke="#0F172A" stroke-width="5"/>
      <path d="M342 260 Q380 285 418 260" fill="none" stroke="#0F172A" stroke-width="5" stroke-linecap="round"/>
      <ellipse cx="380" cy="112" rx="95" ry="22" fill="#F59E0B" stroke="#0F172A" stroke-width="5"/>
      <path d="M330 112 C335 70 425 70 430 112 Z" fill="#FBBF24" stroke="#0F172A" stroke-width="5"/>
    </svg>`,
  },
  {
    id: 'fb-mie-mewah',
    phrase: 'Mie Mewah',
    synonyms: ['mie instan mewah', 'indomie sultan', 'mie sultan'],
    themePack: 'anak_kos',
    visualScene: 'Mangkok mie instan memakai mahkota emas dikelilingi kilauan permata.',
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 600">
      <rect width="800" height="600" fill="#FFF7ED"/>
      <polygon points="310,165 340,95 400,145 460,95 490,165" fill="#FACC15" stroke="#0F172A" stroke-width="5" stroke-linejoin="round"/>
      <path d="M230 295 C230 215 570 215 570 295 Z" fill="#FDE047" stroke="#0F172A" stroke-width="5"/>
      <path d="M265 270 Q310 245 355 270 Q400 295 445 270 Q490 245 535 270" fill="none" stroke="#CA8A04" stroke-width="6" stroke-linecap="round"/>
      <path d="M205 295 L595 295 C580 430 495 470 400 470 C305 470 220 430 205 295 Z" fill="#EF4444" stroke="#0F172A" stroke-width="5" stroke-linejoin="round"/>
      <rect x="330" y="470" width="140" height="24" rx="10" fill="#B91C1C" stroke="#0F172A" stroke-width="5"/>
      <circle cx="355" cy="365" r="18" fill="#FFFFFF" stroke="#0F172A" stroke-width="5"/>
      <circle cx="445" cy="365" r="18" fill="#FFFFFF" stroke="#0F172A" stroke-width="5"/>
      <circle cx="358" cy="365" r="7" fill="#0F172A"/>
      <circle cx="442" cy="365" r="7" fill="#0F172A"/>
      <path d="M368 405 Q400 430 432 405" fill="none" stroke="#0F172A" stroke-width="5" stroke-linecap="round"/>
      <polygon points="150,180 165,150 180,180 165,210" fill="#38BDF8" stroke="#0F172A" stroke-width="4"/>
      <polygon points="635,190 650,160 665,190 650,220" fill="#38BDF8" stroke="#0F172A" stroke-width="4"/>
    </svg>`,
  },
];

export function getLocalFallbackRounds(
  themePack: ThemePackId,
  count: number,
  excludePhrases: string[] = []
): RoundItem[] {
  const excluded = new Set(excludePhrases.map((p) => p.toLowerCase()));
  const filtered = FALLBACK_SPECS.filter((s) => !excluded.has(s.phrase.toLowerCase()));
  const prioritized =
    themePack === 'random'
      ? filtered
      : [
          ...filtered.filter((s) => s.themePack === themePack),
          ...filtered.filter((s) => s.themePack !== themePack),
        ];

  return prioritized.slice(0, count).map((spec) => {
    const cleanSvg = sanitizeSvgMarkup(spec.svg) ?? spec.svg;
    return {
      id: `${spec.id}-${Date.now()}`,
      phrase: spec.phrase,
      synonyms: spec.synonyms,
      themePack: spec.themePack,
      imageUrl: svgToDataUri(cleanSvg),
      imageSource: 'ai-svg',
      visualScene: spec.visualScene,
    };
  });
}

export function buildLocalFallbackRoast(
  answer: string,
  wrongGuesses: Array<{ playerName: string; guessText: string }>,
  fastestPlayerName: string | null
): string {
  const lastWrong = wrongGuesses[wrongGuesses.length - 1];
  if (lastWrong) {
    return `Tebakan "${lastWrong.guessText}" dari ${lastWrong.playerName} jauh banget dari ${answer}, imajinasinya kelewat jauh!`;
  }
  if (fastestPlayerName) {
    return `Mantap ${fastestPlayerName}, refleksnya secepat kilat menebak ${answer}!`;
  }
  return `Wah semua kompak bengong melihat ${answer}, ronde berikutnya jangan kasih kendor!`;
}
