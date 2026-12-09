CREATE VIRTUAL TABLE `icon_name_fts` USING fts5(
	`name`,
	content=`icon`,
	content_rowid=`id`,
	tokenize='trigram'
);
--> statement-breakpoint
INSERT INTO `icon_name_fts` (`icon_name_fts`) VALUES ('rebuild');
--> statement-breakpoint
CREATE TRIGGER `icon_name_fts_insert` AFTER INSERT ON `icon` BEGIN
	INSERT INTO `icon_name_fts` (`rowid`, `name`) VALUES (new.`id`, new.`name`);
END;
--> statement-breakpoint
CREATE TRIGGER `icon_name_fts_delete` AFTER DELETE ON `icon` BEGIN
	INSERT INTO `icon_name_fts` (`icon_name_fts`, `rowid`, `name`) VALUES ('delete', old.`id`, old.`name`);
END;
--> statement-breakpoint
CREATE TRIGGER `icon_name_fts_update` AFTER UPDATE OF `name` ON `icon` BEGIN
	INSERT INTO `icon_name_fts` (`icon_name_fts`, `rowid`, `name`) VALUES ('delete', old.`id`, old.`name`);
	INSERT INTO `icon_name_fts` (`rowid`, `name`) VALUES (new.`id`, new.`name`);
END;
