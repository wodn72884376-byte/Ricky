'use client';

import { startTransition, useActionState } from 'react';
import { ADMIN_BUTTON, ADMIN_CONTROL, Field, FormMessage } from '@/components/admin/admin-ui';
import type { SettingField } from '@/lib/admin/ops';
import { saveSetting } from './actions';
import { IDLE } from './state';

export function SettingForm({
  settingKey,
  fields,
  labels,
}: {
  settingKey: string;
  fields: SettingField[];
  labels: Record<string, string>;
}) {
  const [state, action, pending] = useActionState(saveSetting, IDLE);

  return (
    <form
      action={action}
      // React 는 action 이 끝나면 실패해도 입력을 되돌린다. 직접 보내서 고칠 값을 남겨 둔다.
      onSubmit={(e) => {
        e.preventDefault();
        const data = new FormData(e.currentTarget);
        startTransition(() => action(data));
      }}
      className="mt-5 flex flex-col gap-5"
    >
      <input type="hidden" name="__key" value={settingKey} />
      <div className="grid grid-cols-1 gap-x-6 gap-y-5 md:grid-cols-2 xl:grid-cols-3">
        {fields.map((f) => (
          <Field key={f.path} label={labels[f.path] ?? f.path}>
            {typeof f.value === 'boolean' ? (
              <select name={f.path} defaultValue={String(f.value)} className={ADMIN_CONTROL}>
                <option value="true">켜짐</option>
                <option value="false">꺼짐</option>
              </select>
            ) : (
              <input
                name={f.path}
                defaultValue={String(f.value)}
                inputMode={typeof f.value === 'number' ? 'decimal' : undefined}
                className={`${ADMIN_CONTROL} tabular-nums`}
              />
            )}
          </Field>
        ))}
      </div>
      <div className="flex items-center gap-4">
        <button type="submit" disabled={pending} className={ADMIN_BUTTON}>
          {pending ? '저장 중' : '저장'}
        </button>
        <FormMessage state={state} />
      </div>
    </form>
  );
}
