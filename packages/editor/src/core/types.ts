import type { StandardSchemaV1 } from '@standard-schema/spec';
import type { Atom, PrimitiveAtom, Store } from 'jotai/vanilla';
import type { BlockContent, DefinitionContent, PhrasingContent, RootContent } from 'mdast';

export type BlockId = string;

export type HeadingLevel = 1 | 2 | 3 | 4 | 5 | 6;

export type Json =
  | null
  | boolean
  | number
  | string
  | readonly Json[]
  | { readonly [key: string]: Json };

export type Fields = { readonly [field: string]: string };

export type BlockKind = { readonly type: string; readonly props: Json };

export type Slots = { readonly [slot: string]: readonly BlockId[] };

export type MarkType = 'bold' | 'italic' | 'strike' | 'code' | 'link' | 'highlight' | 'color';

export type Color = 'red' | 'orange' | 'green' | 'blue' | 'purple';

export type Span = {
  readonly from: number;
  readonly to: number;
  readonly href?: string;
  readonly color?: string;
};

export type Mark = Span & { readonly type: MarkType };

export type Marks = { readonly [field: string]: readonly Mark[] };

export type Fail = (reason: string) => never;

export type Inline = { readonly text: string; readonly marks: readonly Mark[] };

export type Piece = { readonly from: number; readonly to: number };

export type Leaf = (from: number, to: number) => PhrasingContent;

export type Joint = (lines: readonly string[], index: number) => string;

export type Block = BlockKind & {
  readonly id: BlockId;
  readonly fields: Fields;
  readonly marks?: Marks;
  readonly slots?: Slots;
};

export type TypedBlock<Props, Field extends string, Slot extends string = never> = {
  readonly id: BlockId;
  readonly type: string;
  readonly props: Props;
  readonly fields: { readonly [F in Field]: string };
  readonly marks?: { readonly [F in Field]?: readonly Mark[] };
  readonly slots?: { readonly [S in Slot]: readonly BlockId[] };
};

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

export type Component<
  Name extends string,
  Props,
  Field extends string,
  Slot extends string = never,
  Markdown extends Codec<Props, Field, Slot> | RunCodec<Props, Field> = Codec<Props, Field, Slot>,
> = {
  readonly name: Name;
  readonly props: StandardSchemaV1<unknown, Props>;
  readonly fields: readonly Field[];
  readonly labels: { readonly [F in Field]: string };
  readonly marks?: readonly Field[];
  readonly slots?: readonly Slot[];
  readonly markdown: Markdown;
  readonly accepts?: { readonly [F in Field]?: (text: string) => boolean };
  readonly commands?: Handlers;
  readonly transform?: (op: Op, after: DocView) => readonly Op[];
};

export type AnyComponent = Component<
  string,
  unknown,
  string,
  string,
  Codec<unknown, string, string> | RunCodec<unknown, string>
>;

export type PropsOf<C extends AnyComponent> = StandardSchemaV1.InferOutput<C['props']>;

export type FieldOf<C extends AnyComponent> = C['fields'][number];

export type SlotOf<C extends AnyComponent> = NonNullable<C['slots']>[number];

export type BlockOf<P extends readonly AnyComponent[]> = {
  [I in keyof P]: TypedBlock<PropsOf<P[I]>, FieldOf<P[I]>, SlotOf<P[I]>> & {
    readonly type: P[I]['name'];
  };
}[number];

export type Directive<Props, Field extends string> = {
  readonly name: string;
  readonly props: StandardSchemaV1<unknown, Props>;
  readonly keys: readonly (keyof Props & string)[];
  readonly attributes: readonly Field[];
  readonly inline?: readonly Field[];
  readonly label?: Field;
};

export type Container<Props, Field extends string, Slot extends string> = Directive<
  Props,
  Field
> & {
  readonly slot: Slot;
};

export type NoProps = { readonly [key: string]: never };

export type HeadingProps = { readonly level: HeadingLevel };

export type ListProps = { readonly ordered: boolean; readonly depth: number };

export type ImageProps = { readonly src: string };

export type Fallback = Omit<Component<'raw', NoProps, 'text'>, 'markdown'>;

export type Registered = Omit<AnyComponent, 'markdown'> & {
  readonly markdown?: AnyComponent['markdown'];
};

export type SafeHref = (href: string) => boolean;

export type SafeSrc = (src: string) => boolean;

export type UploadImage = (file: File) => Promise<string | undefined>;

export type Picked = 'applied' | 'failed' | 'dropped';

export type Registry = {
  readonly components: ReadonlyMap<string, Registered>;
  readonly matches: ReadonlyMap<string, AnyComponent>;
  readonly safeHref?: SafeHref;
};

export type Source = {
  readonly markdown: string;
  readonly afterId: BlockId | null;
  readonly gap: string;
  readonly trailing?: string;
};

export type Doc = {
  readonly ids: readonly BlockId[];
  readonly blocks: ReadonlyMap<BlockId, Block>;
  readonly sources: ReadonlyMap<BlockId, Source>;
};

export type DocView = {
  readonly ids: readonly BlockId[];
  readonly blocks: { get(id: BlockId): Block | undefined };
  parentOf(id: BlockId): Parent | undefined;
};

export type Parent = { readonly blockId: BlockId; readonly slot: string } | null;

export type Position = {
  readonly blockId: BlockId;
  readonly field: string;
  readonly offset: number;
};

export type Presence = {
  readonly userId: string;
  readonly blockId: BlockId;
  readonly field: string;
  readonly from: number;
  readonly to: number;
};

export type Place = {
  readonly parent: Parent;
  readonly list: readonly BlockId[];
  readonly index: number;
};

export type Op =
  | {
      readonly kind: 'insertText';
      readonly blockId: BlockId;
      readonly field: string;
      readonly offset: number;
      readonly text: string;
      readonly marks?: readonly Mark[];
    }
  | {
      readonly kind: 'deleteText';
      readonly blockId: BlockId;
      readonly field: string;
      readonly from: number;
      readonly to: number;
    }
  | {
      readonly kind: 'markText';
      readonly blockId: BlockId;
      readonly field: string;
      readonly mark: MarkType;
      readonly from: number;
      readonly to: number;
      readonly spans: readonly Span[];
    }
  | {
      readonly kind: 'splitBlock';
      readonly blockId: BlockId;
      readonly field: string;
      readonly offset: number;
      readonly newId: BlockId;
      readonly type: string;
      readonly props: Json;
    }
  | { readonly kind: 'mergeBlocks'; readonly blockId: BlockId }
  | {
      readonly kind: 'setType';
      readonly blockId: BlockId;
      readonly type: string;
      readonly props: Json;
    }
  | { readonly kind: 'setProps'; readonly blockId: BlockId; readonly props: Json }
  | {
      readonly kind: 'insertBlock';
      readonly block: Block;
      readonly parent: Parent;
      readonly index: number;
    }
  | { readonly kind: 'removeBlock'; readonly blockId: BlockId }
  | {
      readonly kind: 'moveBlock';
      readonly blockId: BlockId;
      readonly parent: Parent;
      readonly index: number;
    };

export type RemoteOp = Exclude<Op, { readonly kind: 'splitBlock' | 'mergeBlocks' }>;

export type CollabAdapter = {
  send(ops: readonly RemoteOp[]): void;
  onRemote(apply: (ops: readonly RemoteOp[]) => void): () => void;
  undo(): boolean;
  redo(): boolean;
};

export type Selection =
  | {
      readonly kind: 'text';
      readonly blockId: BlockId;
      readonly field: string;
      readonly from: number;
      readonly to: number;
    }
  | { readonly kind: 'blocks'; readonly ids: readonly BlockId[] };

export type TextSelection = Extract<Selection, { readonly kind: 'text' }>;

export type NoArgs = { readonly [key: string]: never };

export type Bare = {
  readonly [C in keyof Commands]: Commands[C] extends NoArgs ? C : never;
}[keyof Commands];

export type Commands = {
  readonly insertText: { readonly text: string; readonly marks?: readonly Mark[] };
  readonly insertBreak: NoArgs;
  readonly deleteBackward: NoArgs;
  readonly deleteForward: NoArgs;
  readonly deleteSelection: NoArgs;
  readonly indent: NoArgs;
  readonly outdent: NoArgs;
  readonly moveBlockTo: {
    readonly blockId: BlockId;
    readonly target: BlockId;
    readonly side: 'before' | 'after';
  };
  readonly duplicateBlock: { readonly blockId: BlockId };
  readonly insertBlockAfter: BlockKind & { readonly blockId: BlockId };
  readonly turnInto: BlockKind & { readonly blockId: BlockId; readonly replace: boolean };
  readonly toggleMark: { readonly mark: MarkType };
  readonly setCase: { readonly to: 'upper' | 'lower' | 'capitalize' };
  readonly setLink: { readonly href: string | null };
  readonly setColor: { readonly color: Color | null };
  readonly undo: NoArgs;
  readonly redo: NoArgs;
};

export type Case = Commands['setCase']['to'];

export type Run = { from: number; to: number; text: string; offsets: Map<number, number> };

export type Result = { readonly ops: readonly Op[]; readonly selection?: Selection } | undefined;

export type Shape = { readonly fields: readonly string[]; readonly slots: readonly string[] };

export type Context = {
  readonly doc: DocView;
  readonly selection: Selection;
  newId(): BlockId;
  shapeOf(type: string): Shape | undefined;
};

export type Handler<Args> = (context: Context, args: Args, next: () => Result) => Result;

export type Handlers = { readonly [C in keyof Commands]?: Handler<Commands[C]> };

export type DefaultHandlers = { readonly [C in keyof Commands]: Handler<Commands[C]> };

export type Change = {
  readonly put: readonly Block[];
  readonly ids?: readonly BlockId[];
  readonly drop: readonly BlockId[];
};

export type Planned = { readonly op: Op; readonly change: Change; readonly inverse: Op };

export type Entry = {
  readonly ops: readonly Op[];
  readonly inverses: readonly Op[];
  readonly before: Selection;
  readonly after: Selection;
};

export type Step = Entry & { readonly started: number; readonly at: number };

export type History = {
  readonly done: readonly Step[];
  readonly undone: readonly Step[];
  readonly sealed: boolean;
};

export type Travel = {
  readonly history: History;
  readonly ops: readonly Op[];
  readonly inverses: readonly Op[];
  readonly selection: Selection;
};

export type Editor = {
  readonly store: Store;
  readonly ids: Atom<readonly BlockId[]>;
  readonly blocks: ReadonlyMap<BlockId, Atom<Block>>;
  readonly selection: PrimitiveAtom<Selection>;
  readonly view: DocView;
  dispatch(...ops: Op[]): void;
  command<C extends keyof Commands>(name: C, args: Commands[C]): boolean;
  can<C extends Exclude<keyof Commands, 'undo' | 'redo'>>(name: C, args: Commands[C]): boolean;
  undo(): boolean;
  redo(): boolean;
  doc(): Doc;
  markdown(): SaveResult;
  readonly saveState: Atom<SaveState>;
  save(): Promise<SaveOutcome>;
  readonly receiving: boolean;
  readonly others: Atom<readonly Presence[]>;
  setPresence(others: readonly Presence[]): void;
  presence(blockId: BlockId): Atom<readonly Presence[]>;
  disconnect(): void;
};

export type Version = string;

export type Stored =
  | { readonly ok: true; readonly version: Version }
  | { readonly ok: false; readonly reason: 'stale' };

export type OnSave = (markdown: string, version: Version) => Promise<Stored>;

export type Saving =
  | { readonly version: Version; readonly onSave: OnSave }
  | { readonly version?: undefined; readonly onSave?: undefined };

export type SaveState = 'idle' | 'saving' | 'saved' | 'stale' | 'failed';

export type SaveOutcome = Stored | Exclude<SaveResult, { readonly ok: true }>;

export type EditorOptions = {
  readonly now: () => number;
  readonly newId: () => BlockId;
  readonly components?: readonly AnyComponent[];
  readonly collab?: CollabAdapter;
  readonly safeHref?: SafeHref;
} & Saving;

export type SaveResult =
  | { readonly ok: true; readonly markdown: string }
  | { readonly ok: false; readonly reason: 'misread'; readonly blockId: BlockId }
  | { readonly ok: false; readonly reason: 'guard' };

export type Reading = BlockKind & {
  readonly fields: Fields;
  readonly marks?: Marks;
  readonly slots?: { readonly [slot: string]: readonly Reading[] };
};

export type Read = Reading | null;

export type Part = {
  readonly block: Block;
  readonly run?: readonly Block[];
  readonly gap: string;
  readonly markdown: string;
  readonly verbatim: boolean;
};

export type Verdict =
  | SaveResult
  | { readonly ok: false; readonly reason: 'unread'; readonly ids: ReadonlySet<BlockId> };

export type Edges = { readonly first: string | undefined; readonly last: string | undefined };

export type Sourced = {
  readonly read: Read;
  readonly items?: readonly Reading[];
  readonly edges: Edges;
};

export type Unit = { readonly head: Block; readonly run?: readonly Block[] };

export type Edge = () => string | undefined;

export type Written = {
  readonly markdown: string;
  readonly verbatim: boolean;
  readonly last: Edge;
};

export type Beside = { readonly before: Edge; readonly after: Edge; readonly lead: Edge };
