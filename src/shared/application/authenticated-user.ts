export interface AuthenticatedUser {
  readonly id: string;
  readonly roles: readonly string[];
}
