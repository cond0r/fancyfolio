'use client';

import type { UpdateProfile } from '@fancyfolio/contracts';
import { useActionState, useId } from 'react';
import { SubmitButton } from '@/components/submit-button.tsx';
import { FieldError, TextField } from '@/components/text-field.tsx';
import { saveProfile } from './actions.ts';

const emptyLink = { label: '', url: '' };

function keyedRows(links: { label: string; url: string }[]) {
  const seen = new Map<string, number>();
  return links.map((link) => {
    const content = `${link.label}\n${link.url}`;
    const repeat = seen.get(content) ?? 0;
    seen.set(content, repeat + 1);
    return { ...link, key: `${content}\n${repeat}` };
  });
}

export function ProfileForm({ profile, maxLinks }: { profile: UpdateProfile; maxLinks: number }) {
  const { displayName, headline, location, bioMd, links } = profile;
  const [state, action] = useActionState(saveProfile, {
    values: { displayName, headline, location, bioMd, links },
    error: null,
    fieldErrors: {},
  });
  const linksErrorId = useId();
  const { values, fieldErrors } = state;
  const rows = keyedRows(
    values.links.length < maxLinks ? [...values.links, emptyLink] : values.links,
  );
  return (
    <form action={action} className="flex flex-col gap-4">
      <input type="hidden" name="updatedAt" value={profile.updatedAt} />
      <TextField
        label="Display name"
        name="displayName"
        defaultValue={values.displayName}
        error={fieldErrors.displayName}
      />
      <TextField
        label="Headline"
        name="headline"
        defaultValue={values.headline}
        error={fieldErrors.headline}
      />
      <TextField
        label="Location"
        name="location"
        defaultValue={values.location}
        error={fieldErrors.location}
      />
      <TextField
        label="Bio (markdown)"
        name="bioMd"
        defaultValue={values.bioMd}
        error={fieldErrors.bioMd}
        rows={8}
      />
      <fieldset className="flex flex-col gap-3">
        <legend className="text-sm">Links</legend>
        {rows.map((link, index) => (
          <div key={link.key} className="grid gap-3 sm:grid-cols-[1fr_2fr]">
            <TextField
              label={`Link ${index + 1} label`}
              name="linkLabel"
              defaultValue={link.label}
              error={undefined}
            />
            <TextField
              label={`Link ${index + 1} URL`}
              name="linkUrl"
              defaultValue={link.url}
              error={undefined}
            />
          </div>
        ))}
        <FieldError id={linksErrorId} message={fieldErrors.links} />
      </fieldset>
      {state.error !== null && (
        <p role="alert" className="text-sm text-red-700">
          {state.error}
        </p>
      )}
      <SubmitButton label="Save profile" pendingLabel="Saving…" />
    </form>
  );
}
