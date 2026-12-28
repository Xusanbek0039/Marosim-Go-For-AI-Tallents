import { z } from "zod";

/**
 * Only Uzbek numbers: +998 followed by 9 digits (the backend accepts the UZ region only and is
 * the source of truth). Inputs use <PhoneInput>, which fixes the "+998" prefix.
 */
export const PHONE_PREFIX = "+998";
export const PHONE_HINT = "Faqat O'zbekiston raqami: +998 90 123 45 67";
const E164_UZ = /^\+998\d{9}$/;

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

export const phoneSchema = z
  .string()
  .trim()
  .min(1, "Telefon raqamni kiriting")
  .transform(toUzE164)
  .refine((v) => E164_UZ.test(v), "Raqam +998 dan keyin 9 ta raqamdan iborat bo'lishi kerak");

export const optionalPhoneSchema = z
  .string()
  .trim()
  .transform(toUzE164)
  .refine((v) => v === "" || E164_UZ.test(v), "Raqam +998 dan keyin 9 ta raqamdan iborat bo'lishi kerak");
