/** HTTPS only, no credentials or odd ports; exact host or true subdomain. */
export function isApproved(raw: string, hosts: string[]): boolean {
  try {
    const u = new URL(raw);
    if (u.protocol !== 'https:' || u.username || u.password || u.port) return false;
    return hosts.some(h => u.hostname === h || u.hostname.endsWith('.' + h));
  } catch { return false; }
}
