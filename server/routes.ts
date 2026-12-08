import express from 'express';
import multer from 'multer';
import path from 'path';
import fs from 'fs';
import crypto from 'crypto';
import { db } from './db.ts';
import {
  AuthRequest,
  createSession,
  deleteSession,
  rateLimit,
  requireAdmin,
  requireAuth,
  verifyPassword,
} from './auth.ts';
import { emitToUser, emitToUsers } from './realtime.ts';
import {
  generateListingDescription,
  parseNaturalLanguageSearch,
  runStackMateChat,
} from './ai.ts';

export const apiRouter = express.Router();

const uploadsDir = path.resolve(process.cwd(), 'uploads');
if (!fs.existsSync(uploadsDir)) {
  fs.mkdirSync(uploadsDir, { recursive: true });
}

const ALLOWED_MIME = new Set(['image/jpeg', 'image/png', 'image/webp']);
const EXT_MAP: Record<string, string> = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
};

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, uploadsDir),
  filename: (_req, file, cb) => {
    const ext = EXT_MAP[file.mimetype] || '.jpg';
    const randomName = `${Date.now()}-${crypto.randomBytes(8).toString('hex')}${ext}`;
    cb(null, randomName);
  },
});

const upload = multer({
  storage,
  limits: {
    fileSize: 5 * 1024 * 1024, // 5MB per photo
    files: 5,
  },
  fileFilter: (_req, file, cb) => {
    if (ALLOWED_MIME.has(file.mimetype)) {
      cb(null, true);
    } else {
      cb(new Error('Only JPEG, PNG, and WebP images are supported.'));
    }
  },
});

// Helper: create DB notification + push via WebSocket
function createNotification(params: {
  userId: number;
  type: string;
  title: string;
  body: string;
  linkScreen?: string;
  linkId?: number | null;
}) {
  const info = db
    .prepare(
      `INSERT INTO notifications (user_id, type, title, body, link_screen, link_id)
       VALUES (?, ?, ?, ?, ?, ?)`
    )
    .run(
      params.userId,
      params.type,
      params.title,
      params.body,
      params.linkScreen || '',
      params.linkId ?? null
    );
  const notif = db
    .prepare(`SELECT * FROM notifications WHERE id = ?`)
    .get(Number(info.lastInsertRowid));
  emitToUser(params.userId, { type: 'notification:new', notification: notif });
  return notif;
}

function hydrateListing(row: any, currentUserId?: number) {
  if (!row) return null;
  const images = db
    .prepare(`SELECT id, url, sort_order FROM listing_images WHERE listing_id = ? ORDER BY sort_order ASC, id ASC`)
    .all(row.id) as Array<{ id: number; url: string; sort_order: number }>;

  const savedRow = currentUserId
    ? db
        .prepare(`SELECT 1 FROM saved_listings WHERE user_id = ? AND listing_id = ?`)
        .get(currentUserId, row.id)
    : null;

  const ownerRating = db
    .prepare(`SELECT ROUND(AVG(rating), 1) as avg_rating, COUNT(*) as review_count FROM reviews WHERE reviewee_id = ?`)
    .get(row.owner_id) as { avg_rating: number | null; review_count: number };

  return {
    id: row.id,
    ownerId: row.owner_id,
    ownerName: row.owner_name,
    ownerEmail: row.owner_email,
    ownerBranch: row.owner_branch,
    ownerYear: row.owner_year,
    ownerVerified: Boolean(row.owner_verified),
    ownerRating: ownerRating?.avg_rating ?? null,
    ownerReviewCount: ownerRating?.review_count ?? 0,
    categoryId: row.category_id,
    categoryName: row.category_name,
    categorySlug: row.category_slug,
    categoryColor: row.category_color,
    isElectronic: Boolean(row.is_electronic),
    subcategory: row.subcategory || '',
    title: row.title,
    description: row.description,
    exchangeType: row.exchange_type,
    price: row.price,
    rentalPrice: row.rental_price,
    rentalDuration: row.rental_duration || '',
    condition: row.condition,
    quantity: row.quantity,
    availabilityStatus: row.availability_status,
    branch: row.branch || '',
    semester: row.semester,
    exchangeLocation: row.exchange_location,
    instructions: row.instructions || '',
    viewsCount: row.views_count,
    isSeed: Boolean(row.is_seed),
    isSaved: Boolean(savedRow),
    images: images.map((i) => i.url),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

// ==========================================
// 1. AUTHENTICATION ROUTES
// ==========================================
apiRouter.post('/auth/login', rateLimit('login', 25, 15 * 60 * 1000), (req, res) => {
  const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
  const password = typeof req.body?.password === 'string' ? req.body.password : '';

  if (!email || !password) {
    return res.status(400).json({ error: 'Please enter both your college email and password.' });
  }

  const row = db
    .prepare(
      `SELECT p.*, ur.role
       FROM profiles p
       JOIN user_roles ur ON ur.user_id = p.id
       WHERE lower(p.email) = ?`
    )
    .get(email) as any;

  if (!row || !verifyPassword(password, row.password_hash)) {
    return res.status(401).json({ error: 'Invalid college email or password. Please check your credentials.' });
  }

  if (row.is_suspended) {
    return res.status(403).json({ error: 'This demonstration account has been suspended by an administrator.' });
  }

  const { token, expiresAt } = createSession(row.id);

  // Set HttpOnly cookie for smooth persistence across reloads + return Bearer token for SPA memory/WS
  res.cookie('ss_session', token, {
    httpOnly: true,
    secure: req.secure || req.headers['x-forwarded-proto'] === 'https',
    sameSite: req.secure || req.headers['x-forwarded-proto'] === 'https' ? 'none' : 'lax',
    partitioned: req.secure || req.headers['x-forwarded-proto'] === 'https',
    maxAge: 7 * 24 * 60 * 60 * 1000,
    path: '/',
  });

  return res.json({
    token,
    expiresAt,
    user: {
      id: row.id,
      email: row.email,
      fullName: row.full_name,
      role: row.role,
      branch: row.branch,
      academicYear: row.academic_year,
      semester: row.semester,
      bio: row.bio,
      preferredLocation: row.preferred_location,
      avatarUrl: row.avatar_url || '',
      verifiedEmail: Boolean(row.verified_email),
      isSuspended: Boolean(row.is_suspended),
      createdAt: row.created_at,
    },
  });
});

apiRouter.post('/auth/logout', requireAuth, (req: AuthRequest, res) => {
  if (req.sessionToken) {
    deleteSession(req.sessionToken);
  }
  res.clearCookie('ss_session', { path: '/' });
  return res.json({ ok: true });
});

apiRouter.get('/auth/me', requireAuth, (req: AuthRequest, res) => {
  return res.json({ user: req.user, token: req.sessionToken });
});

// Explicitly block public registration for college demo
apiRouter.post('/auth/register', (_req, res) => {
  return res.status(403).json({
    error: 'Public registration is disabled for this college demonstration. Use the predefined demo accounts.',
  });
});

// ==========================================
// 2. CATEGORIES
// ==========================================
apiRouter.get('/categories', requireAuth, (_req, res) => {
  const rows = db
    .prepare(
      `SELECT c.*,
              (SELECT COUNT(*) FROM listings l WHERE l.category_id = c.id AND l.availability_status = 'AVAILABLE') as active_count
       FROM categories c
       ORDER BY c.name ASC`
    )
    .all();
  res.json({ categories: rows });
});

// ==========================================
// 3. IMAGE UPLOADS
// ==========================================
apiRouter.post(
  '/uploads',
  requireAuth,
  rateLimit('uploads', 40, 15 * 60 * 1000),
  (req, res) => {
    upload.array('images', 5)(req, res, (err: any) => {
      if (err) {
        return res.status(400).json({ error: err.message || 'Image upload failed.' });
      }
      const files = (req.files as Express.Multer.File[]) || [];
      if (files.length === 0) {
        return res.status(400).json({ error: 'Please select at least one image file (JPEG, PNG, or WebP).' });
      }
      const urls = files.map((f) => `/uploads/${f.filename}`);
      return res.json({ urls });
    });
  }
);

// ==========================================
// 4. LISTINGS & SEARCH
// ==========================================
apiRouter.get('/listings', requireAuth, (req: AuthRequest, res) => {
  const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
  const category = typeof req.query.category === 'string' ? req.query.category.trim() : '';
  const exchangeType = typeof req.query.exchangeType === 'string' ? req.query.exchangeType.trim().toUpperCase() : '';
  const condition = typeof req.query.condition === 'string' ? req.query.condition.trim() : '';
  const availability = typeof req.query.availability === 'string' ? req.query.availability.trim().toUpperCase() : '';
  const branch = typeof req.query.branch === 'string' ? req.query.branch.trim() : '';
  const semester = typeof req.query.semester === 'string' && req.query.semester ? Number(req.query.semester) : null;
  const minPrice = typeof req.query.minPrice === 'string' && req.query.minPrice !== '' ? Number(req.query.minPrice) : null;
  const maxPrice = typeof req.query.maxPrice === 'string' && req.query.maxPrice !== '' ? Number(req.query.maxPrice) : null;
  const ownerId = typeof req.query.ownerId === 'string' && req.query.ownerId ? Number(req.query.ownerId) : null;
  const sort = typeof req.query.sort === 'string' ? req.query.sort : 'latest';
  const page = Math.max(1, Number(req.query.page) || 1);
  const limit = Math.min(50, Math.max(1, Number(req.query.limit) || 24));
  const offset = (page - 1) * limit;

  // Record search activity for Smart Recommendations
  if ((q || category) && req.user && !ownerId) {
    db.prepare(`INSERT INTO search_history (user_id, query, category_slug) VALUES (?, ?, ?)`).run(
      req.user.id,
      q.slice(0, 120),
      category.slice(0, 60)
    );
  }

  const conditions: string[] = [];
  const params: unknown[] = [];

  if (q) {
    conditions.push(`(lower(l.title) LIKE ? OR lower(l.description) LIKE ? OR lower(c.name) LIKE ? OR lower(l.subcategory) LIKE ? OR lower(l.branch) LIKE ?)`);
    const like = `%${q.toLowerCase()}%`;
    params.push(like, like, like, like, like);
  }
  if (category) {
    conditions.push(`(c.slug = ? OR CAST(c.id AS TEXT) = ?)`);
    params.push(category, category);
  }
  if (exchangeType && ['BUY', 'SELL', 'RENT', 'BORROW', 'EXCHANGE', 'DONATE'].includes(exchangeType)) {
    conditions.push(`l.exchange_type = ?`);
    params.push(exchangeType);
  }
  if (condition) {
    conditions.push(`l.condition = ?`);
    params.push(condition);
  }
  if (availability && availability !== 'ALL') {
    conditions.push(`l.availability_status = ?`);
    params.push(availability);
  } else if (!ownerId && availability !== 'ALL') {
    conditions.push(`l.availability_status = 'AVAILABLE'`);
  }
  if (branch) {
    conditions.push(`lower(l.branch) LIKE ?`);
    params.push(`%${branch.toLowerCase()}%`);
  }
  if (semester && Number.isFinite(semester)) {
    conditions.push(`l.semester = ?`);
    params.push(semester);
  }
  if (minPrice !== null && Number.isFinite(minPrice)) {
    conditions.push(`(CASE WHEN l.exchange_type = 'RENT' THEN l.rental_price ELSE l.price END) >= ?`);
    params.push(minPrice);
  }
  if (maxPrice !== null && Number.isFinite(maxPrice)) {
    conditions.push(`(CASE WHEN l.exchange_type = 'RENT' THEN l.rental_price ELSE l.price END) <= ?`);
    params.push(maxPrice);
  }
  if (ownerId && Number.isFinite(ownerId)) {
    conditions.push(`l.owner_id = ?`);
    params.push(ownerId);
  }

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  let orderClause = 'ORDER BY l.created_at DESC';
  if (sort === 'oldest') orderClause = 'ORDER BY l.created_at ASC';
  else if (sort === 'price_asc') orderClause = `ORDER BY (CASE WHEN l.exchange_type = 'RENT' THEN l.rental_price ELSE l.price END) ASC, l.created_at DESC`;
  else if (sort === 'price_desc') orderClause = `ORDER BY (CASE WHEN l.exchange_type = 'RENT' THEN l.rental_price ELSE l.price END) DESC, l.created_at DESC`;
  else if (sort === 'popular') orderClause = 'ORDER BY l.views_count DESC, l.created_at DESC';

  const countRow = db
    .prepare(
      `SELECT COUNT(*) as total
       FROM listings l
       JOIN categories c ON c.id = l.category_id
       ${whereClause}`
    )
    .get(...params) as { total: number };

  const rows = db
    .prepare(
      `SELECT l.*, c.name as category_name, c.slug as category_slug, c.color as category_color, c.is_electronic,
              p.full_name as owner_name, p.email as owner_email, p.branch as owner_branch,
              p.academic_year as owner_year, p.verified_email as owner_verified
       FROM listings l
       JOIN categories c ON c.id = l.category_id
       JOIN profiles p ON p.id = l.owner_id
       ${whereClause}
       ${orderClause}
       LIMIT ? OFFSET ?`
    )
    .all(...params, limit, offset);

  const listings = rows.map((r) => hydrateListing(r, req.user?.id));
  res.json({
    listings,
    total: countRow.total,
    page,
    totalPages: Math.max(1, Math.ceil(countRow.total / limit)),
  });
});

apiRouter.get('/listings/:id', requireAuth, (req: AuthRequest, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id)) {
    return res.status(400).json({ error: 'Invalid listing ID.' });
  }
  db.prepare(`UPDATE listings SET views_count = views_count + 1 WHERE id = ?`).run(id);
  const row = db
    .prepare(
      `SELECT l.*, c.name as category_name, c.slug as category_slug, c.color as category_color, c.is_electronic,
              p.full_name as owner_name, p.email as owner_email, p.branch as owner_branch,
              p.academic_year as owner_year, p.verified_email as owner_verified
       FROM listings l
       JOIN categories c ON c.id = l.category_id
       JOIN profiles p ON p.id = l.owner_id
       WHERE l.id = ?`
    )
    .get(id);

  if (!row) {
    return res.status(404).json({ error: 'Listing not found.' });
  }

  // Check if current user already has an active request on this listing
  const existingRequest = db
    .prepare(
      `SELECT id, status FROM requests WHERE listing_id = ? AND requester_id = ? AND status IN ('PENDING', 'ACCEPTED') LIMIT 1`
    )
    .get(id, req.user!.id);

  res.json({ listing: hydrateListing(row, req.user!.id), existingRequest: existingRequest || null });
});

const VALID_EXCHANGE_TYPES = new Set(['BUY', 'SELL', 'RENT', 'BORROW', 'EXCHANGE', 'DONATE']);
const VALID_CONDITIONS = new Set(['Brand New', 'Like New', 'Good', 'Fair', 'Needs Repair']);
const VALID_STATUSES = new Set(['AVAILABLE', 'PAUSED', 'UNAVAILABLE', 'SOLD', 'EXCHANGED', 'DONATED', 'RENTED']);

apiRouter.post('/listings', requireAuth, (req: AuthRequest, res) => {
  const body = req.body || {};
  const title = typeof body.title === 'string' ? body.title.trim() : '';
  const description = typeof body.description === 'string' ? body.description.trim() : '';
  const categoryId = Number(body.categoryId);
  const exchangeType = typeof body.exchangeType === 'string' ? body.exchangeType.toUpperCase() : '';
  const condition = typeof body.condition === 'string' ? body.condition : '';
  const exchangeLocation = typeof body.exchangeLocation === 'string' ? body.exchangeLocation.trim() : '';

  if (title.length < 3 || title.length > 140) {
    return res.status(400).json({ error: 'Item title must be between 3 and 140 characters.' });
  }
  if (description.length < 10) {
    return res.status(400).json({ error: 'Please add a clear description (at least 10 characters).' });
  }
  if (!Number.isInteger(categoryId)) {
    return res.status(400).json({ error: 'Please select a valid category.' });
  }
  if (!VALID_EXCHANGE_TYPES.has(exchangeType)) {
    return res.status(400).json({ error: 'Invalid exchange type.' });
  }
  if (!VALID_CONDITIONS.has(condition)) {
    return res.status(400).json({ error: 'Invalid item condition.' });
  }
  if (!exchangeLocation) {
    return res.status(400).json({ error: 'Please specify a preferred campus exchange location.' });
  }

  const price = Math.max(0, Math.round(Number(body.price) || 0));
  const rentalPrice = Math.max(0, Math.round(Number(body.rentalPrice) || 0));
  const quantity = Math.max(1, Math.min(99, Math.round(Number(body.quantity) || 1)));
  const semester = body.semester ? Math.max(1, Math.min(8, Number(body.semester))) : null;
  const images: string[] = Array.isArray(body.images)
    ? body.images.filter((u: unknown) => typeof u === 'string' && (u.startsWith('/uploads/') || u.startsWith('/src/assets/')))
    : [];

  const createTx = db.transaction(() => {
    const info = db
      .prepare(
        `INSERT INTO listings (
          owner_id, category_id, subcategory, title, description, exchange_type,
          price, rental_price, rental_duration, condition, quantity, availability_status,
          branch, semester, exchange_location, instructions, is_seed
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'AVAILABLE', ?, ?, ?, ?, 0)`
      )
      .run(
        req.user!.id,
        categoryId,
        typeof body.subcategory === 'string' ? body.subcategory.trim().slice(0, 80) : '',
        title,
        description,
        exchangeType,
        price,
        rentalPrice,
        typeof body.rentalDuration === 'string' ? body.rentalDuration.trim().slice(0, 60) : '',
        condition,
        quantity,
        typeof body.branch === 'string' ? body.branch.trim().slice(0, 80) : req.user!.branch,
        semester,
        exchangeLocation.slice(0, 120),
        typeof body.instructions === 'string' ? body.instructions.trim().slice(0, 500) : ''
      );

    const listingId = Number(info.lastInsertRowid);
    const insImg = db.prepare(`INSERT INTO listing_images (listing_id, url, sort_order) VALUES (?, ?, ?)`);
    images.forEach((url, idx) => insImg.run(listingId, url, idx));
    return listingId;
  });

  const listingId = createTx();
  const row = db
    .prepare(
      `SELECT l.*, c.name as category_name, c.slug as category_slug, c.color as category_color, c.is_electronic,
              p.full_name as owner_name, p.email as owner_email, p.branch as owner_branch,
              p.academic_year as owner_year, p.verified_email as owner_verified
       FROM listings l
       JOIN categories c ON c.id = l.category_id
       JOIN profiles p ON p.id = l.owner_id
       WHERE l.id = ?`
    )
    .get(listingId);

  return res.status(201).json({ listing: hydrateListing(row, req.user!.id) });
});

apiRouter.patch('/listings/:id', requireAuth, (req: AuthRequest, res) => {
  const id = Number(req.params.id);
  const existing = db.prepare(`SELECT * FROM listings WHERE id = ?`).get(id) as any;
  if (!existing) {
    return res.status(404).json({ error: 'Listing not found.' });
  }
  if (existing.owner_id !== req.user!.id) {
    return res.status(403).json({ error: 'Only the owner of this listing can edit it.' });
  }

  const body = req.body || {};
  const title = typeof body.title === 'string' ? body.title.trim() : existing.title;
  const description = typeof body.description === 'string' ? body.description.trim() : existing.description;
  const categoryId = body.categoryId ? Number(body.categoryId) : existing.category_id;
  const exchangeType =
    typeof body.exchangeType === 'string' && VALID_EXCHANGE_TYPES.has(body.exchangeType.toUpperCase())
      ? body.exchangeType.toUpperCase()
      : existing.exchange_type;
  const condition =
    typeof body.condition === 'string' && VALID_CONDITIONS.has(body.condition)
      ? body.condition
      : existing.condition;
  const availabilityStatus =
    typeof body.availabilityStatus === 'string' && VALID_STATUSES.has(body.availabilityStatus.toUpperCase())
      ? body.availabilityStatus.toUpperCase()
      : existing.availability_status;

  if (title.length < 3 || description.length < 10) {
    return res.status(400).json({ error: 'Title and description are required.' });
  }

  const updateTx = db.transaction(() => {
    db.prepare(
      `UPDATE listings
       SET category_id = ?, subcategory = ?, title = ?, description = ?, exchange_type = ?,
           price = ?, rental_price = ?, rental_duration = ?, condition = ?, quantity = ?,
           availability_status = ?, branch = ?, semester = ?, exchange_location = ?,
           instructions = ?, updated_at = datetime('now')
       WHERE id = ?`
    ).run(
      categoryId,
      typeof body.subcategory === 'string' ? body.subcategory.trim() : existing.subcategory,
      title,
      description,
      exchangeType,
      body.price !== undefined ? Math.max(0, Math.round(Number(body.price) || 0)) : existing.price,
      body.rentalPrice !== undefined ? Math.max(0, Math.round(Number(body.rentalPrice) || 0)) : existing.rental_price,
      typeof body.rentalDuration === 'string' ? body.rentalDuration.trim() : existing.rental_duration,
      condition,
      body.quantity !== undefined ? Math.max(1, Math.round(Number(body.quantity) || 1)) : existing.quantity,
      availabilityStatus,
      typeof body.branch === 'string' ? body.branch.trim() : existing.branch,
      body.semester !== undefined ? (body.semester ? Number(body.semester) : null) : existing.semester,
      typeof body.exchangeLocation === 'string' ? body.exchangeLocation.trim() : existing.exchange_location,
      typeof body.instructions === 'string' ? body.instructions.trim() : existing.instructions,
      id
    );

    if (Array.isArray(body.images)) {
      const safeImgs = body.images.filter(
        (u: unknown) => typeof u === 'string' && (u.startsWith('/uploads/') || u.startsWith('/src/assets/'))
      );
      db.prepare(`DELETE FROM listing_images WHERE listing_id = ?`).run(id);
      const insImg = db.prepare(`INSERT INTO listing_images (listing_id, url, sort_order) VALUES (?, ?, ?)`);
      safeImgs.forEach((url: string, idx: number) => insImg.run(id, url, idx));
    }
  });

  updateTx();

  const row = db
    .prepare(
      `SELECT l.*, c.name as category_name, c.slug as category_slug, c.color as category_color, c.is_electronic,
              p.full_name as owner_name, p.email as owner_email, p.branch as owner_branch,
              p.academic_year as owner_year, p.verified_email as owner_verified
       FROM listings l
       JOIN categories c ON c.id = l.category_id
       JOIN profiles p ON p.id = l.owner_id
       WHERE l.id = ?`
    )
    .get(id);

  res.json({ listing: hydrateListing(row, req.user!.id) });
});

apiRouter.patch('/listings/:id/status', requireAuth, (req: AuthRequest, res) => {
  const id = Number(req.params.id);
  const status = typeof req.body?.status === 'string' ? req.body.status.toUpperCase() : '';
  if (!VALID_STATUSES.has(status)) {
    return res.status(400).json({ error: 'Invalid availability status.' });
  }
  const existing = db.prepare(`SELECT * FROM listings WHERE id = ?`).get(id) as any;
  if (!existing) {
    return res.status(404).json({ error: 'Listing not found.' });
  }
  if (existing.owner_id !== req.user!.id) {
    return res.status(403).json({ error: 'Only the listing owner can change its status.' });
  }
  db.prepare(`UPDATE listings SET availability_status = ?, updated_at = datetime('now') WHERE id = ?`).run(
    status,
    id
  );
  res.json({ ok: true, status });
});

apiRouter.delete('/listings/:id', requireAuth, (req: AuthRequest, res) => {
  const id = Number(req.params.id);
  const existing = db.prepare(`SELECT * FROM listings WHERE id = ?`).get(id) as any;
  if (!existing) {
    return res.status(404).json({ error: 'Listing not found.' });
  }
  // Owner can delete; admins can also moderate via /admin/listings/:id or here
  const dbRole = db.prepare(`SELECT role FROM user_roles WHERE user_id = ?`).get(req.user!.id) as { role: string };
  if (existing.owner_id !== req.user!.id && dbRole?.role !== 'ADMIN') {
    return res.status(403).json({ error: 'Only the listing owner can delete this listing.' });
  }
  db.prepare(`DELETE FROM listings WHERE id = ?`).run(id);
  res.json({ ok: true });
});

// ==========================================
// 5. EXCHANGE REQUESTS WORKFLOW
// ==========================================
apiRouter.get('/requests', requireAuth, (req: AuthRequest, res) => {
  const scope = typeof req.query.scope === 'string' ? req.query.scope : 'all';
  const userId = req.user!.id;

  let where = `(r.requester_id = ? OR r.owner_id = ?)`;
  let params: unknown[] = [userId, userId];

  if (scope === 'sent') {
    where = `r.requester_id = ?`;
    params = [userId];
  } else if (scope === 'received') {
    where = `r.owner_id = ?`;
    params = [userId];
  } else if (scope === 'history') {
    where = `(r.requester_id = ? OR r.owner_id = ?) AND r.status IN ('COMPLETED', 'CANCELLED', 'REJECTED')`;
    params = [userId, userId];
  }

  const rows = db
    .prepare(
      `SELECT r.*, l.title as listing_title, l.exchange_type as listing_exchange_type,
              l.price as listing_price, l.rental_price as listing_rental_price,
              l.exchange_location, l.availability_status,
              (SELECT url FROM listing_images li WHERE li.listing_id = l.id ORDER BY li.sort_order ASC LIMIT 1) as listing_image,
              req_p.full_name as requester_name, req_p.branch as requester_branch, req_p.email as requester_email,
              own_p.full_name as owner_name, own_p.branch as owner_branch, own_p.email as owner_email,
              EXISTS(SELECT 1 FROM reviews rev WHERE rev.request_id = r.id AND rev.reviewer_id = ?) as has_reviewed
       FROM requests r
       JOIN listings l ON l.id = r.listing_id
       JOIN profiles req_p ON req_p.id = r.requester_id
       JOIN profiles own_p ON own_p.id = r.owner_id
       WHERE ${where}
       ORDER BY r.updated_at DESC, r.created_at DESC`
    )
    .all(userId, ...params);

  res.json({ requests: rows });
});

apiRouter.post('/requests', requireAuth, (req: AuthRequest, res) => {
  const body = req.body || {};
  const listingId = Number(body.listingId);
  const message = typeof body.message === 'string' ? body.message.trim() : '';

  const listing = db.prepare(`SELECT * FROM listings WHERE id = ?`).get(listingId) as any;
  if (!listing) {
    return res.status(404).json({ error: 'Listing not found.' });
  }
  if (listing.owner_id === req.user!.id) {
    return res.status(400).json({ error: 'You cannot send an exchange request on your own listing.' });
  }
  if (listing.availability_status !== 'AVAILABLE') {
    return res.status(400).json({ error: `This item is currently ${listing.availability_status.toLowerCase()} and not accepting requests.` });
  }

  // Prevent duplicate active request by same user
  const dup = db
    .prepare(
      `SELECT id FROM requests WHERE listing_id = ? AND requester_id = ? AND status IN ('PENDING', 'ACCEPTED')`
    )
    .get(listingId, req.user!.id);
  if (dup) {
    return res.status(400).json({ error: 'You already have an active request for this item.' });
  }

  const requestType = listing.exchange_type;
  const proposedPrice =
    body.proposedPrice !== undefined && body.proposedPrice !== ''
      ? Math.max(0, Math.round(Number(body.proposedPrice) || 0))
      : requestType === 'RENT'
      ? listing.rental_price
      : listing.price;
  const rentalDuration =
    typeof body.rentalDuration === 'string' ? body.rentalDuration.trim().slice(0, 60) : listing.rental_duration || '';
  const startDate = typeof body.startDate === 'string' ? body.startDate.trim().slice(0, 20) : '';
  const expectedReturnDate =
    typeof body.expectedReturnDate === 'string' ? body.expectedReturnDate.trim().slice(0, 20) : '';

  if ((requestType === 'RENT' || requestType === 'BORROW') && (!startDate || !expectedReturnDate)) {
    return res.status(400).json({ error: 'Please select both start date and expected return date for renting/borrowing.' });
  }

  const info = db
    .prepare(
      `INSERT INTO requests (
        listing_id, requester_id, owner_id, request_type, message, proposed_price,
        rental_duration, start_date, expected_return_date, status
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'PENDING')`
    )
    .run(
      listingId,
      req.user!.id,
      listing.owner_id,
      requestType,
      message.slice(0, 600),
      proposedPrice,
      rentalDuration,
      startDate,
      expectedReturnDate
    );

  const reqId = Number(info.lastInsertRowid);

  createNotification({
    userId: listing.owner_id,
    type: 'REQUEST_NEW',
    title: `New ${requestType} Request`,
    body: `${req.user!.fullName} sent a request for "${listing.title}".`,
    linkScreen: 'received-requests',
    linkId: reqId,
  });

  res.status(201).json({ id: reqId, status: 'PENDING' });
});

apiRouter.patch('/requests/:id/status', requireAuth, (req: AuthRequest, res) => {
  const id = Number(req.params.id);
  const action = typeof req.body?.action === 'string' ? req.body.action.toLowerCase() : '';
  const record = db
    .prepare(
      `SELECT r.*, l.title as listing_title, l.availability_status, l.quantity, l.exchange_type as listing_type
       FROM requests r
       JOIN listings l ON l.id = r.listing_id
       WHERE r.id = ?`
    )
    .get(id) as any;

  if (!record) {
    return res.status(404).json({ error: 'Request not found.' });
  }

  const uid = req.user!.id;
  const isOwner = record.owner_id === uid;
  const isRequester = record.requester_id === uid;
  if (!isOwner && !isRequester) {
    return res.status(403).json({ error: 'You are not a participant in this exchange request.' });
  }

  if (action === 'accept') {
    if (!isOwner) return res.status(403).json({ error: 'Only the listing owner can accept a request.' });
    if (record.status !== 'PENDING') return res.status(400).json({ error: 'Only pending requests can be accepted.' });

    // Prevent multiple conflicting accepted requests on single-unit unavailable items
    const acceptedCount = (
      db
        .prepare(`SELECT COUNT(*) as c FROM requests WHERE listing_id = ? AND status = 'ACCEPTED'`)
        .get(record.listing_id) as { c: number }
    ).c;

    if (record.availability_status !== 'AVAILABLE' || acceptedCount >= record.quantity) {
      return res.status(409).json({
        error: 'This item already has an accepted request or is no longer available.',
      });
    }

    const tx = db.transaction(() => {
      db.prepare(`UPDATE requests SET status = 'ACCEPTED', updated_at = datetime('now') WHERE id = ?`).run(id);
      if (acceptedCount + 1 >= record.quantity) {
        const nextListingStatus =
          record.request_type === 'RENT' || record.request_type === 'BORROW' ? 'RENTED' : 'UNAVAILABLE';
        db.prepare(`UPDATE listings SET availability_status = ?, updated_at = datetime('now') WHERE id = ?`).run(
          nextListingStatus,
          record.listing_id
        );
      }
    });
    tx();

    createNotification({
      userId: record.requester_id,
      type: 'REQUEST_ACCEPTED',
      title: 'Request Accepted!',
      body: `Your request for "${record.listing_title}" was accepted. Coordinate campus handover via Messages.`,
      linkScreen: 'my-requests',
      linkId: id,
    });
    return res.json({ ok: true, status: 'ACCEPTED' });
  }

  if (action === 'reject') {
    if (!isOwner) return res.status(403).json({ error: 'Only the listing owner can reject a request.' });
    if (record.status !== 'PENDING') return res.status(400).json({ error: 'Only pending requests can be rejected.' });
    db.prepare(`UPDATE requests SET status = 'REJECTED', updated_at = datetime('now') WHERE id = ?`).run(id);
    createNotification({
      userId: record.requester_id,
      type: 'REQUEST_REJECTED',
      title: 'Request Declined',
      body: `Your request for "${record.listing_title}" was declined by the owner.`,
      linkScreen: 'my-requests',
      linkId: id,
    });
    return res.json({ ok: true, status: 'REJECTED' });
  }

  if (action === 'cancel') {
    if (!isRequester) return res.status(403).json({ error: 'Only the requester can cancel this request.' });
    if (record.status !== 'PENDING') return res.status(400).json({ error: 'Only pending requests can be cancelled.' });
    db.prepare(`UPDATE requests SET status = 'CANCELLED', updated_at = datetime('now') WHERE id = ?`).run(id);
    createNotification({
      userId: record.owner_id,
      type: 'REQUEST_CANCELLED',
      title: 'Request Cancelled',
      body: `${req.user!.fullName} cancelled their request for "${record.listing_title}".`,
      linkScreen: 'received-requests',
      linkId: id,
    });
    return res.json({ ok: true, status: 'CANCELLED' });
  }

  if (action === 'confirm_return') {
    if (record.status !== 'ACCEPTED') {
      return res.status(400).json({ error: 'Return confirmation is only available for accepted rentals or borrows.' });
    }
    const col = isOwner ? 'return_confirmed_by_owner' : 'return_confirmed_by_requester';
    db.prepare(`UPDATE requests SET ${col} = 1, updated_at = datetime('now') WHERE id = ?`).run(id);
    const updated = db.prepare(`SELECT * FROM requests WHERE id = ?`).get(id) as any;

    const otherId = isOwner ? record.requester_id : record.owner_id;
    // If both confirmed return, mark exchange completed and make item AVAILABLE again!
    if (updated.return_confirmed_by_owner && updated.return_confirmed_by_requester) {
      db.transaction(() => {
        db.prepare(`UPDATE requests SET status = 'COMPLETED', updated_at = datetime('now') WHERE id = ?`).run(id);
        db.prepare(`UPDATE listings SET availability_status = 'AVAILABLE', updated_at = datetime('now') WHERE id = ?`).run(
          record.listing_id
        );
      })();
      createNotification({
        userId: otherId,
        type: 'EXCHANGE_COMPLETED',
        title: 'Return Confirmed & Completed!',
        body: `Both participants confirmed the return of "${record.listing_title}". Leave a review!`,
        linkScreen: 'history',
        linkId: id,
      });
      return res.json({ ok: true, status: 'COMPLETED', bothConfirmed: true });
    }

    createNotification({
      userId: otherId,
      type: 'RETURN_CONFIRMATION',
      title: 'Return Confirmation Pending',
      body: `${req.user!.fullName} confirmed the physical return of "${record.listing_title}". Please confirm on your side to complete.`,
      linkScreen: isOwner ? 'my-requests' : 'received-requests',
      linkId: id,
    });
    return res.json({ ok: true, status: 'ACCEPTED', bothConfirmed: false });
  }

  if (action === 'complete') {
    if (record.status !== 'ACCEPTED') {
      return res.status(400).json({ error: 'Only accepted requests can be marked completed.' });
    }
    if (!isOwner && !isRequester) {
      return res.status(403).json({ error: 'Unauthorized.' });
    }
    // For borrow/rent, require physical return confirmation via confirm_return or owner completion
    const isLoan = record.request_type === 'RENT' || record.request_type === 'BORROW';
    const nextListingStatus = isLoan
      ? 'AVAILABLE'
      : record.request_type === 'DONATE'
      ? 'DONATED'
      : record.request_type === 'EXCHANGE'
      ? 'EXCHANGED'
      : 'SOLD';

    db.transaction(() => {
      db.prepare(
        `UPDATE requests
         SET status = 'COMPLETED', return_confirmed_by_owner = 1, return_confirmed_by_requester = 1, updated_at = datetime('now')
         WHERE id = ?`
      ).run(id);
      db.prepare(`UPDATE listings SET availability_status = ?, updated_at = datetime('now') WHERE id = ?`).run(
        nextListingStatus,
        record.listing_id
      );
    })();

    const otherId = isOwner ? record.requester_id : record.owner_id;
    createNotification({
      userId: otherId,
      type: 'EXCHANGE_COMPLETED',
      title: 'Exchange Completed!',
      body: `The handover for "${record.listing_title}" is confirmed complete. Share a rating in Exchange History!`,
      linkScreen: 'history',
      linkId: id,
    });
    return res.json({ ok: true, status: 'COMPLETED' });
  }

  return res.status(400).json({ error: 'Unknown request action.' });
});

// ==========================================
// 6. MESSAGING SYSTEM (1:1 + REALTIME)
// ==========================================
apiRouter.get('/conversations', requireAuth, (req: AuthRequest, res) => {
  const uid = req.user!.id;
  const rows = db
    .prepare(
      `SELECT c.id, c.listing_id, c.updated_at,
              l.title as listing_title, l.exchange_type as listing_type, l.price as listing_price, l.rental_price as listing_rental_price,
              (SELECT url FROM listing_images li WHERE li.listing_id = l.id ORDER BY li.sort_order ASC LIMIT 1) as listing_image,
              other_p.id as other_user_id, other_p.full_name as other_user_name,
              other_p.branch as other_user_branch, other_p.avatar_url as other_user_avatar,
              (SELECT content FROM messages m WHERE m.conversation_id = c.id ORDER BY m.created_at DESC, m.id DESC LIMIT 1) as last_message,
              (SELECT created_at FROM messages m WHERE m.conversation_id = c.id ORDER BY m.created_at DESC, m.id DESC LIMIT 1) as last_message_at,
              (SELECT COUNT(*) FROM messages m WHERE m.conversation_id = c.id AND m.sender_id <> ? AND m.is_read = 0) as unread_count
       FROM conversations c
       JOIN conversation_participants cp_me ON cp_me.conversation_id = c.id AND cp_me.user_id = ?
       JOIN conversation_participants cp_other ON cp_other.conversation_id = c.id AND cp_other.user_id <> ?
       JOIN profiles other_p ON other_p.id = cp_other.user_id
       LEFT JOIN listings l ON l.id = c.listing_id
       ORDER BY COALESCE(last_message_at, c.updated_at) DESC`
    )
    .all(uid, uid, uid);

  res.json({ conversations: rows });
});

apiRouter.post('/conversations', requireAuth, (req: AuthRequest, res) => {
  const otherUserId = Number(req.body?.otherUserId);
  const listingId = req.body?.listingId ? Number(req.body.listingId) : null;
  const uid = req.user!.id;

  if (!Number.isInteger(otherUserId) || otherUserId === uid) {
    return res.status(400).json({ error: 'Cannot start a conversation with yourself.' });
  }

  const target = db.prepare(`SELECT id FROM profiles WHERE id = ?`).get(otherUserId);
  if (!target) {
    return res.status(404).json({ error: 'Recipient not found.' });
  }

  // Reuse existing conversation between these 2 users (preferring matching listingId)
  const existing = db
    .prepare(
      `SELECT c.id
       FROM conversations c
       JOIN conversation_participants cp1 ON cp1.conversation_id = c.id AND cp1.user_id = ?
       JOIN conversation_participants cp2 ON cp2.conversation_id = c.id AND cp2.user_id = ?
       WHERE (? IS NULL OR c.listing_id = ?)
       LIMIT 1`
    )
    .get(uid, otherUserId, listingId, listingId) as { id: number } | undefined;

  if (existing) {
    return res.json({ conversationId: existing.id });
  }

  const convId = db.transaction(() => {
    const info = db.prepare(`INSERT INTO conversations (listing_id) VALUES (?)`).run(listingId);
    const id = Number(info.lastInsertRowid);
    db.prepare(`INSERT INTO conversation_participants (conversation_id, user_id) VALUES (?, ?)`).run(id, uid);
    db.prepare(`INSERT INTO conversation_participants (conversation_id, user_id) VALUES (?, ?)`).run(id, otherUserId);
    return id;
  })();

  res.status(201).json({ conversationId: convId });
});

apiRouter.get('/conversations/:id/messages', requireAuth, (req: AuthRequest, res) => {
  const convId = Number(req.params.id);
  const uid = req.user!.id;

  const membership = db
    .prepare(`SELECT 1 FROM conversation_participants WHERE conversation_id = ? AND user_id = ?`)
    .get(convId, uid);
  if (!membership) {
    return res.status(403).json({ error: 'You do not have access to this conversation.' });
  }

  // Mark incoming messages as read
  db.prepare(`UPDATE messages SET is_read = 1 WHERE conversation_id = ? AND sender_id <> ? AND is_read = 0`).run(
    convId,
    uid
  );
  db.prepare(`UPDATE conversation_participants SET last_read_at = datetime('now') WHERE conversation_id = ? AND user_id = ?`).run(
    convId,
    uid
  );

  const messages = db
    .prepare(
      `SELECT m.id, m.conversation_id, m.sender_id, m.content, m.is_read, m.created_at,
              p.full_name as sender_name
       FROM messages m
       JOIN profiles p ON p.id = m.sender_id
       WHERE m.conversation_id = ?
       ORDER BY m.created_at ASC, m.id ASC`
    )
    .all(convId);

  const participants = db
    .prepare(`SELECT user_id FROM conversation_participants WHERE conversation_id = ?`)
    .all(convId) as Array<{ user_id: number }>;

  emitToUsers(
    participants.map((p) => p.user_id),
    { type: 'messages:read', conversationId: convId, readerId: uid }
  );

  res.json({ messages });
});

apiRouter.post('/conversations/:id/messages', requireAuth, (req: AuthRequest, res) => {
  const convId = Number(req.params.id);
  const uid = req.user!.id;
  const content = typeof req.body?.content === 'string' ? req.body.content.trim() : '';

  if (!content || content.length > 2000) {
    return res.status(400).json({ error: 'Message must be between 1 and 2000 characters.' });
  }

  const membership = db
    .prepare(`SELECT 1 FROM conversation_participants WHERE conversation_id = ? AND user_id = ?`)
    .get(convId, uid);
  if (!membership) {
    return res.status(403).json({ error: 'You do not have access to this conversation.' });
  }

  const info = db
    .prepare(`INSERT INTO messages (conversation_id, sender_id, content) VALUES (?, ?, ?)`)
    .run(convId, uid, content);
  db.prepare(`UPDATE conversations SET updated_at = datetime('now') WHERE id = ?`).run(convId);

  const message = db
    .prepare(
      `SELECT m.id, m.conversation_id, m.sender_id, m.content, m.is_read, m.created_at,
              p.full_name as sender_name
       FROM messages m
       JOIN profiles p ON p.id = m.sender_id
       WHERE m.id = ?`
    )
    .get(Number(info.lastInsertRowid)) as any;

  const participants = db
    .prepare(`SELECT user_id FROM conversation_participants WHERE conversation_id = ?`)
    .all(convId) as Array<{ user_id: number }>;

  const participantIds = participants.map((p) => p.user_id);
  emitToUsers(participantIds, { type: 'message:new', conversationId: convId, message });

  for (const pid of participantIds) {
    if (pid !== uid) {
      createNotification({
        userId: pid,
        type: 'MESSAGE_NEW',
        title: `New Message from ${req.user!.fullName}`,
        body: content.length > 90 ? `${content.slice(0, 90)}…` : content,
        linkScreen: 'messages',
        linkId: convId,
      });
    }
  }

  res.status(201).json({ message });
});

// ==========================================
// 7. SAVED ITEMS
// ==========================================
apiRouter.get('/saved', requireAuth, (req: AuthRequest, res) => {
  const rows = db
    .prepare(
      `SELECT l.*, c.name as category_name, c.slug as category_slug, c.color as category_color, c.is_electronic,
              p.full_name as owner_name, p.email as owner_email, p.branch as owner_branch,
              p.academic_year as owner_year, p.verified_email as owner_verified
       FROM saved_listings s
       JOIN listings l ON l.id = s.listing_id
       JOIN categories c ON c.id = l.category_id
       JOIN profiles p ON p.id = l.owner_id
       WHERE s.user_id = ?
       ORDER BY s.created_at DESC`
    )
    .all(req.user!.id);

  res.json({ listings: rows.map((r) => hydrateListing(r, req.user!.id)) });
});

apiRouter.post('/saved/:listingId', requireAuth, (req: AuthRequest, res) => {
  const listingId = Number(req.params.listingId);
  const existing = db
    .prepare(`SELECT id FROM saved_listings WHERE user_id = ? AND listing_id = ?`)
    .get(req.user!.id, listingId) as { id: number } | undefined;

  if (existing) {
    db.prepare(`DELETE FROM saved_listings WHERE id = ?`).run(existing.id);
    return res.json({ saved: false });
  }

  const listing = db.prepare(`SELECT id FROM listings WHERE id = ?`).get(listingId);
  if (!listing) {
    return res.status(404).json({ error: 'Listing not found.' });
  }

  db.prepare(`INSERT INTO saved_listings (user_id, listing_id) VALUES (?, ?)`).run(req.user!.id, listingId);
  return res.json({ saved: true });
});

// ==========================================
// 8. DASHBOARD SUMMARY, PROFILES & REVIEWS
// ==========================================
apiRouter.get('/dashboard/summary', requireAuth, (req: AuthRequest, res) => {
  const uid = req.user!.id;
  const totalListings = (db.prepare(`SELECT COUNT(*) as c FROM listings WHERE owner_id = ?`).get(uid) as { c: number }).c;
  const activeListings = (
    db.prepare(`SELECT COUNT(*) as c FROM listings WHERE owner_id = ? AND availability_status = 'AVAILABLE'`).get(uid) as { c: number }
  ).c;
  const pendingRequests = (
    db.prepare(`SELECT COUNT(*) as c FROM requests WHERE (requester_id = ? OR owner_id = ?) AND status = 'PENDING'`).get(uid, uid) as { c: number }
  ).c;
  const acceptedRequests = (
    db.prepare(`SELECT COUNT(*) as c FROM requests WHERE (requester_id = ? OR owner_id = ?) AND status = 'ACCEPTED'`).get(uid, uid) as { c: number }
  ).c;
  const completedExchanges = (
    db.prepare(`SELECT COUNT(*) as c FROM requests WHERE (requester_id = ? OR owner_id = ?) AND status = 'COMPLETED'`).get(uid, uid) as { c: number }
  ).c;
  const savedCount = (db.prepare(`SELECT COUNT(*) as c FROM saved_listings WHERE user_id = ?`).get(uid) as { c: number }).c;
  const unreadNotifications = (
    db.prepare(`SELECT COUNT(*) as c FROM notifications WHERE user_id = ? AND is_read = 0`).get(uid) as { c: number }
  ).c;
  const unreadMessages = (
    db
      .prepare(
        `SELECT COUNT(*) as c
         FROM messages m
         JOIN conversation_participants cp ON cp.conversation_id = m.conversation_id
         WHERE cp.user_id = ? AND m.sender_id <> ? AND m.is_read = 0`
      )
      .get(uid, uid) as { c: number }
  ).c;

  res.json({
    totalListings,
    activeListings,
    pendingRequests,
    acceptedRequests,
    completedExchanges,
    savedCount,
    unreadNotifications,
    unreadMessages,
  });
});

apiRouter.get('/profiles/:id', requireAuth, (req: AuthRequest, res) => {
  const profileId = Number(req.params.id);
  const profile = db
    .prepare(
      `SELECT p.id, p.email, p.full_name, p.avatar_url, p.branch, p.academic_year,
              p.semester, p.bio, p.preferred_location, p.verified_email, p.created_at, ur.role
       FROM profiles p
       JOIN user_roles ur ON ur.user_id = p.id
       WHERE p.id = ?`
    )
    .get(profileId) as any;

  if (!profile) {
    return res.status(404).json({ error: 'Profile not found.' });
  }

  const activeListings = db
    .prepare(
      `SELECT l.*, c.name as category_name, c.slug as category_slug, c.color as category_color, c.is_electronic,
              p.full_name as owner_name, p.email as owner_email, p.branch as owner_branch,
              p.academic_year as owner_year, p.verified_email as owner_verified
       FROM listings l
       JOIN categories c ON c.id = l.category_id
       JOIN profiles p ON p.id = l.owner_id
       WHERE l.owner_id = ? AND l.availability_status = 'AVAILABLE'
       ORDER BY l.created_at DESC`
    )
    .all(profileId)
    .map((r) => hydrateListing(r, req.user!.id));

  const completedExchanges = (
    db
      .prepare(`SELECT COUNT(*) as c FROM requests WHERE (owner_id = ? OR requester_id = ?) AND status = 'COMPLETED'`)
      .get(profileId, profileId) as { c: number }
  ).c;

  const reviews = db
    .prepare(
      `SELECT rev.*, p.full_name as reviewer_name, p.branch as reviewer_branch, l.title as listing_title
       FROM reviews rev
       JOIN profiles p ON p.id = rev.reviewer_id
       JOIN requests req ON req.id = rev.request_id
       JOIN listings l ON l.id = req.listing_id
       WHERE rev.reviewee_id = ?
       ORDER BY rev.created_at DESC`
    )
    .all(profileId);

  const avgRow = db
    .prepare(`SELECT ROUND(AVG(rating), 1) as avg_rating, COUNT(*) as count FROM reviews WHERE reviewee_id = ?`)
    .get(profileId) as { avg_rating: number | null; count: number };

  res.json({
    profile: {
      id: profile.id,
      email: profile.email,
      fullName: profile.full_name,
      avatarUrl: profile.avatar_url || '',
      branch: profile.branch,
      academicYear: profile.academic_year,
      semester: profile.semester,
      bio: profile.bio || '',
      preferredLocation: profile.preferred_location || '',
      verifiedEmail: Boolean(profile.verified_email),
      role: profile.role,
      createdAt: profile.created_at,
      completedExchanges,
      averageRating: avgRow?.avg_rating ?? null,
      reviewCount: avgRow?.count ?? 0,
    },
    activeListings,
    reviews,
  });
});

apiRouter.patch('/profile', requireAuth, (req: AuthRequest, res) => {
  const body = req.body || {};
  const fullName = typeof body.fullName === 'string' ? body.fullName.trim() : '';
  const branch = typeof body.branch === 'string' ? body.branch.trim() : '';
  const academicYear = typeof body.academicYear === 'string' ? body.academicYear.trim() : '';
  const semester = Math.max(1, Math.min(8, Number(body.semester) || req.user!.semester));
  const bio = typeof body.bio === 'string' ? body.bio.trim().slice(0, 400) : req.user!.bio;
  const preferredLocation =
    typeof body.preferredLocation === 'string' ? body.preferredLocation.trim().slice(0, 120) : req.user!.preferredLocation;
  const avatarUrl =
    typeof body.avatarUrl === 'string' && (body.avatarUrl === '' || body.avatarUrl.startsWith('/uploads/'))
      ? body.avatarUrl
      : req.user!.avatarUrl;

  if (fullName.length < 2) {
    return res.status(400).json({ error: 'Name must be at least 2 characters.' });
  }

  db.prepare(
    `UPDATE profiles
     SET full_name = ?, branch = ?, academic_year = ?, semester = ?, bio = ?,
         preferred_location = ?, avatar_url = ?, updated_at = datetime('now')
     WHERE id = ?`
  ).run(fullName, branch || req.user!.branch, academicYear || req.user!.academicYear, semester, bio, preferredLocation, avatarUrl, req.user!.id);

  const updated = {
    ...req.user!,
    fullName,
    branch: branch || req.user!.branch,
    academicYear: academicYear || req.user!.academicYear,
    semester,
    bio,
    preferredLocation,
    avatarUrl,
  };
  res.json({ user: updated });
});

apiRouter.post('/reviews', requireAuth, (req: AuthRequest, res) => {
  const requestId = Number(req.body?.requestId);
  const rating = Number(req.body?.rating);
  const comment = typeof req.body?.comment === 'string' ? req.body.comment.trim().slice(0, 500) : '';

  if (!Number.isInteger(requestId) || !Number.isInteger(rating) || rating < 1 || rating > 5) {
    return res.status(400).json({ error: 'Please choose a rating between 1 and 5 stars.' });
  }

  const exchange = db.prepare(`SELECT * FROM requests WHERE id = ?`).get(requestId) as any;
  if (!exchange) {
    return res.status(404).json({ error: 'Exchange record not found.' });
  }
  if (exchange.status !== 'COMPLETED') {
    return res.status(400).json({ error: 'Reviews can only be submitted after an exchange is completed.' });
  }

  const uid = req.user!.id;
  if (exchange.requester_id !== uid && exchange.owner_id !== uid) {
    return res.status(403).json({ error: 'Only participants of this exchange can submit a review.' });
  }

  const revieweeId = exchange.requester_id === uid ? exchange.owner_id : exchange.requester_id;
  if (revieweeId === uid) {
    return res.status(400).json({ error: 'Self-reviews are not allowed.' });
  }

  const dup = db
    .prepare(`SELECT id FROM reviews WHERE request_id = ? AND reviewer_id = ?`)
    .get(requestId, uid);
  if (dup) {
    return res.status(409).json({ error: 'You have already reviewed this exchange.' });
  }

  const info = db
    .prepare(`INSERT INTO reviews (request_id, reviewer_id, reviewee_id, rating, comment) VALUES (?, ?, ?, ?, ?)`)
    .run(requestId, uid, revieweeId, rating, comment);

  createNotification({
    userId: revieweeId,
    type: 'REVIEW_NEW',
    title: `New ${rating}-Star Review`,
    body: `${req.user!.fullName} left you a ${rating}-star review on Student Stack.`,
    linkScreen: 'profile',
    linkId: revieweeId,
  });

  res.status(201).json({ id: Number(info.lastInsertRowid) });
});

// ==========================================
// 9. NOTIFICATIONS
// ==========================================
apiRouter.get('/notifications', requireAuth, (req: AuthRequest, res) => {
  const notifications = db
    .prepare(`SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 50`)
    .all(req.user!.id);
  const unreadCount = (
    db.prepare(`SELECT COUNT(*) as c FROM notifications WHERE user_id = ? AND is_read = 0`).get(req.user!.id) as { c: number }
  ).c;
  res.json({ notifications, unreadCount });
});

apiRouter.patch('/notifications/:id/read', requireAuth, (req: AuthRequest, res) => {
  const id = Number(req.params.id);
  db.prepare(`UPDATE notifications SET is_read = 1 WHERE id = ? AND user_id = ?`).run(id, req.user!.id);
  res.json({ ok: true });
});

apiRouter.post('/notifications/read-all', requireAuth, (req: AuthRequest, res) => {
  db.prepare(`UPDATE notifications SET is_read = 1 WHERE user_id = ?`).run(req.user!.id);
  res.json({ ok: true });
});

// ==========================================
// 10. REPORTS
// ==========================================
apiRouter.post('/reports', requireAuth, (req: AuthRequest, res) => {
  const listingId = Number(req.body?.listingId);
  const reason = typeof req.body?.reason === 'string' ? req.body.reason.trim() : '';
  const details = typeof req.body?.details === 'string' ? req.body.details.trim().slice(0, 600) : '';

  if (!Number.isInteger(listingId) || reason.length < 3) {
    return res.status(400).json({ error: 'Please select a reason for reporting this listing.' });
  }
  const listing = db.prepare(`SELECT id, title FROM listings WHERE id = ?`).get(listingId) as any;
  if (!listing) {
    return res.status(404).json({ error: 'Listing not found.' });
  }

  const info = db
    .prepare(`INSERT INTO reports (listing_id, reporter_id, reason, details) VALUES (?, ?, ?, ?)`)
    .run(listingId, req.user!.id, reason.slice(0, 100), details);

  // Notify admins
  const admins = db.prepare(`SELECT user_id FROM user_roles WHERE role = 'ADMIN'`).all() as Array<{ user_id: number }>;
  for (const a of admins) {
    createNotification({
      userId: a.user_id,
      type: 'REPORT_NEW',
      title: 'Listing Reported for Review',
      body: `"${listing.title}" was reported for: ${reason}`,
      linkScreen: 'admin',
      linkId: Number(info.lastInsertRowid),
    });
  }

  res.status(201).json({ id: Number(info.lastInsertRowid) });
});

// ==========================================
// 11. SUSTAINABILITY METRICS (REAL DB AGGREGATIONS ONLY)
// ==========================================
apiRouter.get('/sustainability', requireAuth, (_req, res) => {
  const exchangesCompleted = (
    db.prepare(`SELECT COUNT(*) as c FROM requests WHERE status = 'COMPLETED'`).get() as { c: number }
  ).c;

  const itemsDonated = (
    db
      .prepare(
        `SELECT COUNT(*) as c FROM requests WHERE status = 'COMPLETED' AND request_type = 'DONATE'`
      )
      .get() as { c: number }
  ).c;

  const itemsBorrowed = (
    db
      .prepare(
        `SELECT COUNT(*) as c FROM requests WHERE status = 'COMPLETED' AND request_type IN ('BORROW', 'RENT')`
      )
      .get() as { c: number }
  ).c;

  const electronicItemsRecirculated = (
    db
      .prepare(
        `SELECT COUNT(*) as c
         FROM requests r
         JOIN listings l ON l.id = r.listing_id
         JOIN categories c ON c.id = l.category_id
         WHERE r.status = 'COMPLETED' AND c.is_electronic = 1`
      )
      .get() as { c: number }
  ).c;

  // Resources reused = completed exchanges + listings explicitly marked sold/donated/exchanged without duplicate counting
  const directlyMarkedReused = (
    db
      .prepare(
        `SELECT COUNT(*) as c
         FROM listings l
         WHERE l.availability_status IN ('SOLD', 'DONATED', 'EXCHANGED')
           AND NOT EXISTS (SELECT 1 FROM requests r WHERE r.listing_id = l.id AND r.status = 'COMPLETED')`
      )
      .get() as { c: number }
  ).c;

  const resourcesReused = exchangesCompleted + directlyMarkedReused;

  const activeCircularListings = (
    db.prepare(`SELECT COUNT(*) as c FROM listings WHERE availability_status = 'AVAILABLE'`).get() as { c: number }
  ).c;

  const categoryBreakdown = db
    .prepare(
      `SELECT c.name, c.color, c.is_electronic,
              COUNT(r.id) as completed_count,
              (SELECT COUNT(*) FROM listings l2 WHERE l2.category_id = c.id AND l2.availability_status = 'AVAILABLE') as active_count
       FROM categories c
       LEFT JOIN listings l ON l.category_id = c.id
       LEFT JOIN requests r ON r.listing_id = l.id AND r.status = 'COMPLETED'
       GROUP BY c.id
       ORDER BY completed_count DESC, active_count DESC`
    )
    .all();

  const recentCompleted = db
    .prepare(
      `SELECT r.id, r.request_type, r.updated_at, l.title, c.name as category_name, c.is_electronic
       FROM requests r
       JOIN listings l ON l.id = r.listing_id
       JOIN categories c ON c.id = l.category_id
       WHERE r.status = 'COMPLETED'
       ORDER BY r.updated_at DESC
       LIMIT 8`
    )
    .all();

  res.json({
    resourcesReused,
    itemsDonated,
    itemsBorrowed,
    exchangesCompleted,
    electronicItemsRecirculated,
    activeCircularListings,
    categoryBreakdown,
    recentCompleted,
  });
});

// ==========================================
// 12. STACKMATE AI ROUTES
// ==========================================
apiRouter.post('/ai/chat', requireAuth, rateLimit('ai', 30, 10 * 60 * 1000), async (req: AuthRequest, res) => {
  const message = typeof req.body?.message === 'string' ? req.body.message.trim() : '';
  const history = Array.isArray(req.body?.history) ? req.body.history : [];
  if (!message) {
    return res.status(400).json({ error: 'Please ask StackMate a question.' });
  }
  const result = await runStackMateChat(message, history);
  res.json(result);
});

apiRouter.post('/ai/generate-description', requireAuth, rateLimit('ai', 20, 10 * 60 * 1000), async (req: AuthRequest, res) => {
  const title = typeof req.body?.title === 'string' ? req.body.title.trim() : '';
  if (!title) {
    return res.status(400).json({ error: 'Enter an item title first so StackMate can draft a description.' });
  }
  const result = await generateListingDescription({
    title,
    category: typeof req.body?.category === 'string' ? req.body.category : '',
    condition: typeof req.body?.condition === 'string' ? req.body.condition : 'Good',
    exchangeType: typeof req.body?.exchangeType === 'string' ? req.body.exchangeType : 'SELL',
    features: typeof req.body?.features === 'string' ? req.body.features : '',
    branch: typeof req.body?.branch === 'string' ? req.body.branch : '',
    semester: typeof req.body?.semester === 'string' ? String(req.body.semester) : '',
  });
  res.json(result);
});

apiRouter.post('/ai/parse-search', requireAuth, async (req: AuthRequest, res) => {
  const query = typeof req.body?.query === 'string' ? req.body.query.trim() : '';
  if (!query) {
    return res.status(400).json({ error: 'Search query is required.' });
  }
  const filters = await parseNaturalLanguageSearch(query);
  res.json({ filters });
});

apiRouter.get('/ai/recommendations', requireAuth, (req: AuthRequest, res) => {
  const uid = req.user!.id;
  // Personalized signals from saved items, search history, and student's branch
  const savedCats = db
    .prepare(
      `SELECT DISTINCT l.category_id FROM saved_listings s JOIN listings l ON l.id = s.listing_id WHERE s.user_id = ?`
    )
    .all(uid) as Array<{ category_id: number }>;

  const searchedSlugs = db
    .prepare(
      `SELECT DISTINCT category_slug FROM search_history WHERE user_id = ? AND category_slug <> '' ORDER BY created_at DESC LIMIT 5`
    )
    .all(uid) as Array<{ category_slug: string }>;

  const preferredCatIds = new Set(savedCats.map((s) => s.category_id));
  const preferredSlugs = new Set(searchedSlugs.map((s) => s.category_slug));
  const userBranch = (req.user!.branch || '').toLowerCase();

  const candidates = db
    .prepare(
      `SELECT l.*, c.name as category_name, c.slug as category_slug, c.color as category_color, c.is_electronic,
              p.full_name as owner_name, p.email as owner_email, p.branch as owner_branch,
              p.academic_year as owner_year, p.verified_email as owner_verified
       FROM listings l
       JOIN categories c ON c.id = l.category_id
       JOIN profiles p ON p.id = l.owner_id
       WHERE l.availability_status = 'AVAILABLE' AND l.owner_id <> ?`
    )
    .all(uid) as any[];

  const ranked = candidates
    .map((item) => {
      let score = Number(item.views_count || 0) * 0.05;
      if (preferredCatIds.has(item.category_id)) score += 6;
      if (preferredSlugs.has(item.category_slug)) score += 5;
      if (item.branch && userBranch && userBranch.includes(String(item.branch).toLowerCase())) score += 4;
      if (item.exchange_type === 'DONATE' || item.exchange_type === 'BORROW') score += 2;
      return { item, score };
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, 6)
    .map((entry) => hydrateListing(entry.item, uid));

  res.json({ listings: ranked });
});

// ==========================================
// 13. ADMINISTRATOR ROUTES (STRICT DB RBAC)
// ==========================================
apiRouter.get('/admin/stats', requireAuth, requireAdmin, (_req, res) => {
  const totalUsers = (db.prepare(`SELECT COUNT(*) as c FROM profiles`).get() as { c: number }).c;
  const totalListings = (db.prepare(`SELECT COUNT(*) as c FROM listings`).get() as { c: number }).c;
  const activeListings = (
    db.prepare(`SELECT COUNT(*) as c FROM listings WHERE availability_status = 'AVAILABLE'`).get() as { c: number }
  ).c;
  const completedExchanges = (
    db.prepare(`SELECT COUNT(*) as c FROM requests WHERE status = 'COMPLETED'`).get() as { c: number }
  ).c;
  const pendingRequests = (
    db.prepare(`SELECT COUNT(*) as c FROM requests WHERE status = 'PENDING'`).get() as { c: number }
  ).c;
  const openReports = (
    db.prepare(`SELECT COUNT(*) as c FROM reports WHERE status IN ('OPEN', 'REVIEWED')`).get() as { c: number }
  ).c;

  const recentActivity = db
    .prepare(
      `SELECT 'LISTING' as kind, l.title as label, p.full_name as actor, l.exchange_type as meta, l.created_at
       FROM listings l JOIN profiles p ON p.id = l.owner_id
       UNION ALL
       SELECT 'REQUEST' as kind, l.title as label, p.full_name as actor, r.status as meta, r.updated_at as created_at
       FROM requests r JOIN listings l ON l.id = r.listing_id JOIN profiles p ON p.id = r.requester_id
       ORDER BY created_at DESC
       LIMIT 15`
    )
    .all();

  res.json({
    totalUsers,
    totalListings,
    activeListings,
    completedExchanges,
    pendingRequests,
    openReports,
    recentActivity,
  });
});

apiRouter.get('/admin/users', requireAuth, requireAdmin, (_req, res) => {
  const users = db
    .prepare(
      `SELECT p.id, p.email, p.full_name, p.branch, p.academic_year, p.semester,
              p.is_suspended, p.verified_email, p.created_at, ur.role,
              (SELECT COUNT(*) FROM listings l WHERE l.owner_id = p.id) as listings_count,
              (SELECT COUNT(*) FROM requests r WHERE (r.owner_id = p.id OR r.requester_id = p.id) AND r.status = 'COMPLETED') as completed_count
       FROM profiles p
       JOIN user_roles ur ON ur.user_id = p.id
       ORDER BY ur.role ASC, p.id ASC`
    )
    .all();
  res.json({ users });
});

apiRouter.patch('/admin/users/:id/suspend', requireAuth, requireAdmin, (req: AuthRequest, res) => {
  const targetId = Number(req.params.id);
  const suspended = Boolean(req.body?.suspended);

  if (targetId === req.user!.id) {
    return res.status(400).json({ error: 'You cannot suspend your own administrator account.' });
  }
  const targetRole = db.prepare(`SELECT role FROM user_roles WHERE user_id = ?`).get(targetId) as { role: string } | undefined;
  if (!targetRole) {
    return res.status(404).json({ error: 'User not found.' });
  }
  if (targetRole.role === 'ADMIN') {
    return res.status(400).json({ error: 'Administrator accounts cannot be suspended here.' });
  }

  db.transaction(() => {
    db.prepare(`UPDATE profiles SET is_suspended = ?, updated_at = datetime('now') WHERE id = ?`).run(
      suspended ? 1 : 0,
      targetId
    );
    if (suspended) {
      db.prepare(`DELETE FROM sessions WHERE user_id = ?`).run(targetId);
    }
  })();

  res.json({ ok: true, isSuspended: suspended });
});

apiRouter.get('/admin/listings', requireAuth, requireAdmin, (req: AuthRequest, res) => {
  const rows = db
    .prepare(
      `SELECT l.*, c.name as category_name, c.slug as category_slug, c.color as category_color, c.is_electronic,
              p.full_name as owner_name, p.email as owner_email, p.branch as owner_branch,
              p.academic_year as owner_year, p.verified_email as owner_verified
       FROM listings l
       JOIN categories c ON c.id = l.category_id
       JOIN profiles p ON p.id = l.owner_id
       ORDER BY l.created_at DESC`
    )
    .all();
  res.json({ listings: rows.map((r) => hydrateListing(r, req.user!.id)) });
});

apiRouter.delete('/admin/listings/:id', requireAuth, requireAdmin, (req: AuthRequest, res) => {
  const id = Number(req.params.id);
  const listing = db.prepare(`SELECT id, owner_id, title FROM listings WHERE id = ?`).get(id) as any;
  if (!listing) {
    return res.status(404).json({ error: 'Listing not found.' });
  }
  db.prepare(`DELETE FROM listings WHERE id = ?`).run(id);
  createNotification({
    userId: listing.owner_id,
    type: 'ADMIN_MODERATION',
    title: 'Listing Removed by Admin',
    body: `Your listing "${listing.title}" was removed during campus moderation.`,
    linkScreen: 'my-listings',
    linkId: null,
  });
  res.json({ ok: true });
});

apiRouter.get('/admin/reports', requireAuth, requireAdmin, (_req, res) => {
  const reports = db
    .prepare(
      `SELECT rep.*, l.title as listing_title, l.availability_status, l.owner_id as listing_owner_id,
              p.full_name as reporter_name, p.email as reporter_email
       FROM reports rep
       JOIN listings l ON l.id = rep.listing_id
       JOIN profiles p ON p.id = rep.reporter_id
       ORDER BY rep.created_at DESC`
    )
    .all();
  res.json({ reports });
});

apiRouter.patch('/admin/reports/:id', requireAuth, requireAdmin, (req: AuthRequest, res) => {
  const id = Number(req.params.id);
  const status = typeof req.body?.status === 'string' ? req.body.status.toUpperCase() : '';
  const adminNotes = typeof req.body?.adminNotes === 'string' ? req.body.adminNotes.trim().slice(0, 400) : '';
  const removeListing = Boolean(req.body?.removeListing);

  if (!['OPEN', 'REVIEWED', 'RESOLVED', 'DISMISSED'].includes(status)) {
    return res.status(400).json({ error: 'Invalid report status.' });
  }
  const rep = db.prepare(`SELECT * FROM reports WHERE id = ?`).get(id) as any;
  if (!rep) {
    return res.status(404).json({ error: 'Report not found.' });
  }

  if (removeListing) {
    db.prepare(`DELETE FROM listings WHERE id = ?`).run(rep.listing_id);
    return res.json({ ok: true, listingRemoved: true });
  }

  db.prepare(`UPDATE reports SET status = ?, admin_notes = ?, updated_at = datetime('now') WHERE id = ?`).run(
    status,
    adminNotes,
    id
  );
  res.json({ ok: true });
});

apiRouter.post('/admin/categories', requireAuth, requireAdmin, (req: AuthRequest, res) => {
  const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
  const description = typeof req.body?.description === 'string' ? req.body.description.trim() : '';
  const color = typeof req.body?.color === 'string' && /^#[0-9A-Fa-f]{6}$/.test(req.body.color) ? req.body.color : '#FFE500';
  const icon = typeof req.body?.icon === 'string' ? req.body.icon.trim() : 'Package';
  const isElectronic = req.body?.isElectronic ? 1 : 0;

  if (name.length < 2) {
    return res.status(400).json({ error: 'Category name must be at least 2 characters.' });
  }
  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '');

  try {
    const info = db
      .prepare(
        `INSERT INTO categories (name, slug, description, icon, color, is_electronic) VALUES (?, ?, ?, ?, ?, ?)`
      )
      .run(name, slug, description, icon, color, isElectronic);
    const cat = db.prepare(`SELECT * FROM categories WHERE id = ?`).get(Number(info.lastInsertRowid));
    res.status(201).json({ category: cat });
  } catch {
    res.status(409).json({ error: 'A category with that name already exists.' });
  }
});

apiRouter.patch('/admin/categories/:id', requireAuth, requireAdmin, (req: AuthRequest, res) => {
  const id = Number(req.params.id);
  const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
  const description = typeof req.body?.description === 'string' ? req.body.description.trim() : '';
  const color = typeof req.body?.color === 'string' && /^#[0-9A-Fa-f]{6}$/.test(req.body.color) ? req.body.color : '#FFE500';
  const isElectronic = req.body?.isElectronic ? 1 : 0;

  if (name.length < 2) {
    return res.status(400).json({ error: 'Category name is required.' });
  }
  db.prepare(`UPDATE categories SET name = ?, description = ?, color = ?, is_electronic = ? WHERE id = ?`).run(
    name,
    description,
    color,
    isElectronic,
    id
  );
  const cat = db.prepare(`SELECT * FROM categories WHERE id = ?`).get(id);
  res.json({ category: cat });
});

apiRouter.delete('/admin/categories/:id', requireAuth, requireAdmin, (req: AuthRequest, res) => {
  const id = Number(req.params.id);
  const count = (db.prepare(`SELECT COUNT(*) as c FROM listings WHERE category_id = ?`).get(id) as { c: number }).c;
  if (count > 0) {
    return res.status(400).json({
      error: `Cannot delete category while ${count} listing(s) belong to it. Reassign or remove those listings first.`,
    });
  }
  db.prepare(`DELETE FROM categories WHERE id = ?`).run(id);
  res.json({ ok: true });
});
