import { GoogleGenAI } from '@google/genai';
import { sanitizeSvgMarkup, svgToDataUri } from '../game/rules.ts';
import type { ThemePackId } from '../game/types.ts';

export interface PlannedAiPhrase {
  phrase: string;
  synonyms: string[];
  visualScene: string;
}

export function getConfiguredGeminiModel(): string {
  return (process.env.GEMINI_MODEL || 'gemini-helium').trim() || 'gemini-helium';
}

function getAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    const err = new Error(
      'GEMINI_API_KEY belum terpasang di server.'
    ) as Error & { statusCode?: number };
    err.statusCode = 503;
    throw err;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

export function formatGeminiError(err: unknown): { status: number; message: string } {
  const raw = err instanceof Error ? err.message : String(err);
  const statusCode =
    typeof err === 'object' && err !== null && 'statusCode' in err
      ? Number((err as { statusCode?: number }).statusCode)
      : typeof err === 'object' && err !== null && 'status' in err
        ? Number((err as { status?: number }).status)
        : 500;

  if (statusCode === 403 || raw.includes('PERMISSION_DENIED') || raw.includes('API_KEY_INVALID')) {
    return {
      status: 403,
      message: 'API key Gemini tidak valid atau tidak memiliki izin.',
    };
  }
  if (statusCode === 429 || raw.includes('RESOURCE_EXHAUSTED')) {
    return {
      status: 429,
      message: 'Kuota API Gemini sedang penuh (429). Menggunakan mode cadangan atau coba lagi sebentar.',
    };
  }
  return {
    status: statusCode >= 400 && statusCode < 600 ? statusCode : 500,
    message: raw || 'Terjadi gangguan pada layanan Gemini AI.',
  };
}

async function withRetry<T>(fn: () => Promise<T>, maxRetries = 2): Promise<T> {
  let lastError: unknown;
  for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
    try {
      return await fn();
    } catch (err) {
      lastError = err;
      const msg = err instanceof Error ? err.message : String(err);
      const isRetryable =
        msg.includes('503') ||
        msg.includes('500') ||
        msg.includes('UNAVAILABLE') ||
        msg.includes('fetch failed');
      if (!isRetryable || attempt === maxRetries) {
        throw err;
      }
      await new Promise((resolve) => setTimeout(resolve, 450 * (attempt + 1)));
    }
  }
  throw lastError;
}

const THEME_DESCRIPTIONS: Record<ThemePackId, string> = {
  random:
    'Random Ternyeleneh: kombinasi benda/hewan/aktivitas paling absurd, kocak, dan viral khas tongkrongan Indonesia (contoh gaya: "Ayam Wisuda", "Sinyal Hilang", "Kucing Dangdut", "Bantal Liburan", "Sandal Terbang", "Kipas Angin Pensiun").',
  anak_kos:
    'Derita Anak Kos & Kuliah: realita kocak anak kos dan mahasiswa Indonesia seperti tanggal tua, mie instan, revisi dosen, skripsi, wifi lemot, begadang, cucian menumpuk (contoh gaya: "Dompet Menangis", "Kucing Skripsi", "Otak Buffering", "Mie Instan Mewah", "Dosen Menghilang", "Wifi Sekarat").',
  plesetan_benda:
    'Plesetan Benda Sehari-hari: benda rumah tangga atau gadget sehari-hari yang diberi sifat/tingkah manusia secara absurd (contoh gaya: "Powerbank Tidur", "Keyboard Berjalan", "Kulkas Galau", "Setrika Joget", "Gayung Sultan", "Colokan Jatuh Cinta").',
};

async function runPromptText(params: {
  systemInstruction: string;
  input: string;
  jsonSchema?: Record<string, unknown>;
}): Promise<string> {
  const ai = getAiClient();
  const model = getConfiguredGeminiModel();

  try {
    const interaction = await withRetry(() =>
      ai.interactions.create({
        model,
        system_instruction: params.systemInstruction,
        input: params.input,
        generation_config: { thinking_level: 'minimal' },
        ...(params.jsonSchema
          ? {
              response_format: {
                type: 'text' as const,
                mime_type: 'application/json',
                schema: params.jsonSchema,
              },
            }
          : {}),
        store: false,
      })
    );
    return interaction.output_text?.trim() ?? '';
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    // Fallback to standard generateContent if interactions API rejects model/endpoint
    if (msg.includes('404') || msg.includes('400') || msg.includes('not found') || msg.includes('interactions')) {
      const response = await withRetry(() =>
        ai.models.generateContent({
          model,
          contents: params.input,
          config: {
            systemInstruction: params.systemInstruction,
            ...(params.jsonSchema
              ? {
                  responseMimeType: 'application/json',
                  responseSchema: params.jsonSchema,
                }
              : {}),
          },
        })
      );
      return response.text?.trim() ?? '';
    }
    throw err;
  }
}

export async function planAiRoundsServer(
  themePack: ThemePackId,
  count: number,
  excludePhrases: string[]
): Promise<PlannedAiPhrase[]> {
  const themeDesc = THEME_DESCRIPTIONS[themePack] ?? THEME_DESCRIPTIONS.random;
  const text = await runPromptText({
    systemInstruction:
      'Kamu adalah Game Master game pesta Indonesia "BUDYBAK: Tebak Gambar Nyeleneh". ' +
      'Tugasmu membuat frasa tebak gambar 2-3 kata Bahasa Indonesia yang sangat lucu, visual, absurd, mudah digambar jadi kartun ekspresif, dan akrab dengan budaya Indonesia. ' +
      'Hindari kata-kata kasar/SARA. Setiap frasa HARUS unik, konkret secara visual, dan tidak boleh mengulang daftar pengecualian.',
    input:
      `Buatkan tepat ${count} frasa tebak gambar untuk paket tema:\n${themeDesc}\n\n` +
      (excludePhrases.length > 0
        ? `JANGAN gunakan frasa berikut karena sudah dipakai: ${excludePhrases.join(', ')}.\n`
        : '') +
      'Untuk setiap item berikan:\n' +
      '- phrase: 2 sampai 3 kata Title Case (contoh: "Kulkas Galau", "Sinyal Hilang")\n' +
      '- synonyms: 2-3 variasi jawaban yang masih dianggap benar dalam bahasa Indonesia santai\n' +
      '- visualScene: deskripsi visual adegan kartun ekspresif tanpa teks apapun (1-2 kalimat singkat untuk ilustrator).',
    jsonSchema: {
      type: 'object',
      properties: {
        items: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              phrase: { type: 'string' },
              synonyms: { type: 'array', items: { type: 'string' } },
              visualScene: { type: 'string' },
            },
            required: ['phrase', 'synonyms', 'visualScene'],
          },
        },
      },
      required: ['items'],
    },
  });

  const parsed = JSON.parse(text || '{"items":[]}');
  return Array.isArray(parsed.items) ? parsed.items.slice(0, count) : [];
}

export async function drawAiCartoonServer(
  phrase: string,
  visualScene: string
): Promise<{ imageUrl: string; imageSource: 'ai-svg' }> {
  const rawText = await runPromptText({
    systemInstruction:
      'You are a fast 2D cartoon vector illustrator for a Gartic-style party game. ' +
      'Output ONLY one valid <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 600">...</svg> artwork. ' +
      'STRICT RULES:\n' +
      '1. ABSOLUTELY NO <text>, <tspan>, letters, words, or numbers anywhere in the SVG.\n' +
      '2. Use clean Saturday-morning cartoon styling: colorful backdrop rect/gradient, bold dark comic ink outlines (#0F172A, stroke-width 5, stroke-linecap="round", stroke-linejoin="round"), big hilarious googly eyes, expressive pose, and 1-2 unmistakable props.\n' +
      '3. Keep the SVG concise (25 to 45 clean shapes/paths) so it draws fast and crisp.',
    input:
      `Draw a funny, unmistakable 2D cartoon illustration for the Indonesian absurd phrase "${phrase}".\n` +
      `Scene: ${visualScene || phrase}.\n` +
      'ZERO text, ZERO letters, ZERO numbers. Output raw <svg> only.',
  });

  const sanitized = sanitizeSvgMarkup(rawText);
  if (!sanitized) {
    throw new Error('AI gagal menghasilkan ilustrasi vektor yang valid.');
  }

  return {
    imageUrl: svgToDataUri(sanitized),
    imageSource: 'ai-svg',
  };
}

export async function evaluateGuessSemanticallyServer(
  guess: string,
  answer: string,
  synonyms: string[]
): Promise<'EXACT' | 'CLOSE' | 'WRONG'> {
  const text = await runPromptText({
    systemInstruction:
      'Kamu adalah juri game tebak gambar Indonesia bergaya Gartic.io. ' +
      'Evaluasi tebakan pemain dibandingkan jawaban rahasia secara cepat dan adil.\n' +
      '- "EXACT": maknanya sama persis atau sinonim langsung dalam bahasa Indonesia sehari-hari (misal "dompet nangis" untuk "Dompet Menangis", "otak loading" untuk "Otak Buffering").\n' +
      '- "CLOSE": sudah sangat dekat, misalnya salah satu kata utama sudah benar atau konsepnya hampir kena tapi kurang tepat.\n' +
      '- "WRONG": melenceng, ngawur, atau belum dekat.',
    input:
      `Jawaban rahasia: "${answer}"\n` +
      (synonyms.length ? `Sinonim diterima: ${synonyms.join(', ')}\n` : '') +
      `Tebakan pemain: "${guess}"\n` +
      'Tentukan verdict: "EXACT", "CLOSE", atau "WRONG".',
    jsonSchema: {
      type: 'object',
      properties: {
        verdict: {
          type: 'string',
          enum: ['EXACT', 'CLOSE', 'WRONG'],
        },
      },
      required: ['verdict'],
    },
  });

  const parsed = JSON.parse(text || '{"verdict":"WRONG"}');
  return parsed.verdict === 'EXACT' || parsed.verdict === 'CLOSE' ? parsed.verdict : 'WRONG';
}

export async function generateRoundRoastServer(params: {
  answer: string;
  wrongGuesses: Array<{ playerName: string; guessText: string }>;
  fastestPlayerName: string | null;
}): Promise<string> {
  const wrongList =
    params.wrongGuesses.length > 0
      ? params.wrongGuesses
          .slice(-12)
          .map((g) => `- ${g.playerName}: "${g.guessText}"`)
          .join('\n')
      : 'Tidak ada tebakan salah yang masuk.';

  const text = await runPromptText({
    systemInstruction:
      'Kamu adalah host game pesta Indonesia yang super kocak, jenaka, santai, dan sopan. ' +
      'Tulis TEPAT 1 kalimat pendek (maksimal 24 kata) dalam bahasa Indonesia gaul yang ramah untuk me-roast tebakan salah paling nyeleneh dari ronde barusan. ' +
      'Jika tidak ada tebakan salah, puji kecepatan pemain tercepat atau sindir halus kalau semua bengong. ' +
      'Jangan pakai tanda kutip pembungkus atau awalan label.',
    input:
      `Jawaban benar: "${params.answer}"\n` +
      `Pemain tercepat: ${params.fastestPlayerName ?? 'Tidak ada yang berhasil menebak'}\n` +
      `Daftar tebakan salah:\n${wrongList}\n` +
      'Buat 1 kalimat komentar roast paling lucu!',
  });

  return text.replace(/^["']|["']$/g, '');
}
