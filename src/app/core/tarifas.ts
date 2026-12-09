/** Volume tier: from which collaborator it applies and the share of the base price paid (1 = 100 %). */
export interface Tramo { desde: number; hasta: number | null; factor: number; }

/**
 * Collaborators "at full price": each one pays the factor of the tier it falls in (like income tax brackets), so a
 * company never pays more per person for growing. Mirrors Tarifas.Unidades in the API.
 */
export function unidades(colaboradores: number, tramos: Tramo[]): number {
  let u = 0;
  for (const t of tramos) {
    if (colaboradores < t.desde) break;
    u += (Math.min(colaboradores, t.hasta ?? Number.MAX_SAFE_INTEGER) - t.desde + 1) * t.factor;
  }
  return u;
}

/** Monthly amount without IGV: price per collaborator with tiers, never below the minimum. */
export function mensual(precioPorColaborador: number, minimo: number, colaboradores: number, tramos: Tramo[]): number {
  const n = Math.max(0, Math.floor(colaboradores || 0));
  return Math.round(Math.max(precioPorColaborador * unidades(n, tramos), minimo) * 100) / 100;
}
