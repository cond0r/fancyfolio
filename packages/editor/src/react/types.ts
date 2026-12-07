import type { Atom } from 'jotai/vanilla';
import type { ComponentType, ReactNode, Ref } from 'react';
import type { code } from '../core/code.ts';
import type { divider } from '../core/divider.ts';
import type { image } from '../core/image.ts';
import type { list } from '../core/list.ts';
import type { quote } from '../core/quote.ts';
import type {
  AnyComponent,
  Block,
  BlockId,
  BlockOf,
  CollabAdapter,
  Editor,
  HeadingProps,
  ImportAdapter,
  Json,
  MarkType,
  NoProps,
  Presence,
  Registered,
  SafeHref,
  Saving,
  StoredDocument,
  TypedBlock,
  UploadImage,
} from '../core/types.ts';

export type ViewProps<B extends TypedBlock<unknown, string>> = {
  readonly props: B['props'];
  readonly fields: { readonly [F in keyof B['fields']]: ReactNode };
  readonly slots: { readonly [S in keyof NonNullable<B['slots']>]: ReactNode };
};

export type Views<P extends readonly AnyComponent[]> = {
  readonly [B in BlockOf<P> as B['type']]: ComponentType<ViewProps<B>>;
};

export type AnyViews = { readonly [type: string]: ComponentType<ViewProps<Block>> };

export type BuiltinViews = {
  readonly paragraph?: ComponentType<ViewProps<TypedBlock<NoProps, 'text'>>>;
  readonly heading?: ComponentType<ViewProps<TypedBlock<HeadingProps, 'text'>>>;
  readonly raw?: ComponentType<ViewProps<TypedBlock<NoProps, 'text'>>>;
};

export type Shipped = readonly [
  typeof list,
  typeof quote,
  typeof code,
  typeof divider,
  ReturnType<typeof image>,
];

export type ShippedViews = BuiltinViews & Partial<Views<Shipped>>;

export type HostViews<P extends readonly AnyComponent[]> = Omit<Views<P>, keyof ShippedViews> &
  ShippedViews;

export type Insertion = {
  readonly type: string;
  readonly props: Json;
  readonly label: string;
  readonly iconPath?: string;
};

type Insertable<B> = B extends { readonly type: infer T; readonly props: infer Props }
  ? { readonly type: T; readonly props: Props; readonly label: string; readonly iconPath?: string }
  : never;

export type Insert<P extends readonly AnyComponent[]> = readonly Insertable<
  | BlockOf<P>
  | (TypedBlock<NoProps, 'text'> & { readonly type: 'paragraph' })
  | (TypedBlock<HeadingProps, 'text'> & { readonly type: 'heading' })
>[];

export type ReactEditorOptions<P extends readonly AnyComponent[]> = {
  readonly components: P;
  readonly views: HostViews<P>;
  readonly insert?: Insert<P>;
  readonly imports?: readonly ImportAdapter[];
};

export type BlockChrome = {
  readonly chrome: ReactNode;
  blockId(): BlockId | undefined;
};

export type RenderBlockChrome = (chrome: BlockChrome) => ReactNode;

export type Presenting = {
  publish(mine: Omit<Presence, 'userId'> | null): void;
  stop(): void;
};

export type Collab = CollabAdapter & {
  readonly onPresence?: (apply: (others: readonly Presence[]) => void) => Presenting;
};

export type EditorProps = {
  readonly ref?: Ref<Editor>;
  readonly onRender?: (blockId: BlockId) => void;
  readonly renderBlockChrome?: RenderBlockChrome;
  readonly safeHref?: SafeHref;
  readonly uploadImage?: UploadImage;
} & (
  | { readonly initialDoc: StoredDocument; readonly collab?: undefined }
  | { readonly collab: Collab; readonly initialDoc?: undefined }
) &
  Saving;

export type SurfaceProps = {
  readonly editor: Editor;
  readonly handle: Ref<Editor> | undefined;
  readonly views: ViewMap;
  readonly components: ReadonlyMap<string, Registered>;
  readonly insert: readonly Insertion[];
  readonly onRender: ((blockId: BlockId) => void) | undefined;
  readonly renderBlockChrome: RenderBlockChrome | undefined;
  readonly uploadImage: UploadImage | undefined;
};

export type ViewMap = ReadonlyMap<string, ComponentType<ViewProps<Block>>>;

export type BlockProps = {
  readonly id: BlockId;
  readonly editor: Editor;
  readonly views: ViewMap;
  readonly components: ReadonlyMap<string, Registered>;
  readonly onRender: ((blockId: BlockId) => void) | undefined;
};

export type ChromeProps = {
  readonly editor: Editor;
  readonly components: ReadonlyMap<string, Registered>;
  readonly insert: readonly Insertion[];
  readonly render: RenderBlockChrome | undefined;
};

export type SettingsProps = {
  readonly editor: Editor;
  readonly block: Atom<Block>;
  readonly components: ReadonlyMap<string, Registered>;
};

export type FieldSettingProps = {
  readonly editor: Editor;
  readonly block: Block;
  readonly field: string;
  readonly label: string;
};

export type Look = {
  readonly label: string;
  readonly iconPath: string;
  readonly kind?: Insertion;
  readonly hint?: string;
  readonly danger?: true;
};

export type Entry = Look & {
  can(blockId: BlockId): boolean;
  run(root: HTMLElement, blockId: BlockId): void;
};

export type Open = {
  readonly blockId: BlockId;
  readonly field: HTMLElement;
  readonly allowed: readonly number[];
  text: string;
  shown: readonly number[];
  active: number;
};

export type FieldProps = {
  readonly editor: Editor;
  readonly blockId: BlockId;
  readonly field: string;
  readonly label: string | undefined;
};

export type Toggle = {
  readonly mark: Exclude<MarkType, 'link' | 'color'>;
  readonly label: string;
  readonly keys: string;
};
