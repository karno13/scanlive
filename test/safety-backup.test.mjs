import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { DatabaseSync } from 'node:sqlite';

import { backupBeforeIrreversible } from '../safety-backup.mjs';
import { mergeAutomaticDuplicates } from '../startup-jobs.mjs';
import { SqliteCatalogRepository } from '../sqlite-catalog-repository.mjs';

function inTempDir(run) {
  const directory = mkdtempSync(join(tmpdir(), 'bookflip-safety-'));
  try {
    return run(directory);
  } finally {
    rmSync(directory, { recursive: true, force: true, maxRetries: 3 });
  }
}
const twoDuplicates = (repository) => {
  for (const id of ['w1', 'w2']) {
    repository.createWork({
      id,
      title: 'Nemezis',
      authors: ['James Swallow'],
      verificationStatus: 'verified',
    });
    repository.createEdition({
      id: 'e' + id,
      workId: id,
      title: 'Nemezis',
      verificationStatus: 'verified',
    });
  }
};
const worksOf = (repository) =>
  repository.database.prepare('SELECT count(*) AS n FROM works').get().n;

test('a copy is taken before an irreversible step, is intact and only the newest few are kept', () => {
  inTempDir((directory) => {
    const repository = new SqliteCatalogRepository(join(directory, 'bookflip-catalog.sqlite'));
    try {
      repository.createWork({ id: 'w', title: 'Mort' });
      let last;
      for (let i = 0; i < 5; i++)
        last = backupBeforeIrreversible(repository, {
          reason: 'merge',
          now: new Date(Date.UTC(2026, 10, 21, 10, i)),
        });
      const copies = readdirSync(join(directory, 'backups'));
      assert.equal(copies.length, 3);
      const copy = new DatabaseSync(last, { readOnly: true });
      assert.equal(copy.prepare('SELECT count(*) AS n FROM works').get().n, 1);
      copy.close();
    } finally {
      repository.close();
    }
    assert.equal(
      backupBeforeIrreversible(new SqliteCatalogRepository(':memory:'), { reason: 'merge' }),
      null,
    );
  });
});

test('the automatic merge takes a copy first, skips without one, and runs as before when backups are off', () => {
  inTempDir((directory) => {
    // Normal: a copy, then the merge.
    const normal = new SqliteCatalogRepository(join(directory, 'normal.sqlite'));
    try {
      twoDuplicates(normal);
      assert.equal(mergeAutomaticDuplicates(normal, { env: {} }), 1);
      assert.equal(readdirSync(join(directory, 'backups')).length, 1);
    } finally {
      normal.close();
    }
    // The copy cannot be written (a file stands where the folder should be): nothing is merged.
    mkdirSync(join(directory, 'blocked'));
    writeFileSync(join(directory, 'blocked', 'backups'), 'not a folder');
    const blocked = new SqliteCatalogRepository(join(directory, 'blocked', 'blocked.sqlite'));
    try {
      twoDuplicates(blocked);
      const quiet = console.error;
      console.error = () => {};
      try {
        assert.equal(mergeAutomaticDuplicates(blocked, { env: {} }), 0);
      } finally {
        console.error = quiet;
      }
      assert.equal(worksOf(blocked), 2);
    } finally {
      blocked.close();
    }
    // Backups switched off by the owner: the merge runs, no copy.
    const off = new SqliteCatalogRepository(join(directory, 'off.sqlite'));
    try {
      twoDuplicates(off);
      assert.equal(mergeAutomaticDuplicates(off, { env: { BOOKFLIP_AUTO_BACKUP: '0' } }), 1);
    } finally {
      off.close();
    }
  });
});
