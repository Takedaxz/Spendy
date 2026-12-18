import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import {
  sampleAccounts,
  sampleTransactions,
} from '../../fixtures/financial-core.ts';
import {
  appendSampleLedgerV1,
  createSampleLedgerV1,
  readSampleLedgerV1,
  replaySampleLedger,
} from '../../src/db/sample-ledger-v1.ts';
import { summarizeLedger } from '../../src/domain/ledger.ts';

test('committed samples and undo survive reopening, and stale writes do not post twice', () => {
  const directory = mkdtempSync(join(tmpdir(), 'spendy-sample-ledger-'));
  const filename = join(directory, 'sample.sqlite');
  let database = new DatabaseSync(filename);
  try {
    database.exec(createSampleLedgerV1);
    const append = database.prepare(appendSampleLedgerV1);
    for (let revision = 0; revision < sampleTransactions.length; revision++) {
      assert.equal(append.run('post', revision).changes, 1);
      assert.equal(append.run('post', revision).changes, 0);
    }
    assert.equal(append.run('undo', sampleTransactions.length).changes, 1);
    assert.throws(
      () => append.run('discard', sampleTransactions.length + 1),
      /CHECK constraint/,
    );
    database.close();
    database = new DatabaseSync(filename);
    database.exec(createSampleLedgerV1);
    const persisted = database
      .prepare(readSampleLedgerV1)
      .all()
      .map(({ revision, action }) => {
        assert.ok(typeof revision === 'number' && typeof action === 'string');
        return { revision, action };
      });
    const restored = replaySampleLedger(persisted);
    assert.equal(restored.revision, 9);
    assert.equal(restored.nextIndex, 7);
    assert.equal(
      summarizeLedger(sampleAccounts, restored.journals).netWorthMinor,
      4_449_000,
    );
    assert.equal(
      database.prepare(appendSampleLedgerV1).run('post', restored.revision)
        .changes,
      1,
    );
  } finally {
    database.close();
    rmSync(directory, { recursive: true });
  }
});

test('the sample ledger rejects corrupt replay order and impossible undo', () => {
  assert.throws(
    () => replaySampleLedger([{ revision: 2, action: 'post' }]),
    /history/,
  );
  assert.throws(
    () => replaySampleLedger([{ revision: 1, action: 'undo' }]),
    /no matching transaction/,
  );
});
