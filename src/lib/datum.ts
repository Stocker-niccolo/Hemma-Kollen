// Datumhjälp i kalenderdagar och lokal tid. Rena funktioner: `nu` skickas in.

function kalenderdag(datum: Date): number {
  return Date.UTC(datum.getFullYear(), datum.getMonth(), datum.getDate());
}

/** Lokalt datum som YYYY-MM-DD (toISOString ger UTC och kan bli gårdagen). */
export function isoDatum(datum: Date): string {
  const manad = String(datum.getMonth() + 1).padStart(2, "0");
  const dag = String(datum.getDate()).padStart(2, "0");
  return `${datum.getFullYear()}-${manad}-${dag}`;
}

/** Hela kalenderdagar från `nu` till datumet. 0 = i dag, negativt = passerat. */
export function dagarTill(iso: string, nu: Date): number {
  const [ar, manad, dag] = iso.slice(0, 10).split("-").map(Number);
  return Math.round((Date.UTC(ar, manad - 1, dag) - kalenderdag(nu)) / 86_400_000);
}

export function forfallsText(iso: string, nu: Date): string {
  const dagar = dagarTill(iso, nu);
  if (dagar === -1) return "1 dag sen";
  if (dagar < 0) return `${Math.abs(dagar)} dagar sen`;
  if (dagar === 0) return "I dag";
  if (dagar === 1) return "I morgon";
  return `Om ${dagar} dagar`;
}
