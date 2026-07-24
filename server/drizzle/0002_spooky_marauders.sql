CREATE TABLE IF NOT EXISTS "item_overrides" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"part_number" text NOT NULL,
	"description" text,
	"uom" text,
	"updated_by" text NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "item_overrides_part_number_unique" UNIQUE("part_number")
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "mbom_manufacturing_steps" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"parent_part_number" text NOT NULL,
	"branch" text DEFAULT '1550' NOT NULL,
	"operation_sequence" text NOT NULL,
	"work_center" text NOT NULL,
	"description" text,
	"setup_run_minutes" numeric(10, 2),
	"created_by" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "notifications" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"recipient_user_id" bigint NOT NULL,
	"type" text NOT NULL,
	"entity_type" text NOT NULL,
	"entity_key" text NOT NULL,
	"message" text NOT NULL,
	"read" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "review_queue" ADD COLUMN "ready_for_manufacturing_at" timestamp with time zone;--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "notifications" ADD CONSTRAINT "notifications_recipient_user_id_users_id_fk" FOREIGN KEY ("recipient_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "uq_mbom_mfg_steps_parent_branch_seq" ON "mbom_manufacturing_steps" USING btree ("parent_part_number","branch","operation_sequence");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_notifications_recipient" ON "notifications" USING btree ("recipient_user_id","read");