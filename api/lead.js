/**
 * POST /api/lead — recebe o formulário de orçamento e repassa ao Make.
 *
 * O endereço do webhook do Make fica SÓ na variável de ambiente
 * MAKE_WEBHOOK_URL da Vercel (Production e Preview). Ele não vai para o
 * navegador nem para o repositório. Para trocar o webhook: troque a
 * variável na Vercel e faça um novo deploy.
 */

const ALLOWED_ORIGIN = /^https:\/\/((www\.)?alphacupim\.com\.br|[a-z0-9-]+\.vercel\.app)$|^http:\/\/localhost(:\d+)?$/;
const MAX_BODY_CHARS = 8000;

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ ok: false, error: 'method_not_allowed' });
  }

  const origin = req.headers.origin || '';
  if (origin && !ALLOWED_ORIGIN.test(origin)) {
    return res.status(403).json({ ok: false, error: 'forbidden_origin' });
  }

  let body = req.body;
  if (typeof body === 'string') {
    try { body = JSON.parse(body); } catch { body = null; }
  }
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return res.status(400).json({ ok: false, error: 'invalid_body' });
  }

  const raw = JSON.stringify(body);
  const nome = typeof body.nome === 'string' ? body.nome.trim() : '';
  const whatsapp = typeof body.whatsapp === 'string' ? body.whatsapp.replace(/\D/g, '') : '';
  if (raw.length > MAX_BODY_CHARS || nome.length < 2 || nome.length > 120 || whatsapp.length < 10 || whatsapp.length > 13) {
    return res.status(400).json({ ok: false, error: 'invalid_lead' });
  }

  const target = (process.env.MAKE_WEBHOOK_URL || '').trim().replace(/^["']|["']$/g, '');
  if (!target || !target.startsWith('https://')) {
    console.error('[api/lead] MAKE_WEBHOOK_URL', target ? 'sem https:// no início' : 'ausente neste ambiente', process.env.VERCEL_ENV || '');
    return res.status(500).json({ ok: false, error: 'not_configured' });
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 9000);
  try {
    const upstream = await fetch(target, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: raw,
      signal: controller.signal,
    });
    if (!upstream.ok) {
      console.error('[api/lead] Make respondeu', upstream.status);
      return res.status(502).json({ ok: false, error: 'upstream_error' });
    }
    return res.status(200).json({ ok: true });
  } catch (err) {
    console.error('[api/lead] falha ao chamar o Make:', err && err.name);
    return res.status(502).json({ ok: false, error: 'upstream_unreachable' });
  } finally {
    clearTimeout(timer);
  }
}
