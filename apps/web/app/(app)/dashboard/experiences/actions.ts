'use server';

import {
  createExperienceBody,
  deleteBody,
  deletedResponse,
  experienceResponse,
  updateExperienceBody,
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

export type ExperienceValues = {
  company: string;
  role: string;
  location: string;
  startsOn: string;
  endsOn: string;
  summaryMd: string;
};

type ExperienceState = FormState<ExperienceValues>;
type NewExperienceState = NewFormState<ExperienceValues>;

const page = '/dashboard/experiences';

function values(form: FormData): ExperienceValues {
  return {
    company: field(form, 'company'),
    role: field(form, 'role'),
    location: field(form, 'location'),
    startsOn: field(form, 'startsOn'),
    endsOn: field(form, 'endsOn'),
    summaryMd: field(form, 'summaryMd'),
  };
}

function body(typed: ExperienceValues) {
  return { ...typed, endsOn: typed.endsOn === '' ? null : typed.endsOn };
}

export async function createExperience(
  previous: NewExperienceState,
  form: FormData,
): Promise<NewExperienceState> {
  const typed = values(form);
  const idempotencyKey = createKey(previous, form, typed);
  const result = await writeForm({
    page,
    method: 'POST',
    path: '/api/v1/me/experiences',
    body: body(typed),
    request: createExperienceBody,
    response: experienceResponse,
    idempotencyKey,
  });
  if (result.error !== null) return { ...result, values: typed, idempotencyKey };
  return { ...result, values: values(new FormData()), idempotencyKey: crypto.randomUUID() };
}

export async function updateExperience(
  _previous: ExperienceState,
  form: FormData,
): Promise<ExperienceState> {
  const typed = values(form);
  const id = field(form, 'id');
  if (!isItemId(id)) return { error: NOT_FOUND, fieldErrors: {}, values: typed };
  const result = await writeForm({
    page,
    method: 'PUT',
    path: `/api/v1/me/experiences/${id}`,
    body: { ...body(typed), updatedAt: field(form, 'updatedAt') },
    request: updateExperienceBody,
    response: experienceResponse,
  });
  return { ...result, values: typed };
}

export async function deleteExperience(
  _previous: WriteResult,
  form: FormData,
): Promise<WriteResult> {
  const id = field(form, 'id');
  if (!isItemId(id)) return { error: NOT_FOUND, fieldErrors: {} };
  return writeForm({
    page,
    method: 'DELETE',
    path: `/api/v1/me/experiences/${id}`,
    body: { updatedAt: field(form, 'updatedAt') },
    request: deleteBody,
    response: deletedResponse,
  });
}
