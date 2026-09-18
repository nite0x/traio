import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import ts from 'typescript';
const source = await readFile(new URL('../src/data/ibkr-settings.ts', import.meta.url), 'utf8');
const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ES2022, target: ts.ScriptTarget.ES2020 } }).outputText;
const { mergeIBKRAccounts, snapshotStatus, reportStatus } = await import(`data:text/javascript;base64,${Buffer.from(compiled).toString('base64')}`);
const account = { id: 1, provider_account_id: 'U1234', connection_ids: [1] };
const merged = mergeIBKRAccounts([[account], [{ ...account, connection_ids: [2] }]]);
assert.equal(merged.length, 1);
assert.deepEqual(merged[0].connection_ids, [1, 2]);
const connections = [{ id: 1, enabled: true, config: {} }, { id: 2, enabled: true, config: { connection_type: 'flex' } }];
const snapshot = snapshotStatus(merged[0], connections, [
  { connection_id: 1, account: 'U1234', data_type: 'positions', synced_at: '2026-09-15T02:00:00Z', last_attempt_at: '2026-09-15T02:00:00Z' },
  { connection_id: 2, account: 'U1234', data_type: 'cash_balances', synced_at: '2026-09-15T03:00:00Z', last_attempt_at: '2026-09-15T03:00:00Z' },
]);
assert.equal(snapshot.ready, false, 'Flex cash must not complete a missing Gateway snapshot');
const coverage = { account_id: 1, source: 'flex', data_type: 'activities', scope_key: 'account', to: '2026-09-14', fetch_status: 'complete', normalize_status: 'complete', reconcile_status: 'failed' };
assert.equal(reportStatus(1, [coverage]).issue, true, 'reconciliation failure must remain visible');
assert.equal(reportStatus(2, [coverage]).ready, false, 'coverage must not leak between accounts');
assert.equal(reportStatus(1, [{ ...coverage, normalize_status: 'pending' }]).ready, false, 'downloaded but unparsed data is not ready');
assert.equal(reportStatus(1, [{ ...coverage, source: 'gateway', reconcile_status: 'passed' }]).ready, false, 'recent Gateway trades must not imply complete historical activities');
console.log('IBKR account identity, source priority, coverage, and partial-status checks passed.');
