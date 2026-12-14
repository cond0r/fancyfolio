import type { heading } from '../core/heading.ts';
import type { AnyComponent } from '../core/types.ts';
import type { AnyViews, Shipped, Views } from './types.ts';
import { Code, Divider, Heading, Image, ListItem, Paragraph, Quote, Raw } from './views.tsx';

function viewsOf<P extends readonly AnyComponent[]>(views: Views<P>): AnyViews;
function viewsOf(views: AnyViews): AnyViews {
  return views;
}

const builtins: AnyViews = {
  ...viewsOf<readonly [typeof heading]>({ heading: Heading }),
  paragraph: Paragraph,
  raw: Raw,
};

export const shipped: AnyViews = {
  ...builtins,
  ...viewsOf<Shipped>({
    listItem: ListItem,
    quote: Quote,
    code: Code,
    divider: Divider,
    image: Image,
  }),
};
