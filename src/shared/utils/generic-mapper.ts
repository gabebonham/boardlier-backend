const isLeaf = (value: unknown): boolean => {
  if (typeof value !== 'object' || value === null) return true;
  if (Array.isArray(value)) return false;

  // Só objeto literal é percorrido. Date, Buffer, Decimal, Map e qualquer
  // instância de classe passam intactos.
  const proto: unknown = Object.getPrototypeOf(value);
  return proto !== null && Object.getPrototypeOf(proto) !== null;
};

function toCamelCase(str: string): string {
  return str
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2')
    .split(/[^a-zA-Z0-9]+/)
    .filter(Boolean)
    .map((word) => word.toLowerCase())
    .map((word, i) =>
      i === 0 ? word : word.charAt(0).toUpperCase() + word.slice(1),
    )
    .join('');
}

function mapValue(value: unknown, excluded: ReadonlySet<string>): unknown {
  if (isLeaf(value)) return value;
  if (Array.isArray(value)) {
    return value.map((item) => mapValue(item, excluded));
  }

  const mapped: Record<string, unknown> = {};
  for (const [key, child] of Object.entries(value as object)) {
    const camelKey = toCamelCase(key);
    if (excluded.has(camelKey)) continue;
    if (Object.hasOwn(mapped, camelKey)) {
      throw new Error(`Chaves em conflito após o mapeamento: "${camelKey}"`);
    }
    mapped[camelKey] = mapValue(child, excluded);
  }
  return mapped;
}

/** `exclude` aceita o nome em qualquer case e vale para todos os níveis. */
export function mapGeneric<Tto>(
  from?: object | null,
  exclude: readonly string[] = [],
): Tto | null {
  if (!from) return null;
  return mapValue(from, new Set(exclude.map(toCamelCase))) as Tto;
}
