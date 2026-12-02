const LEGACY_PREFIX = 'tandem.';
const CURRENT_PREFIX = 'telar.';

/**
 * Migra una sola vez las claves locales de la versión anterior para que las
 * personas que ya usaban la app no pierdan la sesión, el tema, el idioma ni
 * los cambios pendientes de sincronizar.
 */
export function migrateLegacyStorage(): void {
  if (typeof localStorage === 'undefined') return;
  const keys: string[] = [];
  for (let index = 0; index < localStorage.length; index += 1) {
    const key = localStorage.key(index);
    if (key) keys.push(key);
  }
  for (const key of keys) {
    if (!key.startsWith(LEGACY_PREFIX)) continue;
    const next = CURRENT_PREFIX + key.slice(LEGACY_PREFIX.length);
    const value = localStorage.getItem(key);
    if (value !== null && localStorage.getItem(next) === null) {
      localStorage.setItem(next, value);
    }
    localStorage.removeItem(key);
  }
}
