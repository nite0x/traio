import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import ts from 'typescript';

const helperSource = await readFile(new URL('../src/data/market-data.ts', import.meta.url), 'utf8');
const compiled = ts.transpileModule(helperSource, {
  compilerOptions: { module: ts.ModuleKind.ES2022, target: ts.ScriptTarget.ES2020 },
}).outputText;
const helpers = await import(`data:text/javascript;base64,${Buffer.from(compiled).toString('base64')}`);

assert.deepEqual(helpers.buildTiingoSaveInput('  token-value  ', ' https://api.tiingo.com ', true), {
  api_token: 'token-value', base_url: 'https://api.tiingo.com', enabled: true, license_mode: 'transient',
});
assert.deepEqual(
  helpers.buildTiingoSaveInput('   ', 'https://api.tiingo.com', false),
  { base_url: 'https://api.tiingo.com', enabled: false, license_mode: 'transient' },
  'blank api_token must preserve the server credential',
);
assert.equal(helpers.configuredTiingo({ token_configured: true }), true);
assert.equal(helpers.marketSourceLabel('tiingo'), 'Tiingo');
assert.equal(helpers.marketSourceLabel('yahoo'), 'Yahoo 临时回退');
assert.equal(helpers.marketSourceLabel('activity:flex'), '来源未知');
assert.deepEqual(helpers.valuationMarketSources(['activity:flex', 'tiingo', 'yahoo', 'tiingo']), ['tiingo', 'yahoo']);
assert.equal(helpers.marketSourcesLabel(['activity:flex']), '来源未知');
assert.equal(helpers.marketAttribution('tiingo', 'legacy text'), 'Data sourced by Tiingo');
assert.match(helpers.marketDataErrorMessage({ status: 401 }), /无效|撤销/);
assert.match(helpers.marketDataErrorMessage({ status: 429 }), /频率限制/);
assert.deepEqual(
  helpers.coverageMessages({ status: 'partial', missing_prices: ['ABC'], missing_fx: ['EUR/USD'] }),
  ['当前仅覆盖部分历史区间。', '缺少价格：ABC', '缺少汇率：EUR/USD'],
);
assert.deepEqual(helpers.coverageMessages({ status: 'normalized', activity_windows: [] }), ['交易历史已标准化，尚未完成全部对账。']);
assert.equal(helpers.performanceQuality({ quality: 'partial' }), 'partial');
assert.equal(helpers.decimalNumber('12.3400'), 12.34);
assert.equal(helpers.decimalNumber(null), null);
assert.equal(helpers.decimalNumber('not-a-decimal'), null);

const quoteSource = await readFile(new URL('../src/data/portfolio-quotes.ts', import.meta.url), 'utf8');
assert.doesNotMatch(quoteSource, /quote\.change\s*\*\s*position\.quantity/, 'browser must not derive daily PnL');
assert.doesNotMatch(quoteSource, /localStorage|sessionStorage/, 'market quote data must not be stored in the browser');

const settingsSource = await readFile(new URL('../src/pages/TiingoSettingsPanel.tsx', import.meta.url), 'utf8');
assert.doesNotMatch(settingsSource, /console\.(log|debug|info|warn|error)/, 'credential UI must not log token state');
assert.match(settingsSource, /type="password"/);
assert.match(settingsSource, /留空保持不变/);
assert.match(settingsSource, /部署\/工作区级配置/);
assert.match(settingsSource, /license_mode/);
assert.match(settingsSource, /last_verified_at/);
assert.match(settingsSource, /configScopeLabel\(config\.data\?\.scope\)/, 'scope must be rendered from the Core response');
assert.match(settingsSource, /公共行情原始数据处理模式/);

const clientSource = await readFile(new URL('../src/api/client.ts', import.meta.url), 'utf8');
assert.doesNotMatch(clientSource, /\/api\/v1\/market-data\/tiingo/, 'legacy Tiingo route must not return');
assert.match(clientSource, /\/api\/v1\/market-data\/providers\/tiingo/);
assert.doesNotMatch(clientSource, /\/api\/v1\/portfolio\/performance/, 'performance must be account scoped');
assert.match(clientSource, /\/api\/v1\/performance\/accounts\/\$\{accountId\}\/daily/);
assert.match(clientSource, /\/api\/v1\/performance\/accounts\/\$\{accountId\}\/recalculate/);
assert.match(clientSource, /scope:\s*string/);

const performanceSource = await readFile(new URL('../src/pages/PortfolioPerformanceCard.tsx', import.meta.url), 'utf8');
assert.match(performanceSource, /api\.history\.accounts/);
assert.match(performanceSource, /point\.source_mix/);
assert.match(performanceSource, /point\.finality/);
assert.match(performanceSource, /response\.retention_mode/);
assert.match(performanceSource, /派生收益结果保留/);
assert.doesNotMatch(performanceSource, /latest\.daily_return\s*>=/, 'nullable decimal strings must be converted before comparison');

const chartSource = await readFile(new URL('../src/pages/ChartPage.tsx', import.meta.url), 'utf8');
assert.match(chartSource, /history\.attribution/, 'history attribution returned by Core must be adapted');

const relevantSources = [helperSource, settingsSource, performanceSource, chartSource, await readFile(new URL('../src/data/fixtures.ts', import.meta.url), 'utf8')].join('\n');
assert.doesNotMatch(relevantSources, /Historical data provided by Tiingo/);
assert.match(relevantSources, /Data sourced by Tiingo/);

console.log('Tiingo routes and credential preservation, account-scoped performance, decimal conversion, quality, and coverage checks passed.');
