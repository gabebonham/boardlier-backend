export interface CreateGuestInput {
  readonly name: string;
}

export interface GuestOutput {
  readonly id: string;
  readonly name: string;
}

export interface GuestSessionOutput extends GuestOutput {
  readonly accessToken: string;
}
