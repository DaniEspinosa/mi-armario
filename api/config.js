// Entrega al navegador la URL y la clave pública (anon) de Supabase desde las variables de Vercel.
// La anon key es pública por diseño (la protegen las reglas RLS de schema.sql).
export default function handler(req, res) {
  const url = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL || '';
  const key = process.env.SUPABASE_ANON_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
    || process.env.SUPABASE_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || '';
  res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
  res.setHeader('Cache-Control', 'public, max-age=300');
  res.end(`window.APP_CONFIG=${JSON.stringify({ supabaseUrl: url, supabaseAnonKey: key }).replace(/</g, '\\u003c')};`);
}
