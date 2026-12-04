import { isLinkUrl } from '@fancyfolio/contracts';
import { createReactEditor } from '@fancyfolio/editor/react';
import { editorOf as markdownEditor, markdownOf } from '@fancyfolio/editor/testing';
import type { Editor, EditorProps } from '@fancyfolio/editor/types';
import { createElement, Fragment } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import {
  codecs,
  components,
  markdownOf as exported,
  imports,
  storedOf,
} from '../app/(app)/playground/components.ts';
import { body } from '../app/(app)/playground/fixture.ts';
import { Metric } from '../components/blocks/metric.tsx';
import { views } from '../components/blocks/views.ts';

describe('the playground editor', () => {
  const initialDoc = storedOf(body);
  const host = createElement('button', { type: 'button', 'data-host': '' }, 'Comment');

  it.each<[string, EditorProps['renderBlockChrome'], number]>([
    ['the default chrome once', undefined, 1],
    [
      'a host button beside the default chrome',
      ({ chrome }) => createElement(Fragment, null, chrome, host),
      1,
    ],
    ['only the host button when the host leaves the chrome out', () => host, 0],
  ])('renders %s for the whole document', (_name, renderBlockChrome, handles) => {
    const Editor = createReactEditor({ components, views });
    const markup = renderToStaticMarkup(createElement(Editor, { initialDoc, renderBlockChrome }));
    expect(markup.split('data-ff-handle').length - 1).toBe(handles);
    expect(markup.split('data-host').length - 1).toBe(renderBlockChrome === undefined ? 0 : 1);
  });

  it('exposes every field as a textbox named by its component label', () => {
    const Editor = createReactEditor({ components, views });
    const markup = renderToStaticMarkup(createElement(Editor, { initialDoc, safeHref: isLinkUrl }));
    const fields = [...markup.matchAll(/<span[^>]*data-field[^>]*>/g)].map(([tag]) => tag);
    expect(fields.map((tag) => /aria-label="([^"]*)"/.exec(tag)?.[1])).toEqual([
      'Heading',
      'Paragraph',
      'Paragraph',
      'Heading',
      'Paragraph',
      'Metric value',
      'Metric label',
      'Paragraph',
      'Paragraph',
    ]);
    expect(fields.every((tag) => tag.includes('role="textbox"'))).toBe(true);
  });

  it('renders a host paragraph view in place of the built-in one', () => {
    const Editor = createReactEditor({
      components,
      views: {
        ...views,
        paragraph: ({ fields }) => createElement('p', { className: 'lead' }, fields.text),
      },
    });
    const markup = renderToStaticMarkup(createElement(Editor, { initialDoc: storedOf('Text\n') }));
    expect(markup).toMatch(
      /^<div[^>]*><div data-block-id="[^"]+" data-block-type="paragraph"><p class="lead"><span /,
    );
  });
});

describe('the playground fixture', () => {
  const quoted = '" onmouseover="alert(1)';
  const scripted = 'javascript:alert(1)';

  function editorOf(markdown: string): Editor {
    let count = 0;
    return markdownEditor(markdown, {
      now: () => 0,
      newId: () => `b${count++}`,
      components,
      codecs,
      safeHref: isLinkUrl,
    });
  }

  function saved(editor: Editor): string {
    const result = markdownOf(editor);
    if (!result.ok) throw new Error(`save refused: ${result.reason}`);
    return result.markdown;
  }

  const shape = (editor: Editor) => {
    const { ids, blocks } = editor.doc();
    return { ids, blocks };
  };

  it('turns a typed "- " into a list item through its import adapter', () => {
    let count = 0;
    const editor = markdownEditor('a\n', {
      now: () => 0,
      newId: () => `b${count++}`,
      components,
      codecs,
      imports,
    });
    const [blockId = ''] = editor.doc().ids;
    editor.store.set(editor.selection, { kind: 'text', blockId, field: 'text', from: 0, to: 0 });
    for (const text of '- ') expect(editor.command('insertText', { text })).toBe(true);
    expect(saved(editor)).toBe('- a\n');
  });

  it('saves untouched byte-identically', () => {
    expect(saved(editorOf(body))).toBe(body);
  });

  it('exports markdown that reloads to the same blocks', () => {
    const stored = storedOf(body);
    expect(storedOf(exported(stored))).toEqual(stored);
  });

  it('reloads an emptied callout with its one empty paragraph and saves it unchanged', () => {
    const editor = editorOf(body);
    const { ids, blocks } = editor.doc();
    const box = ids.find((id) => blocks.get(id)?.type === 'callout') ?? '';
    const [child = ''] = blocks.get(box)?.slots?.body ?? [];
    const text = blocks.get(child)?.fields.text ?? '';
    editor.dispatch({
      kind: 'deleteText',
      blockId: child,
      field: 'text',
      from: 0,
      to: text.length,
    });
    const markdown = saved(editor);
    expect(markdown).toBe(body.replace(`${text}\n`, ''));
    const reloaded = editorOf(markdown);
    expect(shape(reloaded)).toEqual(shape(editor));
    expect(saved(reloaded)).toBe(markdown);
  });

  it('saves metric payloads typed in place as attributes and reloads them equal', () => {
    const editor = editorOf(body);
    const { ids, blocks } = editor.doc();
    const blockId = ids.find((id) => blocks.get(id)?.type === 'metric') ?? '';
    editor.dispatch(
      { kind: 'insertText', blockId, field: 'value', offset: 7, text: quoted },
      { kind: 'insertText', blockId, field: 'label', offset: 15, text: scripted },
    );
    const markdown = saved(editor);
    const reloaded = editorOf(markdown);
    expect(shape(reloaded)).toEqual(shape(editor));
    const fields = reloaded.doc().blocks.get(blockId)?.fields;
    expect(fields).toEqual({ value: `3 steps${quoted}`, label: `Checkout length${scripted}` });
    expect(markdown.split('\n').filter((line) => line.startsWith('::metric'))).toEqual([
      '::metric{value="**3** steps&#x22; onmouseover=&#x22;alert(1)" label="Checkout *length*javascript:alert(1)"}',
    ]);
    const markup = renderToStaticMarkup(
      createElement(Metric, { fields: { value: fields?.value, label: fields?.label } }),
    );
    expect(markup).not.toMatch(/<[^>]*(onmouseover|href|src)=/);
    expect(markup).toContain('&quot; onmouseover=&quot;alert(1)');
  });
});
