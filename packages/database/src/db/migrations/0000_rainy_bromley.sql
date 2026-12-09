CREATE TABLE `collection` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`source_id` integer NOT NULL,
	`name` text NOT NULL,
	`description` text,
	`slug` text,
	`icons_count` integer DEFAULT 0,
	`visits_count` integer DEFAULT 0,
	`likes_count` integer DEFAULT 0,
	`favorite_count` integer DEFAULT 0,
	`is_favorite` integer DEFAULT 0,
	`created_at` text,
	`updated_at` text
);
--> statement-breakpoint
CREATE UNIQUE INDEX `collection_source_id_unique` ON `collection` (`source_id`);--> statement-breakpoint
CREATE INDEX `idx_collection_source_id` ON `collection` (`source_id`);--> statement-breakpoint
CREATE TABLE `icon` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`source_id` integer NOT NULL,
	`collection_source_id` integer NOT NULL,
	`name` text NOT NULL,
	`origin_svg_path` text NOT NULL,
	`show_svg_path` text NOT NULL,
	`is_favorite` integer DEFAULT 0,
	`created_at` text DEFAULT CURRENT_TIMESTAMP,
	`updated_at` text DEFAULT CURRENT_TIMESTAMP
);
--> statement-breakpoint
CREATE UNIQUE INDEX `idx_icon_collection_source_unique` ON `icon` (`collection_source_id`,`source_id`);--> statement-breakpoint
CREATE INDEX `idx_icon_source_id` ON `icon` (`source_id`);--> statement-breakpoint
CREATE INDEX `idx_collection_name` ON `collection` (`name`);--> statement-breakpoint
CREATE INDEX `idx_collection_description` ON `collection` (`description`);--> statement-breakpoint
CREATE INDEX `idx_collection_slug` ON `collection` (`slug`);--> statement-breakpoint
CREATE INDEX `idx_icon_name` ON `icon` (`name`);--> statement-breakpoint
CREATE INDEX `idx_collection_is_favorite` ON `collection` (`is_favorite`);--> statement-breakpoint
CREATE INDEX `idx_icon_is_favorite` ON `icon` (`is_favorite`);
