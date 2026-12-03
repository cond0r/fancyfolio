import type { BlockContent, DefinitionContent, PhrasingContent, RootContent } from 'mdast';
import type {
  AnyComponent,
  Block,
  BlockId,
  FieldOf,
  Mark,
  PropsOf,
  Registered,
  Registry,
  SlotOf,
  TypedBlock,
} from '../core/types.ts';

export type Leaf = (from: number, to: number) => PhrasingContent;

export type SlotNodes<Slot extends string> = {
  readonly [S in Slot]: readonly (BlockContent | DefinitionContent)[];
};

export type Codec<Props, Field extends string, Slot extends string = never> = {
  readonly match:
    | 'paragraph'
    | 'heading'
    | 'code'
    | 'blockquote'
    | 'thematicBreak'
    | 'image'
    | `leafDirective:${string}`
    | `containerDirective:${string}`;
  read(node: RootContent):
    | {
        readonly props: Props;
        readonly fields: { readonly [F in Field]: string };
        readonly marks?: { readonly [F in Field]?: readonly Mark[] };
        readonly slots?: SlotNodes<Slot>;
      }
    | undefined;
  write(block: TypedBlock<Props, Field, Slot>, slots: SlotNodes<Slot>): RootContent;
  escaped?(block: TypedBlock<Props, Field, Slot>): string;
};

export type Item<Props, Field extends string> = {
  readonly props: Props;
  readonly fields: { readonly [F in Field]: string };
  readonly marks?: { readonly [F in Field]?: readonly Mark[] };
};

export type RunCodec<Props, Field extends string> = {
  readonly match: 'list';
  read(node: RootContent): readonly Item<Props, Field>[] | undefined;
  runs(blocks: readonly Block[]): readonly (readonly Block[])[];
  write(run: readonly Block[], escaped: boolean): string;
};

export type AnyCodec = Codec<unknown, string, string> | RunCodec<unknown, string>;

export type Codecs<P extends readonly AnyComponent[]> = {
  readonly [C in P[number] as C['name']]:
    | Codec<PropsOf<C>, FieldOf<C>, SlotOf<C>>
    | RunCodec<PropsOf<C>, FieldOf<C>>;
};

export type AnyCodecs = { readonly [type: string]: AnyCodec };

export type CodecOptions = { readonly codecs?: AnyCodecs };

export type ToMarkdown = { readonly registry?: Registry; readonly codecs?: AnyCodecs };

export type FromMarkdown = ToMarkdown & { readonly newId: () => BlockId };

export type Coded = Registry & {
  readonly codecs: ReadonlyMap<string, AnyCodec>;
  readonly matches: ReadonlyMap<
    string,
    { readonly component: Registered; readonly codec: AnyCodec }
  >;
};
