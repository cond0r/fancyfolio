'use server';

import {
  createProjectBody,
  deleteBody,
  deletedResponse,
  projectResponse,
  updateProjectBody,
} from '@fancyfolio/contracts';
import {
  createKey,
  type FormState,
  field,
  isItemId,
  type NewFormState,
  NOT_FOUND,
  type WriteResult,
  writeForm,
} from '@/lib/dashboard.ts';

export type ProjectValues = {
  name: string;
  description: string;
  url: string;
  repoUrl: string;
  tags: string;
};

type ProjectState = FormState<ProjectValues>;
type NewProjectState = NewFormState<ProjectValues>;

const page = '/dashboard/projects';

function values(form: FormData): ProjectValues {
  return {
    name: field(form, 'name'),
    description: field(form, 'description'),
    url: field(form, 'url'),
    repoUrl: field(form, 'repoUrl'),
    tags: field(form, 'tags'),
  };
}

function body(typed: ProjectValues) {
  return {
    name: typed.name,
    description: typed.description,
    url: typed.url === '' ? null : typed.url,
    repoUrl: typed.repoUrl === '' ? null : typed.repoUrl,
    tags: typed.tags
      .split(',')
      .map((tag) => tag.trim())
      .filter((tag) => tag !== ''),
  };
}

export async function createProject(
  previous: NewProjectState,
  form: FormData,
): Promise<NewProjectState> {
  const typed = values(form);
  const idempotencyKey = createKey(previous, form, typed);
  const result = await writeForm({
    page,
    method: 'POST',
    path: '/api/v1/me/projects',
    body: body(typed),
    request: createProjectBody,
    response: projectResponse,
    idempotencyKey,
  });
  if (result.error !== null) return { ...result, values: typed, idempotencyKey };
  return { ...result, values: values(new FormData()), idempotencyKey: crypto.randomUUID() };
}

export async function updateProject(
  _previous: ProjectState,
  form: FormData,
): Promise<ProjectState> {
  const typed = values(form);
  const id = field(form, 'id');
  if (!isItemId(id)) return { error: NOT_FOUND, fieldErrors: {}, values: typed };
  const result = await writeForm({
    page,
    method: 'PUT',
    path: `/api/v1/me/projects/${id}`,
    body: { ...body(typed), updatedAt: field(form, 'updatedAt') },
    request: updateProjectBody,
    response: projectResponse,
  });
  return { ...result, values: typed };
}

export async function deleteProject(_previous: WriteResult, form: FormData): Promise<WriteResult> {
  const id = field(form, 'id');
  if (!isItemId(id)) return { error: NOT_FOUND, fieldErrors: {} };
  return writeForm({
    page,
    method: 'DELETE',
    path: `/api/v1/me/projects/${id}`,
    body: { updatedAt: field(form, 'updatedAt') },
    request: deleteBody,
    response: deletedResponse,
  });
}
