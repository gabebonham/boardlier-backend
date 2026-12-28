import { MatchPresence } from './match-presence.js';

const at = (seconds: number) => new Date(seconds * 1000);
const TWO_MINUTES = 120_000;

describe('MatchPresence', () => {
  it('conta a ausência desde a última conexão do assento', () => {
    const presence = new MatchPresence();
    presence.connect('a1', 'm', 1, at(0));
    presence.connect('a2', 'm', 1, at(0));
    presence.connect('b', 'm', 2, at(0));
    presence.disconnect('a1', at(10));
    expect(presence.connectedSeats('m')).toEqual(new Set([1, 2]));
    presence.disconnect('a2', at(20));
    expect(presence.isAbsentFor('m', 1, TWO_MINUTES, at(139))).toBe(false);
    expect(presence.isAbsentFor('m', 1, TWO_MINUTES, at(140))).toBe(true);
    presence.connect('a3', 'm', 1, at(141));
    expect(presence.isAbsentFor('m', 1, TWO_MINUTES, at(999))).toBe(false);
  });

  it('quem nunca entrou conta desde a primeira conexão da partida', () => {
    const presence = new MatchPresence();
    presence.connect('b', 'm', 2, at(100));
    expect(presence.isAbsentFor('m', 1, TWO_MINUTES, at(219))).toBe(false);
    expect(presence.isAbsentFor('m', 1, TWO_MINUTES, at(220))).toBe(true);
  });
});
