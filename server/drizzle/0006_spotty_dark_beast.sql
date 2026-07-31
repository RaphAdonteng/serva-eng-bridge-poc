DO $$ BEGIN
 CREATE TYPE "public"."work_center_review_status" AS ENUM('active', 'pending_review');
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
ALTER TABLE "work_centers" ADD COLUMN "review_status" "work_center_review_status" DEFAULT 'active' NOT NULL;