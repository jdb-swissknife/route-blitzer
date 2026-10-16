// Owner labels are not resident identities. Options require explicit at-door confirmation.
export function titleCase(value: string): string {
  return value.toLowerCase().replace(/(^|[\s\-'])\p{L}/gu, s => s.toUpperCase())
    .replace(/\bMc([a-z])/g, (_, c: string) => 'Mc' + c.toUpperCase())
    .replace(/\bMac([a-z])/g, (_, c: string) => 'Mac' + c.toUpperCase())
    .replace(/\b(?:Ii|Iii|Iv|Llc|Llp|Lp)\b/g, s => s.toUpperCase());
}
const ENTITY = /\b(LLC|L L C|INC|CORP|CORPORATION|CO|COMPANY|LP|LLP|LTD|TRUST|TR|TRUSTEE|TRUSTEES|ESTATE|BANK|N A|MORTGAGE|HOLDINGS|PROPERTIES|INVESTMENTS?|PARTNERS|ASSOC|ASSOCIATION|HOA|CHURCH|CITY OF|COUNTY OF|STATE OF|UNITED STATES|HOUSING AUTHORITY|DEVELOPMENT|REALTY|CAPITAL|FUND)\b/i;
const clean = (s: string) => s.replace(/\*+\s*$/, '').replace(/\s+/g, ' ').trim();
export function parseOwner(raw: string, owner2Raw = ''): { display: string; greeting: ''; isEntity: boolean; ambiguous: boolean } {
  const s = clean(raw), second = clean(owner2Raw);
  if (second) {
    const isEntity = ENTITY.test(s) || ENTITY.test(second);
    // Owner2 can be continuation text OR a complete, independently recorded
    // person. Never combine fragments or borrow a surname across these lines.
    const primary = isEntity ? [] : ownerPersonOptions(s);
    const secondary = isEntity ? [] : ownerPersonOptions(second);
    const continuationMarker = /\b(?:AND|OR|OF|THE|ET AL|ETAL|FAMILY)\b/i;
    if (!isEntity && !s.includes('&') && !second.includes('&') &&
        !continuationMarker.test(s) && !continuationMarker.test(second) &&
        primary.length === 1 && secondary.length === 1 &&
        `${primary[0].firstName} ${primary[0].lastName}` !== `${secondary[0].firstName} ${secondary[0].lastName}`) {
      return { display: `${parseOwner(s).display}; ${parseOwner(second).display}`, greeting: '', isEntity: false, ambiguous: false };
    }
    return { display: titleCase(s), greeting: '', isEntity, ambiguous: true };
  }
  if (ENTITY.test(s)) return { display: titleCase(s), greeting: '', isEntity: true, ambiguous: false };
  const halves = s.split(/\s*&\s*/), left = halves[0].split(' ');
  const suffix = /^(JR|SR|II|III|IV)$/;
  let end = '';
  if (suffix.test(left.at(-1) ?? '')) end = ' ' + titleCase(left.pop()!);
  const spouse = halves[1]?.split(' ');
  const simple = (a: string[]) => a.length === 2 || (a.length === 3 && /^[A-Z]\.?$/.test(a[2]));
  const simpleSpouse = !spouse || spouse.length === 1 || (spouse.length === 2 && /^[A-Z]\.?$/.test(spouse[1]));
  if (!s || halves.length > 2 || !simple(left) || !simpleSpouse || /^(DE|DEL|LA|VAN|VON|DA|DI)$/i.test(left[0])) {
    return { display: titleCase(s), greeting: '', isEntity: false, ambiguous: true };
  }
  return { display: `${titleCase(left[1])}${spouse ? ' & ' + titleCase(spouse[0]) : ''} ${titleCase(left[0])}${end}`, greeting: '', isEntity: false, ambiguous: false };
}
export interface OwnerPersonOption { firstName: string; lastName: string }
// A single multi-part person label may be reviewed, but never auto-split.
// Keep entities, continuation lines and uncertain multiple-person labels out.
export function ownerNameReviewAllowed(raw: string, owner2Raw = ''): boolean {
  const s = clean(raw), parsed = parseOwner(raw, owner2Raw);
  const words = s.split(' ');
  return !clean(owner2Raw) && !parsed.isEntity && parsed.ambiguous &&
    !/[&,;/\n\r]/.test(raw) && !/\b(?:AND|OR|OF|THE|ET AL|ETAL|FAMILY)\b/i.test(s) &&
    words.length >= 3 && words.length <= 6 &&
    words.every(w => /^[\p{L}][\p{L}'’.-]*$/u.test(w) && w.replace(/[^\p{L}]/gu, '').length >= 2);
}
export function reviewedOwnerPerson(raw: string, owner2Raw: string | undefined, value: unknown): OwnerPersonOption | null {
  if (!ownerNameReviewAllowed(raw, owner2Raw) || !value || typeof value !== 'object') return null;
  const x = value as Partial<OwnerPersonOption>;
  if (typeof x.firstName !== 'string' || typeof x.lastName !== 'string') return null;
  const firstName = x.firstName.trim(), lastName = x.lastName.trim();
  const name = /^[\p{L}][\p{L} '’.-]*$/u;
  if (!firstName || !lastName || firstName.length > 100 || lastName.length > 100 ||
      `${firstName} ${lastName}`.length > 200 || !name.test(firstName) || !name.test(lastName)) return null;
  return { firstName, lastName };
}
export function ownerPersonOptions(raw: string, owner2Raw = ''): OwnerPersonOption[] {
  const parsed = parseOwner(raw, owner2Raw);
  if (parsed.isEntity || parsed.ambiguous) return [];
  if (clean(owner2Raw)) return [...ownerPersonOptions(raw), ...ownerPersonOptions(owner2Raw)];
  const halves = clean(raw).split(/\s*&\s*/), left = halves[0].split(' ');
  const suffix = /^(JR|SR|II|III|IV)$/i.test(left.at(-1) ?? '') ? ' ' + titleCase(left.pop()!) : '';
  // Require words, not numeric IDs or initials-only given names. Never infer
  // people from Owner2 fragments, compound surnames or entity labels.
  const word = /^[\p{L}][\p{L}'’.-]*$/u;
  if (!word.test(left[0]) || !word.test(left[1]) || left[1].replace(/\W/g, '').length < 2) return [];
  const options = [{ firstName: titleCase(left.slice(1).join(' ')), lastName: titleCase(left[0]) + suffix }];
  if (halves[1]) {
    const right = halves[1].split(' ');
    if (!word.test(right[0]) || right[0].replace(/\W/g, '').length < 2) return [];
    options.push({ firstName: titleCase(right.join(' ')), lastName: titleCase(left[0]) });
  }
  return options;
}
