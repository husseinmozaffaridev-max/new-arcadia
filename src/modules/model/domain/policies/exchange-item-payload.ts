export const EXCHANGE_MECHANISMS = [
  "FLOW",
  "EVENT",
  "OPERATION",
  "SHARED_DATA",
] as const;
export const EXCHANGE_ITEM_DIRECTIONS = [
  "IN",
  "OUT",
  "INOUT",
  "RETURN",
] as const;

export type ExchangeItemPayload = {
  mechanism: (typeof EXCHANGE_MECHANISMS)[number];
  elements: {
    id: string;
    name: string;
    typeId: string;
    direction: (typeof EXCHANGE_ITEM_DIRECTIONS)[number];
    lower: number;
    upper: number | "*";
  }[];
};

export function isExchangeDataType(type: string): boolean {
  return [
    "CLASS",
    "ENUM",
    "DATA_TYPE",
    "PRIMITIVE",
    "COLLECTION",
    "UNION",
  ].includes(type);
}

export function isExchangeItemPayload(
  payload: ExchangeItemPayload,
  dataTypes: ReadonlySet<string>,
): boolean {
  if (
    !payload ||
    !EXCHANGE_MECHANISMS.includes(payload.mechanism) ||
    !Array.isArray(payload.elements)
  )
    return false;
  const ids = new Set<string>();
  const names = new Set<string>();
  for (const element of payload.elements) {
    if (
      !element ||
      typeof element.id !== "string" ||
      !element.id.trim() ||
      typeof element.name !== "string" ||
      !element.name.trim() ||
      !dataTypes.has(element.typeId) ||
      !EXCHANGE_ITEM_DIRECTIONS.includes(element.direction) ||
      !Number.isSafeInteger(element.lower) ||
      element.lower < 0 ||
      (element.upper !== "*" &&
        (!Number.isSafeInteger(element.upper) || element.upper < element.lower))
    )
      return false;
    const name = element.name.trim().toLowerCase();
    if (ids.has(element.id) || names.has(name)) return false;
    ids.add(element.id);
    names.add(name);
  }
  return true;
}
