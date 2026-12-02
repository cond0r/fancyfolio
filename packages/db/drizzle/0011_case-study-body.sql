ALTER TABLE "case_studies" ADD COLUMN "body" jsonb DEFAULT '{"format":1,"blocks":[]}'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "case_studies" ADD CONSTRAINT "case_studies_body_check" CHECK (case jsonb_typeof("case_studies"."body" -> 'blocks') when 'array' then length("case_studies"."body"::text) <= 400000 else false end);--> statement-breakpoint
CREATE OR REPLACE FUNCTION app.clear_source_hash() RETURNS trigger LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF NEW.source_hash IS NOT DISTINCT FROM OLD.source_hash AND (
    NEW.slug IS DISTINCT FROM OLD.slug
    OR NEW.title IS DISTINCT FROM OLD.title
    OR NEW.summary IS DISTINCT FROM OLD.summary
    OR NEW.body_md IS DISTINCT FROM OLD.body_md
    OR NEW.body IS DISTINCT FROM OLD.body
    OR (NEW.published_at IS NULL) IS DISTINCT FROM (OLD.published_at IS NULL)
  ) THEN
    NEW.source_hash := NULL;
  END IF;
  RETURN NEW;
END
$$;
