import { Field } from '@/components/ui/field';
import { Textarea } from '@/components/ui/textarea';

/** Textarea ↔ string[] (one trimmed, non-empty entry per line). */
export const toLines = (s: string): string[] =>
  s
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
export const fromLines = (a: readonly string[]): string => a.join('\n');

export function LinesField({
  id,
  label,
  description,
  value,
  onChange,
  error,
  placeholder,
}: {
  id: string;
  label: string;
  description?: string;
  value: string;
  onChange: (v: string) => void;
  error?: string | undefined;
  placeholder?: string;
}) {
  return (
    <Field id={id} label={label} description={description ?? 'One per line.'} error={error}>
      {(aria) => (
        <Textarea
          {...aria}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className="font-mono text-xs"
          spellCheck={false}
          placeholder={placeholder}
        />
      )}
    </Field>
  );
}
