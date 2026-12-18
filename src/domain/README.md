# Financial domain

The financial core parses decimal baht into integer satang, builds balanced journals, generates inverse postings, and summarizes account balances, net worth, income, and spending. Account balances derive from postings. Asset balances use the debit sign and card outstanding amounts use the credit sign. Transfer fees count as spending, and refunds reduce spending.

**Open Phase 1 sample ledger** in the app to exercise the eight synthetic transactions and reverse the latest one. The sample saves post and undo events in a dedicated SQLCipher database with a separate iOS Keychain key and restores the ledger by replaying those events in revision order. The V1 sample transaction order and amounts are part of the storage format. Earlier in-memory samples have no saved history.

On December 16, 2026, the tester reported reaching **All sample transactions posted** on an iPhone 17 with the locally signed Release build. The automated financial core tests verify the expected balances and reversal behavior.

The persistent sample build launched on the same iPhone with the existing Phase 0 files retained. The sample database was created and its file lacked a plaintext SQLite header. The automated tests verify replay after reopening, retention of undo events, and rejection of stale writes. Confirming a saved sample after restarting the iPhone app is pending.

## Manual ledger

**Open Spendy ledger** supports test accounts with optional opening balances, categorized income and expenses, transfers with fees, card payments, and linked partial refunds. The activity list preserves original entries and displays reversing entries after undo. Refunds credit the account and category from the original expense. Active linked refunds must be undone before reversing that expense.

The versioned SQLCipher database uses a separate device-bound Keychain key. A transaction commits the balanced postings, the command receipt, and its audit event together. A retry with the same command ID and details returns the existing result. The user chooses a Bangkok reporting date. The record also stores its UTC creation time. Reversals use the original reporting date for the financial correction.

On December 16, 2026, the locally signed Release build opened the manual ledger on the iPhone 17 and created its database. The database file lacked a plaintext SQLite header. The earlier sample and Phase 0 files retained their names, sizes, and modification times. The automated tests cover the manual accounting sequence, reopening the database, and rollback after a simulated write failure. The manual form sequence on the iPhone remains pending.

The manual ledger also supports renaming, archiving, and restoring accounts and categories. Archived accounts retain their balances in net worth and historical entries remain available. Users can add an income or expense category and one level of subcategories. The ledger rejects duplicate sibling names and new transactions against archived accounts or categories.

Manual reconciliation compares an observed balance with the selected account's current Bangkok reporting-day balance. The app previews the difference and asks for confirmation. The write checks the balance again inside the transaction, saves the observation, and posts any difference to adjustment equity. Undo preserves the observation and posts an inverse adjustment. The V2 migration preserves V1 journal, posting, receipt, and audit history.

Expenses support multiple category allocations that must add up exactly to the total. Refunds credit one original allocation at a time, up to its unrefunded amount. The category totals include direct activity and each child exactly once, net of refunds and corrections.

Income, expenses, transfers, and card payments can be edited in Activity. Each edit records a reversal and replacement in one write. Undo edit restores the prior version through another write. Undo linked refunds before editing their expense. Search accepts account or category names, dates, merchant, and notes. Correction history exposes the original and reverse entries. V3 adds the replacement reference and optional merchant to existing entries.

Account metadata beyond the name, merchant rules, historical balance reconciliation, and backup and recovery remain open. Use synthetic data while the recovery gate is pending.
