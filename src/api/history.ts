export interface ActivityLeg {
  instrument_id?: number; symbol?: string; kind: string; component: string;
  currency?: string; quantity_delta?: string | null; cash_delta?: string | null;
  effective_date?: string; settlement_date?: string;
}
export interface Activity {
  id: string; account_id: number; provider: string; provider_account_id?: string;
  type: string; subtype?: string; status: string; booking_status: string;
  description?: string; trade_date?: string; settlement_date?: string; occurred_at?: string;
  revision: number; legs: ActivityLeg[];
  fill?: { side: string; quantity: string; price: string | null; price_currency: string; multiplier?: string; order_id?: string; execution_id?: string } | null;
  cash_effects_by_currency: Record<string, string>; warnings?: string[];
  sources?: { source?: string; namespace?: string; key?: string; raw_record_id?: string; match_method?: string; role?: string; observed_at?: string }[];
  cost_adjustments?: { instrument_id?: number; currency: string; basis_delta?: string; basis_before?: string; basis_after?: string; allocation_method: string; evidence: string }[];
  source_timezone?: string; time_precision?: string;
  links?: { relation_type: string; from_activity_id: string; to_activity_id: string; status: string }[];
}
export type ActivityRevision = Activity;
export interface ActivityFilters { account_ids?: string; provider?: string; instrument_id?: string; symbol?: string; types?: string; from?: string; to?: string; status?: string; currency?: string; cursor?: string; limit?: number }
export interface ActivityList { items: Activity[]; next_cursor?: string; coverage?: HistoryCoverage[]; warnings?: string[]; as_of?: string }
export interface HistoryAccount { id: number; provider: string; provider_account_id: string; name?: string; archived_at?: string }
export interface HistoryCoverage { id?: string; account_id: number; source?: string; source_channel?: string; activity_type?: string; data_type?: string; scope?: string; scope_key?: string; from?: string; to?: string; from_date?: string; to_date?: string; fetch_status?: string; normalize_status?: string; reconcile_status?: string; normalization_status?: string; reconciliation_status?: string; status?: string; last_checked_at?: string; last_synced_at?: string; warnings?: string[] }
export interface HistoryCapability {
  provider: string;
  supported_types: string[];
  sources: string[];
  granularity: string;
  backfill_support: string;
  connections: { connection_id: number; enabled: boolean; configured_sources: string[] }[];
}
export interface HistoryJob { id: string; status: string; counts?: Record<string, number>; error?: string; error_message?: string }
export interface HistoryImport { id: string; status: string; record_count: number; accounts?: string[]; counts?: Record<string, number>; warnings?: string[]; from?: string; to?: string }
export interface HistoryIssue {
  id: string;
  account_id?: number;
  activity_id?: string;
  issue_type?: string;
  type?: string;
  status?: string;
  message?: string;
  description?: string;
  candidate_activity_ids?: string[];
  details?: { warnings?: string[]; current_revision?: number; proposed_activity?: Activity;
    balance?: { kind?: string; currency?: string; instrument_id?: number };
    expected?: string; actual?: string; difference?: string };
}
export interface HistoryConfig { activity_history_enabled: boolean; activity_history_from: string; flex_activity_query_id?: string; flex_query_id?: string; flex_token?: string }
