// Transforma a fala em texto enquanto a pessoa fala, com o Gemini (uso gratuito). A chave nunca vai para a tela: o áudio passa por aqui.
import { randomUUID } from 'node:crypto';

const ADDRESS = process.env.GEMINI_LIVE ?? 'wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent';
const MODEL = 'gemini-transcribe-live-1';
const CODES = { pt: 'pt-BR', en: 'en-US', es: 'es-419' };
const FAILED = 'Não deu para ouvir agora. Tente de novo daqui a pouco, ou escreva.';
const sessions = new Map();

export async function startVoice(store) {
  if (!store.config.geminiKey) throw new Error('Para usar a IA, coloque a chave do Gemini em Configurar.');
  for (const old of sessions.values()) old.close(); // uma gravação por vez
  const id = randomUUID();
  const ws = new WebSocket(`${ADDRESS}?key=${encodeURIComponent(store.config.geminiKey)}`);
  ws.binaryType = 'arraybuffer';
  const session = { ws, text: '', live: '', ended: false, close() { this.ended = true; clearTimeout(this.idle); sessions.delete(id); try { ws.close(); } catch {} } };
  session.touch = () => { clearTimeout(session.idle); session.idle = setTimeout(() => session.close(), 30_000); session.idle.unref?.(); }; // a tela fechou no meio
  await new Promise((resolve, reject) => {
    const fail = () => { clearTimeout(timer); session.close(); reject(new Error(FAILED)); };
    const timer = setTimeout(fail, 10_000);
    ws.onopen = () => ws.send(JSON.stringify({ setup: { model: `models/${MODEL}`, generationConfig: { responseModalities: ['TEXT'] },
      inputAudioTranscription: { languageCodes: [CODES[store.lang]], customVocabulary: [...new Set(['Bookmarks', 'Claude', 'Gemini', 'CLI', ...store.db.sections.map((s) => s.name)])].slice(0, 200) } } }));
    ws.onerror = fail;
    ws.onclose = () => { fail(); };
    ws.onmessage = ({ data }) => {
      let message;
      try { message = JSON.parse(typeof data === 'string' ? data : new TextDecoder().decode(data)); } catch { return; }
      if (message.setupComplete) { clearTimeout(timer); ws.onclose = ws.onerror = () => { session.ended = true; }; resolve(); }
      const heard = message.serverContent;
      if (heard?.interimInputTranscription) session.live = heard.interimInputTranscription.text ?? '';
      if (heard?.inputTranscription?.text) { session.text = `${session.text} ${heard.inputTranscription.text.trim()}`.trim(); session.live = ''; session.settled?.(); }
    };
  });
  sessions.set(id, session);
  session.touch();
  return { id };
}

const heard = ({ text, live, ended }) => ({ text: [text, live.trim()].filter(Boolean).join(' '), ended });

/** Recebe um pedaço do áudio (16 mil amostras por segundo, 16 bits, em base64) e devolve o que já entendeu. */
export function hearVoice({ id, audio }) {
  const session = sessions.get(id);
  if (!session) return { text: null, ended: true };
  session.touch();
  if (typeof audio === 'string' && audio && session.ws.readyState === 1) session.ws.send(JSON.stringify({ realtimeInput: { audio: { data: audio, mimeType: 'audio/pcm;rate=16000' } } }));
  return heard(session);
}

/** Terminou de falar: espera um instante pelo fim da última frase. */
export async function stopVoice({ id }) {
  const session = sessions.get(id);
  if (!session) return { text: null, ended: true };
  if (session.ws.readyState === 1) {
    session.ws.send(JSON.stringify({ realtimeInput: { audioStreamEnd: true } }));
    await new Promise((resolve) => { session.settled = resolve; setTimeout(resolve, session.live ? 2500 : 900); });
  }
  session.close();
  return heard(session);
}
