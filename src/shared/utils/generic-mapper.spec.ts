import { mapGeneric } from './generic-mapper.js';

describe('mapGeneric', () => {
  it.each([
    ['first_name', 'firstName'],
    ['FirstName', 'firstName'],
    ['first-name', 'firstName'],
    ['FIRST_NAME', 'firstName'],
    ['firstName', 'firstName'],
  ])('converte %s', (key, expected) => {
    expect(mapGeneric({ [key]: 1 })).toEqual({ [expected]: 1 });
  });

  it('percorre objetos e listas, e mantém datas', () => {
    const date = new Date();
    expect(
      mapGeneric({ outer_key: [{ inner_key: date }], 'a-b': { c_d: null } }),
    ).toEqual({ outerKey: [{ innerKey: date }], aB: { cD: null } });
  });

  it('exclui em qualquer case e nível', () => {
    expect(mapGeneric({ a: { secret_key: 1, b: 2 } }, ['SecretKey'])).toEqual({
      a: { b: 2 },
    });
  });

  it('recusa colisão e aceita vazio', () => {
    expect(() => mapGeneric({ a_b: 1, aB: 2 })).toThrow('conflito');
    expect(mapGeneric(null)).toBeNull();
  });
});
