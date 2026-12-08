import { GoogleGenAI, Type } from '@google/genai';
import { db } from './db.ts';

export class GeminiServiceError extends Error {
  status: number;
  code: string;
  constructor(message: string, status = 502, code = 'GEMINI_ERROR') {
    super(message);
    this.status = status;
    this.code = code;
  }
}

const GEMINI_MODEL = 'gemini-4-hydrogen';

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY' || apiKey.trim().length < 10) {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function mapGeminiError(err: unknown): GeminiServiceError {
  const anyErr = err as { status?: number; message?: string; code?: number };
  const rawStatus = Number(anyErr?.status || anyErr?.code || 0);
  const rawMsg = typeof anyErr?.message === 'string' ? anyErr.message : 'Gemini request failed.';
  if (rawStatus === 400 || rawStatus === 401 || rawStatus === 403 || rawStatus === 404) {
    return new GeminiServiceError('Gemini API rejected the request or key.', rawStatus, 'GEMINI_REJECTED');
  }
  if (rawStatus === 429) {
    return new GeminiServiceError('Gemini API rate limit reached. Please retry shortly.', 429, 'GEMINI_RATE_LIMIT');
  }
  if (rawStatus === 503 || /unavailable|timeout|fetch failed|econn/i.test(rawMsg)) {
    return new GeminiServiceError('Gemini API is temporarily unavailable.', 503, 'GEMINI_UNAVAILABLE');
  }
  return new GeminiServiceError('Gemini AI service returned an error.', 502, 'GEMINI_UPSTREAM_ERROR');
}

async function withRetry<T>(fn: () => Promise<T>, maxRetries = 1): Promise<T> {
  let lastErr: unknown;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastErr = err;
      const mapped = mapGeminiError(err);
      if (attempt < maxRetries && (mapped.status === 503 || mapped.status === 429)) {
        await new Promise((r) => setTimeout(r, 400 * (attempt + 1)));
        continue;
      }
      throw mapped;
    }
  }
  throw mapGeminiError(lastErr);
}

export interface ParsedSearchFilters {
  query: string;
  exchangeType: string;
  categorySlug: string;
  maxPrice: number | null;
  condition: string;
  explanation: string;
}

export interface FairPriceComparable {
  title: string;
  condition: string;
  exchangeType: string;
  price: number;
  rentalPrice: number;
  rentalDuration?: string;
  categoryName?: string;
}

export interface FairPriceRequestInput {
  title: string;
  category: string;
  condition: string;
  exchangeType: 'SELL' | 'RENT';
  rentalDuration?: string;
  description?: string;
  branch?: string;
  comparables: FairPriceComparable[];
}

export interface FairPriceResult {
  suggestedPrice: number;
  minPrice: number;
  maxPrice: number;
  currency: 'INR';
  unitLabel: string;
  confidence: 'High' | 'Medium' | 'Estimated';
  reasoning: string;
  tips: string[];
  comparableCount: number;
  source: 'gemini-ai';
}

export async function suggestFairPriceWithGemini(
  input: FairPriceRequestInput
): Promise<FairPriceResult> {
  const ai = getGeminiClient();
  if (!ai) {
    throw new GeminiServiceError(
      'GEMINI_API_KEY is not configured on the server.',
      503,
      'GEMINI_KEY_MISSING'
    );
  }

  const unitLabel =
    input.exchangeType === 'RENT'
      ? (input.rentalDuration || 'per week').trim()
      : 'one-time sale';

  const safeComps = (input.comparables || []).slice(0, 8).map((c) => ({
    title: String(c.title || '').slice(0, 120),
    condition: String(c.condition || ''),
    exchangeType: String(c.exchangeType || ''),
    priceINR: Math.max(0, Math.round(Number(c.price) || 0)),
    rentalPriceINR: Math.max(0, Math.round(Number(c.rentalPrice) || 0)),
    rentalDuration: String(c.rentalDuration || '').slice(0, 40),
  }));

  const prompt = `Determine a fair, student-friendly campus marketplace price in Indian Rupees (INR) for this academic item.
Item Name: ${input.title}
Category: ${input.category}
Condition: ${input.condition}
Listing Mode: ${input.exchangeType === 'RENT' ? `RENT (${unitLabel})` : 'SELL (one-time second-hand sale)'}
Branch: ${input.branch || 'General Engineering / College'}
Notes: ${input.description || 'Standard working student-owned unit'}

Actual comparable listings currently in Student Stack marketplace:
${JSON.stringify(safeComps)}

Guidelines:
- Price in INR as clean student-friendly numbers (multiples of 10 or 25).
- Factor in real Indian college second-hand academic equipment pricing, the item's condition, and the marketplace comparables above.
- For RENT, suggest a realistic ${unitLabel} student rental fee (typically 10-20% of second-hand sale value per week).
- Keep reasoning concise (1-2 sentences) and provide 3 short practical tips.`;

  const response = await withRetry(() =>
    ai.models.generateContent({
      model: GEMINI_MODEL,
      contents: prompt,
      config: {
        systemInstruction:
          'You are Fair Price AI for Student Stack, an Indian college campus resource marketplace promoting affordable reuse (SDG 12). Return accurate, fair, student-budget pricing in INR grounded on Indian college retail/resale values and the provided comparables.',
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            suggestedPrice: { type: Type.INTEGER, description: 'Recommended fair price in INR' },
            minPrice: { type: Type.INTEGER, description: 'Quick-sale lower bound in INR' },
            maxPrice: { type: Type.INTEGER, description: 'Top-value upper bound in INR' },
            confidence: {
              type: Type.STRING,
              description: 'One of High, Medium, or Estimated',
            },
            reasoning: {
              type: Type.STRING,
              description: '1-2 concise sentences explaining how the fair price was calculated.',
            },
            tips: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
              description: '2-3 short practical pricing tips for the student seller.',
            },
          },
          required: ['suggestedPrice', 'minPrice', 'maxPrice', 'confidence', 'reasoning', 'tips'],
        },
      },
    })
  );

  const rawText = (response.text ?? '').trim();
  if (!rawText) {
    throw new GeminiServiceError('Gemini returned an empty response.', 502, 'GEMINI_EMPTY');
  }

  let parsed: Record<string, unknown>;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    throw new GeminiServiceError('Gemini returned malformed JSON.', 502, 'GEMINI_PARSE_ERROR');
  }

  const floor = input.exchangeType === 'RENT' ? 20 : 40;
  const suggestedPrice = Math.max(floor, Math.round(Number(parsed.suggestedPrice) || 0));
  const minPrice = Math.max(
    Math.round(floor * 0.75),
    Math.min(suggestedPrice, Math.round(Number(parsed.minPrice) || suggestedPrice * 0.85))
  );
  const maxPrice = Math.max(
    suggestedPrice,
    Math.round(Number(parsed.maxPrice) || suggestedPrice * 1.15)
  );
  const confRaw = String(parsed.confidence || 'Medium');
  const confidence: 'High' | 'Medium' | 'Estimated' =
    confRaw === 'High' || confRaw === 'Medium' || confRaw === 'Estimated'
      ? confRaw
      : safeComps.length >= 2
      ? 'High'
      : 'Medium';
  const tips = Array.isArray(parsed.tips)
    ? parsed.tips.map((t) => String(t).trim()).filter(Boolean).slice(0, 3)
    : [];

  return {
    suggestedPrice,
    minPrice,
    maxPrice,
    currency: 'INR',
    unitLabel,
    confidence,
    reasoning:
      typeof parsed.reasoning === 'string' && parsed.reasoning.trim()
        ? parsed.reasoning.trim()
        : `Fair campus ${input.exchangeType === 'RENT' ? 'rental' : 'resale'} estimate in INR for ${input.condition.toLowerCase()} condition.`,
    tips:
      tips.length > 0
        ? tips
        : [
            'Add 2–3 clear photos showing working condition to sell faster.',
            'Students can also propose a campus item swap instead of cash.',
          ],
    comparableCount: safeComps.length,
    source: 'gemini-ai',
  };
}

export async function generateListingDescriptionStrict(input: {
  title: string;
  category: string;
  condition: string;
  exchangeType: string;
  features?: string;
  branch?: string;
  semester?: string;
}): Promise<{ description: string; usedGemini: boolean }> {
  const ai = getGeminiClient();
  if (!ai) {
    throw new GeminiServiceError('GEMINI_API_KEY is not configured on the server.', 503, 'GEMINI_KEY_MISSING');
  }

  const response = await withRetry(() =>
    ai.models.generateContent({
      model: GEMINI_MODEL,
      contents: `Write a clear, student-friendly, honest 3-sentence campus marketplace listing description (no markdown headings, no invented specs):
Item title: ${input.title}
Category: ${input.category}
Condition: ${input.condition}
Exchange type: ${input.exchangeType}
Branch / Semester: ${input.branch || 'Any'} ${input.semester ? `Sem ${input.semester}` : ''}
Included features / notes: ${input.features || 'Standard working unit'}`,
      config: {
        systemInstruction:
          'You help college students write crisp, trustworthy listing descriptions for Student Stack. Keep it natural, practical, 50-85 words, plain text only, never invent specs or prices not given.',
      },
    })
  );

  const text = (response.text ?? '').trim();
  if (!text) {
    throw new GeminiServiceError('Gemini returned an empty description.', 502, 'GEMINI_EMPTY');
  }
  return { description: text, usedGemini: true };
}

export async function parseSearchStrict(
  naturalQuery: string,
  categories: Array<{ slug: string; name: string }>
): Promise<ParsedSearchFilters> {
  const ai = getGeminiClient();
  if (!ai) {
    throw new GeminiServiceError('GEMINI_API_KEY is not configured on the server.', 503, 'GEMINI_KEY_MISSING');
  }

  const catList = categories.map((c) => `${c.slug} (${c.name})`).join(', ');
  const response = await withRetry(() =>
    ai.models.generateContent({
      model: GEMINI_MODEL,
      contents: `Convert this student marketplace search into structured filters: "${naturalQuery}".
Available category slugs: ${catList}.
Available exchange types: BUY, SELL, RENT, BORROW, EXCHANGE, DONATE. (Note: when a student wants to buy a second-hand item, set exchangeType to "SELL" because sellers list items as SELL; when they ask for free resources, set "DONATE"; when they want to borrow, set "BORROW"; when they want to rent, set "RENT"; when they want to swap/exchange, set "EXCHANGE").`,
      config: {
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            query: { type: Type.STRING, description: 'Short 1-3 word item keyword, or empty string if broad.' },
            exchangeType: { type: Type.STRING, description: 'One of BUY, SELL, RENT, BORROW, EXCHANGE, DONATE, or empty string.' },
            categorySlug: { type: Type.STRING, description: 'Exact matching category slug from list, or empty string.' },
            maxPrice: { type: Type.INTEGER, description: 'Maximum price in INR, or 0 if not specified.' },
            condition: { type: Type.STRING, description: 'Condition if mentioned, else empty string.' },
            explanation: { type: Type.STRING, description: 'One short plain-English sentence describing applied filters.' },
          },
          required: ['query', 'exchangeType', 'categorySlug', 'maxPrice', 'condition', 'explanation'],
        },
      },
    })
  );

  const parsed = JSON.parse((response.text ?? '{}').trim());
  const validTypes = new Set(['BUY', 'SELL', 'RENT', 'BORROW', 'EXCHANGE', 'DONATE']);
  const validSlugs = new Set(categories.map((c) => c.slug));
  return {
    query: typeof parsed.query === 'string' ? parsed.query.trim() : '',
    exchangeType: validTypes.has(parsed.exchangeType) ? parsed.exchangeType : '',
    categorySlug: validSlugs.has(parsed.categorySlug) ? parsed.categorySlug : '',
    maxPrice: typeof parsed.maxPrice === 'number' && parsed.maxPrice > 0 ? parsed.maxPrice : null,
    condition: typeof parsed.condition === 'string' ? parsed.condition : '',
    explanation:
      typeof parsed.explanation === 'string' && parsed.explanation
        ? parsed.explanation
        : 'Applied smart campus filters.',
  };
}

export async function runStackMateChatStrict(input: {
  message: string;
  history: Array<{ role: 'user' | 'assistant'; text: string }>;
  categories: Array<{ slug: string; name: string }>;
  listings: Array<Record<string, unknown>>;
}) {
  const ai = getGeminiClient();
  if (!ai) {
    throw new GeminiServiceError('GEMINI_API_KEY is not configured on the server.', 503, 'GEMINI_KEY_MISSING');
  }

  const filters = await parseSearchStrict(input.message, input.categories);
  const lowerMsg = input.message.toLowerCase();
  const keywords = (filters.query || lowerMsg)
    .toLowerCase()
    .replace(/[₹,.?!]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length > 2);

  const matches = input.listings
    .map((item) => {
      let score = 0;
      const hay = `${item.title} ${item.description || ''} ${item.category_name || ''} ${item.branch || ''}`.toLowerCase();
      if (filters.exchangeType && item.exchange_type === filters.exchangeType) score += 5;
      if (filters.categorySlug && item.category_slug === filters.categorySlug) score += 6;
      for (const kw of keywords) {
        if (String(item.title || '').toLowerCase().includes(kw)) score += 6;
        else if (hay.includes(kw)) score += 3;
      }
      const effectivePrice =
        item.exchange_type === 'RENT' ? Number(item.rental_price || 0) : Number(item.price || 0);
      if (filters.maxPrice !== null) {
        if (effectivePrice <= filters.maxPrice) score += 4;
        else score -= 8;
      }
      return { item, score };
    })
    .filter((e) => e.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 5)
    .map((e) => e.item);

  const catalogContext = JSON.stringify(
    matches.map((m) => ({
      id: m.id,
      title: m.title,
      exchangeType: m.exchange_type,
      priceINR: m.price,
      rentalPriceINR: m.rental_price,
      rentalDuration: m.rental_duration,
      condition: m.condition,
      location: m.exchange_location,
      category: m.category_name,
    }))
  );

  const recentHistory = (input.history || [])
    .slice(-4)
    .map((h) => `${h.role === 'user' ? 'Student' : 'StackMate'}: ${h.text}`)
    .join('\n');

  const response = await withRetry(() =>
    ai.models.generateContent({
      model: GEMINI_MODEL,
      contents: `${recentHistory ? `Conversation so far:\n${recentHistory}\n\n` : ''}Student message: "${input.message}"

Actual available listings from Student Stack (STRICTLY ONLY reference items in this JSON array — NEVER invent listings, prices, or availability):
${catalogContext}`,
      config: {
        systemInstruction:
          'You are StackMate AI, the friendly campus resource assistant for Student Stack (an SDG 12 college marketplace). Give concise, practical replies (2-4 sentences). STRICT RULE: Only cite items, prices (in ₹), and locations present in the provided JSON array. If the array is empty, honestly tell the student no exact listing is currently available and suggest posting a BUY request or proposing a swap.',
      },
    })
  );

  const replyText = (response.text ?? '').trim();
  if (!replyText) {
    throw new GeminiServiceError('Gemini returned an empty reply.', 502, 'GEMINI_EMPTY');
  }

  return {
    reply: replyText,
    filters,
    listings: matches,
    usedGemini: true,
  };
}

// Legacy SQLite-backed helpers preserved for /server/routes.ts compatibility
const KEYWORD_CATEGORY_MAP: Array<{ words: string[]; slug: string }> = [
  { words: ['arduino', 'raspberry', 'esp32', 'breadboard', 'sensor', 'jumper', 'iot', 'microcontroller'], slug: 'electronics-iot' },
  { words: ['multimeter', 'oscilloscope', 'probe', 'fluke', 'instrument', 'voltmeter'], slug: 'lab-instruments' },
  { words: ['calculator', 'casio', 'fx-991', 'scientific', 'calc'], slug: 'calculators' },
  { words: ['book', 'textbook', 'notes', 'clrs', 'algorithms', 'sedra', 'circuits', 'guide'], slug: 'textbooks-notes' },
  { words: ['screwdriver', 'drafter', 'caliper', 'tool', 'stripper', 'wrench'], slug: 'engineering-tools' },
  { words: ['kit', 'project', 'robotics', 'chassis'], slug: 'project-kits' },
  { words: ['laptop', 'usb', 'adapter', 'mouse', 'keyboard', 'pencil', 'notebook', 'accessory'], slug: 'computer-accessories' },
  { words: ['goggles', 'coat', 'soldering', 'apron', 'safety', 'lab gear'], slug: 'lab-gear-apparel' },
];

export function deterministicParseSearch(naturalQuery: string): ParsedSearchFilters {
  const q = naturalQuery.toLowerCase().trim();
  let exchangeType = '';
  if (/\b(free|donate|donation|zero cost|no cost)\b/.test(q)) exchangeType = 'DONATE';
  else if (/\b(borrow|lend|loan)\b/.test(q)) exchangeType = 'BORROW';
  else if (/\b(rent|rental|hire)\b/.test(q)) exchangeType = 'RENT';
  else if (/\b(exchange|swap|trade|barter)\b/.test(q)) exchangeType = 'EXCHANGE';
  else if (/\b(buy|purchase|second[- ]?hand|used)\b/.test(q)) exchangeType = 'SELL';

  let maxPrice: number | null = null;
  const priceMatch = q.match(/(?:under|below|less than|max|budget|₹|rs\.?)\s*₹?\s*(\d{2,5})/i);
  if (priceMatch) {
    maxPrice = parseInt(priceMatch[1], 10);
  }

  let categorySlug = '';
  for (const mapping of KEYWORD_CATEGORY_MAP) {
    if (mapping.words.some((w) => q.includes(w))) {
      categorySlug = mapping.slug;
      break;
    }
  }

  let condition = '';
  if (q.includes('brand new')) condition = 'Brand New';
  else if (q.includes('like new')) condition = 'Like New';

  const stopWords = new Set([
    'i', 'need', 'want', 'to', 'a', 'an', 'the', 'for', 'my', 'show', 'me', 'find', 'looking',
    'under', 'below', 'less', 'than', 'free', 'resources', 'resource', 'equipment', 'items',
    'borrow', 'rent', 'buy', 'sell', 'donate', 'exchange', 'second', 'hand', 'second-hand',
    'weeks', 'week', 'days', 'two', 'one', 'please', 'with', 'in', 'on', 'campus', 'lab', 'rs',
  ]);
  const cleanTokens = q
    .replace(/[₹,.?!]/g, ' ')
    .split(/\s+/)
    .filter((t) => t.length > 2 && !stopWords.has(t) && !/^\d+$/.test(t));

  const searchQuery = cleanTokens.slice(0, 3).join(' ');
  const parts: string[] = [];
  if (exchangeType) parts.push(`type: ${exchangeType}`);
  if (categorySlug) parts.push(`category: ${categorySlug}`);
  if (maxPrice !== null) parts.push(`max ₹${maxPrice}`);
  if (searchQuery) parts.push(`keywords: "${searchQuery}"`);

  return {
    query: searchQuery,
    exchangeType,
    categorySlug,
    maxPrice,
    condition,
    explanation: parts.length > 0 ? `Filtered campus catalog by ${parts.join(', ')}.` : 'Showing all available campus resources.',
  };
}

export async function parseNaturalLanguageSearch(naturalQuery: string): Promise<ParsedSearchFilters> {
  const categories = db.prepare(`SELECT slug, name FROM categories`).all() as Array<{ slug: string; name: string }>;
  try {
    return await parseSearchStrict(naturalQuery, categories);
  } catch {
    return deterministicParseSearch(naturalQuery);
  }
}

export async function runStackMateChat(
  message: string,
  history: Array<{ role: 'user' | 'assistant'; text: string }>
) {
  const categories = db.prepare(`SELECT slug, name FROM categories`).all() as Array<{ slug: string; name: string }>;
  const listings = db.prepare(`
    SELECT l.id, l.title, l.description, l.exchange_type, l.price, l.rental_price,
           l.rental_duration, l.condition, l.exchange_location, l.branch,
           c.name as category_name, c.slug as category_slug,
           (SELECT url FROM listing_images li WHERE li.listing_id = l.id ORDER BY li.sort_order ASC LIMIT 1) as image_url
    FROM listings l
    JOIN categories c ON c.id = l.category_id
    WHERE l.availability_status = 'AVAILABLE'
  `).all() as Array<Record<string, unknown>>;

  return runStackMateChatStrict({ message, history, categories, listings });
}

export async function generateListingDescription(input: {
  title: string;
  category: string;
  condition: string;
  exchangeType: string;
  features?: string;
  branch?: string;
  semester?: string;
}): Promise<{ description: string; usedGemini: boolean }> {
  return generateListingDescriptionStrict(input);
}
