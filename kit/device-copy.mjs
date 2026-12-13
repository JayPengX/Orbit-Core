// What an app keeps on this device for the signed-in account (its Pass
// payload), read back only by that same account. `account` is orbit.mjs's
// storedAccount. A payload that can't be made or a storage that's full or
// off is skipped, never an error.
//   const local = deviceCopy('orbit-money.books.v1', storedAccount);
//   local.keep(() => encode(…)); local.read() → payload or null
export function deviceCopy(key, account) {
  return {
    async keep(make) {
      try {
        localStorage.setItem(key, JSON.stringify({ account: account(), payload: await make() }));
      } catch {}
    },
    read() {
      try {
        const kept = JSON.parse(localStorage.getItem(key) || 'null');
        return kept && kept.account === account() ? kept.payload : null;
      } catch {
        return null;
      }
    }
  };
}
