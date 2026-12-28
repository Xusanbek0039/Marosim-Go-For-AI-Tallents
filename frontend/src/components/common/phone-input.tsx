"use client";

import { forwardRef, useLayoutEffect, useRef, useState } from "react";

import { editPhone, groupPhone, PHONE_PREFIX, toUzE164 } from "@/lib/phone";
import { cn } from "@/lib/utils";

function UzFlag() {
  return (
    <svg viewBox="0 0 24 16" className="h-[18px] w-[27px] shrink-0 rounded ring-1 ring-foreground/15" aria-hidden>
      <rect width="24" height="16" fill="#fff" />
      <rect width="24" height="5" fill="#0099b5" />
      <rect y="11" width="24" height="5" fill="#1eb53a" />
      <path d="M0 5.25h24M0 10.75h24" stroke="#ce1126" strokeWidth=".5" />
      <circle cx="4" cy="2.5" r="1.7" fill="#fff" />
      <circle cx="4.7" cy="2.5" r="1.7" fill="#0099b5" />
    </svg>
  );
}

type Props = Omit<React.ComponentProps<"input">, "value" | "onChange" | "type"> & {
  value: string;
  /** Always "+998XXXXXXXXX" (possibly incomplete) or "" when empty. */
  onChange: (value: string) => void;
};

/** Uzbek-only phone field: the "+998" prefix is fixed, only the 9 local digits are typed. */
export const PhoneInput = forwardRef<HTMLInputElement, Props>(function PhoneInput({ value, onChange, className, ...props }, ref) {
  const digits = toUzE164(value).slice(PHONE_PREFIX.length);
  const caret = useRef<{ input: HTMLInputElement; position: number } | null>(null);
  const [, redraw] = useState(0);

  // React rewrites the controlled value and moves the caret to the end: put it back where the edit was.
  useLayoutEffect(() => {
    const c = caret.current;
    caret.current = null;
    if (c && document.activeElement === c.input) c.input.setSelectionRange(c.position, c.position);
  });

  const edit = (e: React.ChangeEvent<HTMLInputElement>) => {
    const input = e.target;
    const { inputType } = e.nativeEvent as InputEvent;
    const next = editPhone(digits, input.value, input.selectionStart ?? input.value.length, inputType);
    caret.current = { input, position: next.position };
    onChange(next.digits ? `${PHONE_PREFIX}${next.digits}` : "");
    redraw((n) => n + 1); // the value may be unchanged (an ignored digit), the caret still has to be restored
  };

  return (
    <div
      className={cn(
        "flex h-11 w-full items-center overflow-hidden rounded-xl border border-input bg-white/60 transition-colors focus-within:border-brand focus-within:ring-4 focus-within:ring-brand/20 has-[input[aria-invalid=true]]:border-destructive dark:bg-stone-950/40 dark:focus-within:border-brand/70",
        className,
      )}
    >
      <span className="flex h-full items-center gap-2 pl-3.5 text-base font-semibold text-foreground tabular-nums select-none" aria-hidden>
        <UzFlag />
        {PHONE_PREFIX}
      </span>
      <input
        ref={ref}
        type="tel"
        inputMode="numeric"
        autoComplete="tel-national"
        placeholder="90 123 45 67"
        value={groupPhone(digits)}
        onChange={edit}
        className="h-full min-w-0 flex-1 bg-transparent pr-3 pl-2 text-base font-semibold tabular-nums outline-none placeholder:font-normal placeholder:text-muted-foreground/70"
        {...props}
      />
    </div>
  );
});
