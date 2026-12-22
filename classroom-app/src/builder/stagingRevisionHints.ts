// Read once per lesson mount. Never enable the hosted pilot on another backend.
export function stagingRevisionHints(client: unknown): boolean {
 if (import.meta.env.MODE !== 'staging') return false;
 try {
  if ((client as {supabaseUrl?: string}).supabaseUrl !== 'https://ffwhgvhdrsbyqcxtwris.supabase.co') return false;
  const key = 'pp614-hints';
  const value = new URLSearchParams(location.search).get(key);
  if (value === 'off') localStorage.removeItem(key);
  if (value === 'on') localStorage.setItem(key, 'on');
  return localStorage.getItem(key) === 'on';
 } catch {
  return false;
 }
}
