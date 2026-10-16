/** Optional homeowner-provided visit contact; syntax validation is not consent or verification. */
export function normalizeVisitEmail(value: unknown): string | null {
  if (value === undefined || value === null) return null;
  if (typeof value !== 'string') throw new Error('Enter a valid homeowner email address, or leave it blank.');
  const email = value.trim();
  if (!email) return null;
  // Common unquoted mailbox syntax, bounded local/domain labels. Preserve case
  // and plus addressing exactly; never infer an email from parcel owner data.
  const pattern = /^(?!\.)(?!.*\.\.)[A-Za-z0-9!#$%&'*+/=?^_`{|}~.-]{1,64}(?<!\.)@[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?)+$/;
  if (email.length > 254 || !pattern.test(email)) throw new Error('Enter a valid homeowner email address, or leave it blank.');
  return email;
}
