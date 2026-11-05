/** Orders strings by UTF-16 code units, matching Go's byte-wise `strings.Compare` for ASCII list data. */
export function compareBytes(left: string, right: string): number {
  if (left === right) return 0;
  return left < right ? -1 : 1;
}
