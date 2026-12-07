import { useAtomValue } from 'jotai/react';
import { type KeyboardEvent, memo, useState } from 'react';
import { isRecord, jsonOf, sameJson } from '../core/model.ts';
import type { BlockId, Editor, Json, Op } from '../core/types.ts';
import type { FieldSettingProps, SettingsProps } from './types.ts';

function applied(editor: Editor, ops: readonly Op[]): boolean {
  try {
    editor.dispatch(...ops);
  } catch (error) {
    if (!(error instanceof RangeError)) throw error;
    return false;
  }
  return true;
}

export function changeProp(editor: Editor, blockId: BlockId, prop: string, value: Json): boolean {
  const before = editor.view.blocks.get(blockId)?.props;
  const props = isRecord(before) ? jsonOf({ ...before, [prop]: value }) : undefined;
  return props !== undefined && applied(editor, [{ kind: 'setProps', blockId, props }]);
}

export function replaceField(editor: Editor, blockId: BlockId, field: string, text: string) {
  const before = editor.view.blocks.get(blockId)?.fields[field];
  if (before === undefined) return false;
  if (before === text) return true;
  const ops: Op[] = [];
  if (before !== '') ops.push({ kind: 'deleteText', blockId, field, from: 0, to: before.length });
  if (text !== '') ops.push({ kind: 'insertText', blockId, field, offset: 0, text });
  return applied(editor, ops);
}

function FieldSetting({ editor, block, field, label }: FieldSettingProps) {
  const [draft, setDraft] = useState<string>();
  const commit = () => {
    if (draft === undefined) return;
    replaceField(editor, block.id, field, draft);
    setDraft(undefined);
  };
  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter') commit();
  };
  return (
    <label>
      {label}
      <input
        value={draft ?? block.fields[field] ?? ''}
        onChange={(event) => setDraft(event.currentTarget.value)}
        onBlur={commit}
        onKeyDown={onKeyDown}
      />
    </label>
  );
}

export const Settings = memo(function Settings({ editor, block: atom, components }: SettingsProps) {
  const block = useAtomValue(atom, { store: editor.store });
  const props = isRecord(block.props) ? block.props : {};
  return components.get(block.type)?.settings?.map((setting) => {
    if ('field' in setting) {
      return (
        <FieldSetting
          key={setting.field}
          editor={editor}
          block={block}
          field={setting.field}
          label={setting.label}
        />
      );
    }
    const current = jsonOf(props[setting.prop]);
    const at = setting.options.findIndex(
      (option) => current !== undefined && sameJson(option.value, current),
    );
    return (
      <label key={setting.prop}>
        {setting.label}
        <select
          value={at}
          onChange={(event) => {
            const option = setting.options[Number(event.currentTarget.value)];
            if (option !== undefined) changeProp(editor, block.id, setting.prop, option.value);
          }}
        >
          {setting.options.map((option, index) => (
            <option key={option.label} value={index}>
              {option.label}
            </option>
          ))}
        </select>
      </label>
    );
  });
});
