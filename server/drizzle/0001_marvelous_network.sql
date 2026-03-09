CREATE TABLE `users` (
	`id` text PRIMARY KEY NOT NULL,
	`email` text NOT NULL,
	`password_hash` text NOT NULL,
	`display_name` text NOT NULL,
	`role` text DEFAULT 'author' NOT NULL,
	`created_at` text DEFAULT (datetime('now')) NOT NULL,
	`updated_at` text DEFAULT (datetime('now')) NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `idx_users_email` ON `users` (`email`);--> statement-breakpoint
ALTER TABLE `posts` ADD `scheduled_at` text;--> statement-breakpoint
ALTER TABLE `posts` ADD `scheduled_endpoint_id` text;--> statement-breakpoint
ALTER TABLE `posts` ADD `created_by` text;--> statement-breakpoint
CREATE INDEX `idx_posts_scheduled_at` ON `posts` (`scheduled_at`);