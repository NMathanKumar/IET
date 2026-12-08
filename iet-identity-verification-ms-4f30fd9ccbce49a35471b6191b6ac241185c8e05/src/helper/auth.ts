/**
 * `sub` of the checked access token. Take the user only from here, never from path or body
 * (/test-takers/v1/me, not /{userId}). Return 404 for another user's record.
 */
export function getUserId(claims: Record<string, string | undefined>): string {
  const userId: string | undefined = claims.sub;
  if (!userId) {
    /** Not a client error: the route has no Cognito authorizer, so no token was checked */
    throw new Error('No user in the request: add the route to the test-takers audience');
  }
  return userId;
}
