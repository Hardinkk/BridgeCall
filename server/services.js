import { EdgeTTS } from 'node-edge-tts';

const LANGUAGES = new Set(['en', 'ru']);
const translationCache = new Map();
const audioCache = new Map();

const VOICES = {
  en: 'en-US-AriaNeural',
  ru: 'ru-RU-SvetlanaNeural',
};

function cleanText(value) {
  return String(value || '').replace(/\s+/g, ' ').trim();
}

function decodeEntities(value) {
  return String(value || '')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');
}

async function fetchWithTimeout(url, options = {}, timeout = 12000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeout);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function translateWithMyMemorySingle(text, source, target) {
  const url = `https://api.mymemory.translated.net/get?q=${encodeURIComponent(text)}&langpair=${source}%7C${target}`;
  const response = await fetchWithTimeout(url, {
    headers: { Accept: 'application/json', 'User-Agent': 'BridgeCall/1.0' },
  });
  if (!response.ok) throw new Error(`Translation provider returned ${response.status}`);
  const data = await response.json();
  const translated = data?.responseData?.translatedText;
  if (!translated || Number(data?.responseStatus) >= 400 || data?.quotaFinished) {
    throw new Error(data?.responseDetails || 'Translation provider is unavailable');
  }
  return decodeEntities(translated);
}

function conversationalClauses(text) {
  // Translating a greeting and its question separately avoids a common
  // failure mode in phrase-based providers, which can drop the question.
  const clauses = text.split(/(?<=[,;!?])\s*|(?<=\.)\s+(?=[A-ZА-ЯЁ])/).map((part) => part.trim()).filter(Boolean);
  return clauses.length > 1 && clauses.length <= 3 ? clauses : [text];
}

async function translateClause(clause, source, target) {
  const punctuation = clause.match(/[,;.!?]+$/)?.[0] || '';
  const core = punctuation ? clause.slice(0, -punctuation.length).trim() : clause;
  // Commas and exclamations often work better without their trailing mark;
  // questions generally need the complete sentence for context.
  const useCore = punctuation === ',' || punctuation === '!' || !punctuation;
  const preferred = useCore ? core || clause : clause;
  const alternate = useCore ? clause : core || clause;
  let translated = await translateWithMyMemorySingle(preferred, source, target);
  const normalized = (value) => value.toLocaleLowerCase().replace(/[^a-zа-яё0-9]/gi, '');
  if (!translated || normalized(translated) === normalized(preferred)) {
    translated = await translateWithMyMemorySingle(alternate, source, target);
  }
  translated = translated.replace(/^[\s—–-]+/, '').trim();
  if (punctuation) translated = translated.replace(/[,;.!?]+$/, '').trim();
  if (/^[a-zа-яё]/.test(core) && translated) translated = translated[0].toLocaleLowerCase() + translated.slice(1);
  if (/^[A-ZА-ЯЁ]/.test(core) && translated) translated = translated[0].toLocaleUpperCase() + translated.slice(1);
  return `${translated}${punctuation}`;
}

async function translateWithMyMemory(text, source, target) {
  const clauses = conversationalClauses(text);
  if (clauses.length === 1) return translateClause(text, source, target);
  const translated = await Promise.all(clauses.map((clause) => translateClause(clause, source, target)));
  return translated.map((part, index) => {
    if (index > 0 && /^[a-zа-яё]/.test(clauses[index]) && part) {
      return part[0].toLocaleLowerCase() + part.slice(1);
    }
    return part;
  }).join(' ');
}

async function translateWithGoogle(text, source, target) {
  const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=${source}&tl=${target}&dt=t&q=${encodeURIComponent(text)}`;
  const response = await fetchWithTimeout(url, {
    headers: { Accept: 'application/json', 'User-Agent': 'Mozilla/5.0' },
  });
  if (!response.ok) throw new Error(`Translation provider returned ${response.status}`);
  const data = await response.json();
  const translated = Array.isArray(data?.[0])
    ? data[0].map((part) => part?.[0] || '').join('')
    : '';
  if (!translated) throw new Error('Translation provider returned an empty response');
  return translated;
}

/**
 * Translate short conversational phrases. MyMemory is used first because it
 * does not require an API key; Google's public endpoint is a fallback.
 */
export async function translateText(value, source, target) {
  const text = cleanText(value).slice(0, 1000);
  if (!text) throw new Error('There is no text to translate.');
  if (!LANGUAGES.has(source) || !LANGUAGES.has(target)) {
    throw new Error('Please choose English or Russian.');
  }
  if (source === target) return { text, provider: 'same-language' };

  const key = `${source}:${target}:${text}`;
  if (translationCache.has(key)) return translationCache.get(key);

  let result;
  let provider = 'mymemory';
  try {
    result = await translateWithMyMemory(text, source, target);
  } catch (myMemoryError) {
    try {
      result = await translateWithGoogle(text, source, target);
      provider = 'google';
    } catch (googleError) {
      throw new Error('Translation is temporarily unavailable. Please try again or use the original audio.');
    }
  }

  const translated = cleanText(result);
  const payload = { text: translated, provider };
  // A small bounded cache avoids repeated requests for common phrases.
  if (translationCache.size > 250) translationCache.clear();
  translationCache.set(key, payload);
  return payload;
}

function splitForSpeech(text, maxCharacters = 1400) {
  const clean = cleanText(text).slice(0, 4000);
  if (clean.length <= maxCharacters) return [clean];
  const chunks = [];
  let remaining = clean;
  while (remaining.length > maxCharacters) {
    const window = remaining.slice(0, maxCharacters + 1);
    const sentenceEnd = Math.max(
      window.lastIndexOf('. '),
      window.lastIndexOf('! '),
      window.lastIndexOf('? '),
      window.lastIndexOf('। '),
    );
    const splitAt = sentenceEnd > maxCharacters * 0.55 ? sentenceEnd + 1 : maxCharacters;
    chunks.push(remaining.slice(0, splitAt).trim());
    remaining = remaining.slice(splitAt).trim();
  }
  if (remaining) chunks.push(remaining);
  return chunks.filter(Boolean);
}

async function synthesizeWithEdge(text, language) {
  const locale = language === 'ru' ? 'ru-RU' : 'en-US';
  const tts = new EdgeTTS({
    voice: VOICES[language],
    lang: locale,
    outputFormat: 'audio-24khz-48kbitrate-mono-mp3',
    timeout: 18000,
  });
  const chunks = [];
  for await (const chunk of tts.streamAudio(text)) {
    if (Buffer.isBuffer(chunk)) chunks.push(chunk);
  }
  if (!chunks.length) throw new Error('The neural voice returned no audio.');
  return Buffer.concat(chunks);
}

async function synthesizeWithGoogle(text, language) {
  // Google's TTS endpoint accepts short phrases; split long messages into
  // safe chunks and concatenate the resulting MPEG audio streams.
  const chunks = [];
  for (const part of splitForSpeech(text, 160)) {
    const url = `https://translate.google.com/translate_tts?ie=UTF-8&client=tw-ob&tl=${language}&q=${encodeURIComponent(part)}`;
    const response = await fetchWithTimeout(url, {
      headers: { 'User-Agent': 'Mozilla/5.0', Referer: 'https://translate.google.com/' },
    }, 15000);
    if (!response.ok) throw new Error(`Voice provider returned ${response.status}`);
    const type = response.headers.get('content-type') || '';
    if (!type.includes('audio')) throw new Error('Voice provider did not return audio.');
    chunks.push(Buffer.from(await response.arrayBuffer()));
  }
  if (!chunks.length) throw new Error('The voice provider returned no audio.');
  return Buffer.concat(chunks);
}

/** Produce natural neural speech, with a no-key fallback for resilience. */
export async function synthesizeSpeech(value, language) {
  const text = cleanText(value).slice(0, 4000);
  if (!text) throw new Error('There is no text to speak.');
  if (!LANGUAGES.has(language)) throw new Error('Please choose English or Russian.');

  const key = `${language}:${text}`;
  if (audioCache.has(key)) return { audio: audioCache.get(key), provider: 'cache' };

  let audio;
  let provider = 'edge-neural';
  try {
    // Edge handles longer text itself, but chunking keeps requests responsive
    // and avoids a single large synthesis request.
    const parts = splitForSpeech(text, 1400);
    const buffers = [];
    for (const part of parts) buffers.push(await synthesizeWithEdge(part, language));
    audio = Buffer.concat(buffers);
  } catch (edgeError) {
    try {
      audio = await synthesizeWithGoogle(text, language);
      provider = 'google-voice';
    } catch (googleError) {
      throw new Error('Translated voice is temporarily unavailable. You can use the live captions or original audio.');
    }
  }

  if (audioCache.size > 80) audioCache.clear();
  audioCache.set(key, audio);
  return { audio, provider };
}

export function isSupportedLanguage(language) {
  return LANGUAGES.has(language);
}
