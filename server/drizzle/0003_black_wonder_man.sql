CREATE TABLE IF NOT EXISTS "item_acumatica_attributes" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"part_number" text NOT NULL,
	"item_class" text,
	"posting_class" text,
	"type" text,
	"is_kit" boolean DEFAULT false NOT NULL,
	"valuation_method" text,
	"tax_category" text,
	"lot_serial_class" text,
	"base_unit" text,
	"sales_unit" text,
	"purchase_unit" text,
	"revision_number" text,
	"updated_by" text NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "item_acumatica_attributes_part_number_unique" UNIQUE("part_number")
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "mbom_component_assignments" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"parent_part_number" text NOT NULL,
	"branch" text DEFAULT '1550' NOT NULL,
	"component_part_number" text NOT NULL,
	"work_center_id" bigint,
	"sub_sequence_id" bigint,
	"is_outside_process" boolean DEFAULT false NOT NULL,
	"updated_by" text NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "mbom_sub_sequences" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"work_center_id" bigint NOT NULL,
	"sequence_number" integer NOT NULL,
	"description" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "work_centers" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"branch" text DEFAULT '1550' NOT NULL,
	"name" text NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"created_by" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "mbom_component_assignments" ADD CONSTRAINT "mbom_component_assignments_work_center_id_work_centers_id_fk" FOREIGN KEY ("work_center_id") REFERENCES "public"."work_centers"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "mbom_component_assignments" ADD CONSTRAINT "mbom_component_assignments_sub_sequence_id_mbom_sub_sequences_id_fk" FOREIGN KEY ("sub_sequence_id") REFERENCES "public"."mbom_sub_sequences"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "mbom_sub_sequences" ADD CONSTRAINT "mbom_sub_sequences_work_center_id_work_centers_id_fk" FOREIGN KEY ("work_center_id") REFERENCES "public"."work_centers"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "uq_mbom_component_assignments" ON "mbom_component_assignments" USING btree ("parent_part_number","branch","component_part_number");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "uq_mbom_sub_sequences_wc_seq" ON "mbom_sub_sequences" USING btree ("work_center_id","sequence_number");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "uq_work_centers_branch_name" ON "work_centers" USING btree ("branch","name");