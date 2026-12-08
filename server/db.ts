import Database from 'better-sqlite3';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';

const dataDir = path.resolve(process.cwd(), 'data');
if (!fs.existsSync(dataDir)) {
  fs.mkdirSync(dataDir, { recursive: true });
}

const dbPath = path.join(dataDir, 'student_stack.db');
export const db = new Database(dbPath);

db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

function hashSeedPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function initializeDatabase(): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS profiles (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      full_name TEXT NOT NULL,
      avatar_url TEXT DEFAULT '',
      branch TEXT NOT NULL DEFAULT 'Computer Science',
      academic_year TEXT NOT NULL DEFAULT '2nd Year',
      semester INTEGER NOT NULL DEFAULT 4 CHECK (semester BETWEEN 1 AND 8),
      bio TEXT DEFAULT '',
      preferred_location TEXT DEFAULT 'Central Library Steps',
      verified_email INTEGER NOT NULL DEFAULT 1,
      is_suspended INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS user_roles (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL UNIQUE REFERENCES profiles(id) ON DELETE CASCADE,
      role TEXT NOT NULL CHECK (role IN ('ADMIN', 'STUDENT')),
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS sessions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
      token_hash TEXT NOT NULL UNIQUE,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS categories (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL UNIQUE,
      slug TEXT NOT NULL UNIQUE,
      description TEXT NOT NULL DEFAULT '',
      icon TEXT NOT NULL DEFAULT 'Package',
      color TEXT NOT NULL DEFAULT '#FFE500',
      is_electronic INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS listings (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      owner_id INTEGER NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
      category_id INTEGER NOT NULL REFERENCES categories(id) ON DELETE RESTRICT,
      subcategory TEXT DEFAULT '',
      title TEXT NOT NULL,
      description TEXT NOT NULL,
      exchange_type TEXT NOT NULL CHECK (exchange_type IN ('BUY', 'SELL', 'RENT', 'BORROW', 'EXCHANGE', 'DONATE')),
      price INTEGER NOT NULL DEFAULT 0 CHECK (price >= 0),
      rental_price INTEGER NOT NULL DEFAULT 0 CHECK (rental_price >= 0),
      rental_duration TEXT DEFAULT '',
      condition TEXT NOT NULL CHECK (condition IN ('Brand New', 'Like New', 'Good', 'Fair', 'Needs Repair')),
      quantity INTEGER NOT NULL DEFAULT 1 CHECK (quantity >= 1),
      availability_status TEXT NOT NULL DEFAULT 'AVAILABLE' CHECK (
        availability_status IN ('AVAILABLE', 'PAUSED', 'UNAVAILABLE', 'SOLD', 'EXCHANGED', 'DONATED', 'RENTED')
      ),
      branch TEXT DEFAULT '',
      semester INTEGER CHECK (semester IS NULL OR (semester BETWEEN 1 AND 8)),
      exchange_location TEXT NOT NULL DEFAULT 'Main Campus Canteen',
      instructions TEXT DEFAULT '',
      views_count INTEGER NOT NULL DEFAULT 0,
      is_seed INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS listing_images (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      listing_id INTEGER NOT NULL REFERENCES listings(id) ON DELETE CASCADE,
      url TEXT NOT NULL,
      sort_order INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS requests (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      listing_id INTEGER NOT NULL REFERENCES listings(id) ON DELETE CASCADE,
      requester_id INTEGER NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
      owner_id INTEGER NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
      request_type TEXT NOT NULL CHECK (request_type IN ('BUY', 'SELL', 'RENT', 'BORROW', 'EXCHANGE', 'DONATE')),
      message TEXT NOT NULL DEFAULT '',
      proposed_price INTEGER,
      rental_duration TEXT DEFAULT '',
      start_date TEXT DEFAULT '',
      expected_return_date TEXT DEFAULT '',
      return_confirmed_by_requester INTEGER NOT NULL DEFAULT 0,
      return_confirmed_by_owner INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'PENDING' CHECK (
        status IN ('PENDING', 'ACCEPTED', 'REJECTED', 'CANCELLED', 'COMPLETED')
      ),
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      CHECK (requester_id <> owner_id)
    );

    CREATE TABLE IF NOT EXISTS conversations (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      listing_id INTEGER REFERENCES listings(id) ON DELETE SET NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS conversation_participants (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      conversation_id INTEGER NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
      user_id INTEGER NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
      last_read_at TEXT,
      UNIQUE (conversation_id, user_id)
    );

    CREATE TABLE IF NOT EXISTS messages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      conversation_id INTEGER NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
      sender_id INTEGER NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
      content TEXT NOT NULL,
      is_read INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS saved_listings (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
      listing_id INTEGER NOT NULL REFERENCES listings(id) ON DELETE CASCADE,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE (user_id, listing_id)
    );

    CREATE TABLE IF NOT EXISTS reviews (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      request_id INTEGER NOT NULL REFERENCES requests(id) ON DELETE CASCADE,
      reviewer_id INTEGER NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
      reviewee_id INTEGER NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
      rating INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 5),
      comment TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE (request_id, reviewer_id),
      CHECK (reviewer_id <> reviewee_id)
    );

    CREATE TABLE IF NOT EXISTS notifications (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
      type TEXT NOT NULL,
      title TEXT NOT NULL,
      body TEXT NOT NULL,
      link_screen TEXT DEFAULT '',
      link_id INTEGER,
      is_read INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS reports (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      listing_id INTEGER NOT NULL REFERENCES listings(id) ON DELETE CASCADE,
      reporter_id INTEGER NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
      reason TEXT NOT NULL,
      details TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN', 'REVIEWED', 'RESOLVED', 'DISMISSED')),
      admin_notes TEXT DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS search_history (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
      query TEXT NOT NULL DEFAULT '',
      category_slug TEXT DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_profiles_email ON profiles(email);
    CREATE INDEX IF NOT EXISTS idx_sessions_token ON sessions(token_hash);
    CREATE INDEX IF NOT EXISTS idx_listings_owner ON listings(owner_id);
    CREATE INDEX IF NOT EXISTS idx_listings_category ON listings(category_id);
    CREATE INDEX IF NOT EXISTS idx_listings_type_status ON listings(exchange_type, availability_status);
    CREATE INDEX IF NOT EXISTS idx_requests_listing ON requests(listing_id);
    CREATE INDEX IF NOT EXISTS idx_requests_requester ON requests(requester_id);
    CREATE INDEX IF NOT EXISTS idx_requests_owner ON requests(owner_id);
    CREATE INDEX IF NOT EXISTS idx_messages_conversation ON messages(conversation_id, created_at);
    CREATE INDEX IF NOT EXISTS idx_notifications_user ON notifications(user_id, is_read);
    CREATE INDEX IF NOT EXISTS idx_saved_user ON saved_listings(user_id);
  `);

  seedInitialData();
}

function seedInitialData(): void {
  const existingUsers = db.prepare(`SELECT COUNT(*) as count FROM profiles`).get() as { count: number };
  if (existingUsers.count > 0) {
    return;
  }

  const adminPassword = process.env.DEMO_ADMIN_PASSWORD || 'Admin@12345';

  const insertProfile = db.prepare(`
    INSERT INTO profiles (email, password_hash, full_name, avatar_url, branch, academic_year, semester, bio, preferred_location, verified_email)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1)
  `);
  const insertRole = db.prepare(`INSERT INTO user_roles (user_id, role) VALUES (?, ?)`);

  const demoAccounts = [
    {
      email: 'admin@rvc.edu.in',
      password: adminPassword,
      role: 'ADMIN' as const,
      fullName: 'Prof. Meera Nair',
      branch: 'EVS & Campus Sustainability Cell',
      academicYear: 'Faculty',
      semester: 8,
      bio: 'Coordinator for RV Campus Resource Exchange and SDG 12 circular campus initiatives.',
      location: 'Admin Block — Room 104',
    },
    {
      email: 'student1@rvc.edu.in',
      password: 'Student@12345',
      role: 'STUDENT' as const,
      fullName: 'Aarav Sharma',
      branch: 'Electronics & Communication (ECE)',
      academicYear: '3rd Year',
      semester: 5,
      bio: 'Embedded systems enthusiast sharing sensors, Arduino kits, and lab gear between semesters.',
      location: 'ECE Block Atrium',
    },
    {
      email: 'student2@rvc.edu.in',
      password: 'Student@12345',
      role: 'STUDENT' as const,
      fullName: 'Diya Kulkarni',
      branch: 'Computer Science (CSE)',
      academicYear: '2nd Year',
      semester: 4,
      bio: 'CS undergrad trading textbooks, calculators, and project accessories to cut campus waste.',
      location: 'Central Library Steps',
    },
    {
      email: 'student3@rvc.edu.in',
      password: 'Student@12345',
      role: 'STUDENT' as const,
      fullName: 'Rohan Verma',
      branch: 'Electrical Engineering (EEE)',
      academicYear: '4th Year',
      semester: 7,
      bio: 'Final-year EEE student passing down multimeters, soldering kits, and circuit textbooks.',
      location: 'EEE Workshop Corridor',
    },
  ];

  const userIds: Record<string, number> = {};
  const seedTx = db.transaction(() => {
    for (const acc of demoAccounts) {
      const info = insertProfile.run(
        acc.email,
        hashSeedPassword(acc.password),
        acc.fullName,
        '',
        acc.branch,
        acc.academicYear,
        acc.semester,
        acc.bio,
        acc.location
      );
      const id = Number(info.lastInsertRowid);
      insertRole.run(id, acc.role);
      userIds[acc.email] = id;
    }

    const categoriesData = [
      {
        name: 'Electronics & IoT',
        slug: 'electronics-iot',
        description: 'Arduino, Raspberry Pi, ESP32, breadboards, jumper wires, and sensors.',
        icon: 'Cpu',
        color: '#36DDA5',
        isElectronic: 1,
      },
      {
        name: 'Lab Instruments',
        slug: 'lab-instruments',
        description: 'Digital multimeters, soldering stations, oscilloscopes, and test probes.',
        icon: 'Gauge',
        color: '#FFE500',
        isElectronic: 1,
      },
      {
        name: 'Calculators',
        slug: 'calculators',
        description: 'Scientific and graphing calculators approved for university exams.',
        icon: 'Calculator',
        color: '#20C5DC',
        isElectronic: 1,
      },
      {
        name: 'Textbooks & Notes',
        slug: 'textbooks-notes',
        description: 'Core engineering textbooks, reference guides, and semester study materials.',
        icon: 'BookOpen',
        color: '#FF438F',
        isElectronic: 0,
      },
      {
        name: 'Engineering Tools',
        slug: 'engineering-tools',
        description: 'Drafters, vernier calipers, precision screwdrivers, and wire strippers.',
        icon: 'Wrench',
        color: '#8954F6',
        isElectronic: 0,
      },
      {
        name: 'Project Kits',
        slug: 'project-kits',
        description: 'Complete mini-project kits, robotics chassis, and lab starter bundles.',
        icon: 'Layers',
        color: '#36DDA5',
        isElectronic: 1,
      },
      {
        name: 'Computer Accessories',
        slug: 'computer-accessories',
        description: 'USB-C hubs, cooling pads, mechanical keypads, and adapters.',
        icon: 'Laptop',
        color: '#20C5DC',
        isElectronic: 1,
      },
      {
        name: 'Lab Gear & Apparel',
        slug: 'lab-gear-apparel',
        description: 'Workshop coats, safety goggles, ESD wristbands, and drafting rolls.',
        icon: 'ShieldCheck',
        color: '#FFE500',
        isElectronic: 0,
      },
    ];

    const insertCategory = db.prepare(`
      INSERT INTO categories (name, slug, description, icon, color, is_electronic)
      VALUES (?, ?, ?, ?, ?, ?)
    `);

    const catIds: Record<string, number> = {};
    for (const c of categoriesData) {
      const info = insertCategory.run(c.name, c.slug, c.description, c.icon, c.color, c.isElectronic);
      catIds[c.slug] = Number(info.lastInsertRowid);
    }

    const IMG_ARDUINO = '/src/assets/images/product_arduino_kit_1796746456788.jpg';
    const IMG_MULTIMETER = '/src/assets/images/product_multimeter_1796746457169.jpg';
    const IMG_CALC = '/src/assets/images/product_calculator_1796746459351.jpg';
    const IMG_BOOKS = '/src/assets/images/product_textbooks_1796746462563.jpg';
    const IMG_LAB = '/src/assets/images/product_lab_gear_1796746458997.jpg';

    const insertListing = db.prepare(`
      INSERT INTO listings (
        owner_id, category_id, subcategory, title, description, exchange_type,
        price, rental_price, rental_duration, condition, quantity, availability_status,
        branch, semester, exchange_location, instructions, views_count, is_seed, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, datetime('now', ?))
    `);
    const insertImg = db.prepare(`INSERT INTO listing_images (listing_id, url, sort_order) VALUES (?, ?, ?)`);

    const seedListings = [
      {
        owner: 'student1@rvc.edu.in',
        cat: 'electronics-iot',
        sub: 'Microcontroller Kit',
        title: 'Arduino Uno R3 + Breadboard & Sensor Kit',
        desc: 'Complete embedded systems starter kit used for 4th semester Microcontrollers Lab. Includes genuine Arduino Uno R3, 830-point solderless breadboard, 40 rainbow jumper wires, HC-SR04 ultrasonic sensor, SG90 servo motor, and assorted LEDs & 220-ohm resistors.',
        type: 'BORROW',
        price: 0,
        rentPrice: 0,
        rentDur: '2 weeks',
        cond: 'Like New',
        qty: 1,
        status: 'AVAILABLE',
        branch: 'ECE',
        sem: 5,
        loc: 'ECE Block Atrium',
        instr: 'Please return with all jumper wires and sensor pins intact after lab evaluation.',
        views: 48,
        offset: '-2 hours',
        imgs: [IMG_ARDUINO],
      },
      {
        owner: 'student3@rvc.edu.in',
        cat: 'lab-instruments',
        sub: 'Digital Multimeter',
        title: 'Fluke 117 True-RMS Digital Multimeter',
        desc: 'Reliable digital multimeter ideal for Analog Electronics and Power Systems labs. Auto-ranging voltage, continuity buzzer, resistance, and diode test with heavy-duty red/black probes and fresh 9V battery.',
        type: 'RENT',
        price: 0,
        rentPrice: 75,
        rentDur: 'per week',
        cond: 'Good',
        qty: 1,
        status: 'AVAILABLE',
        branch: 'EEE',
        sem: 7,
        loc: 'EEE Workshop Corridor',
        instr: 'Meet outside EEE Lab 2 between 1 PM and 2 PM. Campus ID verification required for rentals.',
        views: 64,
        offset: '-5 hours',
        imgs: [IMG_MULTIMETER],
      },
      {
        owner: 'student2@rvc.edu.in',
        cat: 'calculators',
        sub: 'Scientific Calculator',
        title: 'Casio fx-991EX ClassWiz Scientific Calculator',
        desc: 'Exam-approved high-resolution scientific calculator with matrix, complex number, integration, and equation solver modes. Zero scratches on display, crisp keypad, includes slide-on hard cover.',
        type: 'SELL',
        price: 450,
        rentPrice: 0,
        rentDur: '',
        cond: 'Like New',
        qty: 1,
        status: 'AVAILABLE',
        branch: 'CSE',
        sem: 4,
        loc: 'Central Library Steps',
        instr: 'UPI or cash accepted at campus handover. You can test all functions before confirming.',
        views: 92,
        offset: '-8 hours',
        imgs: [IMG_CALC],
      },
      {
        owner: 'student2@rvc.edu.in',
        cat: 'textbooks-notes',
        sub: 'Core CSE & ECE Books',
        title: 'CLRS Algorithms + Operating System Concepts Bundle',
        desc: 'Clean hardcover editions of Introduction to Algorithms (CLRS) and Silberschatz Operating System Concepts with neat chapter index tabs. No torn pages, ideal for Sem 4–6 exams and interview prep.',
        type: 'SELL',
        price: 680,
        rentPrice: 0,
        rentDur: '',
        cond: 'Good',
        qty: 2,
        status: 'AVAILABLE',
        branch: 'CSE',
        sem: 4,
        loc: 'Central Library Steps',
        instr: 'Available as a pair or single book — mention in request message if you need only one.',
        views: 57,
        offset: '-1 day',
        imgs: [IMG_BOOKS],
      },
      {
        owner: 'student3@rvc.edu.in',
        cat: 'lab-gear-apparel',
        sub: 'Soldering & Safety Kit',
        title: 'Temperature-Controlled Soldering Station + Safety Goggles',
        desc: 'Complete benchtop electronics assembly set: adjustable soldering iron with brass tip cleaner stand, wire stripper, ANSI clear safety goggles, precision screwdriver kit, and breadboard power rail.',
        type: 'RENT',
        price: 0,
        rentPrice: 120,
        rentDur: 'per week',
        cond: 'Good',
        qty: 1,
        status: 'AVAILABLE',
        branch: 'EEE',
        sem: 7,
        loc: 'EEE Workshop Corridor',
        instr: 'Great for final-year hardware prototyping sprints. Return tip tinned and clean.',
        views: 41,
        offset: '-1 day',
        imgs: [IMG_LAB],
      },
      {
        owner: 'student1@rvc.edu.in',
        cat: 'textbooks-notes',
        sub: 'Electronics Reference',
        title: 'Sedra & Smith Microelectronic Circuits + Sadiku Circuits',
        desc: 'Passing forward my 3rd-year circuit theory textbooks to juniors who need them for Analog & Network Analysis courses. Light pencil annotations on solved examples.',
        type: 'DONATE',
        price: 0,
        rentPrice: 0,
        rentDur: '',
        cond: 'Good',
        qty: 1,
        status: 'AVAILABLE',
        branch: 'ECE',
        sem: 3,
        loc: 'ECE Block Atrium',
        instr: 'Completely free for 2nd or 3rd semester students. Just promise to pass them on next year!',
        views: 76,
        offset: '-2 days',
        imgs: [IMG_BOOKS],
      },
      {
        owner: 'student1@rvc.edu.in',
        cat: 'project-kits',
        sub: 'Sensor & Breadboard Pack',
        title: 'IoT Breadboard Power Module + Ultrasonic & Servo Pack',
        desc: 'Looking to swap my spare sensor & breadboard prototyping bundle for a Raspberry Pi Pico or Digital Logic textbook. All components tested working this week.',
        type: 'EXCHANGE',
        price: 0,
        rentPrice: 0,
        rentDur: '',
        cond: 'Like New',
        qty: 1,
        status: 'AVAILABLE',
        branch: 'ECE',
        sem: 5,
        loc: 'Innovation Lab Bench 3',
        instr: 'Open to swapping for Raspberry Pi accessories, ESP32 boards, or VLSI textbooks.',
        views: 35,
        offset: '-2 days',
        imgs: [IMG_ARDUINO],
      },
      {
        owner: 'student2@rvc.edu.in',
        cat: 'calculators',
        sub: 'Wanted / Buy Request',
        title: 'Looking to Buy: Casio fx-991CW or fx-991ES Plus',
        desc: 'Need a second-hand scientific calculator for my roommate ahead of mid-semester engineering mathematics exams. Budget up to ₹450 depending on condition.',
        type: 'BUY',
        price: 450,
        rentPrice: 0,
        rentDur: '',
        cond: 'Good',
        qty: 1,
        status: 'AVAILABLE',
        branch: 'CSE',
        sem: 4,
        loc: 'Main Campus Canteen',
        instr: 'Send a proposal if you have a spare working calculator you no longer need.',
        views: 29,
        offset: '-3 days',
        imgs: [IMG_CALC],
      },
      {
        owner: 'student3@rvc.edu.in',
        cat: 'engineering-tools',
        sub: 'Precision Toolset',
        title: '24-Piece Precision Screwdriver & Wire Stripper Set',
        desc: 'Magnetic micro-bit driver set for laptop upgrades, PCB enclosures, and robotics chassis assembly. Free to borrow for up to 10 days.',
        type: 'BORROW',
        price: 0,
        rentPrice: 0,
        rentDur: '10 days',
        cond: 'Brand New',
        qty: 1,
        status: 'AVAILABLE',
        branch: 'EEE',
        sem: 6,
        loc: 'Robotics Club Room',
        instr: 'Double-check all 24 bits are clicked back into the case before return.',
        views: 33,
        offset: '-3 days',
        imgs: [IMG_LAB],
      },
      {
        owner: 'student3@rvc.edu.in',
        cat: 'lab-instruments',
        sub: 'Breadboard & Probes',
        title: 'Spare PCB Test Leads & Breadboard Jumper Bundle',
        desc: 'Extra set of alligator-clip test leads, male-to-male jumper wires, and 100 assorted resistors (220Ω to 10kΩ) left over from my mini-project. Free for anyone starting lab work!',
        type: 'DONATE',
        price: 0,
        rentPrice: 0,
        rentDur: '',
        cond: 'Brand New',
        qty: 2,
        status: 'AVAILABLE',
        branch: 'EEE',
        sem: 7,
        loc: 'EEE Workshop Corridor',
        instr: 'Pick up after 4 PM near the EEE notice board.',
        views: 52,
        offset: '-4 days',
        imgs: [IMG_MULTIMETER],
      },
      {
        owner: 'student1@rvc.edu.in',
        cat: 'computer-accessories',
        sub: 'Study Desk Kit',
        title: 'Drafting Mechanical Pencil + Engineering Grid Notebook',
        desc: 'Swapping a fresh 0.7mm knurled metal mechanical pencil and unused hardcover engineering notes journal for a spare USB-C to HDMI adapter or lab coat (Size M).',
        type: 'EXCHANGE',
        price: 0,
        rentPrice: 0,
        rentDur: '',
        cond: 'Brand New',
        qty: 1,
        status: 'AVAILABLE',
        branch: 'ECE',
        sem: 5,
        loc: 'Central Library Steps',
        instr: 'Drop an exchange offer with what you have available.',
        views: 24,
        offset: '-5 days',
        imgs: [IMG_CALC],
      },
      {
        owner: 'student2@rvc.edu.in',
        cat: 'electronics-iot',
        sub: 'Completed Demo Reuse',
        title: 'Arduino Nano & Breadboard Mini Kit (Previously Exchanged)',
        desc: 'Compact microcontroller kit recirculated during the last campus sustainability drive.',
        type: 'DONATE',
        price: 0,
        rentPrice: 0,
        rentDur: '',
        cond: 'Good',
        qty: 1,
        status: 'DONATED',
        branch: 'CSE',
        sem: 4,
        loc: 'Central Library Steps',
        instr: 'Successfully handed over to a 2nd-semester student.',
        views: 68,
        offset: '-8 days',
        imgs: [IMG_ARDUINO],
      },
    ];

    const listingIds: number[] = [];
    for (const item of seedListings) {
      const info = insertListing.run(
        userIds[item.owner],
        catIds[item.cat],
        item.sub,
        item.title,
        item.desc,
        item.type,
        item.price,
        item.rentPrice,
        item.rentDur,
        item.cond,
        item.qty,
        item.status,
        item.branch,
        item.sem,
        item.loc,
        item.instr,
        item.views,
        item.offset
      );
      const lid = Number(info.lastInsertRowid);
      listingIds.push(lid);
      item.imgs.forEach((url, idx) => insertImg.run(lid, url, idx));
    }

    // Seed real requests (completed + pending) so Sustainability, History, Reviews, and Requests have authentic initial records
    const insertReq = db.prepare(`
      INSERT INTO requests (
        listing_id, requester_id, owner_id, request_type, message, proposed_price,
        rental_duration, start_date, expected_return_date,
        return_confirmed_by_requester, return_confirmed_by_owner, status, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now', ?))
    `);

    // Completed donation of electronic kit (listing 12, index 11)
    const compDonReq = Number(
      insertReq.run(
        listingIds[11],
        userIds['student1@rvc.edu.in'],
        userIds['student2@rvc.edu.in'],
        'DONATE',
        'Would love to reuse this Arduino Nano kit for our EVS air quality sensor prototype!',
        0,
        '',
        '2026-11-28',
        '',
        1,
        1,
        'COMPLETED',
        '-7 days'
      ).lastInsertRowid
    );

    // Completed borrow of precision toolset (listing 9, index 8) — item returned & available again!
    const compBorrowReq = Number(
      insertReq.run(
        listingIds[8],
        userIds['student2@rvc.edu.in'],
        userIds['student3@rvc.edu.in'],
        'BORROW',
        'Need the precision drivers for 3 days to replace my laptop SSD.',
        0,
        '3 days',
        '2026-11-29',
        '2026-12-02',
        1,
        1,
        'COMPLETED',
        '-6 days'
      ).lastInsertRowid
    );

    // Pending rent request on multimeter (listing 2, index 1)
    insertReq.run(
      listingIds[1],
      userIds['student1@rvc.edu.in'],
      userIds['student3@rvc.edu.in'],
      'RENT',
      'Hi Rohan! Could I rent the Fluke multimeter next week for our analog lab practicals?',
      75,
      '1 week',
      '2026-12-10',
      '2026-12-17',
      0,
      0,
      'PENDING',
      '-4 hours'
    );

    // Pending borrow request on Arduino Uno Kit (listing 1, index 0)
    insertReq.run(
      listingIds[0],
      userIds['student2@rvc.edu.in'],
      userIds['student1@rvc.edu.in'],
      'BORROW',
      'Hey Aarav, can I borrow the Arduino kit for 2 weeks for our EVS smart bin prototype?',
      0,
      '2 weeks',
      '2026-12-09',
      '2026-12-23',
      0,
      0,
      'PENDING',
      '-2 hours'
    );

    // Seed verified reviews for completed exchanges
    const insertReview = db.prepare(`
      INSERT INTO reviews (request_id, reviewer_id, reviewee_id, rating, comment, created_at)
      VALUES (?, ?, ?, ?, ?, datetime('now', ?))
    `);
    insertReview.run(
      compDonReq,
      userIds['student1@rvc.edu.in'],
      userIds['student2@rvc.edu.in'],
      5,
      'Super smooth handover at the library steps and the Arduino Nano worked right out of the box!',
      '-6 days'
    );
    insertReview.run(
      compBorrowReq,
      userIds['student2@rvc.edu.in'],
      userIds['student3@rvc.edu.in'],
      5,
      'Rohan lent the full precision driver kit with every bit organized. Saved me from buying a new set!',
      '-4 days'
    );

    // Seed bookmarks
    const insertSaved = db.prepare(`INSERT INTO saved_listings (user_id, listing_id) VALUES (?, ?)`);
    insertSaved.run(userIds['student1@rvc.edu.in'], listingIds[1]);
    insertSaved.run(userIds['student1@rvc.edu.in'], listingIds[2]);
    insertSaved.run(userIds['student2@rvc.edu.in'], listingIds[0]);
    insertSaved.run(userIds['student2@rvc.edu.in'], listingIds[5]);

    // Seed 1:1 conversation between Student 1 and Student 2 linked to Arduino kit
    const convId = Number(
      db.prepare(`INSERT INTO conversations (listing_id) VALUES (?)`).run(listingIds[0]).lastInsertRowid
    );
    db.prepare(`INSERT INTO conversation_participants (conversation_id, user_id) VALUES (?, ?)`).run(
      convId,
      userIds['student1@rvc.edu.in']
    );
    db.prepare(`INSERT INTO conversation_participants (conversation_id, user_id) VALUES (?, ?)`).run(
      convId,
      userIds['student2@rvc.edu.in']
    );
    db.prepare(
      `INSERT INTO messages (conversation_id, sender_id, content, is_read, created_at) VALUES (?, ?, ?, ?, datetime('now', ?))`
    ).run(
      convId,
      userIds['student2@rvc.edu.in'],
      'Hi Aarav! Is the ultrasonic sensor in the Arduino kit the HC-SR04 model?',
      1,
      '-3 hours'
    );
    db.prepare(
      `INSERT INTO messages (conversation_id, sender_id, content, is_read, created_at) VALUES (?, ?, ?, ?, datetime('now', ?))`
    ).run(
      convId,
      userIds['student1@rvc.edu.in'],
      'Yep! HC-SR04 plus the SG90 micro servo and 40 jumper wires. Happy to hand it over at ECE Atrium tomorrow.',
      0,
      '-2 hours'
    );

    // Seed notifications
    const insertNotif = db.prepare(`
      INSERT INTO notifications (user_id, type, title, body, link_screen, link_id, is_read, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, datetime('now', ?))
    `);
    insertNotif.run(
      userIds['student1@rvc.edu.in'],
      'REQUEST_NEW',
      'New Borrow Request',
      'Diya Kulkarni requested to borrow your Arduino Uno R3 + Breadboard & Sensor Kit.',
      'received-requests',
      listingIds[0],
      0,
      '-2 hours'
    );
    insertNotif.run(
      userIds['student3@rvc.edu.in'],
      'REQUEST_NEW',
      'New Rental Request',
      'Aarav Sharma requested to rent your Fluke 117 True-RMS Digital Multimeter.',
      'received-requests',
      listingIds[1],
      0,
      '-4 hours'
    );
    insertNotif.run(
      userIds['student2@rvc.edu.in'],
      'MESSAGE_NEW',
      'New Message from Aarav Sharma',
      'Yep! HC-SR04 plus the SG90 micro servo and 40 jumper wires.',
      'messages',
      convId,
      0,
      '-2 hours'
    );
  });

  seedTx();
}
