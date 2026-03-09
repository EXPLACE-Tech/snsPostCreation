CREATE TABLE `social_connections` (
	`id` text PRIMARY KEY NOT NULL,
	`provider` text NOT NULL,
	`connection_method` text NOT NULL,
	`display_name` text NOT NULL,
	`credentials_encrypted` text NOT NULL,
	`status` text DEFAULT 'active' NOT NULL,
	`capabilities` text DEFAULT '["publish"]' NOT NULL,
	`metadata` text,
	`enabled` integer DEFAULT true NOT NULL,
	`legacy_connector_config_id` text,
	`created_at` text DEFAULT (datetime('now')) NOT NULL,
	`updated_at` text DEFAULT (datetime('now')) NOT NULL
);
--> statement-breakpoint
CREATE INDEX `idx_social_connections_provider` ON `social_connections` (`provider`);--> statement-breakpoint
CREATE INDEX `idx_social_connections_status` ON `social_connections` (`status`);