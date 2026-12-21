# Spendy UX/UI design handoff

Spendy is a private iPhone app for managing personal finances in Thailand. It brings everyday transactions, account balances, subscriptions, investments, and spending reports into one place. The owner moved from an Excel workbook and wants those everyday tasks to be as easy in the app as they were in the workbook.

## Prompt for the design AI

Redesign Spendy’s iPhone screens. **Start with Home** and design its connections to Quick Add, Activity, Accounts, Insights, Planning, AI, and Settings. Use the inventory below as the product requirements for the redesign. Use fictional data in all mockups.

1. Show Home first in light and dark appearance on an iPhone 17. Include a typical populated Home, an empty Home for a new user, and Home with amounts hidden.
2. Show the navigation map and the five busiest journeys with enough screens to follow each from start to finish. Prioritize logging an expense, finding and correcting a transaction, checking an account, checking upcoming renewals, and looking at monthly spending.
3. Supply reusable designs for money figures, transaction rows, search and selection, edit forms, confirmations, and empty, loading, success, and error states. Show how the layout adapts when text size increases.
4. Show what a user taps, what the app displays next, and what they can do if a step fails. Label any proposed new functionality as a concept.

### Platform requirements

Support Dynamic Type (ขนาดตัวอักษรตามการตั้งค่าเครื่อง), VoiceOver (โปรแกรมอ่านหน้าจอ), minimum 44-point tap targets, and reduced motion. Use ฿ and Bangkok reporting dates. Plan for Thai and English text.

## Current navigation

| Entry point      | Destinations                                                                                                                                                                                            |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Home tab**     | Net worth, assets, liabilities, hide/show amounts, Quick Add, monthly income and net spending, recent activity, account previews, links to Subscriptions, Investments, Review inbox, and Settings gear. |
| **Accounts tab** | Active assets, credit cards, archived accounts, Add account, and account detail.                                                                                                                        |
| **Insights tab** | Month selector, income and net spending, parent and child category breakdowns, and a link to that month’s transactions.                                                                                 |
| **AI tab**       | Gemini spending questions, shared-data preview, and a gear shortcut to Gemini settings.                                                                                                                 |
| **Quick Add**    | Form for transaction entry and editing. Account creation, account/category management, and reconciliation also reuse this form.                                                                         |
| **Planning**     | Two sections for Subscriptions and Investments, with dedicated edit forms.                                                                                                                              |
| **Activity**     | Searchable, date-grouped transaction history. Entry points from Home, accounts, and Insights may set the account or month.                                                                              |
| **Settings**     | Privacy, Gemini, categories, account/category management, Workbook import, Backup and export, and developer tools.                                                                                      |

## User journeys

### Open Spendy and start tracking

1. Open Spendy. If the app is locked, it starts iPhone authentication automatically and uses Face ID or the device passcode. If the prompt is cancelled, **Unlock Spendy** is available to retry.
2. Land on Home after authentication. With no active accounts, the primary action is **Add an account**.
3. Give the account a name and type. Enter an opening date and optional opening balance. From an existing account, **Add transaction** opens Quick Add for that account.
4. For daily use, read the Home balance and month totals. Use **Hide amounts** to mask money figures on Home, including its comparison bars. Open an account or a recent transaction for details.

### Add a transaction

1. Open **Quick Add**, choose the transaction type, and enter the amount in Thai baht.
2. Choose the correct account or accounts. Search long account and category lists. For an expense or income, enter an optional merchant and choose a category. Merchant rules imported from Excel can suggest a category.
3. Confirm the date and optionally add a note. Fill in the fields for the chosen type. Save.
4. Review the success message. **View transaction** opens the saved record. A newly saved transaction can offer **Undo transaction**.

| Transaction type | Additional fields or behavior                                                                                                                                        |
| ---------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Expense          | Funding account, merchant, category. A split expense (รายการจ่ายที่แบ่งหลายหมวด) has multiple category allocations that must add up to the full amount.                  |
| Income           | Receiving account, merchant, income category.                                                                                                                        |
| Transfer         | Distinct source and destination asset accounts. Optional fee. Transfer principal stays out of income and spending.                                                   |
| Card payment     | Asset account pays a credit card balance. The payment stays out of spending because the original purchase is counted.                                                |
| Refund           | Choose the original expense. Choose the original category when the expense was split. A refund can be partial and reduces net spending in the period it is recorded. |

### Find and correct a transaction

1. Open **All activity**, **Account history**, or **View this month’s activity**. Scan date groups or search merchant, category, note, account, type, or date text.
2. Use transaction type filters, clear them, or show correction history. Open a transaction to see its amount, date, merchant or note, account and category lines, and related transactions.
3. Edit eligible expenses, income, transfers, and card payments. Use **Undo transaction** for eligible entries or **Undo edit** to restore an earlier version. Show the outcome and retain access to the original and correction history.

### Manage and reconcile accounts

1. Browse assets, credit cards, and archived accounts. Create a bank, cash, e-wallet, card, or broker cash account.
2. Open an account for its balance, recent transactions, full account history, Add transaction, Reconcile, and Manage account. Credit card detail shows the outstanding balance.
3. Manage accounts and categories by renaming, archiving, or restoring. Create an income or expense category, optionally under a parent category.
4. To reconcile (เทียบยอดในแอปกับยอดจริง), enter the observed balance. Compare it with the recorded balance, then confirm a matching check or an adjustment. Show recent balance checks and whether an adjustment was undone.

### Understand monthly spending

1. From Home, open **Insights**. Browse the current or a previous Bangkok reporting month.
2. Compare total income and net spending. Read category totals and their subcategories. Open the selected month’s Activity list to see individual transactions.
3. Use **AI** for a plain-language question about the current and previous month. Treat Home and Insights as income and spending views. Show refunds as reductions to spending and preserve the transaction rules above.

### Track subscriptions

1. Open **Home → Planning → Subscriptions**. Review the estimated monthly cost, overdue renewals, upcoming renewals, and records marked **Date needed**. Paused and cancelled services have their own group.
2. Add or edit a service. Enter its name, amount, billing cycle, THB or USD, a manual THB-per-USD rate where applicable, first renewal date, and active, paused, or cancelled status.
3. Optionally enter a merchant keyword and narrow the match by account or category. Spendy can identify the last matching recorded expense and use its date to estimate the next renewal. The matched expense links to transaction detail.
4. Display the actual charge and the monthly estimate where useful. Supported cycles are weekly, every two weeks, monthly, quarterly, and yearly. Renewal estimates are planning information and have no posting action.

### Track investments

1. Open **Home → Planning → Investments**. Read dated Excel workbook positions and their cost and value separately from positions calculated from trades entered in Spendy. The workbook-only view shows a total for the latest workbook date.
2. Record or edit a buy or sell with a symbol, portfolio, trade date, quantity, unit price, currency, optional fee, and manual exchange rate where needed.
3. Add or update a market price, price date, and exchange rate. Display holdings, quantity, average cost, market value, realized and unrealized gains/losses (กำไรขาดทุนที่ขายแล้วและยังไม่ขาย), and trade history. Show **Price needed** when valuation requires a price.
4. Keep workbook positions identifiable as imported values. The workbook positions currently used in Spendy come from dated summary records without trade quantities. Trade entry is for recording investments the user has made.

### Ask Gemini about spending

1. Open the **Settings gear → Gemini**, add or replace a Gemini API key (รหัสเชื่อมต่อบริการ), load the compatible models, and choose one. The key is stored in iPhone Keychain (ที่เก็บรหัสของเครื่อง). The user can remove it.
2. Open **AI**. Preview the current and previous months’ shareable summaries, including income, net spending, and the fixed groups Food, Transport, Fees, and Other spending. Use a suggested question or enter a Thai or English question.
3. On **Send to Gemini**, Google receives the question and the displayed aggregate figures (ยอดรวม). Individual ledger entries, merchant names, account identifiers, and notes are outside the attached summary. Show the request status, Stop request, answer, and a path to recover from errors.
4. Gemini answers spending questions in the current app. Keep AI-powered transaction entry as a separate future concept.

### Review test notifications

1. The configured iOS Shortcut can send a synthetic test notification (การแจ้งเตือนจำลอง) to Spendy’s protected queue.
2. Open **Home → Review inbox**. Refresh, inspect Pending and Dismissed counts, view capture time and any supplied notification time, dismiss a capture, or restore it to Pending.
3. Show an unreadable-capture state when applicable. The current inbox is for synthetic Shortcuts testing. Real bank alert parsing and automatic transaction recording are future concepts.

### Import the Excel workbook

1. Open **Settings → Workbook import** after a prepared workbook transfer has been staged for the app. The current workflow uses a prepared import file. A general-purpose Excel file picker would be a new feature.
2. Preview new and linked accounts, categories, new and matching transactions, subscriptions, investment positions, trades when present, and merchant rules.
3. Confirm **Import records**. Matching transactions retain their details, matched accounts link to current records, and the import adds the new records together. Show success, matching counts, and actionable errors when the current ledger changes or the import cannot be prepared.

### Back up, restore, and export

1. Open **Settings → Backup and export → Create backup**. Enter and confirm a passphrase (รหัสผ่านสำหรับไฟล์สำรอง), then save the encrypted ledger backup to Files. It covers account and transaction data, subscriptions, investments, prices, workbook positions, and merchant rules. Pending captures and app settings are stored separately.
2. To restore, select a backup, enter its passphrase, and check it. Review the record counts and confirm **Replace ledger**. Display the final result and clear errors for the wrong passphrase, an invalid file, or a changed ledger.
3. To export, confirm **Export CSV** and save the readable file to Files. It contains one posting (บรรทัดบัญชี) per row, so a transfer or split may span several rows. Explain that the file includes readable amounts and notes.

### Manage privacy and run diagnostics

- **Settings → Privacy** offers auto-lock immediately, after 1 minute, 5 minutes, or 15 minutes in the background. **Lock Spendy now** locks the current visit. Keep the protected screen and recovery actions understandable.
- **Settings → Testing** exposes Developer checks and Sample ledger. These cover synthetic notifications, encrypted queue and database checks, and sample financial entries. A separate Ledger tools screen supports development and troubleshooting.

## Product boundaries and states to include in mockups

- Use local financial records as the main source. Bank synchronization, money movement, live investment pricing, and automated currency conversion are future concepts. The app currently records and reports user-entered or imported information.
- Treat receipt scanning, PDF or bank-statement import, and AI transaction writing as future or paused work. The design should keep these outside the current daily flow.
- Cover a first-time user, a populated ledger (สมุดบันทึกการเงิน), an archived account, an empty search, a failed save, a missing renewal date, a missing investment price, an invalid backup, and Gemini setup, sending, and failure. Show confirmation for actions that change recorded history or replace data.
- Use sample account names, values, transactions, and merchant names in design files. Keep screenshots of personal ledger data, API keys, and backup passphrases out of the handoff.
