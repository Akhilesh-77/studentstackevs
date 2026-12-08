import { GoogleGenAI, Type } from '@google/genai';
import { db } from './db.ts';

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

export interface ParsedSearchFilters {
  query: string;
  exchangeType: string;
  categorySlug: string;
  maxPrice: number | null;
  condition: string;
  explanation: string;
}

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

  // Extract meaningful search terms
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
  const fallback = deterministicParseSearch(naturalQuery);
  const ai = getGeminiClient();
  if (!ai) return fallback;

  try {
    const categories = db.prepare(`SELECT slug, name FROM categories`).all() as Array<{ slug: string; name: string }>;
    const catList = categories.map((c) => `${c.slug} (${c.name})`).join(', ');

    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: `Convert this student marketplace search into structured filters: "${naturalQuery}".
Available category slugs: ${catList}.
Available exchange types: BUY, SELL, RENT, BORROW, EXCHANGE, DONATE. (Note: when a student wants to buy a second-hand item, set exchangeType to "SELL" because sellers list items as SELL; when they ask for free resources, set "DONATE"; when they want to borrow, set "BORROW"; when they want to rent, set "RENT").`,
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
    });

    const parsed = JSON.parse((response.text ?? '{}').trim());
    const validTypes = new Set(['BUY', 'SELL', 'RENT', 'BORROW', 'EXCHANGE', 'DONATE']);
    const validSlugs = new Set(categories.map((c) => c.slug));
    return {
      query: typeof parsed.query === 'string' ? parsed.query.trim() : fallback.query,
      exchangeType: validTypes.has(parsed.exchangeType) ? parsed.exchangeType : fallback.exchangeType,
      categorySlug: validSlugs.has(parsed.categorySlug) ? parsed.categorySlug : fallback.categorySlug,
      maxPrice: typeof parsed.maxPrice === 'number' && parsed.maxPrice > 0 ? parsed.maxPrice : fallback.maxPrice,
      condition: typeof parsed.condition === 'string' ? parsed.condition : '',
      explanation: typeof parsed.explanation === 'string' && parsed.explanation ? parsed.explanation : fallback.explanation,
    };
  } catch (err) {
    console.error('Gemini parseNaturalLanguageSearch fallback triggered:', err);
    return fallback;
  }
}

export function findMatchingListingsForAssistant(filters: ParsedSearchFilters, rawMessage: string) {
  const baseQuery = `
    SELECT l.id, l.title, l.description, l.exchange_type, l.price, l.rental_price,
           l.rental_duration, l.condition, l.availability_status, l.exchange_location,
           l.branch, l.semester, c.name as category_name, c.slug as category_slug,
           p.full_name as owner_name,
           (SELECT url FROM listing_images li WHERE li.listing_id = l.id ORDER BY li.sort_order ASC LIMIT 1) as image_url
    FROM listings l
    JOIN categories c ON c.id = l.category_id
    JOIN profiles p ON p.id = l.owner_id
    WHERE l.availability_status = 'AVAILABLE'
  `;

  const allAvailable = db.prepare(baseQuery + ` ORDER BY l.created_at DESC`).all() as Array<Record<string, unknown>>;
  const lowerMsg = rawMessage.toLowerCase();
  const keywords = (filters.query || lowerMsg)
    .toLowerCase()
    .replace(/[₹,.?!]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length > 2);

  const scored = allAvailable
    .map((item) => {
      let score = 0;
      const hay = `${item.title} ${item.description} ${item.category_name} ${item.branch || ''}`.toLowerCase();

      if (filters.exchangeType && item.exchange_type === filters.exchangeType) score += 5;
      if (filters.categorySlug && item.category_slug === filters.categorySlug) score += 6;

      for (const kw of keywords) {
        if (String(item.title).toLowerCase().includes(kw)) score += 6;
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
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 5)
    .map((entry) => entry.item);

  return scored;
}

export async function runStackMateChat(
  message: string,
  history: Array<{ role: 'user' | 'assistant'; text: string }>
) {
  const filters = await parseNaturalLanguageSearch(message);
  const matches = findMatchingListingsForAssistant(filters, message);

  // Build grounded deterministic reply
  const buildFallbackReply = () => {
    if (matches.length === 0) {
      return `I checked all currently available listings on Student Stack and couldn't find an exact match for "${message}". You can browse all campus categories in Explore or post a "BUY" request listing so seniors with spare gear can reach out to you!`;
    }
    const summaryLines = matches.slice(0, 3).map((m) => {
      const priceLabel =
        m.exchange_type === 'SELL' || m.exchange_type === 'BUY'
          ? `₹${m.price}`
          : m.exchange_type === 'RENT'
          ? `₹${m.rental_price} ${m.rental_duration || ''}`.trim()
          : m.exchange_type === 'DONATE'
          ? 'Free Donation'
          : m.exchange_type === 'BORROW'
          ? `Free Borrow (${m.rental_duration || 'flexible'})`
          : 'Swap / Exchange';
      return `• ${m.title} — ${priceLabel} (${m.condition}, ${m.exchange_location})`;
    });
    return `I found ${matches.length} live campus listing${matches.length > 1 ? 's' : ''} matching your request:\n${summaryLines.join('\n')}\nTap any card below to inspect details or send a request directly!`;
  };

  const ai = getGeminiClient();
  if (!ai) {
    return {
      reply: buildFallbackReply(),
      filters,
      listings: matches,
      usedGemini: false,
    };
  }

  try {
    const catalogContext =
      matches.length > 0
        ? JSON.stringify(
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
          )
        : '[]';

    const recentHistory = history
      .slice(-4)
      .map((h) => `${h.role === 'user' ? 'Student' : 'StackMate'}: ${h.text}`)
      .join('\n');

    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: `${recentHistory ? `Conversation so far:\n${recentHistory}\n\n` : ''}Student message: "${message}"

Actual available listings from Student Stack database (STRICTLY ONLY reference items in this JSON array — NEVER invent listings, prices, availability, or environmental numbers):
${catalogContext}`,
      config: {
        systemInstruction:
          'You are StackMate AI, the friendly, energetic campus resource assistant for Student Stack (an SDG 12 college marketplace). Give concise, practical replies (2-4 sentences). STRICT RULE: Only cite items, prices (in ₹), and locations present in the provided JSON array. If the array is empty, honestly tell the student no exact listing is currently available and suggest posting a BUY request or widening filters.',
      },
    });

    const replyText = response.text?.trim() || buildFallbackReply();
    return {
      reply: replyText,
      filters,
      listings: matches,
      usedGemini: true,
    };
  } catch (err) {
    console.error('Gemini runStackMateChat fallback triggered:', err);
    return {
      reply: buildFallbackReply(),
      filters,
      listings: matches,
      usedGemini: false,
    };
  }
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
  const { title, category, condition, exchangeType, features, branch, semester } = input;
  const fallbackDesc = `${title} available for ${exchangeType.toLowerCase()} in ${condition.toLowerCase()} condition under ${category || 'Campus Resources'}.${
    features ? ` Key highlights: ${features.trim()}.` : ''
  }${branch ? ` Especially helpful for ${branch}${semester ? ` (Semester ${semester})` : ''} students.` : ''} Ready for quick campus handover so useful academic gear keeps circulating instead of going to waste.`;

  const ai = getGeminiClient();
  if (!ai) {
    return { description: fallbackDesc, usedGemini: false };
  }

  try {
    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: `Write a clear, student-friendly, honest 3-sentence campus marketplace listing description (no markdown headings, no invented specs):
Item title: ${title}
Category: ${category}
Condition: ${condition}
Exchange type: ${exchangeType}
Branch / Semester: ${branch || 'Any'} ${semester ? `Sem ${semester}` : ''}
Included features / notes: ${features || 'Standard working unit'}`,
      config: {
        systemInstruction:
          'You help college students write crisp, trustworthy listing descriptions for Student Stack. Keep it natural, practical, 50-85 words, plain text only, never invent specs or prices not given.',
      },
    });
    const text = response.text?.trim();
    return { description: text || fallbackDesc, usedGemini: Boolean(text) };
  } catch (err) {
    console.error('Gemini generateListingDescription fallback triggered:', err);
    return { description: fallbackDesc, usedGemini: false };
  }
}
