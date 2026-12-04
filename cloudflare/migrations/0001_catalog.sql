CREATE TABLE IF NOT EXISTS catalog_state (id INTEGER PRIMARY KEY CHECK(id=1), revision INTEGER NOT NULL, groups_json TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS catalog_items (position INTEGER PRIMARY KEY, data_json TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS catalog_revisions (revision INTEGER PRIMARY KEY);
INSERT OR IGNORE INTO catalog_state VALUES(1,0,'["อาหารกล่อง","อาหารเพื่อสุขภาพ","สลัด","ขนมไทย","เบเกอรี่","แซนวิช","ผลไม้","ชุดเบรก","เค้กผลไม้","ผลไม้อบแห้ง/ขนมทานเล่น"]');
INSERT OR IGNORE INTO catalog_revisions VALUES(0);
