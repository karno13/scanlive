import assert from 'node:assert/strict';
import test from 'node:test';
import { DatabaseSync } from 'node:sqlite';

import { numberedToPositional, supportNumberedParameters } from '../src/sqlite-numbered-params.mjs';

test('numbered placeholders become plain ones with the order of their values', () => {
  assert.deepEqual(numberedToPositional('SELECT * FROM t WHERE a = ?1 OR b = ?1 LIMIT ?2'), {
    sql: 'SELECT * FROM t WHERE a = ? OR b = ? LIMIT ?',
    order: [0, 0, 1],
  });
  assert.equal(numberedToPositional('SELECT * FROM t WHERE a = ?'), null);
  assert.equal(numberedToPositional("SELECT '?1' AS q"), null, 'a quoted ?1 is text');
  // Mixed, as SQLite reads it: a plain ? is the number after the largest so far.
  assert.deepEqual(
    numberedToPositional('SELECT ? WHERE a < ?2 AND b < ?3 OR c >= ?2').order,
    [0, 1, 2, 1],
  );
  assert.deepEqual(numberedToPositional('SELECT ?2, ?, ?1').order, [1, 2, 0]);
});

test('a statement with ?1 reused takes positional values on every Node version', () => {
  const database = supportNumberedParameters(new DatabaseSync(':memory:'));
  try {
    database.exec('CREATE TABLE t (a TEXT, b TEXT, n INTEGER)');
    database.prepare('INSERT INTO t VALUES (?, ?, ?)').run('x', 'y', 1);
    database.prepare('INSERT INTO t VALUES (?1, ?1, ?2)').run('z', 2);
    assert.deepEqual(
      database
        .prepare('SELECT n FROM t WHERE a = ?1 OR b = ?1 ORDER BY n LIMIT ?2')
        .all('z', 5)
        .map((row) => row.n),
      [2],
    );
    assert.equal(
      database.prepare('SELECT count(*) AS c FROM t WHERE a = ?2 OR a = ?1').get('x', 'z').c,
      2,
    );
  } finally {
    database.close();
  }
});
