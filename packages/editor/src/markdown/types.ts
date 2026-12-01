import type {
  AnyComponent,
  Codec,
  FieldOf,
  PropsOf,
  Registered,
  Registry,
  RunCodec,
  SlotOf,
} from '../core/types.ts';

export type AnyCodec = Codec<unknown, string, string> | RunCodec<unknown, string>;

export type Codecs<P extends readonly AnyComponent[]> = {
  readonly [C in P[number] as C['name']]:
    | Codec<PropsOf<C>, FieldOf<C>, SlotOf<C>>
    | RunCodec<PropsOf<C>, FieldOf<C>>;
};

export type AnyCodecs = { readonly [type: string]: AnyCodec };

export type CodecOptions = { readonly codecs?: AnyCodecs };

export type Coded = Registry & {
  readonly codecs: ReadonlyMap<string, AnyCodec>;
  readonly matches: ReadonlyMap<
    string,
    { readonly component: Registered; readonly codec: AnyCodec }
  >;
};
