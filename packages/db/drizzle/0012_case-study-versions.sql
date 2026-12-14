ALTER TABLE "case_studies" ADD COLUMN "save_key" uuid;--> statement-breakpoint
ALTER TABLE "case_studies" ADD COLUMN "body_version" uuid DEFAULT gen_random_uuid() NOT NULL;--> statement-breakpoint
ALTER TABLE "case_studies" ADD COLUMN "meta_version" uuid DEFAULT gen_random_uuid() NOT NULL;--> statement-breakpoint
CREATE FUNCTION app.case_study_versions() RETURNS trigger LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    NEW.body_version := gen_random_uuid();
    NEW.meta_version := gen_random_uuid();
    NEW.save_key := NULL;
    RETURN NEW;
  END IF;
  NEW.body_version := CASE WHEN NEW.body IS DISTINCT FROM OLD.body
    THEN gen_random_uuid() ELSE OLD.body_version END;
  NEW.meta_version := CASE WHEN NEW.slug IS DISTINCT FROM OLD.slug
    OR NEW.title IS DISTINCT FROM OLD.title
    OR NEW.summary IS DISTINCT FROM OLD.summary
    OR NEW.experience_id IS DISTINCT FROM OLD.experience_id
    OR NEW.cover_url IS DISTINCT FROM OLD.cover_url
    OR NEW.published_at IS DISTINCT FROM OLD.published_at
    THEN gen_random_uuid() ELSE OLD.meta_version END;
  IF NEW.save_key IS NOT DISTINCT FROM OLD.save_key THEN
    NEW.save_key := NULL;
  END IF;
  RETURN NEW;
END
$$;
--> statement-breakpoint
REVOKE EXECUTE ON FUNCTION app.case_study_versions() FROM PUBLIC;
--> statement-breakpoint
CREATE TRIGGER case_studies_versions BEFORE INSERT OR UPDATE ON public.case_studies
  FOR EACH ROW EXECUTE FUNCTION app.case_study_versions();
