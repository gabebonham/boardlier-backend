export default async function globalTeardown() {
  await globalThis.__POSTGRES__?.stop();
  await globalThis.__REDIS__?.stop();
}
