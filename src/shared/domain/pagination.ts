export interface PageQuery {
  readonly page: number;
  readonly limit: number;
  readonly skip: number;
}

export interface PageResult<T> {
  readonly items: readonly T[];
  readonly total: number;
}
