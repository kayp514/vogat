export const MIN_PASSWORD_LENGTH = 8;
/** Firebase accepts up to 4096 characters. */
const MAX_PASSWORD_LENGTH = 4096;

/** Why a new password is refused, or `null`. Used by the form and by the server. */
export function passwordProblem(password: unknown): string | null {
  if (typeof password !== "string" || password.length < MIN_PASSWORD_LENGTH) {
    return `Use at least ${MIN_PASSWORD_LENGTH} characters.`;
  }
  if (password.length > MAX_PASSWORD_LENGTH) {
    return "This password is too long.";
  }
  return null;
}
