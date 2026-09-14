import { useEffect } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { api, Quote } from "../api/client";
import { isDemoMode } from "../platform";

interface QuoteMessage {
  type: "quote";
  quote: Quote;
}

function mergeQuote(quotes: Quote[] | undefined, update: Quote): Quote[] | undefined {
  if (!quotes) return quotes;
  const index = quotes.findIndex((quote) => quote.symbol === update.symbol);
  if (index < 0 || quotes[index].source === "yahoo") return quotes;
  const next = [...quotes];
  next[index] = { ...next[index], ...update };
  return next;
}

// Yahoo symbol quotes are refreshed by the page's query interval. Streaming is
// opt-in for callers that explicitly request source=broker.
export function useLiveQuotes(symbols: string[], source: "yahoo" | "broker" = "yahoo") {
  const queryClient = useQueryClient();
  const key = [...new Set(symbols.map((symbol) => symbol.trim().toUpperCase()).filter(Boolean))]
    .sort()
    .join(",");

  useEffect(() => {
    if (!key || isDemoMode || source !== "broker") return;
    let socket: WebSocket | null = null;
    let retry: ReturnType<typeof setTimeout> | null = null;
    let closed = false;

    const connect = async () => {
      let stream: Awaited<ReturnType<typeof api.quoteStream>>;
      try {
        stream = await api.quoteStream(key.split(","));
      } catch {
        if (!closed) retry = setTimeout(() => void connect(), 2_000);
        return;
      }
      if (closed) return;
      socket = new WebSocket(stream.url, stream.protocols);
      socket.onmessage = (event) => {
        const message = JSON.parse(event.data) as QuoteMessage | { type: string };
        if (message.type !== "quote") return;
        const quote = (message as QuoteMessage).quote;
        queryClient.setQueriesData<Quote[]>({ queryKey: ["quotes"] }, (old) =>
          mergeQuote(old, quote)
        );
        queryClient.setQueriesData<Quote[]>({ queryKey: ["quotes-symbols"] }, (old) =>
          mergeQuote(old, quote)
        );
        queryClient.setQueryData<Quote>(["quote-symbol", quote.symbol], (old) => old?.source === "yahoo" ? old : ({
          ...old,
          ...quote,
        }));
      };
      socket.onclose = () => {
        if (!closed) retry = setTimeout(() => void connect(), 2_000);
      };
    };

    void connect();
    return () => {
      closed = true;
      if (retry) clearTimeout(retry);
      socket?.close();
    };
  }, [key, queryClient, source]);
}
