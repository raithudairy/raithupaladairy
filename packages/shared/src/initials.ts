/**
 * Builds uppercase initials from the first letter of every word in `name`.
 * Examples:
 * - "Bandike Shiva Kumar" -> "BSK"
 * - "Ravi Kumar" -> "RK"
 * - "Raju" -> "RA"
 */
export function getInitials(name: string, fallback = 'RP'): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return fallback;
  if (parts.length === 1) return Array.from(parts[0]!).slice(0, 2).join('').toUpperCase();
  return parts
    .map((part) => Array.from(part)[0] ?? '')
    .join('')
    .toUpperCase();
}
