import { useAtomValue } from 'jotai/react';
import { type KeyboardEvent, memo, useState } from 'react';
import { isRecord, jsonOf, sameJson } from '../core/model.ts';
import { changeProp, replaceField } from './edits.ts';
import type { FieldSettingProps, SettingsProps } from './types.ts';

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
