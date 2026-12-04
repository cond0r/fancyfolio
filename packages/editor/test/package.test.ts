/// <reference types="vite/client" />
import * as editor from '@fancyfolio/editor';
import { colors } from '@fancyfolio/editor/dialect';
import palette from '@fancyfolio/editor/palette.css?raw';
import type {
  Block,
  BlockId,
  BlockKind,
  Container,
  DialectFallback,
  Directive,
  Doc,
  Editor,
  EditorOptions,
  HeadingLevel,
  Op,
  SaveResult,
  Source,
} from '@fancyfolio/editor/types';
import { describe, expect, it } from 'vitest';
import { counter } from './generate.ts';

describe('the package root', () => {
  it('exports the editor core and nothing else at run time', () => {
    expect(Object.keys(editor).sort()).toEqual([
      'apply',
      'code',
      'containerDirective',
      'createEditor',
      'divider',
      'fromMarkdown',
      'image',
      'leafDirective',
      'list',
      'mapThrough',
      'placeOf',
      'quote',
      'registryOf',
      'toMarkdown',
    ]);
    const { apply, createEditor, fromMarkdown, toMarkdown } = editor;
    const body = '# Title\n\nMeet at 10:30, Status:done\n';
    expect(createEditor(body, { now: () => 0, newId: counter() }).markdown()).toEqual({
      ok: true,
      markdown: body,
    });
    const doc = fromMarkdown('a\n', { newId: counter() });
    const [id = ''] = doc.ids;
    const op = { kind: 'insertText', blockId: id, field: 'text', offset: 1, text: 'b' } as const;
    expect(toMarkdown(apply(doc, op).doc)).toEqual({
      ok: true,
      markdown: 'ab\n',
    });
  });

  it('exports the public types from ./types and no value', async () => {
    expect(Object.keys(await import('@fancyfolio/editor/types'))).toEqual([]);
    const exported: [
      Block?,
      BlockId?,
      BlockKind?,
      Container<unknown, never, 'body'>?,
      DialectFallback?,
      Directive<unknown, never>?,
      Doc?,
      Editor?,
      EditorOptions?,
      HeadingLevel?,
      Op?,
      SaveResult?,
      Source?,
    ] = [];
    expect(exported).toEqual([]);
  });

  it('exports ./palette.css with a token for every palette colour', () => {
    for (const name of Object.keys(colors)) expect(palette).toContain(`--ff-color-${name}:`);
  });
});
