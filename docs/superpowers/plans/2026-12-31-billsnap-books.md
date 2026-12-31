# BillSnap Books Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A South African accounting dashboard that matches the reference photo, with real records, correct tax sums, AI helpers and private logins.

**Architecture:** A React single-page app with all sums in pure, tested modules (`src/tax`, `src/domain`). One `Repo` interface has two implementations: Supabase (real) and in-memory (demo and tests). Server-side work (invite codes, AI) lives in two Supabase Edge Functions.

**Tech Stack:** Vite, React, TypeScript, zustand, wouter, supabase-js, vitest, Playwright, `@anthropic-ai/sdk`.

**Spec:** `docs/superpowers/specs/2026-12-31-billsnap-books-design.md`

## Global Constraints

- Money is integer cents. Rates are integer basis points. No floating-point money.
- AI never produces a tax figure and never saves without confirmation (receipts) or a visible AI mark (categories).
- Rates come from SARS's own tables, stored by tax year, each with its source link.
- Every table has row security. A row is reachable only by its owner, and only if the owner has a profile.
- BillSnap's Netlify site and Supabase project are never written to.
- South African formats: `R 1 234,56` is shown as `R1,234.56`, dates `31 Dec 2026`, time zone Africa/Johannesburg.

## Review Focus

- A practice with more than 1,000 transactions: Supabase returns 1,000 rows at a time, so totals must still include all of them.
- A brand-new accountant with no clients: every card shows a useful empty state, never `NaN%`.
- Bank CSV in the wild: `;` separators, `1 234,56`, brackets for negatives, dd/mm/yyyy. Rows that cannot be read are reported, not dropped silently.
- Two taps on Save or a dropped connection: no duplicate records, and the screen never claims something was saved when it was not.
- Phone numbers typed as `082 123 4567`, `+27 82...` or `0027...`: the WhatsApp link opens the right number, or says the number is not valid.

---

### Task 1: Money, dates, CSV, phone (`src/lib`)

**Produces:** `parseMoney(text): number | null`, `formatMoney(cents, {decimals?}): string`, `applyRate(cents, bps): number` (half up), `todayZA(): string`, `quarterOf(date): string`, `parseCsv(text): string[][]`, `toCsv(rows): string` (formula-safe), `waNumber(text): string | null`.

- [ ] Write failing tests: `parseMoney('R 1 234,56') === 123456`, `parseMoney('(1,234.56)') === -123456`, `parseMoney('1,234') === 123400`, `applyRate(1, 5000) === 1`, `waNumber('082 123 4567') === '27821234567'`, `toCsv([['=1+1']])` starts with `'=`.
- [ ] Run `npx vitest run src/lib`, see them fail, implement, see them pass, commit.

### Task 2: Tax engine (`src/tax`)

**Produces:** `RATES: Record<TaxYear, YearRates>`, and `personalTax`, `companyTax`, `sbcTax`, `trustTax`, `turnoverTax`, `vatFromInclusive`, `vatOnExclusive`, `vat201`, `provisionalFirst`, `provisionalSecond`, `monthlyPayroll`. Each returns `{ total, steps: Step[] }` where `Step = { label, amount?, note? }` so the screen can show its working.

- [ ] Write the engine against a small made-up rate table so the logic is proven without real rates: bracket edges (last cent of one, first cent of the next), zero, negative, rebates never pushing tax below zero, retirement cap, interest exemption, medical credits.
- [ ] Load real rates from sars.gov.za. Test every bracket's base amount equals the sum of the brackets below it. Test against SARS's own monthly PAYE deduction table rows.
- [ ] Commit.

### Task 3: Records and dashboard sums (`src/domain`)

**Consumes:** Task 1. **Produces:** record types in `types.ts`; `dashboard(data, today, year): DashboardView`; `reconcile(data, clientId, quarter)`; `checkReceipt(receipt): Issue[]`; `suggestByRule(text): Suggestion | null`; `owing(data, today): OwingClient[]`; `buildExample(today): Dataset`.

- [ ] Failing tests for each card's number, the empty practice, month-on-month change when last month was zero, reconciliation to the cent, and the photo's receipt (3,250 + 7,400 against 11,750 is flagged by 1,100).
- [ ] Implement, pass, commit.

### Task 4: Storage and logins (`supabase/`)

**Produces:** tables `profiles, clients, documents, transactions, tax_returns, reconciliations, reminders, invites, ai_usage`; private bucket `files`; function `use_ai(limit)`; Edge Function `access` (`join`, `reset`, `create_code`).

- [ ] Apply the migration, then prove isolation with two test users in SQL: B sees 0 of A's rows, cannot insert as A, cannot point a transaction at A's client, and a signed-in user without a profile sees nothing. Remove the test users.
- [ ] Run Supabase's security and performance advisors, fix findings, commit.

### Task 5: Screens (`src/components`, `src/pages`, `src/data`)

**Consumes:** Tasks 1-4. **Produces:** the running app.

- [ ] Build the shell and dashboard to the photo, then the other pages. Compare screenshots with the photo at the same size.
- [ ] Playwright checks: every menu item, add/edit/delete a client and a transaction, reconcile, calculators, reminders, CSV import and export, phone width with no sideways scrolling, no console errors.
- [ ] Commit.

### Task 6: AI (`supabase/functions/ai`)

**Produces:** Edge Function `ai` with actions `receipt`, `categorize`, `reminder`, each checking login, profile and daily limit, returning validated JSON.

- [ ] Tests with a stubbed Claude client: good reply, refusal, cut-off reply, invalid amounts, over limit, no key set. Each failure returns a plain message and the screen offers the manual way.
- [ ] Commit.

### Task 7: Online

- [ ] Deploy to `billsnap-books`, create the owner's invite code, test the live site with two accounts, remove the test accounts, take screenshots.
