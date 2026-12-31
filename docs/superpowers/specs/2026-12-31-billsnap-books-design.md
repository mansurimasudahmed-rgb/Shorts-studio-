# BillSnap Books: design

Approved in conversation on 2026-12-31 ("Yes, South Africa, for accountants with logins, build it").

## What and why

A working version of the "LedgerLy" dashboard in the reference photo, for South African
accountants and bookkeepers. It is a second product next to BillSnap (invoicing for South African
businesses). An accountant signs in, sees their practice at a glance, keeps clients' books, works
out tax correctly, and lets AI do the slow parts: reading receipts, sorting expenses, chasing
documents.

What matters most to the owner: it looks like the photo, everything in the photo works, it runs
smoothly, and the numbers are right.

## Goals

- The photo's layout, colours and every element, on computer and phone.
- Every number on screen comes from records. No decorative numbers.
- Tax sums come from fixed formulas, never from AI, and show their working.
- Rates are stored by tax year, copied from SARS's own tables.
- Each accountant has a private login and can only ever reach their own data.
- BillSnap's live site and storage are not touched.

## Not goals

- Submitting returns to SARS eFiling.
- Payroll runs, invoicing, or a full double-entry ledger.
- Live QuickBooks connection (needs a QuickBooks developer account). The button downloads an
  import file instead.
- Sending WhatsApp messages automatically. The accountant taps to send.

## Failure would be

A wrong tax figure shown confidently; one accountant seeing another's clients; AI writing a
figure into the books that nobody confirmed.

## Screens

- **Sign in / join.** Email and password. Joining needs an invite code from the owner. "Look
  around with example data" opens a demo that saves nothing.
- **Dashboard.** Greeting and summary line; four cards (documents collected with month-on-month
  change, categorized by AI ring, returns ready with bars, hours saved with line); documents
  collected per month with a year picker; AI Receipt Reader card; expenses by category; books
  reconciled gauge; AI doc reminders; search, bell, Request docs.
- **Clients.** List, search, filter, add, edit, archive, export. A client page shows details,
  documents, returns and books.
- **Bookkeeping.** Transactions: add, edit, delete, search, filter, import a bank CSV, export,
  QuickBooks file. Quarter reconciliation: opening balance + money in - money out must equal the
  bank statement balance to the cent.
- **Tax returns.** List with statuses missing documents, in progress, ready, filed, with due
  dates. A Calculator tab: VAT, personal, company and small business, turnover, provisional,
  PAYE/UIF/SDL. A result can be saved to a client's return.
- **AI Receipt Reader.** Photo or PDF in; shop, date, VAT, total, category out. Flags items that
  do not add up to the total. Nothing is saved until confirmed.
- **AI Categorizer.** Suggests a category per uncategorized transaction with a confidence. Above
  the threshold it is applied and marked as AI; below it, the accountant is asked.
- **AI Doc Reminders.** Clients who owe documents, longest wait first, with a written message to
  send by WhatsApp or email.
- **Settings.** Profile and firm, hours-saved assumptions, tax rates in use, password, example
  data on/off, and for the owner: invite codes and password reset codes.

## Approaches considered

1. **Own site and own storage, same services as BillSnap (chosen).** Nothing can affect BillSnap's
   customers. Costs one more project to look after.
2. **Inside BillSnap.** One login for both. Rejected: risks live customers, and its code is not in
   this repository.
3. **One file with data kept in the browser.** Simplest. Rejected: no real logins, data lost with
   the phone.

## How it is made (builder's calls)

- React and TypeScript, built with Vite, in `apps/accounting/`. Hosted on Netlify
  (`billsnap-books`), stored in Supabase ("BillSnap Books", `eu-west-1`).
- Charts are hand-drawn SVG, so the page stays small and quick.
- Money is whole cents everywhere. Percentages are whole basis points. No floating-point money.
- Joining is by invite code because the free Supabase plan does not email people outside the
  owner's team, and because open sign-up would let strangers spend the owner's AI credits.
- AI and invite codes run in Supabase Edge Functions, with the owner's own Anthropic key. Netlify
  only serves the pages. Netlify's built-in AI was rejected: it spends the same free monthly
  credits that keep BillSnap online, and Netlify pauses every site in the account when they run
  out. Each accountant has a daily AI limit.
- Everything except AI keeps working when AI is unavailable: categorizing falls back to keyword
  rules, reminders to a standard message, receipts to typing it in.
- "Hours saved" is an estimate: minutes per automated task, editable in Settings, labelled as an
  estimate.
- Working name "BillSnap Books", kept in one file.
