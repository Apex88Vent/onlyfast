export const tulsaCode = 'TULSA2027';
export const tulsaAppleUrl = 'https://apps.apple.com/redeem?ctx=offercodes&id=6792149373&code=' + tulsaCode;
export function tulsaOpen(now: number) {
  return now >= Date.parse('2026-12-30T01:00:00Z') && now < Date.parse('2027-02-01T08:00:00Z');
}
