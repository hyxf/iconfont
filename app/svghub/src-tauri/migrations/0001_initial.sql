CREATE TABLE IF NOT EXISTS collection (
  id INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL,
  source_id INTEGER NOT NULL UNIQUE,
  name TEXT NOT NULL,
  description TEXT,
  slug TEXT,
  icons_count INTEGER DEFAULT 0,
  visits_count INTEGER DEFAULT 0,
  likes_count INTEGER DEFAULT 0,
  favorite_count INTEGER DEFAULT 0,
  is_favorite INTEGER DEFAULT 0,
  created_at TEXT,
  updated_at TEXT
);

CREATE TABLE IF NOT EXISTS icon (
  id INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL,
  source_id INTEGER NOT NULL,
  collection_source_id INTEGER NOT NULL,
  name TEXT NOT NULL,
  origin_svg_path TEXT NOT NULL,
  show_svg_path TEXT NOT NULL,
  is_favorite INTEGER DEFAULT 0,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT DEFAULT CURRENT_TIMESTAMP
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_collection_source_id ON collection(source_id);
CREATE INDEX IF NOT EXISTS idx_collection_name ON collection(name);
CREATE INDEX IF NOT EXISTS idx_collection_description ON collection(description);
CREATE INDEX IF NOT EXISTS idx_collection_slug ON collection(slug);
CREATE INDEX IF NOT EXISTS idx_collection_is_favorite ON collection(is_favorite);
CREATE UNIQUE INDEX IF NOT EXISTS idx_icon_collection_source_unique ON icon(collection_source_id, source_id);
CREATE INDEX IF NOT EXISTS idx_icon_source_id ON icon(source_id);
CREATE INDEX IF NOT EXISTS idx_icon_name ON icon(name);
CREATE INDEX IF NOT EXISTS idx_icon_is_favorite ON icon(is_favorite);

CREATE VIRTUAL TABLE IF NOT EXISTS icon_name_fts USING fts5(
  name, content=icon, content_rowid=id, tokenize='trigram'
);
INSERT INTO icon_name_fts(icon_name_fts) VALUES ('rebuild');

CREATE TRIGGER IF NOT EXISTS icon_name_fts_insert AFTER INSERT ON icon BEGIN
  INSERT INTO icon_name_fts(rowid, name) VALUES (new.id, new.name);
END;
CREATE TRIGGER IF NOT EXISTS icon_name_fts_delete AFTER DELETE ON icon BEGIN
  INSERT INTO icon_name_fts(icon_name_fts, rowid, name) VALUES ('delete', old.id, old.name);
END;
CREATE TRIGGER IF NOT EXISTS icon_name_fts_update AFTER UPDATE OF name ON icon BEGIN
  INSERT INTO icon_name_fts(icon_name_fts, rowid, name) VALUES ('delete', old.id, old.name);
  INSERT INTO icon_name_fts(rowid, name) VALUES (new.id, new.name);
END;
