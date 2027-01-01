import { describe, expect, it } from 'vitest';
import {
  defaultTableName,
  GAME_CATALOG,
  GAMES,
  gameById,
  gameOfTable,
  isTableId,
  pokdeng,
  registryProblems,
  STARTER_TABLES,
  tableIdsOf,
  xo,
} from '../src';

describe('game registry', () => {
  it('installs Pok Deng, Dummy, XO, ฮอส, หมากรุกสากล, หมากรุกไทย, หาสายลับ and ตอไม้กลางป่า with unique ids and prefixes', () => {
    expect(GAMES.map((g) => [g.id, g.prefix])).toEqual([
      ['pokdeng', 'pok'],
      ['dummy', 'dum'],
      ['xo', 'xo'],
      ['hos', 'hos'],
      ['chess', 'chs'],
      ['makruk', 'mkr'],
      ['spy', 'spy'],
      ['stumps', 'stp'],
      ['colorcue', 'cue'],
    ]);
    expect(registryProblems()).toEqual([]);
    expect(registryProblems([pokdeng, { ...xo, prefix: 'pok' }, { ...xo, id: 'pokdeng', prefix: 'zz' }])).toEqual([
      'game id "pokdeng" is used twice',
      'table prefix "pok" is used twice',
    ]);
  });

  it('keeps the browser catalog in server order with the same defaults and no engine methods', () => {
    expect(GAME_CATALOG.map((g) => g.id)).toEqual(GAMES.map((g) => g.id));
    GAME_CATALOG.forEach((info, i) => {
      expect(GAMES[i]).toMatchObject(info);
      expect(info).not.toHaveProperty('apply');
      expect(info).not.toHaveProperty('bot');
    });
  });

  it('maps table ids to games, within each game’s table limit', () => {
    expect(tableIdsOf(pokdeng)).toEqual(['pok-1', 'pok-2', 'pok-3', 'pok-4']);
    expect(gameOfTable('dum-2')?.id).toBe('dummy');
    expect(gameOfTable('dum-3')).toBeNull();
    expect(gameOfTable('xo-1')?.id).toBe('xo');
    expect(gameOfTable('spy-4')?.id).toBe('spy');
    expect(gameOfTable('spy-5')).toBeNull();
    expect(gameOfTable('stp-4')?.id).toBe('stumps');
    expect(gameOfTable('stp-5')).toBeNull();
    expect(gameOfTable('mkr-8')?.id).toBe('makruk');
    expect(gameOfTable('mkr-9')).toBeNull();
    expect(isTableId('evil')).toBe(false);
    expect(isTableId('pok-0')).toBe(false);
    expect(gameById('dummy')?.name).toBe('ดัมมี่');
    expect(gameById('nope')).toBeNull();
  });

  it('names new tables and opens the starter tables in a new house', () => {
    expect(defaultTableName('pok-1')).toBe('วงป๊อกเด้ง');
    expect(defaultTableName('dum-2')).toBe('วงดัมมี่ 2');
    expect(defaultTableName('xo-1')).toBe('วงโอเอ็กซ์');
    expect(defaultTableName('hos-2')).toBe('วงหมากฮอส 2');
    expect(defaultTableName('chs-1')).toBe('วงหมากรุกสากล');
    expect(defaultTableName('mkr-2')).toBe('วงหมากรุกไทย 2');
    expect(defaultTableName('zz-1')).toBe('วงzz-1');
    expect(STARTER_TABLES).toEqual(['pok-1', 'dum-1']);
  });
});
