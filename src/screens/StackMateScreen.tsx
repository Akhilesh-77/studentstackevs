import React, { useEffect, useRef, useState } from 'react';
import { ArrowRight, Send, Sparkles, X } from 'lucide-react';
import type { ExchangeType, Listing, NavigationTarget } from '../types';
import { apiFetch, formatINR } from '../lib/api';
import { ExchangeBadge, ListingCard, SafeImage } from '../components/BrandUI';

interface MatchedListing {
  id: number;
  title: string;
  exchange_type: ExchangeType;
  price: number;
  rental_price: number;
  rental_duration: string;
  condition: string;
  exchange_location: string;
  category_name: string;
  image_url: string | null;
}

interface ChatTurn {
  role: 'user' | 'assistant';
  text: string;
  listings?: MatchedListing[];
}

const SAMPLE_PROMPTS = [
  'I need a multimeter for my electronics lab.',
  'I need a calculator under ₹500.',
  'I want to borrow an Arduino kit for two weeks.',
  'Show me free resources.',
  'Find electronics equipment for rent.',
];

export const StackMatePanel: React.FC<{
  compact?: boolean;
  onNavigate: (target: NavigationTarget) => void;
  onClose?: () => void;
}> = ({ compact = false, onNavigate, onClose }) => {
  const [turns, setTurns] = useState<ChatTurn[]>([
    {
      role: 'assistant',
      text: "Hey! I'm StackMate AI. Tell me what you need for your lab, project, or exams — I'll search live available campus listings and bring you real matches right away.",
    },
  ]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [recommendations, setRecommendations] = useState<Listing[]>([]);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!compact) {
      apiFetch<{ listings: Listing[] }>('/api/ai/recommendations')
        .then((res) => setRecommendations(res.listings))
        .catch(console.error);
    }
  }, [compact]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [turns.length, loading]);

  const sendPrompt = async (promptText: string) => {
    const clean = promptText.trim();
    if (!clean || loading) return;
    setInput('');
    const nextHistory = [...turns, { role: 'user' as const, text: clean }];
    setTurns(nextHistory);
    setLoading(true);
    try {
      const res = await apiFetch<{
        reply: string;
        listings: MatchedListing[];
      }>('/api/ai/chat', {
        method: 'POST',
        body: JSON.stringify({
          message: clean,
          history: nextHistory.slice(-6).map((t) => ({ role: t.role, text: t.text })),
        }),
      });
      setTurns((prev) => [
        ...prev,
        { role: 'assistant', text: res.reply, listings: res.listings },
      ]);
    } catch (err: any) {
      setTurns((prev) => [
        ...prev,
        {
          role: 'assistant',
          text: err.message || 'Could not reach StackMate right now. Try searching Explore directly!',
        },
      ]);
    } finally {
      setLoading(false);
    }
  };

  const handleOpenListing = (id: number) => {
    if (onClose) onClose();
    onNavigate({ screen: 'listing-details', listingId: id });
  };

  return (
    <div className={compact ? 'flex flex-col h-full' : 'space-y-7'}>
      {!compact && (
        <div className="nb-card-lg bg-[#8954F6] text-white p-6 sm:p-8 flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-1.5 bg-[#FFE500] text-[#151515] border-2 border-[#151515] px-3 py-1 rounded-xl text-xs font-extrabold">
              <Sparkles className="w-3.5 h-3.5" />
              Powered by Live Marketplace Data
            </div>
            <h1 className="font-display font-extrabold text-3xl sm:text-4xl mt-3">StackMate AI</h1>
            <p className="text-sm font-semibold text-white/90 mt-1 max-w-xl">
              Ask in natural language for calculators, multimeters, Arduino kits, rentals, or free
              textbooks. StackMate strictly searches verified live campus listings.
            </p>
          </div>
        </div>
      )}

      {/* Chat Container */}
      <div
        className={
          compact
            ? 'flex flex-col flex-1 min-h-0'
            : 'nb-card-lg bg-white overflow-hidden flex flex-col h-[540px]'
        }
      >
        {compact && (
          <div className="p-4 bg-[#8954F6] text-white border-b-[2.5px] border-[#151515] flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Sparkles className="w-5 h-5 text-[#FFE500]" />
              <div>
                <div className="font-display font-extrabold text-base leading-none">StackMate AI</div>
                <div className="text-[11px] text-white/85">Live Campus Resource Finder</div>
              </div>
            </div>
            {onClose && (
              <button
                type="button"
                onClick={onClose}
                aria-label="Close StackMate"
                className="min-w-[38px] min-h-[38px] rounded-xl bg-white/15 flex items-center justify-center"
              >
                <X className="w-5 h-5" />
              </button>
            )}
          </div>
        )}

        <div className="flex-1 overflow-y-auto p-4 space-y-4 bg-[#FAF7EF]">
          {/* Quick Sample Prompts */}
          <div className="flex flex-wrap gap-2">
            {SAMPLE_PROMPTS.map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => sendPrompt(p)}
                className="text-xs font-bold bg-white hover:bg-[#FFE500] border-2 border-[#151515] px-3 py-1.5 rounded-xl transition-colors text-left"
              >
                {p}
              </button>
            ))}
          </div>

          {turns.map((turn, idx) => (
            <div
              key={idx}
              className={`flex flex-col ${turn.role === 'user' ? 'items-end' : 'items-start'}`}
            >
              <div
                className={`max-w-[90%] sm:max-w-[80%] rounded-2xl border-2 border-[#151515] p-3.5 shadow-[3px_3px_0px_#151515] text-sm font-medium whitespace-pre-line ${
                  turn.role === 'user' ? 'bg-[#FFE500] text-[#151515]' : 'bg-white text-[#151515]'
                }`}
              >
                {turn.text}
              </div>

              {turn.listings && turn.listings.length > 0 && (
                <div className="mt-2.5 grid grid-cols-1 sm:grid-cols-2 gap-2.5 w-full max-w-2xl">
                  {turn.listings.map((item) => {
                    const priceText =
                      item.exchange_type === 'DONATE'
                        ? 'FREE'
                        : item.exchange_type === 'BORROW'
                        ? 'FREE BORROW'
                        : item.exchange_type === 'RENT'
                        ? `${formatINR(item.rental_price)} ${item.rental_duration}`
                        : item.exchange_type === 'EXCHANGE'
                        ? 'SWAP'
                        : formatINR(item.price);
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => handleOpenListing(item.id)}
                        className="nb-card-interactive p-3 text-left flex items-center gap-3 bg-white"
                      >
                        <div className="w-14 h-14 rounded-xl overflow-hidden border-2 border-[#151515] shrink-0">
                          <SafeImage src={item.image_url} alt={item.title} />
                        </div>
                        <div className="min-w-0 flex-1">
                          <ExchangeBadge type={item.exchange_type} compact />
                          <div className="font-display font-bold text-xs mt-1 truncate">
                            {item.title}
                          </div>
                          <div className="font-mono text-xs font-bold text-[#151515] mt-0.5 flex items-center justify-between">
                            <span>{priceText}</span>
                            <ArrowRight className="w-3.5 h-3.5" />
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          ))}

          {loading && (
            <div className="inline-block bg-white border-2 border-[#151515] rounded-2xl px-4 py-2.5 text-xs font-bold animate-pulse">
              StackMate is searching live campus listings...
            </div>
          )}
          <div ref={bottomRef} />
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            sendPrompt(input);
          }}
          className="p-3 bg-white border-t-[2.5px] border-[#151515] flex items-center gap-2"
        >
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Ask StackMate for any lab kit, calculator, or book..."
            className="nb-input flex-1 px-3.5 py-2.5 text-sm font-medium min-h-[44px]"
          />
          <button
            type="submit"
            disabled={loading || !input.trim()}
            className="nb-btn bg-[#FFE500] px-4 py-2.5 min-h-[44px] inline-flex items-center gap-1.5 text-sm"
          >
            <Send className="w-4 h-4" />
            Ask
          </button>
        </form>
      </div>

      {/* Smart Recommendations Section on Full Screen */}
      {!compact && recommendations.length > 0 && (
        <section className="space-y-4">
          <div>
            <h2 className="font-display font-extrabold text-2xl">Smart Recommendations for You</h2>
            <p className="text-sm text-[#55524B]">
              Ranked from your saved items, search activity, and academic department.
            </p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {recommendations.map((item) => (
              <ListingCard
                key={item.id}
                listing={item}
                onOpen={(id) => onNavigate({ screen: 'listing-details', listingId: id })}
              />
            ))}
          </div>
        </section>
      )}
    </div>
  );
};
