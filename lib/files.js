// Arquivos de fora que a pessoa coloca nos quadros. Cada um é copiado para uma pasta só dele, com o nome original.
import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { pipeline } from 'node:stream/promises';
import { Transform } from 'node:stream';

const LIMIT = 300 * 1024 * 1024;
const TYPES = {
  image: { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', avif: 'image/avif', bmp: 'image/bmp', svg: 'image/svg+xml' },
  video: { mp4: 'video/mp4', m4v: 'video/mp4', webm: 'video/webm', mov: 'video/quicktime' },
  pdf: { pdf: 'application/pdf' },
};
const extension = (name) => path.extname(name).slice(1).toLowerCase();
const kindOf = (name) => Object.keys(TYPES).find((k) => Object.hasOwn(TYPES[k], extension(name))) ?? 'other';
const safeName = (name) => {
  const ext = path.extname(String(name)).replace(/[^\w.]/g, '').slice(0, 12);
  const base = path.basename(String(name), path.extname(String(name))).replace(/[<>:"/\\|?*\x00-\x1f]/g, '_').replace(/[. ]+$/, '').slice(0, 100) || 'arquivo';
  return (/^(con|prn|aux|nul|com\d|lpt\d)$/i.test(base) ? `_${base}` : base) + ext;
};
export const FILE_ID = /^[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12}$/;
// Só estes abrem direto. Os outros (um programa, por exemplo) são só mostrados na pasta.
const OPENABLE = /^(png|jpe?g|gif|webp|avif|bmp|svg|mp4|m4v|webm|mov|mp3|wav|ogg|flac|pdf|txt|md|csv|docx?|xlsx?|pptx?|odt|ods|odp|rtf|psd|ai|fig|riv|rev|blend|aep|prproj|zip|rar|7z|json)$/;

export class Files {
  constructor(dir) { this.dir = path.join(dir, 'arquivos'); }

  find(id) {
    if (!FILE_ID.test(id)) return null;
    try {
      const folder = path.join(this.dir, id), [name] = fs.readdirSync(folder);
      return name ? { file: path.join(folder, name), name, kind: kindOf(name), openable: OPENABLE.test(extension(name)) } : null;
    } catch { return null; }
  }

  async add(stream, name) {
    const id = randomUUID(), folder = path.join(this.dir, id), clean = safeName(name);
    fs.mkdirSync(folder, { recursive: true });
    let size = 0;
    const count = new Transform({ transform(chunk, _, done) { size += chunk.length; done(size > LIMIT ? new Error('Esse arquivo é grande demais. O limite é 300 MB.') : null, chunk); } });
    try {
      await pipeline(stream, count, fs.createWriteStream(path.join(folder, clean)));
      if (!size) throw new Error('Esse arquivo está vazio.');
    } catch (err) {
      fs.rmSync(folder, { recursive: true, force: true });
      throw err;
    }
    return { file: id, name: clean, size, kind: kindOf(clean) };
  }

  /** Entrega o arquivo para a tela. Aceita pedir um pedaço, que é como o vídeo pula para outro ponto. */
  serve(id, req, res) {
    const found = this.find(id);
    if (!found || found.kind === 'other') { res.writeHead(404); return res.end(); }
    const { size } = fs.statSync(found.file);
    const headers = { 'content-type': TYPES[found.kind][extension(found.name)], 'accept-ranges': 'bytes', 'cache-control': 'private, max-age=31536000, immutable', 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer' };
    if (found.kind !== 'pdf') headers['content-security-policy'] = "default-src 'none'; style-src 'unsafe-inline'; img-src data:"; // um SVG aberto sozinho não roda nada
    const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range ?? '');
    let start = 0, end = size - 1;
    if (range && (range[1] || range[2])) {
      start = range[1] ? Number(range[1]) : Math.max(0, size - Number(range[2]));
      if (range[1] && range[2]) end = Math.min(end, Number(range[2]));
      if (start > end) { res.writeHead(416, { 'content-range': `bytes */${size}` }); return res.end(); }
      headers['content-range'] = `bytes ${start}-${end}/${size}`;
    }
    res.writeHead(headers['content-range'] ? 206 : 200, { ...headers, 'content-length': end - start + 1 });
    fs.createReadStream(found.file, { start, end }).on('error', () => res.destroy()).pipe(res);
  }

  /** Ao abrir o app, joga fora as cópias que nenhum quadro usa mais (nem os apagados que ainda dão para desfazer). */
  tidy(boards) {
    if (!fs.existsSync(this.dir)) return;
    const used = new Set(boards.flatMap((b) => Object.values(b.items)).map((i) => i.file).filter(Boolean));
    for (const id of fs.readdirSync(this.dir)) {
      const folder = path.join(this.dir, id);
      if (FILE_ID.test(id) && !used.has(id) && Date.now() - fs.statSync(folder).mtimeMs > 24 * 60 * 60_000) fs.rmSync(folder, { recursive: true, force: true });
    }
  }
}
