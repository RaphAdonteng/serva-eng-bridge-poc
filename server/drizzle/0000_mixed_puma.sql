DO $$ BEGIN
 CREATE TYPE "public"."attribution_status" AS ENUM('SERVA', 'MANUFACTURER', 'UNKNOWN', 'CONFLICTING');
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 CREATE TYPE "public"."bom_delta_status" AS ENUM('NEW', 'UNCHANGED', 'CHANGED_REVIEW', 'AMBIGUOUS_MATCH', 'FAILED_CHECK', 'PENDING_MAPPING');
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 CREATE TYPE "public"."item_delta_status" AS ENUM('NEW', 'UNCHANGED', 'FORMAT_ONLY', 'CHANGED_REVIEW', 'AMBIGUOUS_MATCH', 'FAILED_CHECK', 'PENDING_MAPPING');
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 CREATE TYPE "public"."match_confidence" AS ENUM('HIGH', 'MEDIUM', 'LOW');
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 CREATE TYPE "public"."match_provenance" AS ENUM('EXACT_BI', 'STRUCTURAL', 'NONE');
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 CREATE TYPE "public"."review_status" AS ENUM('pending', 'approved', 'rejected', 'deferred', 'needs_clarification', 'promoted_exception');
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 CREATE TYPE "public"."role_name" AS ENUM('engineer', 'manufacturer', 'admin');
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 CREATE TYPE "public"."sync_status" AS ENUM('In Sync', 'MBOM Missing', 'EBOM Revision Ahead', 'Item Blocker', 'Validation or Import Failed', 'Manually Deferred');
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "acumatica_items" (
	"item_number" text PRIMARY KEY NOT NULL,
	"description" text,
	"revision" text,
	"item_class" text,
	"posting_class" text,
	"uom" text,
	"stock_flag" boolean,
	"branch" text,
	"active_status" text,
	"hold_status" boolean,
	"last_synced_at" timestamp with time zone,
	"source_mode" text DEFAULT 'MOCK' NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "acumatica_mboms" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"parent_item_number" text NOT NULL,
	"mbom_id" text NOT NULL,
	"branch" text NOT NULL,
	"mbom_revision" text,
	"component_item_number" text NOT NULL,
	"quantity_per" numeric(18, 6),
	"uom" text,
	"line_ref" text,
	"last_synced_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "audit_log" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"track" text NOT NULL,
	"entity_type" text NOT NULL,
	"entity_key" text NOT NULL,
	"action" text NOT NULL,
	"actor" text NOT NULL,
	"reason" text,
	"follow_up_date" date,
	"owner_or_question" text,
	"before_state" jsonb,
	"after_state" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "bom_alignment_queue" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"parent_part_number" text NOT NULL,
	"branch" text DEFAULT '1550' NOT NULL,
	"ebom_revision" text,
	"ebom_release_status" text,
	"effective_date" date,
	"mbom_id" text,
	"mbom_revision" text,
	"sync_status" "sync_status" NOT NULL,
	"blocking_item_ids" uuid[],
	"action_owner" text,
	"notes" text,
	"last_modified_ebom" timestamp with time zone,
	"last_modified_mbom" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"decided_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "bom_cycle_detections" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"batch_id" text NOT NULL,
	"root_part_number" text NOT NULL,
	"cycle_path" text[] NOT NULL,
	"detected_at" timestamp with time zone DEFAULT now() NOT NULL,
	"resolved" boolean DEFAULT false NOT NULL,
	"resolved_by" text,
	"resolved_at" timestamp with time zone,
	"resolution_note" text
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "bom_delta_results" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"batch_id" text NOT NULL,
	"parent_part_number" text NOT NULL,
	"component_part_number" text NOT NULL,
	"bom_sequence" text NOT NULL,
	"status" "bom_delta_status" NOT NULL,
	"match_provenance" "match_provenance" DEFAULT 'NONE' NOT NULL,
	"match_confidence" "match_confidence",
	"field_diffs" jsonb,
	"detected_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "bom_lines_current" (
	"bom_line_id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"parent_part_number" text NOT NULL,
	"component_part_number" text NOT NULL,
	"bom_sequence" text NOT NULL,
	"quantity_per" numeric(18, 6) NOT NULL,
	"is_zero_qty" boolean DEFAULT false NOT NULL,
	"uom" text,
	"latest_batch_id" text NOT NULL,
	"first_seen_batch_id" text,
	"last_seen_batch_id" text,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "bronze_reference_snapshot" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"part_number" text NOT NULL,
	"bronze_pn" text,
	"bronze_pa" text,
	"revision" text,
	"revision_date" date,
	"ed" text,
	"eng_description" text,
	"status" text,
	"approved_by" text,
	"approved_date" date,
	"luser" text,
	"owner_raw" text,
	"origin_raw" text,
	"source_company" text,
	"company_evidence" text,
	"engineering_group" text,
	"match_count" integer DEFAULT 1 NOT NULL,
	"fetched_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "exception_lookup_history" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"part_number" text NOT NULL,
	"looked_up_by" text NOT NULL,
	"looked_up_at" timestamp with time zone DEFAULT now() NOT NULL,
	"original_exclusion_reason" text,
	"promoted" boolean DEFAULT false NOT NULL,
	"override_reason" text
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "field_mapping_config" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"entity_type" text NOT NULL,
	"source_field" text NOT NULL,
	"target_field" text NOT NULL,
	"default_value" text,
	"requirement_level" text NOT NULL,
	"transform" text,
	"active" boolean DEFAULT true NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"updated_by" text,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "import_batches" (
	"batch_id" text PRIMARY KEY NOT NULL,
	"source_extract_id" text NOT NULL,
	"source_date" date NOT NULL,
	"declared_item_count" integer,
	"actual_item_count" integer,
	"declared_bom_count" integer,
	"actual_bom_count" integer,
	"item_control_mismatch" boolean DEFAULT false NOT NULL,
	"bom_control_mismatch" boolean DEFAULT false NOT NULL,
	"ingested_at" timestamp with time zone DEFAULT now() NOT NULL,
	"ingested_by" text,
	"status" text DEFAULT 'COMPLETE' NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "import_records" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"import_batch_ref" text NOT NULL,
	"entity_type" text NOT NULL,
	"entity_key" text NOT NULL,
	"payload" jsonb NOT NULL,
	"status" text NOT NULL,
	"raw_response" jsonb,
	"submitted_by" text NOT NULL,
	"submitted_at" timestamp with time zone DEFAULT now() NOT NULL,
	"resolved_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "item_delta_results" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"batch_id" text NOT NULL,
	"part_number" text NOT NULL,
	"compared_against_batch_id" text,
	"status" "item_delta_status" NOT NULL,
	"field_diffs" jsonb,
	"bronze_snapshot_id" bigint,
	"detected_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "items_current" (
	"item_id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"part_number" text NOT NULL,
	"is_ambiguous_key" boolean DEFAULT false NOT NULL,
	"latest_batch_id" text NOT NULL,
	"description_1" text,
	"description_2" text,
	"description_3" text,
	"uom" text,
	"item_field_6_unknown" text,
	"item_field_12_unknown" text,
	"normalized_key_hash" text NOT NULL,
	"attribution_status" "attribution_status" DEFAULT 'UNKNOWN' NOT NULL,
	"attribution_source_field" text,
	"first_seen_batch_id" text,
	"last_seen_batch_id" text,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "permissions" (
	"id" serial PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	CONSTRAINT "permissions_name_unique" UNIQUE("name")
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "raw_bom_batch_rows" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"batch_id" text NOT NULL,
	"source_row_number" integer NOT NULL,
	"parent_part_number" text NOT NULL,
	"component_part_number" text NOT NULL,
	"bom_sequence" text NOT NULL,
	"quantity_per" numeric(18, 6) NOT NULL,
	"uom" text,
	"bom_reference_unknown" text,
	"is_zero_qty" boolean DEFAULT false NOT NULL,
	"raw_line" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "raw_item_batch_rows" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"batch_id" text NOT NULL,
	"source_row_number" integer NOT NULL,
	"part_number" text NOT NULL,
	"item_field_6_unknown" text,
	"description_1" text,
	"description_2" text,
	"description_3" text,
	"uom" text,
	"item_field_12_unknown" text,
	"raw_line" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "review_queue" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"item_id" uuid NOT NULL,
	"batch_id" text NOT NULL,
	"delta_status" "item_delta_status" NOT NULL,
	"inclusion_reasons" text[] NOT NULL,
	"status" "review_status" DEFAULT 'pending' NOT NULL,
	"assigned_reviewer" text,
	"decision_reason" text,
	"owner_or_question" text,
	"follow_up_date" date,
	"engineering_approved_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"decided_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "roles" (
	"id" serial PRIMARY KEY NOT NULL,
	"name" "role_name" NOT NULL,
	CONSTRAINT "roles_name_unique" UNIQUE("name")
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "user_permissions" (
	"user_id" bigint NOT NULL,
	"permission_id" integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "user_roles" (
	"user_id" bigint NOT NULL,
	"role_id" integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "users" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"email" text NOT NULL,
	"display_name" text NOT NULL,
	"auth_provider" text DEFAULT 'dev-fixed' NOT NULL,
	"provider_subject" text,
	"active" boolean DEFAULT true NOT NULL,
	CONSTRAINT "users_email_unique" UNIQUE("email")
);
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "bom_cycle_detections" ADD CONSTRAINT "bom_cycle_detections_batch_id_import_batches_batch_id_fk" FOREIGN KEY ("batch_id") REFERENCES "public"."import_batches"("batch_id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "bom_delta_results" ADD CONSTRAINT "bom_delta_results_batch_id_import_batches_batch_id_fk" FOREIGN KEY ("batch_id") REFERENCES "public"."import_batches"("batch_id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "bom_lines_current" ADD CONSTRAINT "bom_lines_current_latest_batch_id_import_batches_batch_id_fk" FOREIGN KEY ("latest_batch_id") REFERENCES "public"."import_batches"("batch_id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "bom_lines_current" ADD CONSTRAINT "bom_lines_current_first_seen_batch_id_import_batches_batch_id_fk" FOREIGN KEY ("first_seen_batch_id") REFERENCES "public"."import_batches"("batch_id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "bom_lines_current" ADD CONSTRAINT "bom_lines_current_last_seen_batch_id_import_batches_batch_id_fk" FOREIGN KEY ("last_seen_batch_id") REFERENCES "public"."import_batches"("batch_id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "item_delta_results" ADD CONSTRAINT "item_delta_results_batch_id_import_batches_batch_id_fk" FOREIGN KEY ("batch_id") REFERENCES "public"."import_batches"("batch_id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "item_delta_results" ADD CONSTRAINT "item_delta_results_compared_against_batch_id_import_batches_batch_id_fk" FOREIGN KEY ("compared_against_batch_id") REFERENCES "public"."import_batches"("batch_id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "item_delta_results" ADD CONSTRAINT "item_delta_results_bronze_snapshot_id_bronze_reference_snapshot_id_fk" FOREIGN KEY ("bronze_snapshot_id") REFERENCES "public"."bronze_reference_snapshot"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "items_current" ADD CONSTRAINT "items_current_latest_batch_id_import_batches_batch_id_fk" FOREIGN KEY ("latest_batch_id") REFERENCES "public"."import_batches"("batch_id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "items_current" ADD CONSTRAINT "items_current_first_seen_batch_id_import_batches_batch_id_fk" FOREIGN KEY ("first_seen_batch_id") REFERENCES "public"."import_batches"("batch_id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "items_current" ADD CONSTRAINT "items_current_last_seen_batch_id_import_batches_batch_id_fk" FOREIGN KEY ("last_seen_batch_id") REFERENCES "public"."import_batches"("batch_id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "raw_bom_batch_rows" ADD CONSTRAINT "raw_bom_batch_rows_batch_id_import_batches_batch_id_fk" FOREIGN KEY ("batch_id") REFERENCES "public"."import_batches"("batch_id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "raw_item_batch_rows" ADD CONSTRAINT "raw_item_batch_rows_batch_id_import_batches_batch_id_fk" FOREIGN KEY ("batch_id") REFERENCES "public"."import_batches"("batch_id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "review_queue" ADD CONSTRAINT "review_queue_item_id_items_current_item_id_fk" FOREIGN KEY ("item_id") REFERENCES "public"."items_current"("item_id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "review_queue" ADD CONSTRAINT "review_queue_batch_id_import_batches_batch_id_fk" FOREIGN KEY ("batch_id") REFERENCES "public"."import_batches"("batch_id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "user_permissions" ADD CONSTRAINT "user_permissions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "user_permissions" ADD CONSTRAINT "user_permissions_permission_id_permissions_id_fk" FOREIGN KEY ("permission_id") REFERENCES "public"."permissions"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "user_roles" ADD CONSTRAINT "user_roles_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "user_roles" ADD CONSTRAINT "user_roles_role_id_roles_id_fk" FOREIGN KEY ("role_id") REFERENCES "public"."roles"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "uq_acumatica_mboms_line" ON "acumatica_mboms" USING btree ("parent_item_number","branch","mbom_id","component_item_number");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "uq_bom_alignment_parent_branch_mbom" ON "bom_alignment_queue" USING btree ("parent_part_number","branch","mbom_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_bom_alignment_sync_status" ON "bom_alignment_queue" USING btree ("sync_status");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "uq_bom_delta_results_batch_line" ON "bom_delta_results" USING btree ("batch_id","parent_part_number","bom_sequence");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "uq_bom_lines_current_parent_seq" ON "bom_lines_current" USING btree ("parent_part_number","bom_sequence");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_bom_lines_current_parent" ON "bom_lines_current" USING btree ("parent_part_number");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_bom_lines_current_component" ON "bom_lines_current" USING btree ("component_part_number");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_bronze_ref_snapshot_pn" ON "bronze_reference_snapshot" USING btree ("part_number");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_import_records_status" ON "import_records" USING btree ("status");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "uq_item_delta_results_batch_part" ON "item_delta_results" USING btree ("batch_id","part_number");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "uq_items_current_pn_unambiguous" ON "items_current" USING btree ("part_number") WHERE "items_current"."is_ambiguous_key" = false;--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "uq_raw_bom_batch_rows_batch_row" ON "raw_bom_batch_rows" USING btree ("batch_id","source_row_number");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_raw_bom_batch_rows_parent" ON "raw_bom_batch_rows" USING btree ("parent_part_number","batch_id");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "uq_raw_item_batch_rows_batch_row" ON "raw_item_batch_rows" USING btree ("batch_id","source_row_number");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_raw_item_batch_rows_pn" ON "raw_item_batch_rows" USING btree ("part_number","batch_id");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "pk_user_permissions" ON "user_permissions" USING btree ("user_id","permission_id");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "pk_user_roles" ON "user_roles" USING btree ("user_id","role_id");