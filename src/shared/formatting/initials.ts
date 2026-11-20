/** Up to two initials of an Akun name, as the topbar and Profil show them. */
export function initials(name: string) {
  return (
    name
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((part) => [...part][0])
      .join("")
      .toLocaleUpperCase("id-ID") || "PR"
  );
}
