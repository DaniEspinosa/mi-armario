# Mi armario — versión web pública

Web app para el móvil (se instala en la pantalla de inicio como una app). Cualquiera entra con el enlace, **sin registrarse**: la app crea una cuenta anónima automáticamente. Si quieren no perder su armario, desde el botón de arriba a la derecha lo guardan con su email.

**Stack:** HTML + JS (sin build) · Supabase (login, base de datos y fotos) · Vercel (hosting + función de IA) · API de Claude.

```
public/            → la app (index.html, config.js, iconos, manifest)
api/ai.js          → función de Vercel: reconocer prenda, outfits, buscar en tiendas, traer foto de tienda
supabase/schema.sql→ tablas, permisos y límite diario de IA
```

---

## Puesta en marcha (unos 20 minutos)

### 1. Supabase
1. Crea un proyecto en https://supabase.com (el plan gratis vale).
2. **SQL Editor → New query**, pega todo `supabase/schema.sql` y pulsa **Run**.
3. **Authentication → Sign In / Providers**: activa **Allow anonymous sign-ins**. Email ya viene activado.
4. **Project Settings → API**: copia la `Project URL`, la `anon public key` y la `service_role key` (esta última es secreta, solo va en Vercel).

### 2. Clave de Claude
1. Entra en https://console.anthropic.com, crea una **API key** y añade saldo.
2. Pon un **límite de gasto mensual** en la consola para dormir tranquilo.

### 3. Configura la app
Edita `public/config.js` con la URL y la anon key de Supabase.

### 4. Sube a Vercel
1. Sube esta carpeta a un repo de GitHub.
2. En https://vercel.com → **Add New → Project** → importa el repo. Framework preset: **Other**. No hace falta build command.
3. En **Environment Variables** añade las de `.env.example`:
   - `ANTHROPIC_API_KEY`
   - `SUPABASE_URL`
   - `SUPABASE_ANON_KEY`
   - `SUPABASE_SERVICE_ROLE_KEY`
   - opcionales: `CLAUDE_MODEL` (por defecto `claude-sonnet-5-5`) y `DAILY_AI_LIMIT` (por defecto 40 usos de IA por persona y día)
4. **Deploy**. Te dará una URL tipo `mi-armario.vercel.app`.

### 5. Último ajuste en Supabase
**Authentication → URL Configuration**: pon tu URL de Vercel en **Site URL** (y en Redirect URLs). Así funcionan los enlaces de los emails.

### 6. Instalar en el iPhone
Abre la URL en **Safari → botón Compartir → Añadir a pantalla de inicio**. Se abre a pantalla completa, con su icono, como una app.

---

## Cosas a saber
- **Coste de IA:** cada foto reconocida, cada tanda de outfits y cada búsqueda en tiendas es una llamada a Claude que pagas tú. El límite diario por usuario (`DAILY_AI_LIMIT`) y el límite de gasto en la consola de Anthropic te protegen. Para ahorrar, puedes poner `CLAUDE_MODEL=claude-haiku-5-5`.
- **Abuso:** como se entra sin registro, alguien podría crear muchas cuentas anónimas. Si la compartes en abierto, activa el CAPTCHA en Supabase (Authentication → Attack Protection).
- **Fotos:** el bucket es público con rutas aleatorias (nadie puede listarlas, pero quien tenga el enlace exacto de una foto la ve). Para ropa es razonable; si quieres más privacidad se cambia a URLs firmadas.
- **Foto de tienda automática:** el botón "Usar su foto" lee la imagen principal (og:image) de la web del producto. Algunas tiendas lo bloquean; en ese caso queda el copiar y pegar.
- **Probar en local:** `npx vercel dev` (necesita las variables en un `.env`). Si abres `public/index.html` sin configurar, funciona en "modo prueba", sin IA y guardando solo en el navegador.
