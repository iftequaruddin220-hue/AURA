CREATE TABLE "saved_insights" (
	"id" text PRIMARY KEY NOT NULL,
	"workspace_id" text NOT NULL,
	"user_uid" text NOT NULL,
	"dataset_id" text,
	"title" text NOT NULL,
	"insight_type" text DEFAULT 'INSIGHT' NOT NULL,
	"preview" text DEFAULT '' NOT NULL,
	"target_tab" text DEFAULT 'overview' NOT NULL,
	"payload_json" jsonb NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "saved_insights" ADD CONSTRAINT "saved_insights_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "saved_insights" ADD CONSTRAINT "saved_insights_user_uid_users_uid_fk" FOREIGN KEY ("user_uid") REFERENCES "public"."users"("uid") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "saved_insights_workspace_updated_idx" ON "saved_insights" USING btree ("workspace_id","updated_at");--> statement-breakpoint
CREATE INDEX "saved_insights_user_workspace_idx" ON "saved_insights" USING btree ("user_uid","workspace_id");