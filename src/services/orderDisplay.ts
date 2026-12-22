/** Preserve UUID fallback for old/staging schemas until the daily-number migration is applied. */
export function displayOrderNumber(dailyOrderNumber: number | undefined, id: string): string {
  return dailyOrderNumber === undefined
    ? id
    : String(dailyOrderNumber).padStart(3, '0');
}
