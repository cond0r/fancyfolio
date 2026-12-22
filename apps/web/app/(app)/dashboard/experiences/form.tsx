'use client';

import type { ExperienceResponse } from '@fancyfolio/contracts';
import { useActionState } from 'react';
import { SubmitButton } from '@/components/submit-button.tsx';
import { TextField } from '@/components/text-field.tsx';
import type { FieldErrors } from '@/lib/dashboard.ts';
import {
  createExperience,
  deleteExperience,
  type ExperienceValues,
  updateExperience,
} from './actions.ts';

const empty: ExperienceValues = {
  company: '',
  role: '',
  location: '',
  startsOn: '',
  endsOn: '',
  summaryMd: '',
};

function Alert({ error }: { error: string | null }) {
  if (error === null) return null;
  return (
    <p role="alert" className="text-sm text-red-700">
      {error}
    </p>
  );
}

function ExperienceFields({
  values,
  fieldErrors,
}: {
  values: ExperienceValues;
  fieldErrors: FieldErrors;
}) {
  return (
    <>
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField
          label="Company"
          name="company"
          defaultValue={values.company}
          error={fieldErrors.company}
        />
        <TextField label="Role" name="role" defaultValue={values.role} error={fieldErrors.role} />
        <TextField
          label="Location"
          name="location"
          defaultValue={values.location}
          error={fieldErrors.location}
        />
        <TextField
          label="Starts"
          name="startsOn"
          type="date"
          defaultValue={values.startsOn}
          error={fieldErrors.startsOn}
        />
        <TextField
          label="Ends"
          name="endsOn"
          type="date"
          defaultValue={values.endsOn}
          error={fieldErrors.endsOn}
        />
      </div>
      <TextField
        label="Summary (markdown)"
        name="summaryMd"
        defaultValue={values.summaryMd}
        error={fieldErrors.summaryMd}
        rows={4}
      />
    </>
  );
}

export function NewExperienceForm({ idempotencyKey }: { idempotencyKey: string }) {
  const [state, action] = useActionState(createExperience, {
    values: empty,
    error: null,
    fieldErrors: {},
    idempotencyKey,
  });
  return (
    <form action={action} className="flex flex-col gap-4">
      <input type="hidden" name="idempotencyKey" value={state.idempotencyKey} />
      <ExperienceFields values={state.values} fieldErrors={state.fieldErrors} />
      <Alert error={state.error} />
      <SubmitButton label="Add experience" pendingLabel="Adding…" />
    </form>
  );
}

function ItemVersion({ item }: { item: ExperienceResponse }) {
  return (
    <>
      <input type="hidden" name="id" value={item.id} />
      <input type="hidden" name="updatedAt" value={item.updatedAt} />
    </>
  );
}

export function ExperienceItem({ item }: { item: ExperienceResponse }) {
  const { company, role, location, startsOn, endsOn, summaryMd } = item;
  const [saved, save] = useActionState(updateExperience, {
    values: { company, role, location, startsOn, endsOn: endsOn ?? '', summaryMd },
    error: null,
    fieldErrors: {},
  });
  const [deleted, remove] = useActionState(deleteExperience, { error: null, fieldErrors: {} });
  return (
    <article
      aria-label={item.company}
      className="flex flex-col gap-3 rounded-lg border border-neutral-200 p-4"
    >
      <form action={save} className="flex flex-col gap-4">
        <ItemVersion item={item} />
        <ExperienceFields values={saved.values} fieldErrors={saved.fieldErrors} />
        <Alert error={saved.error} />
        <SubmitButton label="Save" pendingLabel="Saving…" />
      </form>
      <form action={remove} className="flex flex-col gap-2">
        <ItemVersion item={item} />
        <Alert error={deleted.error} />
        <SubmitButton label="Delete" pendingLabel="Deleting…" tone="danger" />
      </form>
    </article>
  );
}
