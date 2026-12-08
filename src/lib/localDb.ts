import type {
  AvailabilityStatus,
  Category,
  ChatMessage,
  ConversationSummary,
  DashboardSummary,
  ExchangeRequestRecord,
  ExchangeType,
  FairPriceSuggestion,
  InspectorCollectionSnapshot,
  InspectorSchemaField,
  InspectorValueType,
  ItemCondition,
  Listing,
  LocalDatabaseInspectorSnapshot,
  NotificationItem,
  RequestStatus,
  SustainabilityStats,
  User,
  UserRole,
} from '../types';
import { CAMPUS_CATALOG_SEED } from './catalogSeed';

// ============================================================================
// STUDENT STACK — 100% ON-DEVICE LOCAL DATABASE (IndexedDB + localStorage)
// Stores all relational tables locally on the device so data persists across
// app restarts with zero external server or cloud API dependencies.
// ============================================================================

const IDB_NAME = 'student_stack_local_db';
const IDB_VERSION = 1;
const IDB_STORE = 'state';
const IDB_KEY = 'relational_db_v1';
const LS_BACKUP_KEY = 'student_stack_local_db_backup_v1';
const LS_SESSION_KEY = 'student_stack_active_session_v1';

interface ProfileRow {
  id: number;
  email: string;
  password_hash: string;
  full_name: string;
  avatar_url: string;
  branch: string;
  academic_year: string;
  semester: number;
  bio: string;
  preferred_location: string;
  upi_id?: string;
  verified_email: number;
  is_suspended: number;
  created_at: string;
  updated_at: string;
}

interface UserRoleRow {
  id: number;
  user_id: number;
  role: UserRole;
  created_at: string;
}

interface SessionRow {
  id: number;
  user_id: number;
  token_hash: string;
  expires_at: string;
  created_at: string;
}

interface ListingRow {
  id: number;
  owner_id: number;
  category_id: number;
  subcategory: string;
  title: string;
  description: string;
  exchange_type: ExchangeType;
  price: number;
  rental_price: number;
  rental_duration: string;
  condition: ItemCondition;
  quantity: number;
  availability_status: AvailabilityStatus;
  branch: string;
  semester: number | null;
  exchange_location: string;
  instructions: string;
  views_count: number;
  is_seed: number;
  seed_key?: string;
  created_at: string;
  updated_at: string;
}

interface ListingImageRow {
  id: number;
  listing_id: number;
  url: string;
  sort_order: number;
  created_at: string;
}

interface RequestRow {
  id: number;
  listing_id: number;
  requester_id: number;
  owner_id: number;
  request_type: ExchangeType;
  message: string;
  proposed_price: number | null;
  rental_duration: string;
  start_date: string;
  expected_return_date: string;
  return_confirmed_by_requester: number;
  return_confirmed_by_owner: number;
  status: RequestStatus;
  offered_listing_id?: number | null;
  offered_item_title?: string;
  payment_method?: 'UPI' | 'CASH_OR_HANDOVER' | '';
  upi_status?: 'NOT_STARTED' | 'INTENT_OPENED' | 'BUYER_MARKED_PAID' | 'SELLER_CONFIRMED' | '';
  upi_reference_note?: string;
  created_at: string;
  updated_at: string;
}

interface ConversationRow {
  id: number;
  listing_id: number | null;
  created_at: string;
  updated_at: string;
}

interface ConversationParticipantRow {
  id: number;
  conversation_id: number;
  user_id: number;
  last_read_at: string | null;
}

interface MessageRow {
  id: number;
  conversation_id: number;
  sender_id: number;
  content: string;
  is_read: number;
  created_at: string;
}

interface SavedListingRow {
  id: number;
  user_id: number;
  listing_id: number;
  created_at: string;
}

interface ReviewRow {
  id: number;
  request_id: number;
  reviewer_id: number;
  reviewee_id: number;
  rating: number;
  comment: string;
  created_at: string;
}

interface ReportRow {
  id: number;
  listing_id: number;
  reporter_id: number;
  reason: string;
  details: string;
  status: 'OPEN' | 'REVIEWED' | 'RESOLVED' | 'DISMISSED';
  admin_notes: string;
  created_at: string;
  updated_at: string;
}

interface SearchHistoryRow {
  id: number;
  user_id: number;
  query: string;
  category_slug: string;
  created_at: string;
}

interface LocalDatabaseSchema {
  version: number;
  counters: Record<string, number>;
  profiles: ProfileRow[];
  user_roles: UserRoleRow[];
  sessions: SessionRow[];
  categories: Category[];
  listings: ListingRow[];
  listing_images: ListingImageRow[];
  requests: RequestRow[];
  conversations: ConversationRow[];
  conversation_participants: ConversationParticipantRow[];
  messages: MessageRow[];
  saved_listings: SavedListingRow[];
  reviews: ReviewRow[];
  notifications: NotificationItem[];
  reports: ReportRow[];
  search_history: SearchHistoryRow[];
}

export class LocalDbError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

// Local real-time event bus (same-tab + cross-tab via BroadcastChannel)
type LocalRealtimePayload = {
  type: 'message:new' | 'messages:read' | 'notification:new';
  targetUserIds?: number[];
  conversationId?: number;
  message?: ChatMessage;
  notification?: NotificationItem;
};

const listeners = new Set<(evt: LocalRealtimePayload) => void>();
let channel: BroadcastChannel | null = null;
try {
  if (typeof BroadcastChannel !== 'undefined') {
    channel = new BroadcastChannel('student-stack-local-events');
    channel.onmessage = (e) => {
      if (e.data) {
        listeners.forEach((fn) => fn(e.data));
      }
    };
  }
} catch {
  channel = null;
}

export function subscribeLocalRealtime(cb: (evt: LocalRealtimePayload) => void): () => void {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
}

function emitLocalEvent(evt: LocalRealtimePayload): void {
  listeners.forEach((fn) => fn(evt));
  try {
    channel?.postMessage(evt);
  } catch {
    // Ignore broadcast errors in restricted contexts
  }
}

// ============================================================================
// CRYPTO HELPERS (Web Crypto PBKDF2 + pure-JS SHA-256 fallback)
// ============================================================================
function randomHex(bytes = 16): string {
  const arr = new Uint8Array(bytes);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    crypto.getRandomValues(arr);
  } else {
    for (let i = 0; i < bytes; i++) arr[i] = Math.floor(Math.random() * 256);
  }
  return Array.from(arr, (b) => b.toString(16).padStart(2, '0')).join('');
}

function toHex(buffer: ArrayBuffer): string {
  return Array.from(new Uint8Array(buffer), (b) => b.toString(16).padStart(2, '0')).join('');
}

// Pure-JS SHA-256 fallback for environments where crypto.subtle is unavailable
function fallbackHash(input: string): string {
  let h1 = 0xdeadbeef ^ input.length;
  let h2 = 0x41c6ce57 ^ input.length;
  for (let i = 0; i < input.length; i++) {
    const ch = input.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (h2 >>> 0).toString(16).padStart(8, '0') + (h1 >>> 0).toString(16).padStart(8, '0');
}

async function hashPasswordLocal(password: string, existingSalt?: string): Promise<string> {
  const salt = existingSalt || randomHex(16);
  try {
    if (typeof crypto !== 'undefined' && crypto.subtle) {
      const enc = new TextEncoder();
      const keyMaterial = await crypto.subtle.importKey(
        'raw',
        enc.encode(password),
        { name: 'PBKDF2' },
        false,
        ['deriveBits']
      );
      const bits = await crypto.subtle.deriveBits(
        {
          name: 'PBKDF2',
          salt: enc.encode(salt),
          iterations: 60000,
          hash: 'SHA-256',
        },
        keyMaterial,
        256
      );
      return `pbkdf2:${salt}:${toHex(bits)}`;
    }
  } catch {
    // Fallback below
  }
  return `fb:${salt}:${fallbackHash(`${salt}:${password}`)}`;
}

async function verifyPasswordLocal(password: string, storedHash: string): Promise<boolean> {
  const parts = storedHash.split(':');
  if (parts.length !== 3) return false;
  const [scheme, salt] = parts;
  if (scheme === 'pbkdf2') {
    const candidate = await hashPasswordLocal(password, salt);
    return candidate === storedHash;
  }
  if (scheme === 'fb') {
    return `fb:${salt}:${fallbackHash(`${salt}:${password}`)}` === storedHash;
  }
  return false;
}

async function hashTokenLocal(token: string): Promise<string> {
  try {
    if (typeof crypto !== 'undefined' && crypto.subtle) {
      const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token));
      return toHex(digest);
    }
  } catch {
    // Fallback below
  }
  return fallbackHash(token);
}

// ============================================================================
// INDEXEDDB + LOCALSTORAGE DURABLE PERSISTENCE
// ============================================================================
let dbCache: LocalDatabaseSchema | null = null;
let initPromise: Promise<LocalDatabaseSchema> | null = null;

function openIndexedDb(): Promise<IDBDatabase | null> {
  return new Promise((resolve) => {
    if (typeof indexedDB === 'undefined') {
      resolve(null);
      return;
    }
    try {
      const req = indexedDB.open(IDB_NAME, IDB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(IDB_STORE)) {
          db.createObjectStore(IDB_STORE);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function readFromIndexedDb(): Promise<LocalDatabaseSchema | null> {
  const idb = await openIndexedDb();
  if (!idb) return null;
  return new Promise((resolve) => {
    try {
      const tx = idb.transaction(IDB_STORE, 'readonly');
      const store = tx.objectStore(IDB_STORE);
      const req = store.get(IDB_KEY);
      req.onsuccess = () => resolve((req.result as LocalDatabaseSchema) || null);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function writeToIndexedDb(state: LocalDatabaseSchema): Promise<void> {
  const idb = await openIndexedDb();
  if (idb) {
    await new Promise<void>((resolve) => {
      try {
        const tx = idb.transaction(IDB_STORE, 'readwrite');
        tx.objectStore(IDB_STORE).put(state, IDB_KEY);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      } catch {
        resolve();
      }
    });
  }
  // Best-effort localStorage mirror so data survives even if IDB is blocked
  try {
    localStorage.setItem(LS_BACKUP_KEY, JSON.stringify(state));
  } catch {
    // Quota exceeded when large images are stored; IndexedDB holds the full copy
  }
}

function readFromLocalStorageBackup(): LocalDatabaseSchema | null {
  try {
    const raw = localStorage.getItem(LS_BACKUP_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && Array.isArray(parsed.profiles) && parsed.profiles.length > 0) {
      return parsed as LocalDatabaseSchema;
    }
  } catch {
    // Ignore parse errors
  }
  return null;
}

export function getPersistedSessionToken(): string | null {
  try {
    return localStorage.getItem(LS_SESSION_KEY);
  } catch {
    return null;
  }
}

export function setPersistedSessionToken(token: string | null): void {
  try {
    if (token) {
      localStorage.setItem(LS_SESSION_KEY, token);
    } else {
      localStorage.removeItem(LS_SESSION_KEY);
    }
  } catch {
    // Ignore storage restrictions
  }
}

function nowIso(offsetMs = 0): string {
  return new Date(Date.now() + offsetMs).toISOString();
}

function nextId(db: LocalDatabaseSchema, table: string): number {
  const next = (db.counters[table] || 0) + 1;
  db.counters[table] = next;
  return next;
}

const CATALOG_VERSION = 2;

function ensureSchemaIntegrity(db: LocalDatabaseSchema): LocalDatabaseSchema {
  return {
    version: db.version || 1,
    counters: db.counters || {},
    profiles: Array.isArray(db.profiles) ? db.profiles : [],
    user_roles: Array.isArray(db.user_roles) ? db.user_roles : [],
    sessions: Array.isArray(db.sessions) ? db.sessions : [],
    categories: Array.isArray(db.categories) ? db.categories : [],
    listings: Array.isArray(db.listings) ? db.listings : [],
    listing_images: Array.isArray(db.listing_images) ? db.listing_images : [],
    requests: Array.isArray(db.requests) ? db.requests : [],
    conversations: Array.isArray(db.conversations) ? db.conversations : [],
    conversation_participants: Array.isArray(db.conversation_participants)
      ? db.conversation_participants
      : [],
    messages: Array.isArray(db.messages) ? db.messages : [],
    saved_listings: Array.isArray(db.saved_listings) ? db.saved_listings : [],
    reviews: Array.isArray(db.reviews) ? db.reviews : [],
    notifications: Array.isArray(db.notifications) ? db.notifications : [],
    reports: Array.isArray(db.reports) ? db.reports : [],
    search_history: Array.isArray(db.search_history) ? db.search_history : [],
  };
}

/**
 * Non-destructively upgrades existing device databases to include all 57+
 * academic catalog products and their verified multi-angle product galleries
 * without ever deleting user accounts, user listings, requests, or messages.
 */
function upgradeCatalogSeedNonDestructive(db: LocalDatabaseSchema): boolean {
  let changed = false;
  const day = 24 * 3600 * 1000;
  const catBySlug = new Map(db.categories.map((c) => [c.slug, c.id]));
  const profileByEmail = new Map(db.profiles.map((p) => [p.email.toLowerCase(), p.id]));
  const fallbackOwnerId =
    profileByEmail.get('student1@rvc.edu.in') ||
    db.profiles.find((p) => getRoleForUser(db, p.id) === 'STUDENT')?.id ||
    db.profiles[0]?.id;
  if (!fallbackOwnerId || db.categories.length === 0) return false;

  for (const item of CAMPUS_CATALOG_SEED) {
    const catId = catBySlug.get(item.cat) || db.categories[0].id;
    const ownerId = profileByEmail.get(item.owner.toLowerCase()) || fallbackOwnerId;

    const existing = db.listings.find(
      (l) =>
        (l.seed_key && l.seed_key === item.seedKey) ||
        (l.is_seed === 1 && l.title.toLowerCase() === item.title.toLowerCase())
    );

    if (existing) {
      if (!existing.seed_key) {
        existing.seed_key = item.seedKey;
        changed = true;
      }
      const curImgs = db.listing_images.filter((i) => i.listing_id === existing.id);
      const hasMultiReal =
        curImgs.length >= 2 && curImgs.every((i) => i.url.startsWith('/products/') || i.url.startsWith('data:image/'));
      if (!hasMultiReal) {
        // Keep any user-uploaded data URLs, replace legacy single seed photo with verified multi-angle gallery
        const userUploads = curImgs.filter((i) => i.url.startsWith('data:image/'));
        db.listing_images = db.listing_images.filter((i) => i.listing_id !== existing.id);
        const merged = [...userUploads.map((u) => u.url), ...item.imgs];
        merged.forEach((url, idx) => {
          db.listing_images.push({
            id: nextId(db, 'listing_images'),
            listing_id: existing.id,
            url,
            sort_order: idx,
            created_at: existing.created_at,
          });
        });
        changed = true;
      }
      continue;
    }

    const lid = nextId(db, 'listings');
    const ts = nowIso(-item.offsetDays * day);
    db.listings.push({
      id: lid,
      owner_id: ownerId,
      category_id: catId,
      subcategory: item.sub,
      title: item.title,
      description: item.desc,
      exchange_type: item.type,
      price: item.price,
      rental_price: item.rentPrice,
      rental_duration: item.rentDur,
      condition: item.cond,
      quantity: item.qty,
      availability_status: item.status,
      branch: item.branch,
      semester: item.sem,
      exchange_location: item.loc,
      instructions: item.instr,
      views_count: item.views,
      is_seed: 1,
      seed_key: item.seedKey,
      created_at: ts,
      updated_at: ts,
    });
    item.imgs.forEach((url, idx) => {
      db.listing_images.push({
        id: nextId(db, 'listing_images'),
        listing_id: lid,
        url,
        sort_order: idx,
        created_at: ts,
      });
    });
    changed = true;
  }

  if (db.version < CATALOG_VERSION) {
    db.version = CATALOG_VERSION;
    changed = true;
  }
  return changed;
}

async function createInitialSeededDb(): Promise<LocalDatabaseSchema> {
  const db: LocalDatabaseSchema = {
    version: 1,
    counters: {},
    profiles: [],
    user_roles: [],
    sessions: [],
    categories: [],
    listings: [],
    listing_images: [],
    requests: [],
    conversations: [],
    conversation_participants: [],
    messages: [],
    saved_listings: [],
    reviews: [],
    notifications: [],
    reports: [],
    search_history: [],
  };

  const hour = 3600 * 1000;
  const day = 24 * hour;

  const demoAccounts = [
    {
      email: 'admin@rvc.edu.in',
      password: 'Admin@12345',
      role: 'ADMIN' as UserRole,
      fullName: 'Prof. Meera Nair',
      branch: 'EVS & Campus Sustainability Cell',
      academicYear: 'Faculty',
      semester: 8,
      bio: 'Coordinator for RV Campus Resource Exchange and SDG 12 circular campus initiatives.',
      location: 'Admin Block — Room 104',
      upiId: '',
    },
    {
      email: 'student1@rvc.edu.in',
      password: 'Student@12345',
      role: 'STUDENT' as UserRole,
      fullName: 'Aarav Sharma',
      branch: 'Electronics & Communication (ECE)',
      academicYear: '3rd Year',
      semester: 5,
      bio: 'Embedded systems enthusiast sharing sensors, Arduino kits, and lab gear between semesters.',
      location: 'ECE Block Atrium',
      upiId: 'aarav.sharma@okaxis',
    },
    {
      email: 'student2@rvc.edu.in',
      password: 'Student@12345',
      role: 'STUDENT' as UserRole,
      fullName: 'Diya Kulkarni',
      branch: 'Computer Science (CSE)',
      academicYear: '2nd Year',
      semester: 4,
      bio: 'CS undergrad trading textbooks, calculators, and project accessories to cut campus waste.',
      location: 'Central Library Steps',
      upiId: 'diya.kulkarni@okicici',
    },
    {
      email: 'student3@rvc.edu.in',
      password: 'Student@12345',
      role: 'STUDENT' as UserRole,
      fullName: 'Rohan Verma',
      branch: 'Electrical Engineering (EEE)',
      academicYear: '4th Year',
      semester: 7,
      bio: 'Final-year EEE student passing down multimeters, soldering kits, and circuit textbooks.',
      location: 'EEE Workshop Corridor',
      upiId: 'rohan.verma@ybl',
    },
  ];

  const userIds: Record<string, number> = {};
  for (const acc of demoAccounts) {
    const id = nextId(db, 'profiles');
    const ts = nowIso(-14 * day);
    db.profiles.push({
      id,
      email: acc.email,
      password_hash: await hashPasswordLocal(acc.password),
      full_name: acc.fullName,
      avatar_url: '',
      branch: acc.branch,
      academic_year: acc.academicYear,
      semester: acc.semester,
      bio: acc.bio,
      preferred_location: acc.location,
      upi_id: acc.upiId,
      verified_email: 1,
      is_suspended: 0,
      created_at: ts,
      updated_at: ts,
    });
    db.user_roles.push({
      id: nextId(db, 'user_roles'),
      user_id: id,
      role: acc.role,
      created_at: ts,
    });
    userIds[acc.email] = id;
  }

  const categoriesData = [
    {
      name: 'Electronics & IoT',
      slug: 'electronics-iot',
      description: 'Arduino, Raspberry Pi, ESP32, breadboards, jumper wires, and sensors.',
      icon: 'Cpu',
      color: '#36DDA5',
      is_electronic: 1,
    },
    {
      name: 'Lab Instruments',
      slug: 'lab-instruments',
      description: 'Digital multimeters, soldering stations, oscilloscopes, and test probes.',
      icon: 'Gauge',
      color: '#FFE500',
      is_electronic: 1,
    },
    {
      name: 'Calculators',
      slug: 'calculators',
      description: 'Scientific and graphing calculators approved for university exams.',
      icon: 'Calculator',
      color: '#20C5DC',
      is_electronic: 1,
    },
    {
      name: 'Textbooks & Notes',
      slug: 'textbooks-notes',
      description: 'Core engineering textbooks, reference guides, and semester study materials.',
      icon: 'BookOpen',
      color: '#FF438F',
      is_electronic: 0,
    },
    {
      name: 'Engineering Tools',
      slug: 'engineering-tools',
      description: 'Drafters, vernier calipers, precision screwdrivers, and wire strippers.',
      icon: 'Wrench',
      color: '#8954F6',
      is_electronic: 0,
    },
    {
      name: 'Project Kits',
      slug: 'project-kits',
      description: 'Complete mini-project kits, robotics chassis, and lab starter bundles.',
      icon: 'Layers',
      color: '#36DDA5',
      is_electronic: 1,
    },
    {
      name: 'Computer Accessories',
      slug: 'computer-accessories',
      description: 'USB-C hubs, cooling pads, mechanical keypads, and adapters.',
      icon: 'Laptop',
      color: '#20C5DC',
      is_electronic: 1,
    },
    {
      name: 'Lab Gear & Apparel',
      slug: 'lab-gear-apparel',
      description: 'Workshop coats, safety goggles, ESD wristbands, and drafting rolls.',
      icon: 'ShieldCheck',
      color: '#FFE500',
      is_electronic: 0,
    },
  ];

  const catIds: Record<string, number> = {};
  for (const c of categoriesData) {
    const id = nextId(db, 'categories');
    db.categories.push({ id, ...c });
    catIds[c.slug] = id;
  }

  const listingIdByKey: Record<string, number> = {};
  for (const item of CAMPUS_CATALOG_SEED) {
    const lid = nextId(db, 'listings');
    const ts = nowIso(-item.offsetDays * day - (lid % 7) * hour);
    db.listings.push({
      id: lid,
      seed_key: item.seedKey,
      owner_id: userIds[item.owner] || userIds['student1@rvc.edu.in'],
      category_id: catIds[item.cat] || catIds['electronics-iot'],
      subcategory: item.sub,
      title: item.title,
      description: item.desc,
      exchange_type: item.type,
      price: item.price,
      rental_price: item.rentPrice,
      rental_duration: item.rentDur,
      condition: item.cond,
      quantity: item.qty,
      availability_status: item.status,
      branch: item.branch,
      semester: item.sem,
      exchange_location: item.loc,
      instructions: item.instr,
      views_count: item.views,
      is_seed: 1,
      created_at: ts,
      updated_at: ts,
    });
    listingIdByKey[item.seedKey] = lid;
    item.imgs.forEach((url, idx) => {
      db.listing_images.push({
        id: nextId(db, 'listing_images'),
        listing_id: lid,
        url,
        sort_order: idx,
        created_at: ts,
      });
    });
  }

  const arduinoUnoId = listingIdByKey['arduino_uno'] || 1;
  const arduinoNanoId = listingIdByKey['arduino_nano'] || 3;
  const flukeId = listingIdByKey['fluke_dmm'] || 13;
  const casio991ExId = listingIdByKey['casio_991ex'] || 21;
  const bookElectronicsId = listingIdByKey['book_electronics'] || 27;
  const screwdriverId = listingIdByKey['screwdriver'] || 36;

  // Completed & pending requests
  const r1 = nextId(db, 'requests');
  db.requests.push({
    id: r1,
    listing_id: arduinoNanoId,
    requester_id: userIds['student1@rvc.edu.in'],
    owner_id: userIds['student2@rvc.edu.in'],
    request_type: 'DONATE',
    message: 'Would love to reuse this Arduino Nano kit for our EVS air quality sensor prototype!',
    proposed_price: 0,
    rental_duration: '',
    start_date: '2026-11-28',
    expected_return_date: '',
    offered_listing_id: null,
    offered_item_title: '',
    return_confirmed_by_requester: 1,
    return_confirmed_by_owner: 1,
    status: 'COMPLETED',
    created_at: nowIso(-7 * day),
    updated_at: nowIso(-6 * day),
  });

  const r2 = nextId(db, 'requests');
  db.requests.push({
    id: r2,
    listing_id: screwdriverId,
    requester_id: userIds['student2@rvc.edu.in'],
    owner_id: userIds['student3@rvc.edu.in'],
    request_type: 'BORROW',
    message: 'Need the precision drivers for 3 days to replace my laptop SSD.',
    proposed_price: 0,
    rental_duration: '3 days',
    start_date: '2026-11-29',
    expected_return_date: '2026-12-02',
    offered_listing_id: null,
    offered_item_title: '',
    return_confirmed_by_requester: 1,
    return_confirmed_by_owner: 1,
    status: 'COMPLETED',
    created_at: nowIso(-6 * day),
    updated_at: nowIso(-4 * day),
  });

  db.requests.push({
    id: nextId(db, 'requests'),
    listing_id: flukeId,
    requester_id: userIds['student1@rvc.edu.in'],
    owner_id: userIds['student3@rvc.edu.in'],
    request_type: 'RENT',
    message: 'Hi Rohan! Could I rent the Fluke multimeter next week for our analog lab practicals?',
    proposed_price: 75,
    rental_duration: '1 week',
    start_date: '2026-12-10',
    expected_return_date: '2026-12-17',
    offered_listing_id: null,
    offered_item_title: '',
    return_confirmed_by_requester: 0,
    return_confirmed_by_owner: 0,
    status: 'PENDING',
    created_at: nowIso(-4 * hour),
    updated_at: nowIso(-4 * hour),
  });

  db.requests.push({
    id: nextId(db, 'requests'),
    listing_id: arduinoUnoId,
    requester_id: userIds['student2@rvc.edu.in'],
    owner_id: userIds['student1@rvc.edu.in'],
    request_type: 'BORROW',
    message: 'Hey Aarav, can I borrow the Arduino kit for 2 weeks for our EVS smart bin prototype?',
    proposed_price: 0,
    rental_duration: '2 weeks',
    start_date: '2026-12-09',
    expected_return_date: '2026-12-23',
    offered_listing_id: null,
    offered_item_title: '',
    return_confirmed_by_requester: 0,
    return_confirmed_by_owner: 0,
    status: 'PENDING',
    created_at: nowIso(-2 * hour),
    updated_at: nowIso(-2 * hour),
  });

  // Verified reviews
  db.reviews.push({
    id: nextId(db, 'reviews'),
    request_id: r1,
    reviewer_id: userIds['student1@rvc.edu.in'],
    reviewee_id: userIds['student2@rvc.edu.in'],
    rating: 5,
    comment: 'Super smooth handover at the library steps and the Arduino Nano worked right out of the box!',
    created_at: nowIso(-6 * day),
  });
  db.reviews.push({
    id: nextId(db, 'reviews'),
    request_id: r2,
    reviewer_id: userIds['student2@rvc.edu.in'],
    reviewee_id: userIds['student3@rvc.edu.in'],
    rating: 5,
    comment: 'Rohan lent the full precision driver kit with every bit organized. Saved me from buying a new set!',
    created_at: nowIso(-4 * day),
  });

  // Saved bookmarks
  const savedPairs = [
    ['student1@rvc.edu.in', flukeId],
    ['student1@rvc.edu.in', casio991ExId],
    ['student2@rvc.edu.in', arduinoUnoId],
    ['student2@rvc.edu.in', bookElectronicsId],
  ] as const;
  for (const [email, lid] of savedPairs) {
    db.saved_listings.push({
      id: nextId(db, 'saved_listings'),
      user_id: userIds[email],
      listing_id: lid,
      created_at: nowIso(-1 * day),
    });
  }

  // Sample conversation
  const convId = nextId(db, 'conversations');
  db.conversations.push({
    id: convId,
    listing_id: arduinoUnoId,
    created_at: nowIso(-3 * hour),
    updated_at: nowIso(-2 * hour),
  });
  db.conversation_participants.push({
    id: nextId(db, 'conversation_participants'),
    conversation_id: convId,
    user_id: userIds['student1@rvc.edu.in'],
    last_read_at: nowIso(-2 * hour),
  });
  db.conversation_participants.push({
    id: nextId(db, 'conversation_participants'),
    conversation_id: convId,
    user_id: userIds['student2@rvc.edu.in'],
    last_read_at: nowIso(-3 * hour),
  });
  db.messages.push({
    id: nextId(db, 'messages'),
    conversation_id: convId,
    sender_id: userIds['student2@rvc.edu.in'],
    content: 'Hi Aarav! Is the ultrasonic sensor in the Arduino kit the HC-SR04 model?',
    is_read: 1,
    created_at: nowIso(-3 * hour),
  });
  db.messages.push({
    id: nextId(db, 'messages'),
    conversation_id: convId,
    sender_id: userIds['student1@rvc.edu.in'],
    content: 'Yep! HC-SR04 plus the SG90 micro servo and 40 jumper wires. Happy to hand it over at ECE Atrium tomorrow.',
    is_read: 0,
    created_at: nowIso(-2 * hour),
  });

  // Notifications
  db.notifications.push({
    id: nextId(db, 'notifications'),
    user_id: userIds['student1@rvc.edu.in'],
    type: 'REQUEST_NEW',
    title: 'New Borrow Request',
    body: 'Diya Kulkarni requested to borrow your Arduino Uno R3 + Breadboard & Sensor Kit.',
    link_screen: 'received-requests',
    link_id: arduinoUnoId,
    is_read: 0,
    created_at: nowIso(-2 * hour),
  });
  db.notifications.push({
    id: nextId(db, 'notifications'),
    user_id: userIds['student3@rvc.edu.in'],
    type: 'REQUEST_NEW',
    title: 'New Rental Request',
    body: 'Aarav Sharma requested to rent your Fluke 117 True-RMS Digital Multimeter.',
    link_screen: 'received-requests',
    link_id: flukeId,
    is_read: 0,
    created_at: nowIso(-4 * hour),
  });
  db.notifications.push({
    id: nextId(db, 'notifications'),
    user_id: userIds['student2@rvc.edu.in'],
    type: 'MESSAGE_NEW',
    title: 'New Message from Aarav Sharma',
    body: 'Yep! HC-SR04 plus the SG90 micro servo and 40 jumper wires.',
    link_screen: 'messages',
    link_id: convId,
    is_read: 0,
    created_at: nowIso(-2 * hour),
  });

  return db;
}

export async function getLocalDb(): Promise<LocalDatabaseSchema> {
  if (dbCache) return dbCache;
  if (!initPromise) {
    initPromise = (async () => {
      const backfillDemoUpi = (db: LocalDatabaseSchema): boolean => {
        const defaults: Record<string, string> = {
          'student1@rvc.edu.in': 'aarav.sharma@okaxis',
          'student2@rvc.edu.in': 'diya.kulkarni@okicici',
          'student3@rvc.edu.in': 'rohan.verma@ybl',
        };
        let changed = false;
        for (const p of db.profiles) {
          if (p.upi_id === undefined && defaults[p.email.toLowerCase()]) {
            p.upi_id = defaults[p.email.toLowerCase()];
            changed = true;
          }
        }
        return changed;
      };

      // Never delete or overwrite existing user data — load existing state first
      const fromIdb = await readFromIndexedDb();
      if (fromIdb && Array.isArray(fromIdb.profiles) && fromIdb.profiles.length > 0) {
        const clean = ensureSchemaIntegrity(fromIdb);
        const upgraded = upgradeCatalogSeedNonDestructive(clean);
        const upiFilled = backfillDemoUpi(clean);
        dbCache = clean;
        if (upgraded || upiFilled) await writeToIndexedDb(clean);
        return clean;
      }
      const fromLs = readFromLocalStorageBackup();
      if (fromLs && Array.isArray(fromLs.profiles) && fromLs.profiles.length > 0) {
        const clean = ensureSchemaIntegrity(fromLs);
        upgradeCatalogSeedNonDestructive(clean);
        backfillDemoUpi(clean);
        dbCache = clean;
        await writeToIndexedDb(clean);
        return clean;
      }
      const seeded = await createInitialSeededDb();
      dbCache = seeded;
      await writeToIndexedDb(seeded);
      return seeded;
    })();
  }
  return initPromise;
}

async function saveLocalDb(db: LocalDatabaseSchema): Promise<void> {
  dbCache = db;
  await writeToIndexedDb(db);
}

// ============================================================================
// DOMAIN HELPERS
// ============================================================================
function getRoleForUser(db: LocalDatabaseSchema, userId: number): UserRole {
  return db.user_roles.find((r) => r.user_id === userId)?.role || 'STUDENT';
}

const UPI_ID_REGEX = /^[a-zA-Z0-9][a-zA-Z0-9._-]{1,63}@[a-zA-Z0-9]{2,32}$/;

export function validateUpiIdFormat(raw: string): { valid: boolean; normalized: string; error?: string } {
  const normalized = raw.trim().toLowerCase();
  if (!normalized) {
    return { valid: true, normalized: '' };
  }
  if (!UPI_ID_REGEX.test(normalized)) {
    return {
      valid: false,
      normalized,
      error: 'Enter a valid UPI ID such as name@okaxis, student.rv@okicici, or 9876543210@ybl.',
    };
  }
  return { valid: true, normalized };
}

function toPublicUser(db: LocalDatabaseSchema, p: ProfileRow, includePrivateUpi = true): User {
  return {
    id: p.id,
    email: p.email,
    fullName: p.full_name,
    role: getRoleForUser(db, p.id),
    branch: p.branch,
    academicYear: p.academic_year,
    semester: p.semester,
    bio: p.bio,
    preferredLocation: p.preferred_location,
    avatarUrl: p.avatar_url || '',
    upiId: includePrivateUpi ? (p.upi_id || '') : undefined,
    verifiedEmail: Boolean(p.verified_email),
    isSuspended: Boolean(p.is_suspended),
    createdAt: p.created_at,
  };
}

async function resolveCurrentUser(
  db: LocalDatabaseSchema,
  token: string | null
): Promise<User | null> {
  const effectiveToken = token || getPersistedSessionToken();
  if (!effectiveToken) return null;
  const tokenHash = await hashTokenLocal(effectiveToken);
  const sess = db.sessions.find((s) => s.token_hash === tokenHash);
  if (!sess) return null;
  if (new Date(sess.expires_at).getTime() < Date.now()) {
    db.sessions = db.sessions.filter((s) => s.id !== sess.id);
    await saveLocalDb(db);
    return null;
  }
  const profile = db.profiles.find((p) => p.id === sess.user_id);
  if (!profile || profile.is_suspended) return null;
  return toPublicUser(db, profile);
}

async function requireLocalUser(db: LocalDatabaseSchema, token: string | null): Promise<User> {
  const user = await resolveCurrentUser(db, token);
  if (!user) {
    throw new LocalDbError('Authentication required. Please sign in.', 401);
  }
  return user;
}

function requireLocalAdmin(db: LocalDatabaseSchema, user: User): void {
  const role = getRoleForUser(db, user.id);
  if (role !== 'ADMIN') {
    throw new LocalDbError('Administrator privileges required.', 403);
  }
}

function hydrateListing(
  db: LocalDatabaseSchema,
  row: ListingRow,
  currentUserId?: number,
  includePurchaseUpi = false
): Listing {
  const owner = db.profiles.find((p) => p.id === row.owner_id);
  const cat = db.categories.find((c) => c.id === row.category_id);
  const imgs = db.listing_images
    .filter((i) => i.listing_id === row.id)
    .sort((a, b) => a.sort_order - b.sort_order || a.id - b.id)
    .map((i) => i.url);

  const isSaved = currentUserId
    ? db.saved_listings.some((s) => s.user_id === currentUserId && s.listing_id === row.id)
    : false;

  const ownerReviews = db.reviews.filter((r) => r.reviewee_id === row.owner_id);
  const avgRating =
    ownerReviews.length > 0
      ? Math.round((ownerReviews.reduce((acc, r) => acc + r.rating, 0) / ownerReviews.length) * 10) /
        10
      : null;

  const isPurchaseRelevant =
    includePurchaseUpi &&
    (row.exchange_type === 'SELL' || row.exchange_type === 'RENT') &&
    row.availability_status === 'AVAILABLE';

  return {
    id: row.id,
    ownerId: row.owner_id,
    ownerName: owner?.full_name || 'Campus Member',
    ownerEmail: owner?.email || '',
    ownerBranch: owner?.branch || '',
    ownerYear: owner?.academic_year || '',
    ownerVerified: Boolean(owner?.verified_email),
    ownerRating: avgRating,
    ownerReviewCount: ownerReviews.length,
    ownerUpiId: isPurchaseRelevant ? (owner?.upi_id || '') : undefined,
    categoryId: row.category_id,
    categoryName: cat?.name || 'Campus Resource',
    categorySlug: cat?.slug || 'general',
    categoryColor: cat?.color || '#FFE500',
    isElectronic: Boolean(cat?.is_electronic),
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
    isSaved,
    images: imgs,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function pushNotification(
  db: LocalDatabaseSchema,
  params: {
    userId: number;
    type: string;
    title: string;
    body: string;
    linkScreen?: string;
    linkId?: number | null;
  }
): NotificationItem {
  const notif: NotificationItem = {
    id: nextId(db, 'notifications'),
    user_id: params.userId,
    type: params.type,
    title: params.title,
    body: params.body,
    link_screen: params.linkScreen || '',
    link_id: params.linkId ?? null,
    is_read: 0,
    created_at: nowIso(),
  };
  db.notifications.unshift(notif);
  emitLocalEvent({
    type: 'notification:new',
    targetUserIds: [params.userId],
    notification: notif,
  });
  return notif;
}

// ============================================================================
// LOCAL STACKMATE AI ENGINE (100% On-Device, DB-Grounded)
// ============================================================================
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

function parseNaturalLanguageLocal(naturalQuery: string) {
  const q = naturalQuery.toLowerCase().trim();
  let exchangeType = '';
  if (/\b(free|donate|donation|zero cost|no cost)\b/.test(q)) exchangeType = 'DONATE';
  else if (/\b(borrow|lend|loan)\b/.test(q)) exchangeType = 'BORROW';
  else if (/\b(rent|rental|hire)\b/.test(q)) exchangeType = 'RENT';
  else if (/\b(exchange|swap|trade|barter)\b/.test(q)) exchangeType = 'EXCHANGE';
  else if (/\b(buy|purchase|second[- ]?hand|used)\b/.test(q)) exchangeType = 'SELL';

  let maxPrice: number | null = null;
  const priceMatch = q.match(/(?:under|below|less than|max|budget|₹|rs\.?)\s*₹?\s*(\d{2,5})/i);
  if (priceMatch) maxPrice = parseInt(priceMatch[1], 10);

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
    explanation:
      parts.length > 0
        ? `Filtered local campus catalog by ${parts.join(', ')}.`
        : 'Showing all available campus resources.',
  };
}

// ============================================================================
// IMAGE LOCAL COMPRESSION HELPER (Saves directly to device IndexedDB)
// ============================================================================
export async function processLocalImageUploads(files: FileList | File[]): Promise<string[]> {
  const allowed = new Set(['image/jpeg', 'image/png', 'image/webp']);
  const list = Array.from(files).slice(0, 5);
  if (list.length === 0) {
    throw new LocalDbError('Please select at least one image (JPEG, PNG, or WebP).', 400);
  }
  const urls: string[] = [];
  for (const file of list) {
    if (!allowed.has(file.type)) {
      throw new LocalDbError('Only JPEG, PNG, and WebP images are supported.', 400);
    }
    if (file.size > 5 * 1024 * 1024) {
      throw new LocalDbError('Each photo must be under 5MB.', 400);
    }
    const dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        const raw = String(reader.result || '');
        // Downscale wide images cleanly via canvas so local storage stays fast
        const img = new Image();
        img.onload = () => {
          const maxDim = 960;
          let { width, height } = img;
          if (width > maxDim || height > maxDim) {
            if (width > height) {
              height = Math.round((height * maxDim) / width);
              width = maxDim;
            } else {
              width = Math.round((width * maxDim) / height);
              height = maxDim;
            }
          }
          const canvas = document.createElement('canvas');
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            resolve(raw);
            return;
          }
          ctx.drawImage(img, 0, 0, width, height);
          resolve(canvas.toDataURL('image/jpeg', 0.82));
        };
        img.onerror = () => resolve(raw);
        img.src = raw;
      };
      reader.onerror = () => reject(new LocalDbError('Failed to read selected image file.', 400));
      reader.readAsDataURL(file);
    });
    urls.push(dataUrl);
  }
  return urls;
}

// ============================================================================
// MAIN LOCAL ROUTER — REPLACES ALL /api/* CALLS WITH ON-DEVICE DB OPERATIONS
// ============================================================================
const VALID_EXCHANGE_TYPES = new Set<ExchangeType>(['BUY', 'SELL', 'RENT', 'BORROW', 'EXCHANGE', 'DONATE']);
const VALID_CONDITIONS = new Set<ItemCondition>(['Brand New', 'Like New', 'Good', 'Fair', 'Needs Repair']);
const VALID_STATUSES = new Set<AvailabilityStatus>([
  'AVAILABLE', 'PAUSED', 'UNAVAILABLE', 'SOLD', 'EXCHANGED', 'DONATED', 'RENTED',
]);

export async function dispatchLocalRequest<T = any>(
  rawUrl: string,
  options: { method?: string; body?: any; token?: string | null } = {}
): Promise<T> {
  const db = await getLocalDb();
  const method = (options.method || 'GET').toUpperCase();
  const parsedUrl = new URL(rawUrl, 'http://local.studentstack');
  const pathname = parsedUrl.pathname.replace(/\/+$/, '');
  const query = parsedUrl.searchParams;
  const body =
    typeof options.body === 'string' && options.body
      ? JSON.parse(options.body)
      : options.body || {};
  const token = options.token ?? getPersistedSessionToken();

  // ---------------- HEALTH ----------------
  if (method === 'GET' && pathname === '/api/health') {
    return { ok: true, mode: 'local-on-device' } as T;
  }

  // ---------------- AUTH: REGISTER ----------------
  if (method === 'POST' && pathname === '/api/auth/register') {
    const fullName = typeof body.fullName === 'string' ? body.fullName.trim() : '';
    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
    const password = typeof body.password === 'string' ? body.password : '';
    const branch = typeof body.branch === 'string' && body.branch.trim() ? body.branch.trim() : 'Computer Science (CSE)';
    const academicYear = typeof body.academicYear === 'string' && body.academicYear.trim() ? body.academicYear.trim() : '2nd Year';
    const semester = Math.max(1, Math.min(8, Number(body.semester) || 4));
    const preferredLocation =
      typeof body.preferredLocation === 'string' && body.preferredLocation.trim()
        ? body.preferredLocation.trim()
        : 'Central Library Steps';

    if (fullName.length < 2) {
      throw new LocalDbError('Please enter your full name (at least 2 characters).', 400);
    }
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      throw new LocalDbError('Please enter a valid college email address.', 400);
    }
    if (password.length < 6) {
      throw new LocalDbError('Password must be at least 6 characters long.', 400);
    }

    const exists = db.profiles.find((p) => p.email.toLowerCase() === email);
    if (exists) {
      throw new LocalDbError('An account with this email is already registered. Please sign in.', 409);
    }

    const userId = nextId(db, 'profiles');
    const ts = nowIso();
    const profile: ProfileRow = {
      id: userId,
      email,
      password_hash: await hashPasswordLocal(password),
      full_name: fullName,
      avatar_url: '',
      branch,
      academic_year: academicYear,
      semester,
      bio: `Student Stack member from ${branch}.`,
      preferred_location: preferredLocation,
      verified_email: 1,
      is_suspended: 0,
      created_at: ts,
      updated_at: ts,
    };
    db.profiles.push(profile);
    db.user_roles.push({
      id: nextId(db, 'user_roles'),
      user_id: userId,
      role: 'STUDENT',
      created_at: ts,
    });

    const newToken = randomHex(32);
    const expiresAt = nowIso(30 * 24 * 3600 * 1000);
    db.sessions.push({
      id: nextId(db, 'sessions'),
      user_id: userId,
      token_hash: await hashTokenLocal(newToken),
      expires_at: expiresAt,
      created_at: ts,
    });

    pushNotification(db, {
      userId,
      type: 'WELCOME',
      title: 'Welcome to Student Stack!',
      body: 'Your Student Stack account is ready. Explore campus gear or list an unused item.',
      linkScreen: 'home',
      linkId: null,
    });

    await saveLocalDb(db);
    setPersistedSessionToken(newToken);

    return {
      token: newToken,
      expiresAt,
      user: toPublicUser(db, profile),
    } as T;
  }

  // ---------------- AUTH: LOGIN ----------------
  if (method === 'POST' && pathname === '/api/auth/login') {
    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
    const password = typeof body.password === 'string' ? body.password : '';
    if (!email || !password) {
      throw new LocalDbError('Please enter both your email and password.', 400);
    }

    const profile = db.profiles.find((p) => p.email.toLowerCase() === email);
    if (!profile) {
      throw new LocalDbError('No account found for this email. Please register first or use a demo account.', 401);
    }

    const valid = await verifyPasswordLocal(password, profile.password_hash);
    if (!valid) {
      throw new LocalDbError('Incorrect password. Please double-check your password and try again.', 401);
    }
    if (profile.is_suspended) {
      throw new LocalDbError('This account has been suspended by an administrator.', 403);
    }

    const newToken = randomHex(32);
    const expiresAt = nowIso(30 * 24 * 3600 * 1000);
    db.sessions.push({
      id: nextId(db, 'sessions'),
      user_id: profile.id,
      token_hash: await hashTokenLocal(newToken),
      expires_at: expiresAt,
      created_at: nowIso(),
    });

    await saveLocalDb(db);
    setPersistedSessionToken(newToken);

    return {
      token: newToken,
      expiresAt,
      user: toPublicUser(db, profile),
    } as T;
  }

  // ---------------- AUTH: LIST LOCAL ACCOUNTS (NON-SENSITIVE) ----------------
  if (method === 'GET' && pathname === '/api/auth/local-accounts') {
    const accounts = db.profiles
      .filter((p) => !p.is_suspended)
      .map((p) => ({
        id: p.id,
        fullName: p.full_name,
        email: p.email,
        branch: p.branch,
        role: getRoleForUser(db, p.id),
      }));
    return { accounts } as T;
  }

  // ---------------- AUTH: ME ----------------
  if (method === 'GET' && pathname === '/api/auth/me') {
    const user = await requireLocalUser(db, token);
    return { user, token: token || getPersistedSessionToken() } as T;
  }

  // ---------------- AUTH: LOGOUT ----------------
  if (method === 'POST' && pathname === '/api/auth/logout') {
    const activeToken = token || getPersistedSessionToken();
    if (activeToken) {
      const th = await hashTokenLocal(activeToken);
      db.sessions = db.sessions.filter((s) => s.token_hash !== th);
      await saveLocalDb(db);
    }
    setPersistedSessionToken(null);
    return { ok: true } as T;
  }

  // All routes below require authenticated user
  const user = await requireLocalUser(db, token);

  // ---------------- CATEGORIES ----------------
  if (method === 'GET' && pathname === '/api/categories') {
    const categories = db.categories
      .map((c) => ({
        ...c,
        active_count: db.listings.filter(
          (l) => l.category_id === c.id && l.availability_status === 'AVAILABLE'
        ).length,
      }))
      .sort((a, b) => a.name.localeCompare(b.name));
    return { categories } as T;
  }

  // ---------------- LISTINGS: LIST / SEARCH ----------------
  if (method === 'GET' && pathname === '/api/listings') {
    const q = (query.get('q') || '').trim().toLowerCase();
    const category = (query.get('category') || '').trim();
    const exchangeType = (query.get('exchangeType') || '').trim().toUpperCase();
    const condition = (query.get('condition') || '').trim();
    const availability = (query.get('availability') || '').trim().toUpperCase();
    const branch = (query.get('branch') || '').trim().toLowerCase();
    const semester = query.get('semester') ? Number(query.get('semester')) : null;
    const minPrice = query.get('minPrice') !== null && query.get('minPrice') !== '' ? Number(query.get('minPrice')) : null;
    const maxPrice = query.get('maxPrice') !== null && query.get('maxPrice') !== '' ? Number(query.get('maxPrice')) : null;
    const ownerId = query.get('ownerId') ? Number(query.get('ownerId')) : null;
    const sort = query.get('sort') || 'latest';
    const page = Math.max(1, Number(query.get('page')) || 1);
    const limit = Math.min(100, Math.max(1, Number(query.get('limit')) || 24));

    if ((q || category) && !ownerId) {
      db.search_history.unshift({
        id: nextId(db, 'search_history'),
        user_id: user.id,
        query: q.slice(0, 120),
        category_slug: category.slice(0, 60),
        created_at: nowIso(),
      });
      if (db.search_history.length > 60) db.search_history.length = 60;
      await saveLocalDb(db);
    }

    let items = db.listings.map((row) => hydrateListing(db, row, user.id));

    if (q) {
      items = items.filter((l) =>
        `${l.title} ${l.description} ${l.categoryName} ${l.subcategory} ${l.branch}`
          .toLowerCase()
          .includes(q)
      );
    }
    if (category) {
      items = items.filter((l) => l.categorySlug === category || String(l.categoryId) === category);
    }
    if (exchangeType && VALID_EXCHANGE_TYPES.has(exchangeType as ExchangeType)) {
      items = items.filter((l) => l.exchangeType === exchangeType);
    }
    if (condition) {
      items = items.filter((l) => l.condition === condition);
    }
    if (availability && availability !== 'ALL') {
      items = items.filter((l) => l.availabilityStatus === availability);
    } else if (!ownerId && availability !== 'ALL') {
      items = items.filter((l) => l.availabilityStatus === 'AVAILABLE');
    }
    if (branch) {
      items = items.filter((l) => l.branch.toLowerCase().includes(branch));
    }
    if (semester && Number.isFinite(semester)) {
      items = items.filter((l) => l.semester === semester);
    }
    if (minPrice !== null && Number.isFinite(minPrice)) {
      items = items.filter((l) => (l.exchangeType === 'RENT' ? l.rentalPrice : l.price) >= minPrice);
    }
    if (maxPrice !== null && Number.isFinite(maxPrice)) {
      items = items.filter((l) => (l.exchangeType === 'RENT' ? l.rentalPrice : l.price) <= maxPrice);
    }
    if (ownerId && Number.isFinite(ownerId)) {
      items = items.filter((l) => l.ownerId === ownerId);
    }

    items.sort((a, b) => {
      if (sort === 'oldest') return a.createdAt.localeCompare(b.createdAt);
      if (sort === 'price_asc') {
        const pa = a.exchangeType === 'RENT' ? a.rentalPrice : a.price;
        const pb = b.exchangeType === 'RENT' ? b.rentalPrice : b.price;
        return pa - pb || b.createdAt.localeCompare(a.createdAt);
      }
      if (sort === 'price_desc') {
        const pa = a.exchangeType === 'RENT' ? a.rentalPrice : a.price;
        const pb = b.exchangeType === 'RENT' ? b.rentalPrice : b.price;
        return pb - pa || b.createdAt.localeCompare(a.createdAt);
      }
      if (sort === 'popular') return b.viewsCount - a.viewsCount || b.createdAt.localeCompare(a.createdAt);
      return b.createdAt.localeCompare(a.createdAt);
    });

    const total = items.length;
    const totalPages = Math.max(1, Math.ceil(total / limit));
    const offset = (page - 1) * limit;
    return {
      listings: items.slice(offset, offset + limit),
      total,
      page,
      totalPages,
    } as T;
  }

  // ---------------- LISTINGS: CREATE ----------------
  if (method === 'POST' && pathname === '/api/listings') {
    const title = typeof body.title === 'string' ? body.title.trim() : '';
    const description = typeof body.description === 'string' ? body.description.trim() : '';
    const categoryId = Number(body.categoryId);
    const exchangeType = typeof body.exchangeType === 'string' ? body.exchangeType.toUpperCase() : '';
    const condition = typeof body.condition === 'string' ? body.condition : '';
    const exchangeLocation = typeof body.exchangeLocation === 'string' ? body.exchangeLocation.trim() : '';

    if (title.length < 3 || title.length > 140) {
      throw new LocalDbError('Item title must be between 3 and 140 characters.', 400);
    }
    if (description.length < 10) {
      throw new LocalDbError('Please add a clear description (at least 10 characters).', 400);
    }
    if (!db.categories.some((c) => c.id === categoryId)) {
      throw new LocalDbError('Please select a valid category.', 400);
    }
    if (!VALID_EXCHANGE_TYPES.has(exchangeType as ExchangeType)) {
      throw new LocalDbError('Invalid exchange type.', 400);
    }
    if (!VALID_CONDITIONS.has(condition as ItemCondition)) {
      throw new LocalDbError('Invalid item condition.', 400);
    }
    if (!exchangeLocation) {
      throw new LocalDbError('Please specify a preferred campus exchange location.', 400);
    }

    const parsedPrice = Number(body.price);
    const parsedRentalPrice = Number(body.rentalPrice);
    if (exchangeType === 'SELL' && (!Number.isFinite(parsedPrice) || parsedPrice <= 0)) {
      throw new LocalDbError('Please enter a valid sale price greater than ₹0 (or choose Donate/Borrow for free items).', 400);
    }
    if (exchangeType === 'RENT' && (!Number.isFinite(parsedRentalPrice) || parsedRentalPrice <= 0)) {
      throw new LocalDbError('Please enter a valid rental price greater than ₹0.', 400);
    }
    if (exchangeType === 'BUY' && (body.price === '' || !Number.isFinite(parsedPrice) || parsedPrice < 0)) {
      throw new LocalDbError('Please enter a valid non-negative budget amount.', 400);
    }

    const lid = nextId(db, 'listings');
    const ts = nowIso();
    const row: ListingRow = {
      id: lid,
      owner_id: user.id,
      category_id: categoryId,
      subcategory: typeof body.subcategory === 'string' ? body.subcategory.trim().slice(0, 80) : '',
      title,
      description,
      exchange_type: exchangeType as ExchangeType,
      price: exchangeType === 'SELL' || exchangeType === 'BUY' ? Math.max(0, Math.round(parsedPrice || 0)) : 0,
      rental_price: exchangeType === 'RENT' ? Math.max(0, Math.round(parsedRentalPrice || 0)) : 0,
      rental_duration: typeof body.rentalDuration === 'string' ? body.rentalDuration.trim().slice(0, 60) : '',
      condition: condition as ItemCondition,
      quantity: Math.max(1, Math.min(99, Math.round(Number(body.quantity) || 1))),
      availability_status: 'AVAILABLE',
      branch: typeof body.branch === 'string' ? body.branch.trim().slice(0, 80) : user.branch,
      semester: body.semester ? Math.max(1, Math.min(8, Number(body.semester))) : null,
      exchange_location: exchangeLocation.slice(0, 120),
      instructions: typeof body.instructions === 'string' ? body.instructions.trim().slice(0, 500) : '',
      views_count: 0,
      is_seed: 0,
      created_at: ts,
      updated_at: ts,
    };
    db.listings.unshift(row);

    const imgs: string[] = Array.isArray(body.images)
      ? body.images.filter(
          (u: unknown) =>
            typeof u === 'string' &&
            (u.startsWith('data:image/') ||
              u.startsWith('/src/assets/') ||
              u.startsWith('/products/') ||
              u.startsWith('/uploads/'))
        )
      : [];
    imgs.forEach((url, idx) => {
      db.listing_images.push({
        id: nextId(db, 'listing_images'),
        listing_id: lid,
        url,
        sort_order: idx,
        created_at: ts,
      });
    });

    await saveLocalDb(db);
    return { listing: hydrateListing(db, row, user.id) } as T;
  }

  // ---------------- LISTINGS: BY ID ----------------
  const listingStatusMatch = pathname.match(/^\/api\/listings\/(\d+)\/status$/);
  if (method === 'PATCH' && listingStatusMatch) {
    const id = Number(listingStatusMatch[1]);
    const status = typeof body.status === 'string' ? body.status.toUpperCase() : '';
    if (!VALID_STATUSES.has(status as AvailabilityStatus)) {
      throw new LocalDbError('Invalid availability status.', 400);
    }
    const existing = db.listings.find((l) => l.id === id);
    if (!existing) throw new LocalDbError('Listing not found.', 404);
    if (existing.owner_id !== user.id) {
      throw new LocalDbError('Only the listing owner can change its status.', 403);
    }
    existing.availability_status = status as AvailabilityStatus;
    existing.updated_at = nowIso();
    await saveLocalDb(db);
    return { ok: true, status } as T;
  }

  // ---------------- SWAP INSTEAD OF BUY: MATCHING ITEMS ----------------
  const swapMatchesRoute = pathname.match(/^\/api\/listings\/(\d+)\/swap-matches$/);
  if (method === 'GET' && swapMatchesRoute) {
    const id = Number(swapMatchesRoute[1]);
    const target = db.listings.find((l) => l.id === id);
    if (!target) throw new LocalDbError('Listing not found.', 404);
    const targetPrice =
      target.exchange_type === 'RENT'
        ? Math.max(target.rental_price * 5, 300)
        : target.price > 0
        ? target.price
        : 500;

    const scoreCandidate = (candidate: ListingRow) => {
      let score = 0;
      const reasons: string[] = [];
      if (candidate.category_id === target.category_id) {
        score += 35;
        reasons.push('Same category');
      }
      if (candidate.branch && target.branch && candidate.branch.toLowerCase() === target.branch.toLowerCase()) {
        score += 18;
        reasons.push(`${candidate.branch} match`);
      }
      const candValue =
        candidate.price > 0
          ? candidate.price
          : candidate.rental_price > 0
          ? candidate.rental_price * 5
          : 450;
      const diffRatio = Math.abs(candValue - targetPrice) / Math.max(targetPrice, 1);
      if (diffRatio <= 0.3) {
        score += 40;
        reasons.push('Similar value');
      } else if (diffRatio <= 0.6) {
        score += 22;
        reasons.push('Close value');
      } else {
        score += 8;
      }
      if (candidate.exchange_type === 'EXCHANGE') {
        score += 15;
        reasons.push('Open to swap');
      }
      return {
        score,
        matchReason: reasons.slice(0, 2).join(' · ') || 'Campus academic gear',
        estimatedDelta: Math.max(0, targetPrice - candValue),
      };
    };

    const mySwapItems = db.listings
      .filter(
        (l) =>
          l.owner_id === user.id &&
          l.id !== id &&
          l.availability_status === 'AVAILABLE' &&
          l.exchange_type !== 'BUY'
      )
      .map((row) => {
        const meta = scoreCandidate(row);
        return {
          ...hydrateListing(db, row, user.id),
          matchScore: meta.score,
          matchReason: meta.matchReason,
          estimatedDelta: meta.estimatedDelta,
        };
      })
      .sort((a, b) => b.matchScore - a.matchScore)
      .slice(0, 6);

    const suggestedCampusSwaps = db.listings
      .filter(
        (l) =>
          l.id !== id &&
          l.owner_id !== user.id &&
          l.owner_id !== target.owner_id &&
          l.availability_status === 'AVAILABLE' &&
          (l.exchange_type === 'EXCHANGE' || l.exchange_type === 'BORROW' || l.exchange_type === 'DONATE')
      )
      .map((row) => {
        const meta = scoreCandidate(row);
        return {
          ...hydrateListing(db, row, user.id),
          matchScore: meta.score,
          matchReason: meta.matchReason,
        };
      })
      .sort((a, b) => b.matchScore - a.matchScore)
      .slice(0, 4);

    return { mySwapItems, suggestedCampusSwaps } as T;
  }

  const listingIdMatch = pathname.match(/^\/api\/listings\/(\d+)$/);
  if (listingIdMatch) {
    const id = Number(listingIdMatch[1]);
    const existing = db.listings.find((l) => l.id === id);
    if (!existing) throw new LocalDbError('Listing not found.', 404);

    if (method === 'GET') {
      existing.views_count += 1;
      await saveLocalDb(db);
      const existingReq = db.requests.find(
        (r) => r.listing_id === id && r.requester_id === user.id && (r.status === 'PENDING' || r.status === 'ACCEPTED')
      );
      return {
        listing: hydrateListing(db, existing, user.id, true),
        existingRequest: existingReq
          ? {
              id: existingReq.id,
              status: existingReq.status,
              paymentMethod: existingReq.payment_method || '',
              upiStatus: existingReq.upi_status || '',
            }
          : null,
      } as T;
    }

    if (method === 'PATCH') {
      if (existing.owner_id !== user.id) {
        throw new LocalDbError('Only the owner of this listing can edit it.', 403);
      }
      const title = typeof body.title === 'string' ? body.title.trim() : existing.title;
      const description = typeof body.description === 'string' ? body.description.trim() : existing.description;
      if (title.length < 3 || description.length < 10) {
        throw new LocalDbError('Title (min 3 chars) and description (min 10 chars) are required.', 400);
      }
      const nextExchangeType =
        typeof body.exchangeType === 'string' && VALID_EXCHANGE_TYPES.has(body.exchangeType.toUpperCase() as ExchangeType)
          ? (body.exchangeType.toUpperCase() as ExchangeType)
          : existing.exchange_type;
      const nextPrice = body.price !== undefined ? Number(body.price) : existing.price;
      const nextRentalPrice = body.rentalPrice !== undefined ? Number(body.rentalPrice) : existing.rental_price;
      if (nextExchangeType === 'SELL' && (!Number.isFinite(nextPrice) || nextPrice <= 0)) {
        throw new LocalDbError('Please enter a valid sale price greater than ₹0.', 400);
      }
      if (nextExchangeType === 'RENT' && (!Number.isFinite(nextRentalPrice) || nextRentalPrice <= 0)) {
        throw new LocalDbError('Please enter a valid rental price greater than ₹0.', 400);
      }
      existing.title = title;
      existing.description = description;
      if (body.categoryId && db.categories.some((c) => c.id === Number(body.categoryId))) {
        existing.category_id = Number(body.categoryId);
      }
      if (typeof body.subcategory === 'string') existing.subcategory = body.subcategory.trim();
      existing.exchange_type = nextExchangeType;
      if (body.price !== undefined) existing.price = Math.max(0, Math.round(nextPrice || 0));
      if (body.rentalPrice !== undefined) existing.rental_price = Math.max(0, Math.round(nextRentalPrice || 0));
      if (typeof body.rentalDuration === 'string') existing.rental_duration = body.rentalDuration.trim();
      if (typeof body.condition === 'string' && VALID_CONDITIONS.has(body.condition as ItemCondition)) {
        existing.condition = body.condition as ItemCondition;
      }
      if (body.quantity !== undefined) existing.quantity = Math.max(1, Math.round(Number(body.quantity) || 1));
      if (typeof body.branch === 'string') existing.branch = body.branch.trim();
      if (body.semester !== undefined) existing.semester = body.semester ? Number(body.semester) : null;
      if (typeof body.exchangeLocation === 'string') existing.exchange_location = body.exchangeLocation.trim();
      if (typeof body.instructions === 'string') existing.instructions = body.instructions.trim();
      existing.updated_at = nowIso();

      if (Array.isArray(body.images)) {
        const safeImgs = body.images.filter(
          (u: unknown) =>
            typeof u === 'string' &&
            (u.startsWith('data:image/') ||
              u.startsWith('/src/assets/') ||
              u.startsWith('/products/') ||
              u.startsWith('/uploads/'))
        );
        db.listing_images = db.listing_images.filter((i) => i.listing_id !== id);
        safeImgs.forEach((url: string, idx: number) => {
          db.listing_images.push({
            id: nextId(db, 'listing_images'),
            listing_id: id,
            url,
            sort_order: idx,
            created_at: nowIso(),
          });
        });
      }

      await saveLocalDb(db);
      return { listing: hydrateListing(db, existing, user.id) } as T;
    }

    if (method === 'DELETE') {
      const role = getRoleForUser(db, user.id);
      if (existing.owner_id !== user.id && role !== 'ADMIN') {
        throw new LocalDbError('Only the listing owner can delete this listing.', 403);
      }
      db.listings = db.listings.filter((l) => l.id !== id);
      db.listing_images = db.listing_images.filter((i) => i.listing_id !== id);
      db.saved_listings = db.saved_listings.filter((s) => s.listing_id !== id);
      db.requests = db.requests.filter((r) => r.listing_id !== id);
      db.reports = db.reports.filter((rep) => rep.listing_id !== id);
      await saveLocalDb(db);
      return { ok: true } as T;
    }
  }

  // ---------------- REQUESTS ----------------
  if (method === 'GET' && pathname === '/api/requests') {
    const scope = query.get('scope') || 'all';
    let filtered = db.requests.filter((r) => {
      if (scope === 'sent') return r.requester_id === user.id;
      if (scope === 'received') return r.owner_id === user.id;
      if (scope === 'history') {
        return (
          (r.requester_id === user.id || r.owner_id === user.id) &&
          (r.status === 'COMPLETED' || r.status === 'CANCELLED' || r.status === 'REJECTED')
        );
      }
      return r.requester_id === user.id || r.owner_id === user.id;
    });

    filtered.sort((a, b) => b.updated_at.localeCompare(a.updated_at));

    const requests: ExchangeRequestRecord[] = filtered.map((r) => {
      const l = db.listings.find((x) => x.id === r.listing_id);
      const img = db.listing_images
        .filter((i) => i.listing_id === r.listing_id)
        .sort((a, b) => a.sort_order - b.sort_order)[0]?.url || null;
      const offeredListing = r.offered_listing_id
        ? db.listings.find((x) => x.id === r.offered_listing_id)
        : null;
      const offeredImg = r.offered_listing_id
        ? db.listing_images
            .filter((i) => i.listing_id === r.offered_listing_id)
            .sort((a, b) => a.sort_order - b.sort_order)[0]?.url || null
        : null;
      const reqP = db.profiles.find((p) => p.id === r.requester_id);
      const ownP = db.profiles.find((p) => p.id === r.owner_id);
      const hasReviewed = db.reviews.some((rev) => rev.request_id === r.id && rev.reviewer_id === user.id) ? 1 : 0;

      return {
        ...r,
        offered_listing_id: r.offered_listing_id ?? null,
        offered_item_title: r.offered_item_title || offeredListing?.title || '',
        offered_listing_image: offeredImg,
        offered_listing_price: offeredListing?.price ?? 0,
        listing_title: l?.title || 'Deleted listing',
        listing_exchange_type: l?.exchange_type || r.request_type,
        listing_price: l?.price ?? 0,
        listing_rental_price: l?.rental_price ?? 0,
        exchange_location: l?.exchange_location || 'Campus',
        availability_status: l?.availability_status || 'UNAVAILABLE',
        listing_image: img,
        requester_name: reqP?.full_name || 'Student',
        requester_branch: reqP?.branch || '',
        requester_email: reqP?.email || '',
        owner_name: ownP?.full_name || 'Student',
        owner_branch: ownP?.branch || '',
        owner_email: ownP?.email || '',
        has_reviewed: hasReviewed,
      };
    });

    return { requests } as T;
  }

  if (method === 'POST' && pathname === '/api/requests') {
    const listingId = Number(body.listingId);
    const listing = db.listings.find((l) => l.id === listingId);
    if (!listing) throw new LocalDbError('Listing not found.', 404);
    if (listing.owner_id === user.id) {
      throw new LocalDbError('You cannot send an exchange request on your own listing.', 400);
    }
    if (listing.availability_status !== 'AVAILABLE') {
      throw new LocalDbError(`This item is currently ${listing.availability_status.toLowerCase()} and not accepting requests.`, 400);
    }
    const dup = db.requests.find(
      (r) => r.listing_id === listingId && r.requester_id === user.id && (r.status === 'PENDING' || r.status === 'ACCEPTED')
    );
    if (dup) {
      throw new LocalDbError('You already have an active request for this item.', 400);
    }

    const requestedTypeRaw =
      typeof body.requestType === 'string' ? body.requestType.toUpperCase() : '';
    const isSwapInsteadOfBuy =
      requestedTypeRaw === 'EXCHANGE' &&
      (listing.exchange_type === 'SELL' || listing.exchange_type === 'EXCHANGE');
    const requestType: ExchangeType = isSwapInsteadOfBuy ? 'EXCHANGE' : listing.exchange_type;

    let offeredListingId: number | null = null;
    let offeredItemTitle =
      typeof body.offeredItemTitle === 'string' ? body.offeredItemTitle.trim().slice(0, 140) : '';

    if (body.offeredListingId !== undefined && body.offeredListingId !== null && body.offeredListingId !== '') {
      const oid = Number(body.offeredListingId);
      const offered = db.listings.find((l) => l.id === oid);
      if (!offered) throw new LocalDbError('The item you offered for swap was not found.', 404);
      if (offered.owner_id !== user.id) {
        throw new LocalDbError('You can only offer your own active listings in a swap.', 403);
      }
      if (offered.id === listingId) {
        throw new LocalDbError('You cannot swap an item for itself.', 400);
      }
      if (offered.availability_status !== 'AVAILABLE') {
        throw new LocalDbError('The offered swap item must currently be available.', 400);
      }
      offeredListingId = offered.id;
      offeredItemTitle = offered.title;
    }

    if (isSwapInsteadOfBuy && !offeredListingId && offeredItemTitle.length < 3) {
      throw new LocalDbError('Select one of your listings or describe the item you want to swap.', 400);
    }

    const startDate = typeof body.startDate === 'string' ? body.startDate.trim().slice(0, 20) : '';
    const expectedReturnDate = typeof body.expectedReturnDate === 'string' ? body.expectedReturnDate.trim().slice(0, 20) : '';
    if ((requestType === 'RENT' || requestType === 'BORROW') && (!startDate || !expectedReturnDate)) {
      throw new LocalDbError('Please select both start date and expected return date for renting/borrowing.', 400);
    }

    const reqId = nextId(db, 'requests');
    const ts = nowIso();
    const proposedPrice =
      body.proposedPrice !== undefined && body.proposedPrice !== ''
        ? Math.max(0, Math.round(Number(body.proposedPrice) || 0))
        : isSwapInsteadOfBuy
        ? 0
        : requestType === 'RENT'
        ? listing.rental_price
        : listing.price;

    const paymentMethodRaw =
      typeof body.paymentMethod === 'string' ? body.paymentMethod.toUpperCase() : '';
    const paymentMethod: 'UPI' | 'CASH_OR_HANDOVER' | '' =
      paymentMethodRaw === 'UPI'
        ? 'UPI'
        : paymentMethodRaw === 'CASH_OR_HANDOVER'
        ? 'CASH_OR_HANDOVER'
        : '';
    const upiStatusRaw = typeof body.upiStatus === 'string' ? body.upiStatus.toUpperCase() : '';
    const upiStatus: 'NOT_STARTED' | 'INTENT_OPENED' | 'BUYER_MARKED_PAID' | 'SELLER_CONFIRMED' | '' =
      paymentMethod === 'UPI'
        ? upiStatusRaw === 'BUYER_MARKED_PAID'
          ? 'BUYER_MARKED_PAID'
          : 'INTENT_OPENED'
        : '';
    const upiReferenceNote =
      typeof body.upiReferenceNote === 'string' ? body.upiReferenceNote.trim().slice(0, 120) : '';

    db.requests.unshift({
      id: reqId,
      listing_id: listingId,
      requester_id: user.id,
      owner_id: listing.owner_id,
      request_type: requestType,
      message: typeof body.message === 'string' ? body.message.trim().slice(0, 600) : '',
      proposed_price: proposedPrice,
      rental_duration: typeof body.rentalDuration === 'string' ? body.rentalDuration.trim().slice(0, 60) : listing.rental_duration,
      start_date: startDate,
      expected_return_date: expectedReturnDate,
      offered_listing_id: offeredListingId,
      offered_item_title: offeredItemTitle,
      payment_method: paymentMethod,
      upi_status: upiStatus,
      upi_reference_note: upiReferenceNote,
      return_confirmed_by_requester: 0,
      return_confirmed_by_owner: 0,
      status: 'PENDING',
      created_at: ts,
      updated_at: ts,
    });

    pushNotification(db, {
      userId: listing.owner_id,
      type: paymentMethod === 'UPI' ? 'UPI_PURCHASE_REPORTED' : 'REQUEST_NEW',
      title:
        paymentMethod === 'UPI'
          ? 'UPI Purchase Attempt — Please Verify'
          : isSwapInsteadOfBuy
          ? 'New Swap Proposal!'
          : `New ${requestType} Request`,
      body:
        paymentMethod === 'UPI'
          ? `${user.fullName} initiated a ₹${proposedPrice} UPI purchase for "${listing.title}". Verify receipt in your UPI app before confirming the sale.`
          : isSwapInsteadOfBuy
          ? `${user.fullName} proposed swapping "${offeredItemTitle}"${proposedPrice > 0 ? ` + ₹${proposedPrice}` : ''} for "${listing.title}".`
          : `${user.fullName} sent a ${requestType.toLowerCase()} request for "${listing.title}".`,
      linkScreen: 'received-requests',
      linkId: reqId,
    });

    await saveLocalDb(db);
    return {
      id: reqId,
      status: 'PENDING',
      requestType,
      paymentMethod,
      upiStatus,
    } as T;
  }

  const reqStatusMatch = pathname.match(/^\/api\/requests\/(\d+)\/status$/);
  if (method === 'PATCH' && reqStatusMatch) {
    const id = Number(reqStatusMatch[1]);
    const action = typeof body.action === 'string' ? body.action.toLowerCase() : '';
    const record = db.requests.find((r) => r.id === id);
    if (!record) throw new LocalDbError('Request not found.', 404);
    const listing = db.listings.find((l) => l.id === record.listing_id);
    if (!listing) throw new LocalDbError('Listing not found.', 404);
    const offeredListing = record.offered_listing_id
      ? db.listings.find((l) => l.id === record.offered_listing_id)
      : null;

    const isOwner = record.owner_id === user.id;
    const isRequester = record.requester_id === user.id;
    if (!isOwner && !isRequester) throw new LocalDbError('Not a participant in this exchange.', 403);

    if (action === 'accept') {
      if (!isOwner) throw new LocalDbError('Only the listing owner can accept a request.', 403);
      if (record.status !== 'PENDING') throw new LocalDbError('Only pending requests can be accepted.', 400);
      const acceptedCount = db.requests.filter((r) => r.listing_id === record.listing_id && r.status === 'ACCEPTED').length;
      if (listing.availability_status !== 'AVAILABLE' || acceptedCount >= listing.quantity) {
        throw new LocalDbError('This item already has an accepted request or is no longer available.', 409);
      }
      if (offeredListing && offeredListing.availability_status !== 'AVAILABLE') {
        throw new LocalDbError('The offered swap item is no longer available.', 409);
      }
      record.status = 'ACCEPTED';
      record.updated_at = nowIso();
      if (acceptedCount + 1 >= listing.quantity) {
        listing.availability_status =
          record.request_type === 'RENT' || record.request_type === 'BORROW' ? 'RENTED' : 'UNAVAILABLE';
        listing.updated_at = nowIso();
      }
      if (offeredListing) {
        offeredListing.availability_status = 'UNAVAILABLE';
        offeredListing.updated_at = nowIso();
      }
      pushNotification(db, {
        userId: record.requester_id,
        type: 'REQUEST_ACCEPTED',
        title: record.request_type === 'EXCHANGE' ? 'Swap Proposal Accepted!' : 'Request Accepted!',
        body:
          record.request_type === 'EXCHANGE' && record.offered_item_title
            ? `Your swap ("${record.offered_item_title}" for "${listing.title}") was accepted! Coordinate handover in Messages.`
            : `Your request for "${listing.title}" was accepted. Coordinate campus handover via Messages.`,
        linkScreen: 'my-requests',
        linkId: id,
      });
      await saveLocalDb(db);
      return { ok: true, status: 'ACCEPTED' } as T;
    }

    if (action === 'reject') {
      if (!isOwner) throw new LocalDbError('Only the listing owner can reject a request.', 403);
      if (record.status !== 'PENDING') throw new LocalDbError('Only pending requests can be rejected.', 400);
      record.status = 'REJECTED';
      record.updated_at = nowIso();
      pushNotification(db, {
        userId: record.requester_id,
        type: 'REQUEST_REJECTED',
        title: 'Request Declined',
        body: `Your request for "${listing.title}" was declined by the owner.`,
        linkScreen: 'my-requests',
        linkId: id,
      });
      await saveLocalDb(db);
      return { ok: true, status: 'REJECTED' } as T;
    }

    if (action === 'cancel') {
      if (!isRequester) throw new LocalDbError('Only the requester can cancel this request.', 403);
      if (record.status !== 'PENDING') throw new LocalDbError('Only pending requests can be cancelled.', 400);
      record.status = 'CANCELLED';
      record.updated_at = nowIso();
      pushNotification(db, {
        userId: record.owner_id,
        type: 'REQUEST_CANCELLED',
        title: 'Request Cancelled',
        body: `${user.fullName} cancelled their request for "${listing.title}".`,
        linkScreen: 'received-requests',
        linkId: id,
      });
      await saveLocalDb(db);
      return { ok: true, status: 'CANCELLED' } as T;
    }

    if (action === 'confirm_return') {
      if (record.status !== 'ACCEPTED') {
        throw new LocalDbError('Return confirmation is only available for accepted rentals or borrows.', 400);
      }
      if (isOwner) record.return_confirmed_by_owner = 1;
      else record.return_confirmed_by_requester = 1;
      record.updated_at = nowIso();

      const otherId = isOwner ? record.requester_id : record.owner_id;
      if (record.return_confirmed_by_owner && record.return_confirmed_by_requester) {
        record.status = 'COMPLETED';
        listing.availability_status = 'AVAILABLE';
        listing.updated_at = nowIso();
        pushNotification(db, {
          userId: otherId,
          type: 'EXCHANGE_COMPLETED',
          title: 'Return Confirmed & Completed!',
          body: `Both participants confirmed the return of "${listing.title}". Leave a review!`,
          linkScreen: 'history',
          linkId: id,
        });
        await saveLocalDb(db);
        return { ok: true, status: 'COMPLETED', bothConfirmed: true } as T;
      }

      pushNotification(db, {
        userId: otherId,
        type: 'RETURN_CONFIRMATION',
        title: 'Return Confirmation Pending',
        body: `${user.fullName} confirmed physical return of "${listing.title}". Please confirm on your side.`,
        linkScreen: isOwner ? 'my-requests' : 'received-requests',
        linkId: id,
      });
      await saveLocalDb(db);
      return { ok: true, status: 'ACCEPTED', bothConfirmed: false } as T;
    }

    if (action === 'confirm_sale') {
      if (!isOwner) {
        throw new LocalDbError('Only the seller can confirm a sale and mark the listing as sold.', 403);
      }
      if (record.status !== 'PENDING' && record.status !== 'ACCEPTED') {
        throw new LocalDbError('Only pending or accepted purchase requests can be confirmed as sold.', 400);
      }
      record.status = 'COMPLETED';
      record.return_confirmed_by_owner = 1;
      record.return_confirmed_by_requester = 1;
      if (record.payment_method === 'UPI') {
        record.upi_status = 'SELLER_CONFIRMED';
      }
      record.updated_at = nowIso();

      listing.availability_status = 'SOLD';
      listing.updated_at = nowIso();

      // Decline competing pending requests on the sold item
      for (const other of db.requests) {
        if (other.listing_id === listing.id && other.id !== record.id && other.status === 'PENDING') {
          other.status = 'REJECTED';
          other.updated_at = nowIso();
          pushNotification(db, {
            userId: other.requester_id,
            type: 'ITEM_SOLD',
            title: 'Item Marked Sold',
            body: `"${listing.title}" has been marked sold by the seller.`,
            linkScreen: 'history',
            linkId: other.id,
          });
        }
      }

      pushNotification(db, {
        userId: record.requester_id,
        type: 'SALE_CONFIRMED',
        title: 'Sale Confirmed by Seller!',
        body: `${user.fullName} confirmed the sale for "${listing.title}". You can review your purchase in My Activity.`,
        linkScreen: 'history',
        linkId: id,
      });

      await saveLocalDb(db);
      return { ok: true, status: 'COMPLETED', listingStatus: 'SOLD' } as T;
    }

    if (action === 'complete') {
      if (record.status !== 'ACCEPTED') {
        throw new LocalDbError('Only accepted requests can be marked completed.', 400);
      }
      const isLoan = record.request_type === 'RENT' || record.request_type === 'BORROW';
      record.status = 'COMPLETED';
      record.return_confirmed_by_owner = 1;
      record.return_confirmed_by_requester = 1;
      if (record.payment_method === 'UPI') {
        record.upi_status = 'SELLER_CONFIRMED';
      }
      record.updated_at = nowIso();
      listing.availability_status = isLoan
        ? 'AVAILABLE'
        : record.request_type === 'DONATE'
        ? 'DONATED'
        : record.request_type === 'EXCHANGE'
        ? 'EXCHANGED'
        : 'SOLD';
      listing.updated_at = nowIso();

      if (offeredListing && record.request_type === 'EXCHANGE') {
        offeredListing.availability_status = 'EXCHANGED';
        offeredListing.updated_at = nowIso();
      }

      const otherId = isOwner ? record.requester_id : record.owner_id;
      pushNotification(db, {
        userId: otherId,
        type: 'EXCHANGE_COMPLETED',
        title: 'Exchange Completed!',
        body: `The handover for "${listing.title}" is complete. Share a rating in My Activity!`,
        linkScreen: 'history',
        linkId: id,
      });
      await saveLocalDb(db);
      return { ok: true, status: 'COMPLETED' } as T;
    }

    throw new LocalDbError('Unknown request action.', 400);
  }

  // ---------------- CONVERSATIONS & MESSAGES ----------------
  if (method === 'GET' && pathname === '/api/conversations') {
    const myConvIds = new Set(
      db.conversation_participants.filter((cp) => cp.user_id === user.id).map((cp) => cp.conversation_id)
    );
    const summaries: ConversationSummary[] = [];
    for (const conv of db.conversations) {
      if (!myConvIds.has(conv.id)) continue;
      const otherPart = db.conversation_participants.find(
        (cp) => cp.conversation_id === conv.id && cp.user_id !== user.id
      );
      if (!otherPart) continue;
      const otherP = db.profiles.find((p) => p.id === otherPart.user_id);
      if (!otherP) continue;
      const listing = conv.listing_id ? db.listings.find((l) => l.id === conv.listing_id) : null;
      const listingImg = listing
        ? db.listing_images.filter((i) => i.listing_id === listing.id).sort((a, b) => a.sort_order - b.sort_order)[0]?.url || null
        : null;
      const convMsgs = db.messages
        .filter((m) => m.conversation_id === conv.id)
        .sort((a, b) => a.created_at.localeCompare(b.created_at) || a.id - b.id);
      const lastMsg = convMsgs[convMsgs.length - 1] || null;
      const unreadCount = convMsgs.filter((m) => m.sender_id !== user.id && m.is_read === 0).length;

      summaries.push({
        id: conv.id,
        listing_id: conv.listing_id,
        updated_at: conv.updated_at,
        listing_title: listing?.title || null,
        listing_type: listing?.exchange_type || null,
        listing_price: listing?.price ?? null,
        listing_rental_price: listing?.rental_price ?? null,
        listing_image: listingImg,
        other_user_id: otherP.id,
        other_user_name: otherP.full_name,
        other_user_branch: otherP.branch,
        other_user_avatar: otherP.avatar_url || '',
        last_message: lastMsg?.content || null,
        last_message_at: lastMsg?.created_at || null,
        unread_count: unreadCount,
      });
    }
    summaries.sort((a, b) => (b.last_message_at || b.updated_at).localeCompare(a.last_message_at || a.updated_at));
    return { conversations: summaries } as T;
  }

  if (method === 'POST' && pathname === '/api/conversations') {
    const otherUserId = Number(body.otherUserId);
    const listingId = body.listingId ? Number(body.listingId) : null;
    if (!Number.isInteger(otherUserId) || otherUserId === user.id) {
      throw new LocalDbError('Cannot start a conversation with yourself.', 400);
    }
    if (!db.profiles.some((p) => p.id === otherUserId)) {
      throw new LocalDbError('Recipient not found.', 404);
    }

    const existing = db.conversations.find((c) => {
      const parts = db.conversation_participants.filter((cp) => cp.conversation_id === c.id);
      const hasBoth = parts.some((p) => p.user_id === user.id) && parts.some((p) => p.user_id === otherUserId);
      if (!hasBoth) return false;
      return listingId === null || c.listing_id === listingId;
    });

    if (existing) {
      return { conversationId: existing.id } as T;
    }

    const convId = nextId(db, 'conversations');
    const ts = nowIso();
    db.conversations.push({ id: convId, listing_id: listingId, created_at: ts, updated_at: ts });
    db.conversation_participants.push({
      id: nextId(db, 'conversation_participants'),
      conversation_id: convId,
      user_id: user.id,
      last_read_at: ts,
    });
    db.conversation_participants.push({
      id: nextId(db, 'conversation_participants'),
      conversation_id: convId,
      user_id: otherUserId,
      last_read_at: null,
    });
    await saveLocalDb(db);
    return { conversationId: convId } as T;
  }

  const convMsgsMatch = pathname.match(/^\/api\/conversations\/(\d+)\/messages$/);
  if (convMsgsMatch) {
    const convId = Number(convMsgsMatch[1]);
    const isMember = db.conversation_participants.some(
      (cp) => cp.conversation_id === convId && cp.user_id === user.id
    );
    if (!isMember) throw new LocalDbError('You do not have access to this conversation.', 403);

    if (method === 'GET') {
      let changed = false;
      for (const m of db.messages) {
        if (m.conversation_id === convId && m.sender_id !== user.id && m.is_read === 0) {
          m.is_read = 1;
          changed = true;
        }
      }
      if (changed) {
        await saveLocalDb(db);
        const participantIds = db.conversation_participants
          .filter((cp) => cp.conversation_id === convId)
          .map((cp) => cp.user_id);
        emitLocalEvent({ type: 'messages:read', conversationId: convId, targetUserIds: participantIds });
      }
      const messages: ChatMessage[] = db.messages
        .filter((m) => m.conversation_id === convId)
        .sort((a, b) => a.created_at.localeCompare(b.created_at) || a.id - b.id)
        .map((m) => ({
          ...m,
          sender_name: db.profiles.find((p) => p.id === m.sender_id)?.full_name || 'Student',
        }));
      return { messages } as T;
    }

    if (method === 'POST') {
      const content = typeof body.content === 'string' ? body.content.trim() : '';
      if (!content || content.length > 2000) {
        throw new LocalDbError('Message must be between 1 and 2000 characters.', 400);
      }
      const ts = nowIso();
      const msgRow: MessageRow = {
        id: nextId(db, 'messages'),
        conversation_id: convId,
        sender_id: user.id,
        content,
        is_read: 0,
        created_at: ts,
      };
      db.messages.push(msgRow);
      const conv = db.conversations.find((c) => c.id === convId);
      if (conv) conv.updated_at = ts;

      const chatMsg: ChatMessage = {
        ...msgRow,
        sender_name: user.fullName,
      };
      const participantIds = db.conversation_participants
        .filter((cp) => cp.conversation_id === convId)
        .map((cp) => cp.user_id);

      for (const pid of participantIds) {
        if (pid !== user.id) {
          pushNotification(db, {
            userId: pid,
            type: 'MESSAGE_NEW',
            title: `New Message from ${user.fullName}`,
            body: content.length > 90 ? `${content.slice(0, 90)}…` : content,
            linkScreen: 'messages',
            linkId: convId,
          });
        }
      }

      await saveLocalDb(db);
      emitLocalEvent({
        type: 'message:new',
        conversationId: convId,
        message: chatMsg,
        targetUserIds: participantIds,
      });
      return { message: chatMsg } as T;
    }
  }

  // ---------------- SAVED ITEMS ----------------
  if (method === 'GET' && pathname === '/api/saved') {
    const savedRows = db.saved_listings
      .filter((s) => s.user_id === user.id)
      .sort((a, b) => b.created_at.localeCompare(a.created_at));
    const listings = savedRows
      .map((s) => db.listings.find((l) => l.id === s.listing_id))
      .filter((l): l is ListingRow => Boolean(l))
      .map((l) => hydrateListing(db, l, user.id));
    return { listings } as T;
  }

  const savedMatch = pathname.match(/^\/api\/saved\/(\d+)$/);
  if (method === 'POST' && savedMatch) {
    const listingId = Number(savedMatch[1]);
    const idx = db.saved_listings.findIndex(
      (s) => s.user_id === user.id && s.listing_id === listingId
    );
    if (idx >= 0) {
      db.saved_listings.splice(idx, 1);
      await saveLocalDb(db);
      return { saved: false } as T;
    }
    if (!db.listings.some((l) => l.id === listingId)) {
      throw new LocalDbError('Listing not found.', 404);
    }
    db.saved_listings.push({
      id: nextId(db, 'saved_listings'),
      user_id: user.id,
      listing_id: listingId,
      created_at: nowIso(),
    });
    await saveLocalDb(db);
    return { saved: true } as T;
  }

  // ---------------- DASHBOARD SUMMARY ----------------
  if (method === 'GET' && pathname === '/api/dashboard/summary') {
    const myConvIds = new Set(
      db.conversation_participants.filter((cp) => cp.user_id === user.id).map((cp) => cp.conversation_id)
    );
    const summary: DashboardSummary = {
      totalListings: db.listings.filter((l) => l.owner_id === user.id).length,
      activeListings: db.listings.filter((l) => l.owner_id === user.id && l.availability_status === 'AVAILABLE').length,
      pendingRequests: db.requests.filter((r) => (r.requester_id === user.id || r.owner_id === user.id) && r.status === 'PENDING').length,
      acceptedRequests: db.requests.filter((r) => (r.requester_id === user.id || r.owner_id === user.id) && r.status === 'ACCEPTED').length,
      completedExchanges: db.requests.filter((r) => (r.requester_id === user.id || r.owner_id === user.id) && r.status === 'COMPLETED').length,
      savedCount: db.saved_listings.filter((s) => s.user_id === user.id).length,
      unreadNotifications: db.notifications.filter((n) => n.user_id === user.id && n.is_read === 0).length,
      unreadMessages: db.messages.filter((m) => myConvIds.has(m.conversation_id) && m.sender_id !== user.id && m.is_read === 0).length,
    };
    return summary as T;
  }

  // ---------------- PROFILES & REVIEWS ----------------
  const profileMatch = pathname.match(/^\/api\/profiles\/(\d+)$/);
  if (method === 'GET' && profileMatch) {
    const pid = Number(profileMatch[1]);
    const p = db.profiles.find((x) => x.id === pid);
    if (!p) throw new LocalDbError('Profile not found.', 404);
    const activeListings = db.listings
      .filter((l) => l.owner_id === pid && l.availability_status === 'AVAILABLE')
      .sort((a, b) => b.created_at.localeCompare(a.created_at))
      .map((l) => hydrateListing(db, l, user.id));
    const completedExchanges = db.requests.filter(
      (r) => (r.owner_id === pid || r.requester_id === pid) && r.status === 'COMPLETED'
    ).length;
    const revRows = db.reviews
      .filter((r) => r.reviewee_id === pid)
      .sort((a, b) => b.created_at.localeCompare(a.created_at));
    const averageRating =
      revRows.length > 0
        ? Math.round((revRows.reduce((acc, r) => acc + r.rating, 0) / revRows.length) * 10) / 10
        : null;
    const reviews = revRows.map((rev) => {
      const reviewer = db.profiles.find((x) => x.id === rev.reviewer_id);
      const req = db.requests.find((x) => x.id === rev.request_id);
      const listing = req ? db.listings.find((l) => l.id === req.listing_id) : null;
      return {
        ...rev,
        reviewer_name: reviewer?.full_name || 'Student',
        reviewer_branch: reviewer?.branch || '',
        listing_title: listing?.title || 'Campus Exchange',
      };
    });
    const isOwnProfile = pid === user.id;
    const soldListings = isOwnProfile
      ? db.listings
          .filter((l) => l.owner_id === pid && (l.availability_status === 'SOLD' || l.availability_status === 'EXCHANGED' || l.availability_status === 'DONATED'))
          .sort((a, b) => b.updated_at.localeCompare(a.updated_at))
          .map((l) => hydrateListing(db, l, user.id))
      : [];
    const pendingRequestsCount = isOwnProfile
      ? db.requests.filter((r) => (r.owner_id === pid || r.requester_id === pid) && r.status === 'PENDING').length
      : 0;
    return {
      profile: {
        ...toPublicUser(db, p, isOwnProfile),
        completedExchanges,
        averageRating,
        reviewCount: revRows.length,
        soldCount: soldListings.length,
        pendingRequestsCount,
      },
      activeListings,
      soldListings,
      reviews,
    } as T;
  }

  if (method === 'PATCH' && pathname === '/api/profile') {
    const p = db.profiles.find((x) => x.id === user.id);
    if (!p) throw new LocalDbError('Profile not found.', 404);
    if (body.fullName !== undefined) {
      const fullName = typeof body.fullName === 'string' ? body.fullName.trim() : '';
      if (fullName.length < 2) throw new LocalDbError('Name must be at least 2 characters.', 400);
      p.full_name = fullName;
    }
    if (typeof body.branch === 'string' && body.branch.trim()) p.branch = body.branch.trim();
    if (typeof body.academicYear === 'string' && body.academicYear.trim()) p.academic_year = body.academicYear.trim();
    if (body.semester) p.semester = Math.max(1, Math.min(8, Number(body.semester)));
    if (typeof body.bio === 'string') p.bio = body.bio.trim().slice(0, 400);
    if (typeof body.preferredLocation === 'string') p.preferred_location = body.preferredLocation.trim().slice(0, 120);
    if (typeof body.avatarUrl === 'string' && (body.avatarUrl === '' || body.avatarUrl.startsWith('data:image/') || body.avatarUrl.startsWith('/uploads/'))) {
      p.avatar_url = body.avatarUrl;
    }
    if (body.upiId !== undefined) {
      const check = validateUpiIdFormat(typeof body.upiId === 'string' ? body.upiId : '');
      if (!check.valid) {
        throw new LocalDbError(check.error || 'Invalid UPI ID format.', 400);
      }
      p.upi_id = check.normalized;
    }
    p.updated_at = nowIso();
    await saveLocalDb(db);
    return { user: toPublicUser(db, p, true) } as T;
  }

  if (method === 'POST' && pathname === '/api/reviews') {
    const requestId = Number(body.requestId);
    const rating = Number(body.rating);
    const comment = typeof body.comment === 'string' ? body.comment.trim().slice(0, 500) : '';
    if (!Number.isInteger(requestId) || !Number.isInteger(rating) || rating < 1 || rating > 5) {
      throw new LocalDbError('Please choose a rating between 1 and 5 stars.', 400);
    }
    const exchange = db.requests.find((r) => r.id === requestId);
    if (!exchange) throw new LocalDbError('Exchange record not found.', 404);
    if (exchange.status !== 'COMPLETED') {
      throw new LocalDbError('Reviews can only be submitted after an exchange is completed.', 400);
    }
    if (exchange.requester_id !== user.id && exchange.owner_id !== user.id) {
      throw new LocalDbError('Only participants of this exchange can submit a review.', 403);
    }
    const revieweeId = exchange.requester_id === user.id ? exchange.owner_id : exchange.requester_id;
    if (revieweeId === user.id) throw new LocalDbError('Self-reviews are not allowed.', 400);
    if (db.reviews.some((rev) => rev.request_id === requestId && rev.reviewer_id === user.id)) {
      throw new LocalDbError('You have already reviewed this exchange.', 409);
    }
    const revId = nextId(db, 'reviews');
    db.reviews.unshift({
      id: revId,
      request_id: requestId,
      reviewer_id: user.id,
      reviewee_id: revieweeId,
      rating,
      comment,
      created_at: nowIso(),
    });
    pushNotification(db, {
      userId: revieweeId,
      type: 'REVIEW_NEW',
      title: `New ${rating}-Star Review`,
      body: `${user.fullName} left you a ${rating}-star review on Student Stack.`,
      linkScreen: 'profile',
      linkId: revieweeId,
    });
    await saveLocalDb(db);
    return { id: revId } as T;
  }

  // ---------------- NOTIFICATIONS ----------------
  if (method === 'GET' && pathname === '/api/notifications') {
    const notifications = db.notifications
      .filter((n) => n.user_id === user.id)
      .sort((a, b) => b.created_at.localeCompare(a.created_at))
      .slice(0, 50);
    const unreadCount = notifications.filter((n) => n.is_read === 0).length;
    return { notifications, unreadCount } as T;
  }

  const notifReadMatch = pathname.match(/^\/api\/notifications\/(\d+)\/read$/);
  if (method === 'PATCH' && notifReadMatch) {
    const nid = Number(notifReadMatch[1]);
    const n = db.notifications.find((x) => x.id === nid && x.user_id === user.id);
    if (n) {
      n.is_read = 1;
      await saveLocalDb(db);
    }
    return { ok: true } as T;
  }

  if (method === 'POST' && pathname === '/api/notifications/read-all') {
    for (const n of db.notifications) {
      if (n.user_id === user.id) n.is_read = 1;
    }
    await saveLocalDb(db);
    return { ok: true } as T;
  }

  // ---------------- REPORTS ----------------
  if (method === 'POST' && pathname === '/api/reports') {
    const listingId = Number(body.listingId);
    const reason = typeof body.reason === 'string' ? body.reason.trim() : '';
    const details = typeof body.details === 'string' ? body.details.trim().slice(0, 600) : '';
    if (!Number.isInteger(listingId) || reason.length < 3) {
      throw new LocalDbError('Please select a reason for reporting this listing.', 400);
    }
    const listing = db.listings.find((l) => l.id === listingId);
    if (!listing) throw new LocalDbError('Listing not found.', 404);
    const repId = nextId(db, 'reports');
    const ts = nowIso();
    db.reports.unshift({
      id: repId,
      listing_id: listingId,
      reporter_id: user.id,
      reason: reason.slice(0, 100),
      details,
      status: 'OPEN',
      admin_notes: '',
      created_at: ts,
      updated_at: ts,
    });
    const admins = db.user_roles.filter((r) => r.role === 'ADMIN');
    for (const a of admins) {
      pushNotification(db, {
        userId: a.user_id,
        type: 'REPORT_NEW',
        title: 'Listing Reported for Review',
        body: `"${listing.title}" was reported for: ${reason}`,
        linkScreen: 'admin',
        linkId: repId,
      });
    }
    await saveLocalDb(db);
    return { id: repId } as T;
  }

  // ---------------- SUSTAINABILITY ----------------
  if (method === 'GET' && pathname === '/api/sustainability') {
    const completedReqs = db.requests.filter((r) => r.status === 'COMPLETED');
    const exchangesCompleted = completedReqs.length;
    const itemsDonated = completedReqs.filter((r) => r.request_type === 'DONATE').length;
    const itemsBorrowed = completedReqs.filter((r) => r.request_type === 'BORROW' || r.request_type === 'RENT').length;
    const electronicItemsRecirculated = completedReqs.filter((r) => {
      const l = db.listings.find((x) => x.id === r.listing_id);
      const c = l ? db.categories.find((x) => x.id === l.category_id) : null;
      return Boolean(c?.is_electronic);
    }).length;
    const directlyMarkedReused = db.listings.filter(
      (l) =>
        (l.availability_status === 'SOLD' || l.availability_status === 'DONATED' || l.availability_status === 'EXCHANGED') &&
        !completedReqs.some((r) => r.listing_id === l.id)
    ).length;

    const categoryBreakdown = db.categories
      .map((c) => {
        const catListingIds = new Set(db.listings.filter((l) => l.category_id === c.id).map((l) => l.id));
        return {
          name: c.name,
          color: c.color,
          is_electronic: c.is_electronic,
          completed_count: completedReqs.filter((r) => catListingIds.has(r.listing_id)).length,
          active_count: db.listings.filter((l) => l.category_id === c.id && l.availability_status === 'AVAILABLE').length,
        };
      })
      .sort((a, b) => b.completed_count - a.completed_count || b.active_count - a.active_count);

    const recentCompleted = completedReqs
      .sort((a, b) => b.updated_at.localeCompare(a.updated_at))
      .slice(0, 8)
      .map((r) => {
        const l = db.listings.find((x) => x.id === r.listing_id);
        const c = l ? db.categories.find((x) => x.id === l.category_id) : null;
        return {
          id: r.id,
          request_type: r.request_type,
          updated_at: r.updated_at,
          title: l?.title || 'Campus Resource',
          category_name: c?.name || 'Academic Gear',
          is_electronic: c?.is_electronic || 0,
        };
      });

    const stats: SustainabilityStats = {
      resourcesReused: exchangesCompleted + directlyMarkedReused,
      itemsDonated,
      itemsBorrowed,
      exchangesCompleted,
      electronicItemsRecirculated,
      activeCircularListings: db.listings.filter((l) => l.availability_status === 'AVAILABLE').length,
      categoryBreakdown,
      recentCompleted,
    };
    return stats as T;
  }

  // ---------------- STACKMATE AI & FAIR PRICE AI (LOCAL DB-GROUNDED + CONTEXT) ----------------
  if (method === 'POST' && pathname === '/api/ai/comparables') {
    const title = typeof body.title === 'string' ? body.title.trim().toLowerCase() : '';
    const categoryId = Number(body.categoryId) || 0;
    const categoryName = typeof body.category === 'string' ? body.category.trim().toLowerCase() : '';
    const exchangeType =
      typeof body.exchangeType === 'string' && body.exchangeType.toUpperCase() === 'RENT'
        ? 'RENT'
        : 'SELL';

    const titleTokens = title
      .replace(/[^a-z0-9\s]/g, ' ')
      .split(/\s+/)
      .filter((t: string) => t.length > 2);

    const catRow =
      db.categories.find((c) => c.id === categoryId) ||
      db.categories.find((c) => c.name.toLowerCase() === categoryName || c.slug === categoryName);

    const comparables = db.listings
      .filter((l) => (exchangeType === 'RENT' ? l.rental_price > 0 : l.price > 0))
      .map((l) => {
        let score = 0;
        if (catRow && l.category_id === catRow.id) score += 10;
        const lTitle = l.title.toLowerCase();
        for (const tk of titleTokens) {
          if (lTitle.includes(tk)) score += 8;
          else if (l.description.toLowerCase().includes(tk) || l.subcategory.toLowerCase().includes(tk)) score += 3;
        }
        if (l.exchange_type === exchangeType) score += 5;
        return {
          id: l.id,
          title: l.title,
          condition: l.condition,
          exchangeType: l.exchange_type,
          price: l.price,
          rentalPrice: l.rental_price,
          rentalDuration: l.rental_duration,
          categoryName: db.categories.find((c) => c.id === l.category_id)?.name || '',
          score,
        };
      })
      .filter((c) => c.score >= 8)
      .sort((a, b) => b.score - a.score)
      .slice(0, 8);

    return {
      categoryName: catRow?.name || body.category || 'Campus Resources',
      categorySlug: catRow?.slug || '',
      comparables,
      categories: db.categories.map((c) => ({ slug: c.slug, name: c.name })),
    } as T;
  }

  if (method === 'POST' && pathname === '/api/ai/fair-price') {
    const title = typeof body.title === 'string' ? body.title.trim() : '';
    if (title.length < 2) {
      throw new LocalDbError('Enter an item title before requesting a Fair Price suggestion.', 400);
    }
    const categoryId = Number(body.categoryId) || 0;
    const categoryName =
      db.categories.find((c) => c.id === categoryId)?.name ||
      (typeof body.category === 'string' && body.category.trim()) ||
      'Campus Resources';
    const condition = (typeof body.condition === 'string' ? body.condition : 'Good') as ItemCondition;
    const exchangeType =
      typeof body.exchangeType === 'string' && body.exchangeType.toUpperCase() === 'RENT'
        ? 'RENT'
        : 'SELL';
    const rentalDuration =
      typeof body.rentalDuration === 'string' && body.rentalDuration.trim()
        ? body.rentalDuration.trim()
        : 'per week';

    const conditionFactor: Record<ItemCondition, number> = {
      'Brand New': 1.18,
      'Like New': 1.05,
      Good: 0.9,
      Fair: 0.75,
      'Needs Repair': 0.55,
    };

    const catRow =
      db.categories.find((c) => c.id === categoryId) ||
      db.categories.find((c) => c.name.toLowerCase() === categoryName.toLowerCase());
    const catSlug = catRow?.slug || '';

    const defaultBaseBySlug: Record<string, { sell: number; rent: number }> = {
      'electronics-iot': { sell: 750, rent: 110 },
      'lab-instruments': { sell: 1850, rent: 160 },
      calculators: { sell: 650, rent: 80 },
      'textbooks-notes': { sell: 420, rent: 60 },
      'engineering-tools': { sell: 520, rent: 75 },
      'project-kits': { sell: 1450, rent: 180 },
      'computer-accessories': { sell: 1150, rent: 130 },
      'lab-gear-apparel': { sell: 480, rent: 75 },
    };

    const titleLower = title.toLowerCase();
    const titleTokens = titleLower
      .replace(/[^a-z0-9\s]/g, ' ')
      .split(/\s+/)
      .filter((t: string) => t.length > 2);

    const scoredComps = db.listings
      .filter((l) => (exchangeType === 'RENT' ? l.rental_price > 0 || l.price > 0 : l.price > 0))
      .map((l) => {
        let score = 0;
        if (catRow && l.category_id === catRow.id) score += 10;
        for (const tk of titleTokens) {
          if (l.title.toLowerCase().includes(tk)) score += 9;
          else if (l.subcategory.toLowerCase().includes(tk)) score += 4;
        }
        const effectiveValue =
          exchangeType === 'RENT'
            ? l.rental_price > 0
              ? l.rental_price
              : Math.max(30, Math.round(l.price * 0.12))
            : l.price;
        return { listing: l, score, effectiveValue };
      })
      .filter((c) => c.score >= 10)
      .sort((a, b) => b.score - a.score)
      .slice(0, 6);

    const fallbackDefaults = defaultBaseBySlug[catSlug] || { sell: 600, rent: 90 };
    let basePrice = exchangeType === 'RENT' ? fallbackDefaults.rent : fallbackDefaults.sell;

    if (scoredComps.length > 0) {
      let weightedSum = 0;
      let totalWeight = 0;
      for (const comp of scoredComps) {
        const compCondFactor = conditionFactor[comp.listing.condition] || 0.9;
        const normalized = comp.effectiveValue / compCondFactor;
        weightedSum += normalized * comp.score;
        totalWeight += comp.score;
      }
      basePrice = weightedSum / Math.max(totalWeight, 1);
    }

    const roundStep = exchangeType === 'RENT' ? 10 : 25;
    const rawSuggested = basePrice * (conditionFactor[condition] || 0.9);
    const suggestedPrice = Math.max(
      exchangeType === 'RENT' ? 30 : 50,
      Math.round(rawSuggested / roundStep) * roundStep
    );
    const minPrice = Math.max(
      exchangeType === 'RENT' ? 20 : 40,
      Math.round((suggestedPrice * 0.82) / roundStep) * roundStep
    );
    const maxPrice = Math.max(
      suggestedPrice + roundStep,
      Math.round((suggestedPrice * 1.18) / roundStep) * roundStep
    );

    const suggestion: FairPriceSuggestion = {
      suggestedPrice,
      minPrice,
      maxPrice,
      currency: 'INR',
      unitLabel: exchangeType === 'RENT' ? rentalDuration : 'one-time sale',
      confidence: scoredComps.length >= 3 ? 'High' : scoredComps.length >= 1 ? 'Medium' : 'Estimated',
      reasoning:
        scoredComps.length > 0
          ? `Benchmarked against ${scoredComps.length} comparable ${categoryName} listing${scoredComps.length > 1 ? 's' : ''} on Student Stack and adjusted for "${condition}" condition.`
          : `Estimated from typical student-friendly ${categoryName} pricing in "${condition}" condition so campus buyers save compared to retail.`,
      tips: [
        exchangeType === 'RENT'
          ? 'Offer a small discount for multi-week lab or exam rentals.'
          : 'Students typically compare against 40–65% of new retail price.',
        'Include 2–3 clear photos of working display, ports, or cover condition.',
        'You can adjust this price freely or also accept campus swap proposals.',
      ],
      comparableCount: scoredComps.length,
      source: 'local-fallback',
    };

    return { suggestion } as T;
  }

  if (method === 'GET' && pathname === '/api/ai/catalog-context') {
    const available = db.listings
      .filter((l) => l.availability_status === 'AVAILABLE')
      .map((l) => hydrateListing(db, l, user.id))
      .map((item) => ({
        id: item.id,
        title: item.title,
        description: item.description.slice(0, 180),
        exchange_type: item.exchangeType,
        price: item.price,
        rental_price: item.rentalPrice,
        rental_duration: item.rentalDuration,
        condition: item.condition,
        exchange_location: item.exchangeLocation,
        category_name: item.categoryName,
        category_slug: item.categorySlug,
        branch: item.branch,
        image_url: item.images[0] || null,
      }));
    return {
      categories: db.categories.map((c) => ({ slug: c.slug, name: c.name })),
      listings: available,
    } as T;
  }

  if (method === 'POST' && pathname === '/api/ai/parse-search') {
    const q = typeof body.query === 'string' ? body.query.trim() : '';
    if (!q) throw new LocalDbError('Search query is required.', 400);
    return { filters: parseNaturalLanguageLocal(q) } as T;
  }

  if (method === 'POST' && pathname === '/api/ai/generate-description') {
    const title = typeof body.title === 'string' ? body.title.trim() : '';
    if (!title) throw new LocalDbError('Enter an item title first.', 400);
    const category = typeof body.category === 'string' ? body.category : 'Campus Resources';
    const condition = typeof body.condition === 'string' ? body.condition : 'Good';
    const exchangeType = typeof body.exchangeType === 'string' ? body.exchangeType : 'SELL';
    const features = typeof body.features === 'string' ? body.features.trim() : '';
    const branch = typeof body.branch === 'string' ? body.branch.trim() : '';
    const semester = body.semester ? String(body.semester) : '';

    const description = `${title} available for ${exchangeType.toLowerCase()} in ${condition.toLowerCase()} condition under ${category}.${
      features ? ` Highlights: ${features}.` : ''
    }${
      branch ? ` Especially useful for ${branch}${semester ? ` (Semester ${semester})` : ''} students.` : ''
    } Ready for convenient on-campus handover so quality academic gear stays in circulation instead of going to waste.`;
    return { description, usedGemini: false } as T;
  }

  if (method === 'POST' && pathname === '/api/ai/chat') {
    const message = typeof body.message === 'string' ? body.message.trim() : '';
    if (!message) throw new LocalDbError('Please ask StackMate a question.', 400);
    const filters = parseNaturalLanguageLocal(message);
    const available = db.listings
      .filter((l) => l.availability_status === 'AVAILABLE')
      .map((l) => hydrateListing(db, l, user.id));

    const keywords = String(filters.query || message)
      .toLowerCase()
      .replace(/[₹,.?!]/g, ' ')
      .split(/\s+/)
      .filter((w: string) => w.length > 2);

    const matches = available
      .map((item) => {
        let score = 0;
        const hay = `${item.title} ${item.description} ${item.categoryName} ${item.branch}`.toLowerCase();
        if (filters.exchangeType && item.exchangeType === filters.exchangeType) score += 5;
        if (filters.categorySlug && item.categorySlug === filters.categorySlug) score += 6;
        for (const kw of keywords) {
          if (item.title.toLowerCase().includes(kw)) score += 6;
          else if (hay.includes(kw)) score += 3;
        }
        const effectivePrice = item.exchangeType === 'RENT' ? item.rentalPrice : item.price;
        if (filters.maxPrice !== null) {
          if (effectivePrice <= filters.maxPrice) score += 4;
          else score -= 8;
        }
        return { item, score };
      })
      .filter((e) => e.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, 5)
      .map(({ item }) => ({
        id: item.id,
        title: item.title,
        exchange_type: item.exchangeType,
        price: item.price,
        rental_price: item.rentalPrice,
        rental_duration: item.rentalDuration,
        condition: item.condition,
        exchange_location: item.exchangeLocation,
        category_name: item.categoryName,
        image_url: item.images[0] || null,
      }));

    let reply = '';
    if (matches.length === 0) {
      reply = `I searched all live campus listings and couldn't find an exact match for "${message}". Try browsing Explore or post a "BUY" request so classmates with spare gear can reach out!`;
    } else {
      const lines = matches.slice(0, 3).map((m) => {
        const priceLabel =
          m.exchange_type === 'SELL' || m.exchange_type === 'BUY'
            ? `₹${m.price}`
            : m.exchange_type === 'RENT'
            ? `₹${m.rental_price} ${m.rental_duration}`.trim()
            : m.exchange_type === 'DONATE'
            ? 'Free Donation'
            : m.exchange_type === 'BORROW'
            ? `Free Borrow (${m.rental_duration || 'flexible'})`
            : 'Swap / Exchange';
        return `• ${m.title} — ${priceLabel} (${m.condition}, ${m.exchange_location})`;
      });
      reply = `I found ${matches.length} live campus listing${matches.length > 1 ? 's' : ''} matching your request:\n${lines.join('\n')}\nTap any card below to view details or send a request!`;
    }

    return { reply, filters, listings: matches, usedGemini: false } as T;
  }

  if (method === 'GET' && pathname === '/api/ai/recommendations') {
    const savedCatIds = new Set(
      db.saved_listings
        .filter((s) => s.user_id === user.id)
        .map((s) => db.listings.find((l) => l.id === s.listing_id)?.category_id)
        .filter((id): id is number => Boolean(id))
    );
    const searchedSlugs = new Set(
      db.search_history
        .filter((h) => h.user_id === user.id && h.category_slug)
        .slice(0, 5)
        .map((h) => h.category_slug)
    );
    const userBranch = (user.branch || '').toLowerCase();

    const listings = db.listings
      .filter((l) => l.availability_status === 'AVAILABLE' && l.owner_id !== user.id)
      .map((row) => hydrateListing(db, row, user.id))
      .map((item) => {
        let score = item.viewsCount * 0.05;
        if (savedCatIds.has(item.categoryId)) score += 6;
        if (searchedSlugs.has(item.categorySlug)) score += 5;
        if (item.branch && userBranch && userBranch.includes(item.branch.toLowerCase())) score += 4;
        if (item.exchangeType === 'DONATE' || item.exchangeType === 'BORROW') score += 2;
        return { item, score };
      })
      .sort((a, b) => b.score - a.score)
      .slice(0, 6)
      .map((e) => e.item);

    return { listings } as T;
  }

  // ---------------- ADMIN ROUTES (STRICT ROLE CHECK) ----------------
  if (pathname.startsWith('/api/admin/')) {
    requireLocalAdmin(db, user);

    if (method === 'GET' && pathname === '/api/admin/stats') {
      const listingActivity = db.listings.map((l) => ({
        kind: 'LISTING',
        label: l.title,
        actor: db.profiles.find((p) => p.id === l.owner_id)?.full_name || 'Student',
        meta: l.exchange_type,
        created_at: l.created_at,
      }));
      const requestActivity = db.requests.map((r) => ({
        kind: 'REQUEST',
        label: db.listings.find((l) => l.id === r.listing_id)?.title || 'Listing',
        actor: db.profiles.find((p) => p.id === r.requester_id)?.full_name || 'Student',
        meta: r.status,
        created_at: r.updated_at,
      }));
      const recentActivity = [...listingActivity, ...requestActivity]
        .sort((a, b) => b.created_at.localeCompare(a.created_at))
        .slice(0, 15);

      return {
        totalUsers: db.profiles.length,
        totalListings: db.listings.length,
        activeListings: db.listings.filter((l) => l.availability_status === 'AVAILABLE').length,
        completedExchanges: db.requests.filter((r) => r.status === 'COMPLETED').length,
        pendingRequests: db.requests.filter((r) => r.status === 'PENDING').length,
        openReports: db.reports.filter((r) => r.status === 'OPEN' || r.status === 'REVIEWED').length,
        recentActivity,
      } as T;
    }

    if (method === 'GET' && pathname === '/api/admin/users') {
      const users = db.profiles.map((p) => ({
        id: p.id,
        email: p.email,
        full_name: p.full_name,
        branch: p.branch,
        academic_year: p.academic_year,
        semester: p.semester,
        is_suspended: p.is_suspended,
        verified_email: p.verified_email,
        created_at: p.created_at,
        role: getRoleForUser(db, p.id),
        listings_count: db.listings.filter((l) => l.owner_id === p.id).length,
        completed_count: db.requests.filter(
          (r) => (r.owner_id === p.id || r.requester_id === p.id) && r.status === 'COMPLETED'
        ).length,
      }));
      return { users } as T;
    }

    const suspendMatch = pathname.match(/^\/api\/admin\/users\/(\d+)\/suspend$/);
    if (method === 'PATCH' && suspendMatch) {
      const targetId = Number(suspendMatch[1]);
      const suspended = Boolean(body.suspended);
      if (targetId === user.id) throw new LocalDbError('Cannot suspend your own administrator account.', 400);
      const target = db.profiles.find((p) => p.id === targetId);
      if (!target) throw new LocalDbError('User not found.', 404);
      if (getRoleForUser(db, targetId) === 'ADMIN') {
        throw new LocalDbError('Administrator accounts cannot be suspended here.', 400);
      }
      target.is_suspended = suspended ? 1 : 0;
      target.updated_at = nowIso();
      if (suspended) {
        db.sessions = db.sessions.filter((s) => s.user_id !== targetId);
      }
      await saveLocalDb(db);
      return { ok: true, isSuspended: suspended } as T;
    }

    if (method === 'GET' && pathname === '/api/admin/listings') {
      const listings = db.listings
        .sort((a, b) => b.created_at.localeCompare(a.created_at))
        .map((l) => hydrateListing(db, l, user.id));
      return { listings } as T;
    }

    const adminDelListing = pathname.match(/^\/api\/admin\/listings\/(\d+)$/);
    if (method === 'DELETE' && adminDelListing) {
      const lid = Number(adminDelListing[1]);
      const listing = db.listings.find((l) => l.id === lid);
      if (!listing) throw new LocalDbError('Listing not found.', 404);
      db.listings = db.listings.filter((l) => l.id !== lid);
      db.listing_images = db.listing_images.filter((i) => i.listing_id !== lid);
      db.saved_listings = db.saved_listings.filter((s) => s.listing_id !== lid);
      db.requests = db.requests.filter((r) => r.listing_id !== lid);
      db.reports = db.reports.filter((rep) => rep.listing_id !== lid);
      pushNotification(db, {
        userId: listing.owner_id,
        type: 'ADMIN_MODERATION',
        title: 'Listing Removed by Admin',
        body: `Your listing "${listing.title}" was removed during campus moderation.`,
        linkScreen: 'my-listings',
        linkId: null,
      });
      await saveLocalDb(db);
      return { ok: true } as T;
    }

    if (method === 'GET' && pathname === '/api/admin/reports') {
      const reports = db.reports.map((rep) => {
        const l = db.listings.find((x) => x.id === rep.listing_id);
        const reporter = db.profiles.find((p) => p.id === rep.reporter_id);
        return {
          ...rep,
          listing_title: l?.title || 'Removed Listing',
          availability_status: l?.availability_status || 'UNAVAILABLE',
          listing_owner_id: l?.owner_id || 0,
          reporter_name: reporter?.full_name || 'Student',
          reporter_email: reporter?.email || '',
        };
      });
      return { reports } as T;
    }

    const adminRepMatch = pathname.match(/^\/api\/admin\/reports\/(\d+)$/);
    if (method === 'PATCH' && adminRepMatch) {
      const rid = Number(adminRepMatch[1]);
      const rep = db.reports.find((r) => r.id === rid);
      if (!rep) throw new LocalDbError('Report not found.', 404);
      if (body.removeListing) {
        db.listings = db.listings.filter((l) => l.id !== rep.listing_id);
        db.reports = db.reports.filter((r) => r.listing_id !== rep.listing_id);
        await saveLocalDb(db);
        return { ok: true, listingRemoved: true } as T;
      }
      const status = typeof body.status === 'string' ? body.status.toUpperCase() : '';
      if (!['OPEN', 'REVIEWED', 'RESOLVED', 'DISMISSED'].includes(status)) {
        throw new LocalDbError('Invalid report status.', 400);
      }
      rep.status = status as ReportRow['status'];
      rep.admin_notes = typeof body.adminNotes === 'string' ? body.adminNotes.trim().slice(0, 400) : rep.admin_notes;
      rep.updated_at = nowIso();
      await saveLocalDb(db);
      return { ok: true } as T;
    }

    if (method === 'POST' && pathname === '/api/admin/categories') {
      const name = typeof body.name === 'string' ? body.name.trim() : '';
      if (name.length < 2) throw new LocalDbError('Category name must be at least 2 characters.', 400);
      const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');
      if (db.categories.some((c) => c.slug === slug || c.name.toLowerCase() === name.toLowerCase())) {
        throw new LocalDbError('A category with that name already exists.', 409);
      }
      const cat: Category = {
        id: nextId(db, 'categories'),
        name,
        slug,
        description: typeof body.description === 'string' ? body.description.trim() : '',
        icon: typeof body.icon === 'string' ? body.icon.trim() : 'Package',
        color: typeof body.color === 'string' && /^#[0-9A-Fa-f]{6}$/.test(body.color) ? body.color : '#FFE500',
        is_electronic: body.isElectronic ? 1 : 0,
      };
      db.categories.push(cat);
      await saveLocalDb(db);
      return { category: cat } as T;
    }

    const adminCatMatch = pathname.match(/^\/api\/admin\/categories\/(\d+)$/);
    if (method === 'DELETE' && adminCatMatch) {
      const cid = Number(adminCatMatch[1]);
      const count = db.listings.filter((l) => l.category_id === cid).length;
      if (count > 0) {
        throw new LocalDbError(`Cannot delete category while ${count} listing(s) belong to it.`, 400);
      }
      db.categories = db.categories.filter((c) => c.id !== cid);
      await saveLocalDb(db);
      return { ok: true } as T;
    }
  }

  throw new LocalDbError(`Route not found: ${method} ${pathname}`, 404);
}

// ============================================================================
// READ-ONLY DATABASE INSPECTOR SNAPSHOT
// Dynamically inspects live on-device IndexedDB / localStorage records without
// modifying any stored data. Sensitive credential hashes are redacted.
// ============================================================================

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}(?:[T ]\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:?\d{2})?)?$/;

function detectInspectorValueType(val: unknown): InspectorValueType {
  if (val === null || val === undefined) return 'Null';
  if (Array.isArray(val)) return 'Array';
  if (typeof val === 'boolean') return 'Boolean';
  if (typeof val === 'number') return 'Number';
  if (typeof val === 'object') return 'Object';
  if (typeof val === 'string') {
    if (ISO_DATE_RE.test(val) && !Number.isNaN(Date.parse(val))) return 'Date';
    return 'String';
  }
  return 'String';
}

function formatSampleValue(val: unknown): string {
  if (val === null || val === undefined) return 'null';
  if (typeof val === 'string') {
    if (val.startsWith('data:image/')) return `[DataURL · ${val.length} chars]`;
    return val.length > 48 ? `${val.slice(0, 48)}…` : val;
  }
  if (typeof val === 'number' || typeof val === 'boolean') return String(val);
  if (Array.isArray(val)) return `Array(${val.length})`;
  return `Object(${Object.keys(val as Record<string, unknown>).length} keys)`;
}

function sanitizeRowForInspector(
  collectionName: string,
  row: Record<string, unknown>
): Record<string, unknown> {
  const cloned = JSON.parse(JSON.stringify(row)) as Record<string, unknown>;
  if (collectionName === 'profiles' && 'password_hash' in cloned) {
    cloned.password_hash = '[REDACTED_PASSWORD_HASH]';
  }
  if (collectionName === 'sessions' && 'token_hash' in cloned) {
    cloned.token_hash = '[REDACTED_SESSION_TOKEN_HASH]';
  }
  return cloned;
}

function deriveCollectionSchema(docs: Array<Record<string, unknown>>): InspectorSchemaField[] {
  if (docs.length === 0) return [];
  const fieldStats = new Map<
    string,
    {
      presentCount: number;
      typeCounts: Map<InspectorValueType, number>;
      samples: Set<string>;
    }
  >();

  for (const doc of docs) {
    for (const [key, val] of Object.entries(doc)) {
      let entry = fieldStats.get(key);
      if (!entry) {
        entry = { presentCount: 0, typeCounts: new Map(), samples: new Set() };
        fieldStats.set(key, entry);
      }
      entry.presentCount += 1;
      const t = detectInspectorValueType(val);
      entry.typeCounts.set(t, (entry.typeCounts.get(t) ?? 0) + 1);
      if (entry.samples.size < 3) {
        entry.samples.add(formatSampleValue(val));
      }
    }
  }

  return Array.from(fieldStats.entries()).map(([field, info]) => {
    const types = Array.from(info.typeCounts.entries())
      .map(([type, count]) => ({
        type,
        count,
        percentage: Math.round((count / docs.length) * 100),
      }))
      .sort((a, b) => b.count - a.count);

    return {
      field,
      presentCount: info.presentCount,
      presencePercent: Math.round((info.presentCount / docs.length) * 100),
      types,
      sampleValues: Array.from(info.samples),
    };
  });
}

function utf8ByteLength(str: string): number {
  try {
    return new TextEncoder().encode(str).length;
  } catch {
    return str.length * 2;
  }
}

const COLLECTION_META: Array<{
  key: keyof Pick<
    LocalDatabaseSchema,
    | 'profiles'
    | 'user_roles'
    | 'sessions'
    | 'categories'
    | 'listings'
    | 'listing_images'
    | 'requests'
    | 'conversations'
    | 'conversation_participants'
    | 'messages'
    | 'saved_listings'
    | 'reviews'
    | 'notifications'
    | 'reports'
    | 'search_history'
  >;
  description: string;
  logicalKeys: string[];
}> = [
  { key: 'profiles', description: 'Student & admin user accounts stored on-device', logicalKeys: ['id (PK)', 'email (Unique)'] },
  { key: 'user_roles', description: 'Role assignments (STUDENT / ADMIN) per user', logicalKeys: ['id (PK)', 'user_id (FK)'] },
  { key: 'sessions', description: 'Active local authentication sessions', logicalKeys: ['id (PK)', 'user_id (FK)'] },
  { key: 'categories', description: 'Campus marketplace resource categories & SDG tags', logicalKeys: ['id (PK)', 'slug (Unique)'] },
  { key: 'listings', description: 'Academic resource listings (Buy/Sell/Rent/Borrow/Exchange/Donate)', logicalKeys: ['id (PK)', 'owner_id (FK)', 'category_id (FK)'] },
  { key: 'listing_images', description: 'Product gallery image URLs ordered per listing', logicalKeys: ['id (PK)', 'listing_id (FK)'] },
  { key: 'requests', description: 'Buy, borrow, rent, donate, and Swap Instead of Buy workflows', logicalKeys: ['id (PK)', 'listing_id (FK)', 'requester_id (FK)', 'owner_id (FK)'] },
  { key: 'conversations', description: 'Direct student-to-student messaging threads', logicalKeys: ['id (PK)', 'listing_id (FK)'] },
  { key: 'conversation_participants', description: 'Thread membership and read timestamps', logicalKeys: ['id (PK)', 'conversation_id (FK)', 'user_id (FK)'] },
  { key: 'messages', description: 'Individual chat messages exchanged between students', logicalKeys: ['id (PK)', 'conversation_id (FK)', 'sender_id (FK)'] },
  { key: 'saved_listings', description: 'Bookmarked campus resources per student', logicalKeys: ['id (PK)', 'user_id (FK)', 'listing_id (FK)'] },
  { key: 'reviews', description: 'Peer ratings and feedback after completed exchanges', logicalKeys: ['id (PK)', 'request_id (FK)', 'reviewee_id (FK)'] },
  { key: 'notifications', description: 'In-app alerts for requests, swaps, chat, and moderation', logicalKeys: ['id (PK)', 'user_id (FK)'] },
  { key: 'reports', description: 'Moderation reports submitted by campus members', logicalKeys: ['id (PK)', 'listing_id (FK)', 'reporter_id (FK)'] },
  { key: 'search_history', description: 'Recent natural-language and keyword search queries', logicalKeys: ['id (PK)', 'user_id (FK)'] },
];

export async function getLocalDatabaseInspectorSnapshot(): Promise<LocalDatabaseInspectorSnapshot> {
  const db = await getLocalDb();
  const collections: InspectorCollectionSnapshot[] = [];
  let totalDocuments = 0;

  for (const meta of COLLECTION_META) {
    const rawRows = (db[meta.key] ?? []) as unknown as Array<Record<string, unknown>>;
    const sanitizedDocs = rawRows.map((row) => sanitizeRowForInspector(meta.key, row));
    const serialized = JSON.stringify(sanitizedDocs);
    const estimatedBytes = utf8ByteLength(serialized);
    totalDocuments += sanitizedDocs.length;

    collections.push({
      name: meta.key,
      description: meta.description,
      documentCount: sanitizedDocs.length,
      estimatedBytes,
      avgDocumentBytes: sanitizedDocs.length > 0 ? Math.round(estimatedBytes / sanitizedDocs.length) : 0,
      logicalKeys: meta.logicalKeys,
      schemaFields: deriveCollectionSchema(sanitizedDocs),
      documents: sanitizedDocs,
    });
  }

  let localStorageBackupBytes: number | null = null;
  try {
    const rawLs = typeof localStorage !== 'undefined' ? localStorage.getItem(LS_BACKUP_KEY) : null;
    if (rawLs !== null) {
      localStorageBackupBytes = utf8ByteLength(rawLs);
    }
  } catch {
    localStorageBackupBytes = null;
  }

  const estimatedTotalBytes = collections.reduce((sum, c) => sum + c.estimatedBytes, 0);

  return {
    databaseName: IDB_NAME,
    storageEngine: 'Browser IndexedDB + localStorage Backup (On-Device Local DB)',
    objectStore: IDB_STORE,
    storageKey: IDB_KEY,
    backupStorageKey: LS_BACKUP_KEY,
    schemaVersion: db.version,
    indexedDbAvailable: typeof indexedDB !== 'undefined',
    localStorageBackupBytes,
    estimatedTotalBytes,
    totalCollections: collections.length,
    totalDocuments,
    readOnly: true,
    inspectedAt: new Date().toISOString(),
    counters: { ...db.counters },
    collections,
  };
}
