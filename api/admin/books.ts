import type { VercelRequest, VercelResponse } from '@vercel/node';
import { requireAdminAuth } from '../_lib/adminAuth.js';
import {
  getClientIp,
  handlePreflightAndMethod,
  hashIp,
  logSecurityEvent,
  parseJsonBody,
  sanitizeText,
} from '../_lib/security.js';
import { getServiceSupabase } from '../_lib/supabase.js';

export default async function handler(req: VercelRequest, res: VercelResponse): Promise<void> {
  if (!handlePreflightAndMethod(req, res, ['GET', 'PATCH'])) return;
  if (!requireAdminAuth(req, res)) return;

  const ipHash = hashIp(getClientIp(req));
  const supabase = getServiceSupabase();

  if (req.method === 'GET') {
    const { data, error } = await supabase
      .from('books')
      .select('id, title, subtitle, author, price_kobo, currency, is_active, updated_at')
      .order('created_at', { ascending: false });

    if (error) {
      res.status(500).json({ error: 'Failed to load books' });
      return;
    }

    res.status(200).json({ books: data || [] });
    return;
  }

  // PATCH: update book price or active status
  let body: Record<string, unknown>;
  try {
    body = await parseJsonBody<Record<string, unknown>>(req, 4096);
  } catch {
    res.status(400).json({ error: 'Invalid JSON request body' });
    return;
  }

  const id = typeof body.id === 'string' ? body.id.trim() : '';
  if (!/^[a-z0-9-]{3,80}$/.test(id)) {
    res.status(400).json({ error: 'Invalid book id' });
    return;
  }

  const updates: Record<string, unknown> = { updated_at: new Date().toISOString() };

  if (typeof body.priceKobo === 'number' && Number.isInteger(body.priceKobo) && body.priceKobo > 0) {
    updates.price_kobo = body.priceKobo;
  }
  if (typeof body.isActive === 'boolean') {
    updates.is_active = body.isActive;
  }
  if (typeof body.title === 'string' && body.title.trim()) {
    updates.title = sanitizeText(body.title, 120);
  }

  const { data, error } = await supabase
    .from('books')
    .update(updates)
    .eq('id', id)
    .select('id, title, price_kobo, currency, is_active, updated_at')
    .maybeSingle();

  if (error || !data) {
    res.status(404).json({ error: 'Book not found or update failed' });
    return;
  }

  logSecurityEvent('admin_book_updated', 'info', ipHash, { bookId: id });
  res.status(200).json({ book: data });
}

