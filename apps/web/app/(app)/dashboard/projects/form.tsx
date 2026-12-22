'use client';

import type { ProjectResponse } from '@fancyfolio/contracts';
import { useActionState } from 'react';
import { SubmitButton } from '@/components/submit-button.tsx';
import { TextField } from '@/components/text-field.tsx';
import type { FieldErrors } from '@/lib/dashboard.ts';
import { Alert, ItemVersion } from '../item-form.tsx';
import { createProject, deleteProject, type ProjectValues, updateProject } from './actions.ts';

const empty: ProjectValues = { name: '', description: '', url: '', repoUrl: '', tags: '' };

function ProjectFields({
  values,
  fieldErrors,
}: {
  values: ProjectValues;
  fieldErrors: FieldErrors;
}) {
  return (
    <>
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField label="Name" name="name" defaultValue={values.name} error={fieldErrors.name} />
        <TextField label="Website" name="url" defaultValue={values.url} error={fieldErrors.url} />
        <TextField
          label="Source"
          name="repoUrl"
          defaultValue={values.repoUrl}
          error={fieldErrors.repoUrl}
        />
        <TextField
          label="Tags (comma-separated)"
          name="tags"
          defaultValue={values.tags}
          error={fieldErrors.tags}
        />
      </div>
      <TextField
        label="Description"
        name="description"
        defaultValue={values.description}
        error={fieldErrors.description}
        rows={3}
      />
    </>
  );
}

export function NewProjectForm({ idempotencyKey }: { idempotencyKey: string }) {
  const [state, action] = useActionState(createProject, {
    values: empty,
    error: null,
    fieldErrors: {},
    idempotencyKey,
  });
  return (
    <form action={action} className="flex flex-col gap-4">
      <input type="hidden" name="idempotencyKey" value={state.idempotencyKey} />
      <ProjectFields values={state.values} fieldErrors={state.fieldErrors} />
      <Alert error={state.error} />
      <SubmitButton label="Add project" pendingLabel="Adding…" />
    </form>
  );
}

export function ProjectItem({ item }: { item: ProjectResponse }) {
  const { name, description, url, repoUrl, tags } = item;
  const [saved, save] = useActionState(updateProject, {
    values: { name, description, url: url ?? '', repoUrl: repoUrl ?? '', tags: tags.join(', ') },
    error: null,
    fieldErrors: {},
  });
  const [deleted, remove] = useActionState(deleteProject, { error: null, fieldErrors: {} });
  return (
    <article
      aria-label={item.name}
      className="flex flex-col gap-3 rounded-lg border border-neutral-200 p-4"
    >
      <form action={save} className="flex flex-col gap-4">
        <ItemVersion item={item} />
        <ProjectFields values={saved.values} fieldErrors={saved.fieldErrors} />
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
