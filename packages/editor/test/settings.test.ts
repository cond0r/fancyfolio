import { describe, expect, it } from 'vitest';
import { fromStored } from '../src/core/document.ts';
import { heading } from '../src/core/heading.ts';
import { registryOf } from '../src/core/registry.ts';
import { createEditor } from '../src/core/store.ts';
import type { Editor } from '../src/core/types.ts';
import { portfolio } from '../src/portfolio.ts';
import { entriesOf } from '../src/react/chrome.tsx';
import { changeProp, replaceField } from '../src/react/settings.tsx';
import { editorOf } from './editor.ts';
import format1 from './fixtures/format-1.json' with { type: 'json' };
import { counter, safeHref } from './generate.ts';

const tenant = 'https://blob.example.test/tenants/t1/';
const components = portfolio({ safeSrc: (src) => src.startsWith(tenant) });
const settingsOf = (type: string) =>
  [heading, ...components].find((component) => component.name === type)?.settings ?? [];

function fixture(): Editor {
  const loaded = fromStored(format1, registryOf(components, safeHref), counter('n'));
  if (!loaded.ok) throw new Error(`format-1.json refused: ${JSON.stringify(loaded)}`);
  return editorOf(loaded.doc, { now: () => 0, newId: counter('n'), components, safeHref });
}

function chosen(editor: Editor, blockId: string, label: string): boolean {
  const type = editor.view.blocks.get(blockId)?.type ?? '';
  for (const setting of settingsOf(type)) {
    if (!('prop' in setting)) continue;
    const option = setting.options.find((each) => each.label === label);
    if (option !== undefined) return changeProp(editor, blockId, setting.prop, option.value);
  }
  return false;
}

function typed(editor: Editor, blockId: string, label: string, text: string): boolean {
  const type = editor.view.blocks.get(blockId)?.type ?? '';
  const setting = settingsOf(type).find((each) => each.label === label);
  return setting !== undefined && 'field' in setting
    ? replaceField(editor, blockId, setting.field, text)
    : false;
}

describe('block settings', () => {
  it.each([
    ['a heading level', 'h1', 'Heading 3', { level: 3 }],
    ['a list style, keeping the depth', 'item1', 'Numbered', { ordered: true, depth: 1 }],
    ['a callout tone', 'note', 'Warning', { tone: 'warning' }],
  ])('set %s in one setProps that one undo restores', (_, blockId, label, props) => {
    const editor = fixture();
    const before = editor.view.blocks.get(blockId)?.props;
    expect(chosen(editor, blockId, label)).toBe(true);
    expect(editor.view.blocks.get(blockId)?.props).toEqual(props);
    expect(editor.undo()).toBe(true);
    expect(editor.view.blocks.get(blockId)?.props).toEqual(before);
  });

  it('replace the image alt text and caption in one step each', () => {
    const editor = fixture();
    const fields = () => editor.view.blocks.get('cover')?.fields;
    const before = fields();
    expect(typed(editor, 'cover', 'Alt text', 'Checkout on a small phone')).toBe(true);
    expect(typed(editor, 'cover', 'Caption', '')).toBe(true);
    expect(fields()).toEqual({ caption: '', alt: 'Checkout on a small phone' });
    editor.undo();
    expect(fields()).toEqual({ ...before, alt: 'Checkout on a small phone' });
    editor.undo();
    expect(fields()).toEqual(before);
  });

  it('leave the code language unchanged when the field refuses the text', () => {
    const editor = fixture();
    expect(typed(editor, 'code', 'Language', 'type script')).toBe(false);
    expect(editor.view.blocks.get('code')?.fields.language).toBe('ts');
    expect(typed(editor, 'code', 'Language', 'tsx')).toBe(true);
    expect(editor.view.blocks.get('code')?.fields.language).toBe('tsx');
  });

  it.each([
    ['an editable editor enables', fixture, true],
    ['a read-only editor disables', readOnly, false],
  ])('%s Settings in the block menu', (_, open, enabled) => {
    const editor = open();
    const registered = registryOf(components, safeHref).components;
    const { actions } = entriesOf(editor, [], registered, () => undefined);
    expect(actions.find(({ label }) => label === 'Settings')?.can('h1')).toBe(enabled);
  });
});

function readOnly(): Editor {
  const unknown = { id: 'x', type: 'unknown', props: {}, fields: {} };
  const stored = { ...format1, blocks: [...format1.blocks, unknown] };
  return createEditor(stored, { now: () => 0, newId: counter('n'), components, safeHref });
}
