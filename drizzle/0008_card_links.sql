CREATE TABLE "card_links" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"person_id" uuid NOT NULL,
	"token_hash" text NOT NULL,
	"token_enc" text NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"revoked_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "card_links" ADD CONSTRAINT "card_links_person_id_people_id_fk" FOREIGN KEY ("person_id") REFERENCES "public"."people"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "card_links_token_uq" ON "card_links" USING btree ("token_hash");--> statement-breakpoint
CREATE INDEX "card_links_person_idx" ON "card_links" USING btree ("person_id");--> statement-breakpoint
CREATE INDEX "people_name_idx" ON "people" USING btree ("full_name");