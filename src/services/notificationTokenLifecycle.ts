/** Register the replacement before retiring the previous token(s). */
export async function replaceNotificationTokens(
  registeredTokens: Set<string>,
  nextToken: string,
  register: (token: string) => Promise<void>,
  unregister: (token: string) => Promise<void>,
): Promise<void> {
  await register(nextToken);
  registeredTokens.add(nextToken);
  for (const previous of [...registeredTokens]) {
    if (previous === nextToken) continue;
    await unregister(previous);
    registeredTokens.delete(previous);
  }
}
