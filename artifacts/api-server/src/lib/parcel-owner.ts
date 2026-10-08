// County owner-of-record labels are not resident/contact identities.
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
  // Never join Owner2 with a guessed separator: SOUTH P / OINT could be a
  // split word, continuation or separate owner. Show individually labeled lines.
  if (second) return { display: titleCase(s), greeting: '', isEntity: ENTITY.test(s) || ENTITY.test(second), ambiguous: true };
  if (ENTITY.test(s)) return { display: titleCase(s), greeting: '', isEntity: true, ambiguous: false };
  const halves = s.split(/\s*&\s*/), left = halves[0].split(' ');
  const suffix = /^(JR|SR|II|III|IV)$/;
  let end = '';
  if (suffix.test(left.at(-1) ?? '')) end = ' ' + titleCase(left.pop()!);
  const spouse = halves[1]?.split(' ');
  // Reorder only a simple surname + first name [+ unambiguous middle initial].
  // Full spouse names, compound surnames and spelled-out middle names stay raw.
  const simple = (a: string[]) => a.length === 2 || (a.length === 3 && /^[A-Z]\.?$/.test(a[2]));
  const simpleSpouse = !spouse || spouse.length === 1 || (spouse.length === 2 && /^[A-Z]\.?$/.test(spouse[1]));
  if (!s || halves.length > 2 || !simple(left) || !simpleSpouse || /^(DE|DEL|LA|VAN|VON|DA|DI)$/i.test(left[0])) {
    return { display: titleCase(s), greeting: '', isEntity: false, ambiguous: true };
  }
  return { display: `${titleCase(left[1])}${spouse ? ' & ' + titleCase(spouse[0]) : ''} ${titleCase(left[0])}${end}`, greeting: '', isEntity: false, ambiguous: false };
}
