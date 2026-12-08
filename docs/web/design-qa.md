# Traio redesign visual QA

Feature-specific design records:

- [Create trade design and acceptance baseline](create-trade-design.md)

## Comparison target

- Source visual truth:
  - [`exec-b33e0995-9ab3-440e-bdc2-ce6c48908d81.png`](../../design/traio-desktop/reference/exec-b33e0995-9ab3-440e-bdc2-ce6c48908d81.png)
  - [`exec-010a11ba-f972-4f81-8d01-1e3620375a39.png`](../../design/traio-desktop/reference/exec-010a11ba-f972-4f81-8d01-1e3620375a39.png)
  - [`exec-ddbfa194-6168-4498-b1e4-1a1251a36ae1.png`](../../design/traio-desktop/reference/exec-ddbfa194-6168-4498-b1e4-1a1251a36ae1.png)
  - [`exec-bc84e814-c33d-48f3-82e2-666f0c8dd843.png`](../../design/traio-desktop/reference/exec-bc84e814-c33d-48f3-82e2-666f0c8dd843.png)
- Implementation screenshots:
  - [`overview-1487x1058.png`](../../artifacts/traio-desktop/visual-qa/overview-1487x1058.png)
  - [`holdings-1487x1058.png`](../../artifacts/traio-desktop/visual-qa/holdings-1487x1058.png)
  - [`cash-1487x1058.png`](../../artifacts/traio-desktop/visual-qa/cash-1487x1058.png)
  - [`brokers-1487x1058.png`](../../artifacts/traio-desktop/visual-qa/brokers-1487x1058.png)
- Full-view comparisons:
  - [`compare-overview.jpg`](../../artifacts/traio-desktop/visual-qa/compare-overview.jpg)
  - [`compare-holdings.jpg`](../../artifacts/traio-desktop/visual-qa/compare-holdings.jpg)
  - [`compare-cash.jpg`](../../artifacts/traio-desktop/visual-qa/compare-cash.jpg)
  - [`compare-brokers.jpg`](../../artifacts/traio-desktop/visual-qa/compare-brokers.jpg)
- Focused comparisons:
  - [`focus-overview-table.jpg`](../../artifacts/traio-desktop/visual-qa/focus-overview-table.jpg)
  - [`focus-holdings-table.jpg`](../../artifacts/traio-desktop/visual-qa/focus-holdings-table.jpg)
  - [`focus-cash-table.jpg`](../../artifacts/traio-desktop/visual-qa/focus-cash-table.jpg)
  - [`focus-brokers-list.jpg`](../../artifacts/traio-desktop/visual-qa/focus-brokers-list.jpg)
- Viewport and density: sources and implementations are 1487 × 1058 px at CSS viewport 1487 × 1058 with device scale factor 1. No density normalization was required.
- State: light theme, Web Demo data, default filters, first broker account expanded.

## Create trade QA — 2026-08-18

The create-trade screen is documented separately because it adds a transactional workflow rather than restyling an existing portfolio view. The maintained design baseline is [Create trade design and acceptance baseline](create-trade-design.md).

- Full comparison: [`trade-create-comparison.png`](../../artifacts/traio-desktop/visual-qa/trade-create-comparison.png)
- Workspace comparison: [`trade-create-comparison-focus.png`](../../artifacts/traio-desktop/visual-qa/trade-create-comparison-focus.png)
- First implementation: [`trade-create-implementation-iteration-1.jpg`](../../artifacts/traio-desktop/visual-qa/trade-create-implementation-iteration-1.jpg)
- Final implementation: [`trade-create-implementation-final.jpg`](../../artifacts/traio-desktop/visual-qa/trade-create-implementation-final.jpg)
- Responsive evidence: [`1024 top`](../../artifacts/traio-desktop/visual-qa/trade-create-responsive-1024-top.jpg), [`1024 bottom`](../../artifacts/traio-desktop/visual-qa/trade-create-responsive-1024-bottom.jpg), [`720`](../../artifacts/traio-desktop/visual-qa/trade-create-responsive-720.jpg)

Result: passed. The final 1440 px implementation preserves the reference hierarchy and three-step workspace. At 1024 px the order impact moves below account and order settings; at 720 px all three steps become a single vertical flow while the icon rail remains available. No clipped controls or page-level horizontal overflow are visible in the captured states.

## Findings

No actionable P0, P1, or P2 findings remain.

- Fonts and typography: system UI and tabular numeric stacks are consistent across the four views. Hierarchy, weights, line-height, truncation, and two-line performance labels remain legible at all tested widths.
- Spacing and layout rhythm: the implementation keeps the source's sidebar/content split, sparse section grouping, thin separators, and compact financial tables. The cash page intentionally removes some decorative vertical whitespace to better satisfy the requested high-information-density direction.
- Colors and visual tokens: warm white canvas, black primary text, green positive state, red negative state, and distinct IBKR/Schwab/Alpaca colors are consistently tokenized.
- Image quality and asset fidelity: the screens do not depend on decorative raster imagery. Issuer logos from the overview concept were intentionally omitted because the live API does not expose a reliable logo asset; code and company name remain the stable identity fields. All interface icons come from the project's installed icon library.
- Copy and content: Chinese labels, summary order, table columns, missing-value em dashes, base-currency notes, sync copy, and account details match the brief. Demo-only example values are explicitly labeled by the sidebar mode indicator.
- Responsive behavior: 1440 × 900, 1280 × 800, and 1024 × 800 were captured. At 1024 the sidebar collapses to icons, summaries become two columns, body width remains equal to viewport width, and holdings table scrolling stays inside `.data-table-scroll` (893 px client width / 1080 px scroll width).

## Comparison history

### Iteration 1

- [P2] Web preview inherited the desktop development API base and rendered a fetch error instead of Demo data.
  - Fix: `dev:web` and `build:web` now use Vite `web` mode; the platform adapter defaults unconfigured browsers to explicit Demo mode.
  - Post-fix evidence: `overview-1440x900.png` shows the portfolio and `Demo 数据` indicator with no network dependency.
- [P2] Direct chart navigation in Demo mode attempted a WebSocket with an empty subprotocol and logged a browser error.
  - Fix: live streaming is disabled only in Demo mode, empty WebSocket protocols are filtered, and chart history/quote examples come from typed fixtures. API mode keeps the original quote and WebSocket path.
  - Post-fix evidence: direct `/chart/NVDA` test rendered 10 canvases and six quote statistics with zero console errors.
- [P2] USD values used the locale prefix `US$`, sync time looked stale, and the performance cell separated amount and percentage too widely.
  - Fix: USD formatting now uses `$`, Demo sync time is two minutes before load, and performance columns use content-sized grid tracks.
  - Post-fix evidence: the four 1487 × 1058 implementation screenshots and focused comparisons above.

### Iteration 2

- Full-view and focused comparisons found no remaining P0/P1/P2 mismatch.
- Searches, broker filters, sort selection, row expansion, direct routes, chart entry, Loading state, and internal table scrolling were exercised.
- Browser console errors checked: none in the clean final verification tab.

## Follow-up polish

- [P3] Add issuer logos later if the backend supplies a stable, licensed logo URL or instrument metadata field.
- [P3] The broker concept includes an “添加账户” action; it remains intentionally absent until an actual add-account flow exists.

final result: passed
