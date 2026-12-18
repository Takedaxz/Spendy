export const ledgerSchemaV1 = `
  CREATE TABLE accounts (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    kind TEXT NOT NULL CHECK (kind IN ('asset', 'liability', 'income', 'expense', 'equity')),
    subtype TEXT NOT NULL,
    opening_date TEXT NOT NULL
  ) STRICT;

  CREATE TABLE journal_entries (
    sequence INTEGER PRIMARY KEY,
    id TEXT NOT NULL UNIQUE,
    kind TEXT NOT NULL CHECK (kind IN ('opening', 'expense', 'income', 'transfer', 'cardPayment', 'refund', 'reversal')),
    local_date TEXT NOT NULL,
    created_at TEXT NOT NULL,
    amount_minor INTEGER NOT NULL CHECK (amount_minor BETWEEN 1 AND 9007199254740991),
    note TEXT NOT NULL,
    reversal_of TEXT UNIQUE REFERENCES journal_entries(id),
    refund_of TEXT REFERENCES journal_entries(id),
    CHECK ((kind = 'reversal') = (reversal_of IS NOT NULL)),
    CHECK ((kind = 'refund') = (refund_of IS NOT NULL))
  ) STRICT;
  CREATE INDEX journal_refunds ON journal_entries(refund_of);
  CREATE INDEX journal_date ON journal_entries(local_date, sequence);

  CREATE TABLE postings (
    journal_id TEXT NOT NULL REFERENCES journal_entries(id),
    position INTEGER NOT NULL,
    account_id TEXT NOT NULL REFERENCES accounts(id),
    signed_minor INTEGER NOT NULL CHECK (signed_minor != 0 AND signed_minor BETWEEN -9007199254740991 AND 9007199254740991),
    PRIMARY KEY (journal_id, position)
  ) STRICT;
  CREATE INDEX postings_account ON postings(account_id);

  CREATE TABLE command_receipts (
    id TEXT PRIMARY KEY,
    request_json TEXT NOT NULL
  ) STRICT;
  CREATE TABLE audit_events (
    command_id TEXT PRIMARY KEY REFERENCES command_receipts(id),
    action TEXT NOT NULL,
    occurred_at TEXT NOT NULL
  ) STRICT;

  INSERT INTO accounts (id, name, kind, subtype, opening_date) VALUES
    ('system:opening-equity', 'Opening equity', 'equity', 'system', '0001-01-01'),
    ('system:adjustment-equity', 'Adjustment equity', 'equity', 'system', '0001-01-01'),
    ('income:general', 'General income', 'income', 'category', '0001-01-01'),
    ('expense:general', 'Uncategorized', 'expense', 'category', '0001-01-01'),
    ('expense:food', 'Food', 'expense', 'category', '0001-01-01'),
    ('expense:transport', 'Transport', 'expense', 'category', '0001-01-01'),
    ('expense:fees', 'Fees', 'expense', 'category', '0001-01-01');
  PRAGMA user_version = 1;
`;

export const ledgerMigrationV2 = `
  ALTER TABLE accounts ADD COLUMN archived_at TEXT;
  ALTER TABLE accounts ADD COLUMN parent_id TEXT REFERENCES accounts(id);

  CREATE TABLE journal_entries_v2 (
    sequence INTEGER PRIMARY KEY,
    id TEXT NOT NULL UNIQUE,
    kind TEXT NOT NULL CHECK (kind IN ('opening', 'expense', 'income', 'transfer', 'cardPayment', 'refund', 'reversal', 'adjustment')),
    local_date TEXT NOT NULL,
    created_at TEXT NOT NULL,
    amount_minor INTEGER NOT NULL CHECK (amount_minor BETWEEN 1 AND 9007199254740991),
    note TEXT NOT NULL,
    reversal_of TEXT UNIQUE REFERENCES journal_entries_v2(id),
    refund_of TEXT REFERENCES journal_entries_v2(id),
    CHECK ((kind = 'reversal') = (reversal_of IS NOT NULL)),
    CHECK ((kind = 'refund') = (refund_of IS NOT NULL))
  ) STRICT;
  CREATE TABLE postings_v2 (
    journal_id TEXT NOT NULL REFERENCES journal_entries_v2(id),
    position INTEGER NOT NULL,
    account_id TEXT NOT NULL REFERENCES accounts(id),
    signed_minor INTEGER NOT NULL CHECK (signed_minor != 0 AND signed_minor BETWEEN -9007199254740991 AND 9007199254740991),
    PRIMARY KEY (journal_id, position)
  ) STRICT;
  INSERT INTO journal_entries_v2 SELECT * FROM journal_entries;
  INSERT INTO postings_v2 SELECT * FROM postings;
  DROP TABLE postings;
  DROP TABLE journal_entries;
  ALTER TABLE journal_entries_v2 RENAME TO journal_entries;
  ALTER TABLE postings_v2 RENAME TO postings;
  CREATE INDEX journal_refunds ON journal_entries(refund_of);
  CREATE INDEX journal_date ON journal_entries(local_date, sequence);
  CREATE INDEX postings_account ON postings(account_id);

  CREATE TABLE balance_observations (
    id TEXT PRIMARY KEY,
    account_id TEXT NOT NULL REFERENCES accounts(id),
    reporting_date TEXT NOT NULL,
    observed_at TEXT NOT NULL,
    ledger_minor INTEGER NOT NULL CHECK (ledger_minor BETWEEN -9007199254740991 AND 9007199254740991),
    observed_minor INTEGER NOT NULL CHECK (observed_minor BETWEEN -9007199254740991 AND 9007199254740991),
    adjustment_journal_id TEXT UNIQUE REFERENCES journal_entries(id)
  ) STRICT;
  CREATE INDEX observations_account ON balance_observations(account_id, observed_at);
  PRAGMA user_version = 2;
`;

export const ledgerMigrationV3 = `
  ALTER TABLE journal_entries ADD COLUMN replaces_id TEXT REFERENCES journal_entries(id);
  ALTER TABLE journal_entries ADD COLUMN merchant TEXT NOT NULL DEFAULT '';
  PRAGMA user_version = 3;
`;
