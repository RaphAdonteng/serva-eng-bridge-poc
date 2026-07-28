DO $$ BEGIN
 CREATE TYPE "public"."revision_disposition" AS ENUM('no_impact', 'use_up_stock', 'scrap', 'send_for_rework');
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
ALTER TYPE "role_name" ADD VALUE 'sales';--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "revision_dispositions" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"part_number" text NOT NULL,
	"disposition" "revision_disposition" NOT NULL,
	"reason" text,
	"ncr_location" text,
	"rework_reference_type" text,
	"rework_reference_number" text,
	"notify_roles" text[] DEFAULT '{}' NOT NULL,
	"decided_by" text NOT NULL,
	"decided_at" timestamp with time zone DEFAULT now() NOT NULL
);
