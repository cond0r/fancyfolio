import type { heading } from '../core/heading.ts';
import type {
  AnyComponent,
  Block,
  HeadingProps,
  ImageProps,
  ListProps,
  NoProps,
  TypedBlock,
} from '../core/types.ts';
import type { AnyViews, Shipped, ViewProps, Views } from './types.ts';

const headings = ['h1', 'h2', 'h3', 'h4', 'h5', 'h6'] as const;

export function Paragraph({ fields }: ViewProps<Block>) {
  return <p>{fields.text}</p>;
}

export function Heading({ props, fields }: ViewProps<TypedBlock<HeadingProps, 'text'>>) {
  const Tag = headings[props.level - 1];
  return <Tag>{fields.text}</Tag>;
}

export function Raw({ fields }: ViewProps<Block>) {
  return <pre>{fields.text}</pre>;
}

export function Code({ fields }: ViewProps<TypedBlock<NoProps, 'language' | 'text'>>) {
  return (
    <div>
      <div>{fields.language}</div>
      <pre>
        <code>{fields.text}</code>
      </pre>
    </div>
  );
}

export function Quote({ slots }: ViewProps<TypedBlock<NoProps, never, 'body'>>) {
  return <blockquote>{slots.body}</blockquote>;
}

export function Divider() {
  return <hr />;
}

export function ListItem({ props, fields }: ViewProps<TypedBlock<ListProps, 'text'>>) {
  return (
    <div data-ff-list={props.ordered ? 'ordered' : 'bullet'} data-depth={props.depth}>
      {fields.text}
    </div>
  );
}

export function Image({ props, fields }: ViewProps<TypedBlock<ImageProps, 'caption' | 'alt'>>) {
  return (
    <figure>
      {props.src === '' ? (
        <button type="button" data-ff-choose="">
          Choose image
        </button>
      ) : (
        <img src={props.src} alt="" />
      )}
      <output data-ff-upload="" aria-live="polite" />
      <figcaption>{fields.caption}</figcaption>
      <div>{fields.alt}</div>
    </figure>
  );
}

export function viewsOf<P extends readonly AnyComponent[]>(views: Views<P>): AnyViews;
export function viewsOf(views: AnyViews): AnyViews {
  return views;
}

export const builtins: AnyViews = {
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
