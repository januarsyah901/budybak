import 'dotenv/config';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';
import { sanitizeSvgMarkup, svgToDataUri } from './src/game/rules.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const TEXT_MODEL = 'gemini-helium';

function getAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    const err = new Error(
      'GEMINI_API_KEY belum terpasang di server. Silakan atur API key di panel Settings > Secrets.'
    ) as Error & { statusCode?: number };
    err.statusCode = 503;
    throw err;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

function formatGeminiError(err: unknown): { status: number; message: string } {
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
      message:
        'API key Gemini tidak valid atau tidak memiliki izin. Silakan periksa API key Anda di panel Settings > Secrets.',
    };
  }
  if (statusCode === 429 || raw.includes('RESOURCE_EXHAUSTED')) {
    return {
      status: 429,
      message:
        'Kuota API Gemini sedang penuh (429). Tunggu sebentar lalu coba lagi, atau gunakan Paket Cepat Studio.',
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

const THEME_DESCRIPTIONS: Record<string, string> = {
  random:
    'Random Ternyeleneh: kombinasi benda/hewan/aktivitas paling absurd, kocak, dan viral khas tongkrongan Indonesia (contoh gaya: "Ayam Wisuda", "Sinyal Hilang", "Kucing Dangdut", "Bantal Liburan", "Sandal Terbang", "Kipas Angin Pensiun").',
  anak_kos:
    'Derita Anak Kos & Kuliah: realita kocak anak kos dan mahasiswa Indonesia seperti tanggal tua, mie instan, revisi dosen, skripsi, wifi lemot, begadang, cucian menumpuk (contoh gaya: "Dompet Menangis", "Kucing Skripsi", "Otak Buffering", "Mie Instan Mewah", "Dosen Menghilang", "Wifi Sekarat").',
  plesetan_benda:
    'Plesetan Benda Sehari-hari: benda rumah tangga atau gadget sehari-hari yang diberi sifat/tingkah manusia secara absurd (contoh gaya: "Powerbank Tidur", "Keyboard Berjalan", "Kulkas Galau", "Setrika Joget", "Gayung Sultan", "Colokan Jatuh Cinta").',
};

const app = express();
app.use(express.json({ limit: '2mb' }));

app.get('/api/health', (_req, res) => {
  res.json({ ok: true });
});

/**
 * 1. Plan N funny, absurd Indonesian phrases for the chosen theme pack.
 */
app.post('/api/rounds/plan', async (req, res) => {
  try {
    const themePack = String(req.body?.themePack || 'random');
    const count = Math.min(Math.max(Number(req.body?.count || 3), 1), 8);
    const excludePhrases: string[] = Array.isArray(req.body?.excludePhrases)
      ? req.body.excludePhrases.map(String)
      : [];

    const ai = getAiClient();
    const themeDesc = THEME_DESCRIPTIONS[themePack] ?? THEME_DESCRIPTIONS.random;

    const interaction = await withRetry(() =>
      ai.interactions.create({
        model: TEXT_MODEL,
        system_instruction:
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
        generation_config: { thinking_level: 'minimal' },
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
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
        },
        store: false,
      })
    );

    const parsed = JSON.parse(interaction.output_text?.trim() || '{"items":[]}');
    const items = Array.isArray(parsed.items) ? parsed.items.slice(0, count) : [];

    res.json({ items });
  } catch (err) {
    const formatted = formatGeminiError(err);
    res.status(formatted.status).json({ error: formatted.message });
  }
});

/**
 * 2. Draw an expressive, colorful 2D cartoon SVG illustration (ZERO text/letters inside!).
 */
app.post('/api/rounds/draw', async (req, res) => {
  try {
    const phrase = String(req.body?.phrase || '').trim();
    const visualScene = String(req.body?.visualScene || '').trim();
    if (!phrase) {
      res.status(400).json({ error: 'Frasa gambar wajib diisi.' });
      return;
    }

    const ai = getAiClient();
    const interaction = await withRetry(() =>
      ai.interactions.create({
        model: TEXT_MODEL,
        system_instruction:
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
        generation_config: { thinking_level: 'minimal' },
        store: false,
      })
    );

    const rawText = interaction.output_text ?? '';
    const sanitized = sanitizeSvgMarkup(rawText);
    if (!sanitized) {
      res.status(502).json({
        error: 'AI gagal menghasilkan ilustrasi vektor yang valid. Silakan coba lagi.',
      });
      return;
    }

    res.json({
      imageUrl: svgToDataUri(sanitized),
      imageSource: 'ai-svg',
    });
  } catch (err) {
    const formatted = formatGeminiError(err);
    res.status(formatted.status).json({ error: formatted.message });
  }
});

/**
 * 3. Smart semantic guess evaluation using Gemini for creative Indonesian phrasing.
 */
app.post('/api/guess/evaluate', async (req, res) => {
  try {
    const guess = String(req.body?.guess || '').trim();
    const answer = String(req.body?.answer || '').trim();
    const synonyms: string[] = Array.isArray(req.body?.synonyms)
      ? req.body.synonyms.map(String)
      : [];

    if (!guess || !answer) {
      res.status(400).json({ error: 'Tebakan dan jawaban wajib diisi.' });
      return;
    }

    const ai = getAiClient();
    const interaction = await withRetry(() =>
      ai.interactions.create({
        model: TEXT_MODEL,
        system_instruction:
          'Kamu adalah juri game tebak gambar Indonesia bergaya Gartic.io. ' +
          'Evaluasi tebakan pemain dibandingkan jawaban rahasia secara cepat dan adil.\n' +
          '- "EXACT": maknanya sama persis atau sinonim langsung dalam bahasa Indonesia sehari-hari (misal "dompet nangis" untuk "Dompet Menangis", "otak loading" untuk "Otak Buffering").\n' +
          '- "CLOSE": sudah sangat dekat, misalnya salah satu kata utama sudah benar atau konsepnya hampir kena tapi kurang tepat (misal "kucing kerja" untuk "Kucing Skripsi", atau "powerbank bobo siang" terlalu jauh tapi mirip).\n' +
          '- "WRONG": melenceng, ngawur, atau belum dekat.',
        input:
          `Jawaban rahasia: "${answer}"\n` +
          (synonyms.length ? `Sinonim diterima: ${synonyms.join(', ')}\n` : '') +
          `Tebakan pemain: "${guess}"\n` +
          'Tentukan verdict: "EXACT", "CLOSE", atau "WRONG".',
        generation_config: { thinking_level: 'minimal' },
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              verdict: {
                type: 'string',
                enum: ['EXACT', 'CLOSE', 'WRONG'],
              },
            },
            required: ['verdict'],
          },
        },
        store: false,
      })
    );

    const parsed = JSON.parse(interaction.output_text?.trim() || '{"verdict":"WRONG"}');
    const verdict =
      parsed.verdict === 'EXACT' || parsed.verdict === 'CLOSE' ? parsed.verdict : 'WRONG';

    res.json({ verdict });
  } catch (err) {
    const formatted = formatGeminiError(err);
    res.status(formatted.status).json({ error: formatted.message });
  }
});

/**
 * 4. Generate a witty 1-sentence Indonesian AI Game Master roast between rounds.
 */
app.post('/api/round/roast', async (req, res) => {
  try {
    const answer = String(req.body?.answer || '').trim();
    const wrongGuesses: Array<{ playerName: string; guessText: string }> = Array.isArray(
      req.body?.wrongGuesses
    )
      ? req.body.wrongGuesses.slice(-12)
      : [];
    const fastestPlayerName = req.body?.fastestPlayerName
      ? String(req.body.fastestPlayerName)
      : null;

    if (!answer) {
      res.status(400).json({ error: 'Jawaban ronde wajib diisi.' });
      return;
    }

    const ai = getAiClient();
    const wrongList =
      wrongGuesses.length > 0
        ? wrongGuesses.map((g) => `- ${g.playerName}: "${g.guessText}"`).join('\n')
        : 'Tidak ada tebakan salah yang masuk.';

    const interaction = await withRetry(() =>
      ai.interactions.create({
        model: TEXT_MODEL,
        system_instruction:
          'Kamu adalah host game pesta Indonesia yang super kocak, jenaka, santai, dan sopan. ' +
          'Tulis TEPAT 1 kalimat pendek (maksimal 24 kata) dalam bahasa Indonesia gaul yang ramah untuk me-roast tebakan salah paling nyeleneh dari ronde barusan. ' +
          'Jika tidak ada tebakan salah, puji kecepatan pemain tercepat atau sindir halus kalau semua bengong. ' +
          'Jangan pakai tanda kutip pembungkus atau awalan label.',
        input:
          `Jawaban benar: "${answer}"\n` +
          `Pemain tercepat: ${fastestPlayerName ?? 'Tidak ada yang berhasil menebak'}\n` +
          `Daftar tebakan salah:\n${wrongList}\n` +
          'Buat 1 kalimat komentar roast paling lucu!',
        generation_config: { thinking_level: 'minimal' },
        store: false,
      })
    );

    const roast = (interaction.output_text ?? '').trim().replace(/^["']|["']$/g, '');
    res.json({ roast });
  } catch (err) {
    const formatted = formatGeminiError(err);
    res.status(formatted.status).json({ error: formatted.message });
  }
});

async function startServer() {
  if (process.env.NODE_ENV === 'production') {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`GARTIC AI server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
