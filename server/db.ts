import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const DEFAULT_DB_DIR = path.resolve(process.cwd(), 'server', 'data');

export interface LocationPreset {
  id: string;
  name: string;
  clusterName: string;
  accommodationType: 'pg' | 'rented_flat' | 'shared_apartment' | 'student_community';
  accommodationLabel: string;
  radiusLabel: string;
  latitude: number;
  longitude: number;
  coords: { x: number; y: number };
  isDistantOutlier?: boolean;
}

export const STUDENT_LOCATION_PRESETS: LocationPreset[] = [
  {
    id: 'loc-iiit-pg',
    name: 'IIIT Bhopal Student Area — Kolar Rd',
    clusterName: 'Narmada Residency PG',
    accommodationType: 'pg',
    accommodationLabel: 'PG Accommodation',
    radiusLabel: 'Within 1.2 km cluster',
    latitude: 23.1825,
    longitude: 77.4185,
    coords: { x: 64, y: 66 },
  },
  {
    id: 'loc-rented-flat',
    name: 'Neelbad Cross — Student Rented Flats',
    clusterName: 'Shantiniketan Flats',
    accommodationType: 'rented_flat',
    accommodationLabel: 'Rented Flat',
    radiusLabel: 'Within 1.2 km cluster',
    latitude: 23.1885,
    longitude: 77.4235,
    coords: { x: 71, y: 60 },
  },
  {
    id: 'loc-shared-apt',
    name: 'Bawadiya Kalan — Shared Apartments',
    clusterName: 'Maple Student Apartments',
    accommodationType: 'shared_apartment',
    accommodationLabel: 'Shared Apartment',
    radiusLabel: 'Within 1.5 km cluster',
    latitude: 23.1862,
    longitude: 77.4215,
    coords: { x: 59, y: 71 },
  },
  {
    id: 'loc-outlier',
    name: 'MP Nagar Zone II (Distant Corridor)',
    clusterName: 'Zone II Study Flats',
    accommodationType: 'rented_flat',
    accommodationLabel: 'Rented Flat (Far Zone)',
    radiusLabel: 'Outside local cluster',
    latitude: 23.2315,
    longitude: 77.4342,
    coords: { x: 14, y: 84 },
    isDistantOutlier: true,
  },
];

export const GENERIC_SAFE_AREA_LABEL = 'Nearby Student Area';

/**
 * Resolves a canonical, privacy-safe accommodation cluster label for peer-visible views.
 * Arbitrary user-entered custom labels are never exposed to other participants.
 */
export function resolveCanonicalClusterLabel(
  locationId?: string | null,
  rawLabel?: string | null
): string {
  if (locationId) {
    const byId = STUDENT_LOCATION_PRESETS.find((loc) => loc.id === locationId);
    if (byId) return byId.clusterName;
  }
  if (rawLabel) {
    const trimmed = rawLabel.trim();
    const byLabel = STUDENT_LOCATION_PRESETS.find(
      (loc) => loc.clusterName === trimmed || loc.name === trimmed
    );
    if (byLabel) return byLabel.clusterName;
  }
  return GENERIC_SAFE_AREA_LABEL;
}

export function resolveDatabasePath(explicitPath?: string): string {
  if (explicitPath) return explicitPath;
  const envPath = process.env.DB_PATH?.trim();
  if (envPath) {
    return envPath === ':memory:' ? envPath : path.resolve(envPath);
  }
  return path.join(DEFAULT_DB_DIR, 'nearby.sqlite');
}

export function createDatabase(dbPath?: string): DatabaseSync {
  const resolvedPath = resolveDatabasePath(dbPath);
  if (resolvedPath !== ':memory:') {
    fs.mkdirSync(path.dirname(resolvedPath), { recursive: true });
  }

  const db = new DatabaseSync(resolvedPath);
  db.exec(`
    PRAGMA foreign_keys = ON;
    PRAGMA journal_mode = WAL;
    PRAGMA busy_timeout = 5000;
  `);

  initSchema(db);
  seedIfEmpty(db);
  refreshUntouchedSeededSamples(db);
  return db;
}

export function initSchema(db: DatabaseSync): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      initials TEXT NOT NULL,
      avatar_color TEXT NOT NULL,
      accommodation_cluster TEXT NOT NULL,
      accommodation_label TEXT NOT NULL,
      trust_group TEXT NOT NULL,
      approximate_latitude REAL NOT NULL,
      approximate_longitude REAL NOT NULL,
      coords_x REAL NOT NULL,
      coords_y REAL NOT NULL,
      location_id TEXT NOT NULL DEFAULT 'loc-iiit-pg',
      default_preference TEXT NOT NULL DEFAULT 'trusted_first',
      share_approximate_area_only INTEGER NOT NULL DEFAULT 1,
      hide_exact_flat_number INTEGER NOT NULL DEFAULT 1,
      is_demo_persona INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS trusted_links (
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      peer_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      relation_label TEXT NOT NULL,
      PRIMARY KEY (user_id, peer_id)
    );

    CREATE TABLE IF NOT EXISTS restaurants (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      cuisine TEXT NOT NULL,
      rating REAL NOT NULL,
      rating_note TEXT NOT NULL,
      delivery_time_min INTEGER NOT NULL,
      distance_km REAL NOT NULL,
      individual_delivery_fee INTEGER NOT NULL,
      banner_url TEXT NOT NULL,
      logo_text TEXT NOT NULL,
      logo_bg TEXT NOT NULL,
      price_for_two TEXT NOT NULL,
      area_name TEXT NOT NULL,
      latitude REAL NOT NULL,
      longitude REAL NOT NULL,
      coords_x REAL NOT NULL,
      coords_y REAL NOT NULL
    );

    CREATE TABLE IF NOT EXISTS menu_items (
      id TEXT PRIMARY KEY,
      restaurant_id TEXT NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      description TEXT NOT NULL,
      price INTEGER NOT NULL,
      category TEXT NOT NULL,
      is_veg INTEGER NOT NULL,
      is_bestseller INTEGER NOT NULL DEFAULT 0,
      image_url TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS requests (
      id TEXT PRIMARY KEY,
      creator_id TEXT NOT NULL REFERENCES users(id),
      restaurant_id TEXT NOT NULL REFERENCES restaurants(id),
      status TEXT NOT NULL CHECK(status IN ('waiting', 'ready', 'expired', 'infeasible', 'confirmed', 'cancelled')),
      matching_preference TEXT NOT NULL CHECK(matching_preference IN ('trusted_first', 'nearby_all')),
      minimum_participants INTEGER NOT NULL DEFAULT 2,
      maximum_participants INTEGER NOT NULL DEFAULT 4,
      matching_window_minutes INTEGER NOT NULL CHECK(matching_window_minutes IN (5, 10)),
      approximate_area TEXT NOT NULL,
      trip_id TEXT,
      infeasible_reason TEXT,
      lifecycle_stage TEXT NOT NULL DEFAULT 'WAITING_FOR_PARTICIPANTS',
      created_at TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      expired_at TEXT
    );

    CREATE TABLE IF NOT EXISTS participants (
      id TEXT PRIMARY KEY,
      request_id TEXT NOT NULL REFERENCES requests(id) ON DELETE CASCADE,
      user_id TEXT NOT NULL REFERENCES users(id),
      status TEXT NOT NULL CHECK(status IN ('joined', 'confirmed', 'cancelled')),
      cart_ready INTEGER NOT NULL DEFAULT 0,
      cart_ready_at TEXT,
      solo_delivery_fee INTEGER NOT NULL,
      route_detour_km REAL NOT NULL,
      delivery_allocation INTEGER NOT NULL,
      joined_at TEXT NOT NULL,
      confirmed_at TEXT,
      UNIQUE(request_id, user_id)
    );

    CREATE TABLE IF NOT EXISTS carts (
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      restaurant_id TEXT NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
      items_json TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      PRIMARY KEY (user_id, restaurant_id)
    );

    CREATE TABLE IF NOT EXISTS orders (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id),
      restaurant_id TEXT NOT NULL REFERENCES restaurants(id),
      request_id TEXT REFERENCES requests(id),
      is_shared INTEGER NOT NULL,
      trip_id TEXT,
      items_json TEXT NOT NULL,
      food_subtotal INTEGER NOT NULL,
      solo_delivery_fee INTEGER NOT NULL,
      delivery_allocation INTEGER NOT NULL,
      savings INTEGER NOT NULL,
      final_amount INTEGER NOT NULL,
      payment_method TEXT NOT NULL,
      payment_status TEXT NOT NULL,
      order_status TEXT NOT NULL,
      tracking_stage_index INTEGER NOT NULL DEFAULT 0,
      stops_json TEXT NOT NULL,
      participant_count INTEGER NOT NULL,
      delivery_partner_name TEXT NOT NULL,
      delivery_partner_phone_masked TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_requests_status_expires ON requests(status, expires_at);
    CREATE INDEX IF NOT EXISTS idx_participants_request ON participants(request_id);
    CREATE INDEX IF NOT EXISTS idx_orders_user ON orders(user_id, created_at DESC);
  `);

  // Non-destructive column migrations for existing nearby.sqlite files
  const userCols = db
    .prepare(`PRAGMA table_info(users)`)
    .all() as Array<{ name: string }>;
  const colNames = new Set(userCols.map((c) => c.name));

  if (!colNames.has('location_id')) {
    db.exec(`ALTER TABLE users ADD COLUMN location_id TEXT NOT NULL DEFAULT 'loc-iiit-pg';`);
    db.exec(`
      UPDATE users SET location_id = CASE id
        WHEN 'user-rohan' THEN 'loc-shared-apt'
        WHEN 'user-priya' THEN 'loc-rented-flat'
        WHEN 'user-kabir' THEN 'loc-outlier'
        ELSE 'loc-iiit-pg'
      END;
    `);
  }
  if (!colNames.has('default_preference')) {
    db.exec(
      `ALTER TABLE users ADD COLUMN default_preference TEXT NOT NULL DEFAULT 'trusted_first';`
    );
  }
  if (!colNames.has('share_approximate_area_only')) {
    db.exec(
      `ALTER TABLE users ADD COLUMN share_approximate_area_only INTEGER NOT NULL DEFAULT 1;`
    );
  }
  if (!colNames.has('hide_exact_flat_number')) {
    db.exec(
      `ALTER TABLE users ADD COLUMN hide_exact_flat_number INTEGER NOT NULL DEFAULT 1;`
    );
  }

  const reqCols = db
    .prepare(`PRAGMA table_info(requests)`)
    .all() as Array<{ name: string }>;
  const reqColNames = new Set(reqCols.map((c) => c.name));
  if (!reqColNames.has('lifecycle_stage')) {
    db.exec(
      `ALTER TABLE requests ADD COLUMN lifecycle_stage TEXT NOT NULL DEFAULT 'WAITING_FOR_PARTICIPANTS';`
    );
  }
  if (!reqColNames.has('expired_at')) {
    db.exec(`ALTER TABLE requests ADD COLUMN expired_at TEXT;`);
    db.exec(
      `UPDATE requests SET expired_at = expires_at WHERE status = 'expired' AND expired_at IS NULL;`
    );
  }

  const partCols = db
    .prepare(`PRAGMA table_info(participants)`)
    .all() as Array<{ name: string }>;
  const partColNames = new Set(partCols.map((c) => c.name));
  if (!partColNames.has('cart_ready')) {
    db.exec(
      `ALTER TABLE participants ADD COLUMN cart_ready INTEGER NOT NULL DEFAULT 0;`
    );
  }
  if (!partColNames.has('cart_ready_at')) {
    db.exec(`ALTER TABLE participants ADD COLUMN cart_ready_at TEXT;`);
  }
}

/**
 * On server startup only, refreshes untouched sample showcase requests if they expired
 * while the server was stopped, without altering any user-created requests, carts, or orders.
 */
export function refreshUntouchedSeededSamples(db: DatabaseSync): void {
  const nowIso = new Date().toISOString();
  const sampleSpecs = [
    { id: 'req-dom-sneha', minutes: 10 },
    { id: 'req-bk-priya', minutes: 8 },
  ];

  for (const spec of sampleSpecs) {
    const req = db
      .prepare(`SELECT id, status, expires_at FROM requests WHERE id = ?`)
      .get(spec.id) as { id: string; status: string; expires_at: string } | undefined;
    if (!req) continue;

    const partCountRow = db
      .prepare(`SELECT COUNT(*) as cnt FROM participants WHERE request_id = ?`)
      .get(spec.id) as { cnt: number };

    const isUntouchedAndStale =
      partCountRow.cnt === 1 &&
      (req.status === 'expired' || Date.parse(req.expires_at) <= Date.now());

    if (isUntouchedAndStale) {
      const nextExpires = new Date(Date.now() + spec.minutes * 60 * 1000).toISOString();
      db.prepare(
        `UPDATE requests SET status = 'waiting', created_at = ?, expires_at = ? WHERE id = ?`
      ).run(nowIso, nextExpires, spec.id);
    }
  }
}

export function seedIfEmpty(db: DatabaseSync): void {
  const row = db.prepare('SELECT COUNT(*) as cnt FROM users').get() as { cnt: number };
  if (row.cnt > 0) return;
  resetAndSeedDatabase(db, { includeSampleRequests: true });
}

export function resetAndSeedDatabase(
  db: DatabaseSync,
  options: { includeSampleRequests?: boolean } = { includeSampleRequests: true }
): void {
  const nowIso = new Date().toISOString();

  db.exec('BEGIN IMMEDIATE;');
  try {
    db.exec(`
      DELETE FROM orders;
      DELETE FROM carts;
      DELETE FROM participants;
      DELETE FROM requests;
      DELETE FROM trusted_links;
      DELETE FROM menu_items;
      DELETE FROM restaurants;
      DELETE FROM users;
    `);

    const insertUser = db.prepare(`
      INSERT INTO users (
        id, name, initials, avatar_color, accommodation_cluster, accommodation_label,
        trust_group, approximate_latitude, approximate_longitude, coords_x, coords_y,
        location_id, default_preference, share_approximate_area_only, hide_exact_flat_number,
        is_demo_persona, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'trusted_first', 1, 1, ?, ?)
    `);

    const users = [
      [
        'user-prachi',
        'Prachi Patidar',
        'PP',
        '#FC8019',
        'Narmada Residency PG, Kolar Rd',
        'PG Accommodation',
        'Same PG',
        23.1825,
        77.4185,
        64,
        66,
        'loc-iiit-pg',
        1,
        nowIso,
      ],
      [
        'user-rohan',
        'Rohan Verma',
        'RV',
        '#0D9488',
        'Maple Shared Apartments, Bawadiya',
        'Shared Apartment',
        'Same Apartment',
        23.1862,
        77.4215,
        59,
        71,
        'loc-shared-apt',
        1,
        nowIso,
      ],
      [
        'user-aarav',
        'Aarav Sharma',
        'AS',
        '#2563EB',
        'Narmada Residency PG, Kolar Rd',
        'PG Accommodation',
        'Same PG',
        23.1829,
        77.4192,
        66,
        68,
        'loc-iiit-pg',
        1,
        nowIso,
      ],
      [
        'user-priya',
        'Priya Nair',
        'PN',
        '#7C3AED',
        'Shantiniketan Rented Flats, Neelbad',
        'Rented Flat',
        'Nearby Student Community',
        23.1885,
        77.4235,
        71,
        60,
        'loc-rented-flat',
        0,
        nowIso,
      ],
      [
        'user-sneha',
        'Sneha Kulkarni',
        'SK',
        '#DB2777',
        'IIIT Study Circle — Kolar Rd Phase 2',
        'Rented Flat',
        'Known Student Circle',
        23.1852,
        77.4165,
        63,
        63,
        'loc-iiit-pg',
        0,
        nowIso,
      ],
      [
        'user-kabir',
        'Kabir Joshi',
        'KJ',
        '#64748B',
        'MP Nagar Zone II (Opposite Corridor)',
        'Rented Flat (Far Zone)',
        'Nearby Student Community',
        23.2315,
        77.4342,
        14,
        84,
        'loc-outlier',
        0,
        nowIso,
      ],
    ] as const;

    for (const u of users) {
      insertUser.run(...u);
    }

    const insertTrust = db.prepare(`
      INSERT INTO trusted_links (user_id, peer_id, relation_label) VALUES (?, ?, ?)
    `);
    const trustLinks: Array<[string, string, string]> = [
      ['user-prachi', 'user-aarav', 'Same PG'],
      ['user-aarav', 'user-prachi', 'Same PG'],
      ['user-prachi', 'user-rohan', 'Known Student Circle'],
      ['user-rohan', 'user-prachi', 'Known Student Circle'],
      ['user-prachi', 'user-sneha', 'Known Student Circle'],
      ['user-sneha', 'user-prachi', 'Known Student Circle'],
      ['user-rohan', 'user-aarav', 'Known Student Circle'],
      ['user-aarav', 'user-rohan', 'Known Student Circle'],
    ];
    for (const link of trustLinks) {
      insertTrust.run(...link);
    }

    const insertRestaurant = db.prepare(`
      INSERT INTO restaurants (
        id, name, cuisine, rating, rating_note, delivery_time_min, distance_km,
        individual_delivery_fee, banner_url, logo_text, logo_bg, price_for_two,
        area_name, latitude, longitude, coords_x, coords_y
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const restaurants = [
      [
        'mcdonalds',
        "McDonald's",
        'Burgers, Fries, Beverages',
        4.3,
        'Demo rating',
        34,
        4.6,
        55,
        'https://images.unsplash.com/photo-1568901346375-23c9450c58cd?auto=format&fit=crop&w=900&q=80',
        'M',
        '#DA291C',
        '₹400 for two',
        'DB City Mall Corridor',
        23.2190,
        77.4305,
        26,
        30,
      ],
      [
        'dominos',
        "Domino's Pizza",
        'Pizzas, Garlic Bread, Sides',
        4.2,
        'Demo rating',
        30,
        3.9,
        49,
        'https://images.unsplash.com/photo-1513104890138-7c749659a591?auto=format&fit=crop&w=900&q=80',
        'D',
        '#006491',
        '₹450 for two',
        'Arera Colony Link Rd',
        23.2125,
        77.4260,
        32,
        25,
      ],
      [
        'burger-king',
        'Burger King',
        'Flame-Grilled Burgers, Shakes',
        4.1,
        'Demo rating',
        36,
        4.9,
        59,
        'https://images.unsplash.com/photo-1550547660-d9450f859349?auto=format&fit=crop&w=900&q=80',
        'BK',
        '#D62300',
        '₹380 for two',
        'Habibganj Commercial Hub',
        23.2215,
        77.4355,
        22,
        36,
      ],
      [
        'kfc',
        'KFC',
        'Fried Chicken, Rice Bowls, Wraps',
        4.0,
        'Demo rating',
        39,
        5.3,
        62,
        'https://images.unsplash.com/photo-1562967914-608f82629710?auto=format&fit=crop&w=900&q=80',
        'KFC',
        '#A3080C',
        '₹450 for two',
        'Hoshangabad Rd Hub',
        23.2250,
        77.4380,
        28,
        20,
      ],
      [
        'pizzahut',
        'Pizza Hut',
        'Pan Pizzas, Pastas, Desserts',
        4.1,
        'Demo rating',
        35,
        4.4,
        54,
        'https://images.unsplash.com/photo-1574071318508-1cdbab80d002?auto=format&fit=crop&w=900&q=80',
        'PH',
        '#EE3124',
        '₹500 for two',
        'Gulmohar Square',
        23.2160,
        77.4290,
        29,
        33,
      ],
    ] as const;

    for (const r of restaurants) {
      insertRestaurant.run(...r);
    }

    const insertMenu = db.prepare(`
      INSERT INTO menu_items (
        id, restaurant_id, name, description, price, category, is_veg, is_bestseller, image_url
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const menuItems = [
      [
        'mcd-1',
        'mcdonalds',
        'McAloo Tikki Burger Meal',
        'Crispy spiced potato patty burger served with medium fries and chilled Coke.',
        249,
        'Meals & Combos',
        1,
        1,
        'https://images.unsplash.com/photo-1571091718767-18b5b1457add?auto=format&fit=crop&w=400&q=80',
      ],
      [
        'mcd-2',
        'mcdonalds',
        'McSpicy Paneer Burger',
        'Rich paneer patty coated in fiery spices with crunchy lettuce and tandoori sauce.',
        189,
        'Burgers',
        1,
        1,
        'https://images.unsplash.com/photo-1586190848861-99aa4a171e90?auto=format&fit=crop&w=400&q=80',
      ],
      [
        'mcd-3',
        'mcdonalds',
        'McChicken Burger',
        'Tender chicken patty topped with creamy mayo and crisp shredded lettuce.',
        149,
        'Burgers',
        0,
        0,
        'https://images.unsplash.com/photo-1606755962773-d324e0a13086?auto=format&fit=crop&w=400&q=80',
      ],
      [
        'mcd-4',
        'mcdonalds',
        'Peri Peri Fries (Medium)',
        'Golden salted fries tossed in zesty peri-peri spice mix.',
        119,
        'Sides & Beverages',
        1,
        0,
        'https://images.unsplash.com/photo-1576107232684-1279f390859f?auto=format&fit=crop&w=400&q=80',
      ],
      [
        'mcd-5',
        'mcdonalds',
        'McFlurry Oreo (Regular)',
        'Creamy vanilla soft serve swirled with crunchy crushed Oreo bits.',
        125,
        'Sides & Beverages',
        1,
        0,
        'https://images.unsplash.com/photo-1563805042-7684c019e1cb?auto=format&fit=crop&w=400&q=80',
      ],
      [
        'dom-1',
        'dominos',
        'Margherita Pizza (Medium)',
        'Classic hand-tossed crust layered with tangy tomato sauce and 100% mozzarella.',
        259,
        'Classic Pizzas',
        1,
        1,
        'https://images.unsplash.com/photo-1574071318508-1cdbab80d002?auto=format&fit=crop&w=400&q=80',
      ],
      [
        'dom-2',
        'dominos',
        'Peppy Paneer Pizza (Medium)',
        'Spiced paneer cubes, crisp capsicum, and red paprika over molten cheese.',
        399,
        'Classic Pizzas',
        1,
        0,
        'https://images.unsplash.com/photo-1565299624946-b28f40a0ae38?auto=format&fit=crop&w=400&q=80',
      ],
      [
        'dom-3',
        'dominos',
        'Stuffed Garlic Breadsticks',
        'Freshly baked breadsticks stuffed with sweet corn, jalapenos, and cheese.',
        169,
        'Sides',
        1,
        1,
        'https://images.unsplash.com/photo-1619535860434-ba1d8fa12536?auto=format&fit=crop&w=400&q=80',
      ],
      [
        'bk-1',
        'burger-king',
        'Crispy Veg Whopper Jr. Meal',
        'Whopper Jr. with fresh tomatoes, onions, medium fries, and Pepsi.',
        239,
        'Meals & Combos',
        1,
        1,
        'https://images.unsplash.com/photo-1550547660-d9450f859349?auto=format&fit=crop&w=400&q=80',
      ],
      [
        'bk-2',
        'burger-king',
        'Fiery Chicken Burger',
        'Spicy crunchy chicken fillet with smoky chipotle mayo.',
        199,
        'Burgers',
        0,
        0,
        'https://images.unsplash.com/photo-1568901346375-23c9450c58cd?auto=format&fit=crop&w=400&q=80',
      ],
      [
        'kfc-1',
        'kfc',
        'Classic Chicken Rice Bowlz',
        'Spiced aromatic rice topped with crispy popcorn chicken and signature gravy.',
        219,
        'Rice Bowls',
        0,
        1,
        'https://images.unsplash.com/photo-1562967914-608f82629710?auto=format&fit=crop&w=400&q=80',
      ],
      [
        'kfc-2',
        'kfc',
        'Veg Zinger Burger',
        'Crunchy vegetable patty with spicy mayo in a toasted sesame bun.',
        179,
        'Burgers',
        1,
        0,
        'https://images.unsplash.com/photo-1551782450-a2132b4ba21d?auto=format&fit=crop&w=400&q=80',
      ],
      [
        'ph-1',
        'pizzahut',
        'Tandoori Paneer Pan Pizza (Personal)',
        'Thick pan crust topped with smoky tandoori paneer and red onions.',
        269,
        'Pan Pizzas',
        1,
        1,
        'https://images.unsplash.com/photo-1513104890138-7c749659a591?auto=format&fit=crop&w=400&q=80',
      ],
      [
        'ph-2',
        'pizzahut',
        'Cheesy Baked Penne Pasta',
        'Penne pasta baked in creamy tomato herb sauce with melted cheese.',
        229,
        'Pastas',
        1,
        0,
        'https://images.unsplash.com/photo-1621996346565-e3dbc646d9a9?auto=format&fit=crop&w=400&q=80',
      ],
    ] as const;

    for (const m of menuItems) {
      insertMenu.run(...m);
    }

    if (options.includeSampleRequests !== false) {
      const expiresIn10 = new Date(Date.now() + 9 * 60 * 1000).toISOString();
      const expiresIn8 = new Date(Date.now() + 8 * 60 * 1000).toISOString();

      const insertReq = db.prepare(`
        INSERT INTO requests (
          id, creator_id, restaurant_id, status, matching_preference,
          minimum_participants, maximum_participants, matching_window_minutes,
          approximate_area, trip_id, infeasible_reason, created_at, expires_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);

      const insertPart = db.prepare(`
        INSERT INTO participants (
          id, request_id, user_id, status, solo_delivery_fee,
          route_detour_km, delivery_allocation, joined_at, confirmed_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);

      // Seed a Domino's request (demonstrates incompatible restaurant filtering) and a Burger King request
      // Note: McDonald's is left clean or lightly seeded with Priya's community request so Prachi & Rohan can create/join fresh McDonald's requests cleanly!
      insertReq.run(
        'req-dom-sneha',
        'user-sneha',
        'dominos',
        'waiting',
        'trusted_first',
        2,
        4,
        10,
        'IIIT Study Circle — Kolar Rd Phase 2',
        null,
        null,
        nowIso,
        expiresIn10
      );
      insertPart.run(
        'part-dom-sneha',
        'req-dom-sneha',
        'user-sneha',
        'joined',
        49,
        0.35,
        49,
        nowIso,
        null
      );

      insertReq.run(
        'req-bk-priya',
        'user-priya',
        'burger-king',
        'waiting',
        'nearby_all',
        2,
        4,
        10,
        'Shantiniketan Rented Flats, Neelbad',
        null,
        null,
        nowIso,
        expiresIn8
      );
      insertPart.run(
        'part-bk-priya',
        'req-bk-priya',
        'user-priya',
        'joined',
        59,
        0.55,
        59,
        nowIso,
        null
      );
    }

    db.exec('COMMIT;');
  } catch (err) {
    db.exec('ROLLBACK;');
    throw err;
  }
}
