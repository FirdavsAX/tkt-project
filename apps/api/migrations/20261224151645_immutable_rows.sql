-- Rows that must never change once they are final. Drizzle does not manage triggers, so later
-- changes to them also go into custom migrations.
CREATE FUNCTION "reject_row_change"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION '% on a final row of "%" is not allowed', TG_OP, TG_TABLE_NAME
    USING ERRCODE = 'restrict_violation';
END;
$$;
--> statement-breakpoint
CREATE TRIGGER "audit_entries_final" BEFORE UPDATE OR DELETE ON "audit_entries"
  FOR EACH ROW EXECUTE FUNCTION "reject_row_change"();
--> statement-breakpoint
CREATE TRIGGER "results_final" BEFORE UPDATE OR DELETE ON "results"
  FOR EACH ROW EXECUTE FUNCTION "reject_row_change"();
--> statement-breakpoint
CREATE TRIGGER "attempts_final" BEFORE UPDATE OR DELETE ON "attempts"
  FOR EACH ROW WHEN (OLD."status" <> 'in_progress') EXECUTE FUNCTION "reject_row_change"();
--> statement-breakpoint
CREATE TRIGGER "lesson_versions_final" BEFORE UPDATE OR DELETE ON "lesson_versions"
  FOR EACH ROW WHEN (OLD."published_at" IS NOT NULL) EXECUTE FUNCTION "reject_row_change"();
--> statement-breakpoint
CREATE TRIGGER "question_versions_final" BEFORE UPDATE OR DELETE ON "question_versions"
  FOR EACH ROW WHEN (OLD."published_at" IS NOT NULL) EXECUTE FUNCTION "reject_row_change"();
--> statement-breakpoint
CREATE TRIGGER "assessment_versions_final" BEFORE UPDATE OR DELETE ON "assessment_versions"
  FOR EACH ROW WHEN (OLD."published_at" IS NOT NULL) EXECUTE FUNCTION "reject_row_change"();
--> statement-breakpoint
CREATE TRIGGER "access_grants_no_delete" BEFORE DELETE ON "access_grants"
  FOR EACH ROW EXECUTE FUNCTION "reject_row_change"();
--> statement-breakpoint
-- A grant can only go from active to revoked, with everything else unchanged.
CREATE TRIGGER "access_grants_only_revoke" BEFORE UPDATE ON "access_grants"
  FOR EACH ROW WHEN (
    OLD."status" = 'revoked' OR NEW."status" <> 'revoked' OR
    (OLD."id", OLD."user_id", OLD."product_id", OLD."purchase_request_id", OLD."source", OLD."reason", OLD."granted_by", OLD."granted_at")
      IS DISTINCT FROM
    (NEW."id", NEW."user_id", NEW."product_id", NEW."purchase_request_id", NEW."source", NEW."reason", NEW."granted_by", NEW."granted_at")
  ) EXECUTE FUNCTION "reject_row_change"();
--> statement-breakpoint
CREATE TRIGGER "grant_modules_final" BEFORE UPDATE OR DELETE ON "grant_modules"
  FOR EACH ROW EXECUTE FUNCTION "reject_row_change"();
