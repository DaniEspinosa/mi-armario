// Función serverless de Vercel: toda la IA pasa por aquí.
// La clave de Claude nunca llega al móvil, y cada usuario tiene un límite diario.

const env = (...k) => k.map(x => process.env[x]).find(Boolean);
const SB = env('SUPABASE_URL', 'NEXT_PUBLIC_SUPABASE_URL');
const ANON = env('SUPABASE_ANON_KEY', 'NEXT_PUBLIC_SUPABASE_ANON_KEY', 'SUPABASE_PUBLISHABLE_KEY', 'NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY');
const SERVICE = env('SUPABASE_SERVICE_ROLE_KEY', 'SUPABASE_SECRET_KEY');
const KEY = process.env.ANTHROPIC_API_KEY;
const MODEL = process.env.CLAUDE_MODEL || 'claude-sonnet-5-5';
const LIMIT = Number(process.env.DAILY_AI_LIMIT || 40);

export const config = { api: { bodyParser: { sizeLimit: '4mb' } } };

const RECOG = `Eres experto en moda y retail. Te paso fotos de UNA prenda: la primera es la prenda; si hay una segunda, es su etiqueta interior o el logo de cerca. Lee cualquier texto visible.
Responde SOLO con JSON válido:
{"esPrenda":true,"grupo":"top|bottom|full|outer|shoes|acc","tipo":"en español, ej. Camiseta, Vaquero, Zapatillas","nombre":"nombre corto en español, ej. Vaquero recto azul claro","marca":null,"marcaConfianza":0.0,"modelo":null,"modeloConfianza":0.0,"referencia":null,"talla":null,"colores":[{"nombre":"azul marino","hex":"#1d2a4a"}],"estampado":"liso|rayas|cuadros|estampado|logo|otro","material":null,"temporadas":["primavera","verano","otoño","invierno"],"formalidad":1,"abrigo":1,"caja":{"x":0.1,"y":0.1,"w":0.8,"h":0.8}}
caja: rectángulo que encierra SOLO la prenda en la primera foto, en fracciones 0-1 (x,y = esquina superior izquierda).
grupo: top=camisetas/camisas/jerséis/sudaderas; bottom=pantalones/faldas; full=vestidos/monos; outer=chaquetas/abrigos; shoes=calzado; acc=accesorios. formalidad y abrigo de 1 a 5. colores: 1 a 3, el principal primero.
NO inventes marca ni modelo: si no se ve claro, null y confianza baja. Si es un modelo icónico reconocible (Nike Air Force 1, Levi's 501, Adidas Samba…) dilo con su confianza real. Si no es una prenda, esPrenda=false.`;

export default async function handler(req, res) {
  try {
    if (req.method !== 'POST') return res.status(405).json({ error: 'Método no permitido' });
    if (!KEY || !SB || !ANON || !SERVICE) return res.status(500).json({ error: 'Faltan variables de entorno en Vercel' });

    // 1. ¿Quién llama? (token de Supabase del usuario, anónimo o con email)
    const token = String(req.headers.authorization || '').replace(/^Bearer /, '');
    const u = await fetch(`${SB}/auth/v1/user`, { headers: { apikey: ANON, Authorization: `Bearer ${token}` } });
    if (!u.ok) return res.status(401).json({ error: 'Sesión no válida' });
    const user = await u.json();

    // 2. Límite diario por usuario
    const lim = await fetch(`${SB}/rest/v1/rpc/bump_ai_usage`, {
      method: 'POST',
      headers: { apikey: SERVICE, Authorization: `Bearer ${SERVICE}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ p_user: user.id, p_limit: LIMIT }),
    });
    if (!lim.ok) return res.status(500).json({ error: 'No se pudo comprobar el límite' });
    if ((await lim.json()) === false) return res.status(429).json({ error: 'Límite diario de IA alcanzado' });

    const b = req.body || {};
    switch (b.task) {
      case 'recognize': return res.json(await recognize(b));
      case 'outfits': return res.json(await outfits(b));
      case 'shop': return res.json(await shop(b));
      case 'photo': return res.json(await photo(b));
      default: return res.status(400).json({ error: 'Tarea desconocida' });
    }
  } catch (e) {
    console.error(e);
    return res.status(500).json({ error: String(e?.message || e).slice(0, 200) });
  }
}

async function claude(body) {
  const r = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: { 'x-api-key': KEY, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
    body: JSON.stringify({ model: MODEL, max_tokens: 1500, ...body }),
  });
  const j = await r.json();
  if (!r.ok) throw new Error(j?.error?.message || 'Error de la API de Claude');
  return (j.content || []).filter(c => c.type === 'text').map(c => c.text).join('\n');
}
function parseJSON(t) {
  const m = String(t).match(/\{[\s\S]*\}/);
  if (!m) throw new Error('La IA no devolvió JSON');
  return JSON.parse(m[0]);
}
const clip = (s, n) => String(s ?? '').slice(0, n);

async function recognize({ images }) {
  if (!Array.isArray(images) || !images.length) throw new Error('Falta la foto');
  const content = images.slice(0, 2).map(data => ({
    type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: clip(data, 3_000_000) },
  }));
  content.push({ type: 'text', text: RECOG });
  return parseJSON(await claude({ messages: [{ role: 'user', content }] }));
}

async function outfits(b) {
  const items = (Array.isArray(b.items) ? b.items : []).slice(0, 300).map(i => ({
    id: clip(i.id, 40), g: clip(i.g, 10), t: clip(i.t, 40), n: clip(i.n, 80), c: clip(i.c, 60),
    f: Number(i.f) || 2, w: Number(i.w) || 2, usos: Number(i.usos) || 0, ultima: clip(i.ultima, 10),
  }));
  const ids = a => (Array.isArray(a) ? a : []).slice(0, 15).map(x => (Array.isArray(x) ? x : []).slice(0, 8).map(y => clip(y, 40)));
  const prompt = `Eres un estilista personal. Crea 3 outfits distintos usando SOLO estas prendas (ids exactos). g=grupo (top,bottom,full,outer,shoes,acc), f=formalidad 1-5, w=abrigo 1-5.
${JSON.stringify(items)}
Ocasión: ${clip(b.occ, 20)}. Tiempo: ${clip(b.temp, 20)}. Mes: ${clip(b.month, 20)}.
No repitas combinaciones puestas hace poco: ${JSON.stringify(ids(b.recent))}. Le gustaron: ${JSON.stringify(ids(b.liked))}. No le gustaron: ${JSON.stringify(ids(b.disliked))}.
Cada outfit: top+bottom o full, más shoes si hay, outer si hace frío. Colores bien combinados, prioriza prendas poco usadas sin que quede peor.
SOLO JSON: {"outfits":[{"items":["id"],"titulo":"2-4 palabras","porque":"1 frase corta y cercana"}]}`;
  return parseJSON(await claude({ messages: [{ role: 'user', content: prompt }] }));
}

async function shop({ desc }) {
  const prompt = `Busca en tiendas online y webs oficiales de marcas la página de producto de esta prenda: "${clip(desc, 300)}". Prioriza la web oficial de la marca y tiendas grandes. Devuelve SOLO JSON {"candidatos":[{"marca":"","modelo":"","tienda":"","url":"https://… página del producto","porque":"breve"}]} con 1 a 4 candidatos, el más probable primero; lista vacía si nada es fiable.`;
  const text = await claude({
    max_tokens: 2000,
    messages: [{ role: 'user', content: prompt }],
    tools: [{ type: 'web_search_20250305', name: 'web_search', max_uses: 3 }],
  });
  const r = parseJSON(text);
  r.candidatos = (r.candidatos || []).filter(c => /^https:\/\//.test(c.url || '')).slice(0, 4);
  return r;
}

// Descarga la foto principal (og:image) de la página de un producto.
function safeUrl(s) {
  let u; try { u = new URL(s); } catch { return null; }
  if (u.protocol !== 'https:') return null;
  const h = u.hostname;
  if (/^(localhost|0\.|10\.|127\.|169\.254\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(h) || h.endsWith('.local') || h.includes(':') || !h.includes('.')) return null;
  return u;
}
async function get(url, max, accept) {
  const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 9000);
  try {
    const r = await fetch(url, { signal: ctl.signal, redirect: 'follow', headers: { 'User-Agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Safari/604.1', Accept: accept } });
    if (!r.ok) throw new Error('La web respondió ' + r.status);
    if (r.url && !safeUrl(r.url)) throw new Error('Redirección no permitida');
    const buf = Buffer.from(await r.arrayBuffer());
    if (buf.length > max) throw new Error('Demasiado grande');
    return { buf, type: r.headers.get('content-type') || '' };
  } finally { clearTimeout(t); }
}
async function photo({ url }) {
  const page = safeUrl(url);
  if (!page) throw new Error('Enlace no válido');
  const { buf } = await get(page.href, 3_000_000, 'text/html');
  const html = buf.toString('utf8');
  const meta = p => html.match(new RegExp(`<meta[^>]+(?:property|name)=["']${p}["'][^>]*content=["']([^"']+)`, 'i'))?.[1]
    || html.match(new RegExp(`<meta[^>]+content=["']([^"']+)["'][^>]*(?:property|name)=["']${p}["']`, 'i'))?.[1];
  let src = meta('og:image:secure_url') || meta('og:image') || meta('twitter:image');
  if (!src) throw new Error('No encuentro la foto del producto');
  src = src.replace(/&amp;/g, '&');
  const imgUrl = safeUrl(new URL(src, page).href);
  if (!imgUrl) throw new Error('Foto no válida');
  const img = await get(imgUrl.href, 6_000_000, 'image/*');
  if (!img.type.startsWith('image/')) throw new Error('No es una imagen');
  return { dataUrl: `data:${img.type.split(';')[0]};base64,${img.buf.toString('base64')}` };
}
