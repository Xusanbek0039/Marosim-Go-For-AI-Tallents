"use client";

import { useLayoutEffect, useRef, useState } from "react";

import { cn } from "./ui";

/** Only Uzbek numbers: the "+998" prefix is fixed, the user types the 9 local digits. */
export const PHONE_PREFIX = "+998";

/** Any typed form ("90 123 45 67", "998901234567", "+998 (90) 123-45-67") → "+998901234567" or "". */
export function toUzE164(raw: string): string {
  const text = raw.trim();
  // Already ours ("+998…", possibly incomplete): never prefix twice.
  let digits = (text.startsWith(PHONE_PREFIX) ? text.slice(PHONE_PREFIX.length) : text).replace(/\D/g, "");
  // A full international number pasted without "+": 998 + 9 digits. (A 9-digit local number may itself
  // start with "99 8…" — operator 99 — so only a 12-digit value is treated as international.)
  if (!text.startsWith(PHONE_PREFIX) && digits.length >= 12 && digits.startsWith("998")) digits = digits.slice(3);
  return digits ? `${PHONE_PREFIX}${digits.slice(0, 9)}` : "";
}

export const isUzPhone = (value: string) => /^\+998\d{9}$/.test(value);

/** "901234567" → "90 123 45 67" (partial input formats as it is typed). */
export const groupPhone = (d: string) => [d.slice(0, 2), d.slice(2, 5), d.slice(5, 7), d.slice(7, 9)].filter(Boolean).join(" ");

/**
 * One edit of the field: `prev` is the local digits before it, `text`/`caret` the raw input after it.
 * Returns the new local digits and the caret position in the grouped text, so editing in the middle
 * does not throw the caret to the end.
 */
export function editPhone(prev: string, text: string, caret: number, inputType = "") {
  let digits = text.replace(/\D/g, "");
  let before = text.slice(0, caret).replace(/\D/g, "").length;
  if (inputType === "deleteContentBackward" && digits === prev && before > 0) {
    // Backspace hit a space: remove the digit in front of it, otherwise the caret gets stuck.
    digits = digits.slice(0, before - 1) + digits.slice(before);
    before -= 1;
  } else if (digits.length > 9 && digits.length === prev.length + 1) {
    // A 10th digit is ignored; it must not push out one already typed.
    digits = prev;
    before = Math.max(0, before - 1);
  } else if (digits.length > 9 || text.trim().startsWith("+")) {
    // A whole number pasted or autofilled, with or without the country code.
    digits = toUzE164(text).slice(PHONE_PREFIX.length);
    before = digits.length;
  }
  const grouped = groupPhone(digits);
  let position = 0;
  for (let n = 0; n < before && position < grouped.length; position++) if (grouped[position] !== " ") n++;
  return { digits, position };
}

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

export function PhoneInput({
  value,
  onChange,
  className,
  ...props
}: Omit<React.InputHTMLAttributes<HTMLInputElement>, "value" | "onChange" | "type"> & {
  value: string;
  /** Always "+998XXXXXXXXX" (possibly incomplete) or "". */
  onChange: (value: string) => void;
}) {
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
        "flex h-11 w-full items-center overflow-hidden rounded-xl border border-input bg-white/60 transition focus-within:border-brand focus-within:ring-4 focus-within:ring-brand/20 has-[input[aria-invalid=true]]:border-danger dark:bg-stone-950/40",
        className,
      )}
    >
      <span className="flex h-full items-center gap-2 pl-3.5 text-base font-semibold text-foreground tabular-nums select-none" aria-hidden>
        <UzFlag />
        {PHONE_PREFIX}
      </span>
      <input
        type="tel"
        inputMode="numeric"
        placeholder="90 123 45 67"
        value={groupPhone(digits)}
        onChange={edit}
        className="h-full min-w-0 flex-1 bg-transparent pr-3 pl-2 text-base font-semibold tabular-nums outline-none placeholder:font-normal placeholder:text-muted-foreground/70"
        {...props}
      />
    </div>
  );
}
