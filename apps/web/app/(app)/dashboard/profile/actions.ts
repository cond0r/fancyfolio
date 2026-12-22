'use server';

import { profileResponse, updateProfileBody } from '@fancyfolio/contracts';
import { type FormState, field, fieldList, writeForm } from '@/lib/dashboard.ts';

type Link = { label: string; url: string };

export type ProfileValues = {
  displayName: string;
  headline: string;
  location: string;
  bioMd: string;
  links: Link[];
};

function pairedLinks(form: FormData): Link[] {
  const labels = fieldList(form, 'linkLabel');
  const urls = fieldList(form, 'linkUrl');
  return Array.from({ length: Math.max(labels.length, urls.length) }, (_, index) => ({
    label: labels[index] ?? '',
    url: urls[index] ?? '',
  })).filter((link) => link.label !== '' || link.url !== '');
}

export async function saveProfile(
  _previous: FormState<ProfileValues>,
  form: FormData,
): Promise<FormState<ProfileValues>> {
  const typed: ProfileValues = {
    displayName: field(form, 'displayName'),
    headline: field(form, 'headline'),
    location: field(form, 'location'),
    bioMd: field(form, 'bioMd'),
    links: pairedLinks(form),
  };
  const result = await writeForm({
    page: '/dashboard/profile',
    method: 'PUT',
    path: '/api/v1/me/profile',
    body: { ...typed, updatedAt: field(form, 'updatedAt') },
    request: updateProfileBody,
    response: profileResponse,
  });
  return { ...result, values: typed };
}
