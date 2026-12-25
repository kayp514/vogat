import { parsePhoneNumberFromString } from "libphonenumber-js";

/** For numbers typed without a country code (+1): organizations have no country of their own. */
const DEFAULT_COUNTRY = "US";

/** The number in E.164 (`+15145550100`), or null when it can't be a full phone number. */
export function toE164(input: string): string | null {
  const number = parsePhoneNumberFromString(input, DEFAULT_COUNTRY);
  return number?.isPossible() && !number.ext ? number.number : null;
}

/** An internal extension, such as `101`. It has no E.164 form. */
const isExtension = (input: string) => /^\d{2,6}$/.test(input);

/** How a contact's number is stored and dialed: E.164, or an extension as it is. */
export function normalizePhone(input: string): string | null {
  const trimmed = input.trim();
  return isExtension(trimmed) ? trimmed : toE164(trimmed);
}

/** For display. A number that can't be parsed is shown as it is stored. */
export function formatPhone(number: string): string {
  return parsePhoneNumberFromString(number)?.formatInternational() ?? number;
}
