import { isLinkUrl } from '@fancyfolio/contracts';

export function safeHref(href: string | null | undefined): string | null {
  return typeof href === 'string' && isLinkUrl(href) ? href : null;
}
