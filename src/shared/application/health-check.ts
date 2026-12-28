export const HEALTH_CHECK = Symbol('HEALTH_CHECK');

export interface HealthCheck {
  isHealthy(): Promise<boolean>;
}
