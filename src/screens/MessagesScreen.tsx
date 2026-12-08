import React, { useEffect, useRef, useState } from 'react';
import { ArrowLeft, Check, CheckCheck, MessageSquare, Send } from 'lucide-react';
import type { ChatMessage, ConversationSummary, NavigationTarget, User } from '../types';
import { apiFetch, formatRelativeDate } from '../lib/api';
import { EmptyState, ExchangeBadge, SafeImage } from '../components/BrandUI';

interface MessagesScreenProps {
  user: User;
  initialConversationId?: number;
  incomingEvent: { type: string; conversationId?: number; message?: ChatMessage } | null;
  onNavigate: (target: NavigationTarget) => void;
  onToast: (text: string, tone?: 'success' | 'error' | 'info') => void;
  onRefreshSummary: () => void;
}

export const MessagesScreen: React.FC<MessagesScreenProps> = ({
  user,
  initialConversationId,
  incomingEvent,
  onNavigate,
  onToast,
  onRefreshSummary,
}) => {
  const [conversations, setConversations] = useState<ConversationSummary[]>([]);
  const [activeId, setActiveId] = useState<number | null>(initialConversationId ?? null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [loadingConvs, setLoadingConvs] = useState(true);
  const [loadingMsgs, setLoadingMsgs] = useState(false);
  const [sending, setSending] = useState(false);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  const loadConversations = async () => {
    try {
      const res = await apiFetch<{ conversations: ConversationSummary[] }>('/api/conversations');
      setConversations(res.conversations);
      if (initialConversationId) {
        setActiveId(initialConversationId);
      } else if (!activeId && res.conversations.length > 0 && window.innerWidth >= 1024) {
        setActiveId(res.conversations[0].id);
      }
    } catch (err: any) {
      onToast(err.message || 'Could not load conversations.', 'error');
    } finally {
      setLoadingConvs(false);
    }
  };

  useEffect(() => {
    loadConversations();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialConversationId]);

  useEffect(() => {
    if (!activeId) return;
    let active = true;
    setLoadingMsgs(true);
    apiFetch<{ messages: ChatMessage[] }>(`/api/conversations/${activeId}/messages`)
      .then((res) => {
        if (!active) return;
        setMessages(res.messages);
        setConversations((prev) =>
          prev.map((c) => (c.id === activeId ? { ...c, unread_count: 0 } : c))
        );
        onRefreshSummary();
      })
      .catch((err) => onToast(err.message || 'Failed to load messages.', 'error'))
      .finally(() => {
        if (active) setLoadingMsgs(false);
      });
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeId]);

  // Handle real-time WebSocket message & read events idempotently
  useEffect(() => {
    if (!incomingEvent) return;
    if (incomingEvent.type === 'message:new' && incomingEvent.message) {
      const msg = incomingEvent.message;
      if (msg.conversation_id === activeId) {
        setMessages((prev) => (prev.some((m) => m.id === msg.id) ? prev : [...prev, msg]));
      }
      loadConversations();
    } else if (incomingEvent.type === 'messages:read' && incomingEvent.conversationId === activeId) {
      setMessages((prev) => prev.map((m) => ({ ...m, is_read: 1 })));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [incomingEvent]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length]);

  const activeConv = conversations.find((c) => c.id === activeId) || null;

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeId || !input.trim() || sending) return;
    const content = input.trim();
    setInput('');
    setSending(true);
    try {
      const res = await apiFetch<{ message: ChatMessage }>(
        `/api/conversations/${activeId}/messages`,
        {
          method: 'POST',
          body: JSON.stringify({ content }),
        }
      );
      setMessages((prev) =>
        prev.some((m) => m.id === res.message.id) ? prev : [...prev, res.message]
      );
      setConversations((prev) =>
        prev.map((c) =>
          c.id === activeId
            ? { ...c, last_message: content, last_message_at: res.message.created_at }
            : c
        )
      );
    } catch (err: any) {
      setInput(content);
      onToast(err.message || 'Message failed to send.', 'error');
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="font-display font-extrabold text-2xl sm:text-3xl">Campus Messages</h1>
          <p className="text-xs sm:text-sm font-semibold text-[#55524B]">
            Real-time student-to-student chat to coordinate safe on-campus handovers.
          </p>
        </div>
      </div>

      {loadingConvs ? (
        <div className="nb-card p-8 text-center font-bold">Loading conversations...</div>
      ) : conversations.length === 0 ? (
        <EmptyState
          title="No messages yet"
          description="Tap 'Contact Seller' on any resource listing to start a real-time chat with a classmate."
          accent="#20C5DC"
          actionLabel="Explore Marketplace"
          onAction={() => onNavigate({ screen: 'explore' })}
        />
      ) : (
        <div className="nb-card-lg overflow-hidden grid grid-cols-1 lg:grid-cols-12 min-h-[540px] max-h-[74vh] bg-white">
          {/* Conversation List */}
          <div
            className={`lg:col-span-4 border-r-0 lg:border-r-[2.5px] border-[#151515] overflow-y-auto bg-[#FAF7EF] ${
              activeId ? 'hidden lg:block' : 'block'
            }`}
          >
            <div className="p-3.5 border-b-2 border-[#151515] bg-[#FFE500] font-display font-extrabold text-sm">
              Conversations ({conversations.length})
            </div>
            <div className="divide-y-2 divide-[#151515]/10">
              {conversations.map((conv) => {
                const selected = conv.id === activeId;
                return (
                  <button
                    key={conv.id}
                    type="button"
                    onClick={() => setActiveId(conv.id)}
                    className={`w-full p-4 text-left flex items-start gap-3 transition-colors min-h-[72px] ${
                      selected ? 'bg-white border-r-4 border-[#FF438F]' : 'hover:bg-white/70'
                    }`}
                  >
                    <div className="w-11 h-11 rounded-xl bg-[#8954F6] text-white border-2 border-[#151515] font-display font-extrabold flex items-center justify-center shrink-0">
                      {conv.other_user_name.charAt(0).toUpperCase()}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-display font-extrabold text-sm truncate">
                          {conv.other_user_name}
                        </span>
                        <span className="text-[10px] font-mono text-[#55524B] shrink-0">
                          {formatRelativeDate(conv.last_message_at || conv.updated_at)}
                        </span>
                      </div>
                      {conv.listing_title && (
                        <div className="text-[11px] font-bold text-[#8954F6] truncate">
                          Re: {conv.listing_title}
                        </div>
                      )}
                      <div className="flex items-center justify-between gap-2 mt-0.5">
                        <p className="text-xs text-[#55524B] truncate">
                          {conv.last_message || 'Start the conversation'}
                        </p>
                        {conv.unread_count > 0 && (
                          <span className="font-mono text-[10px] font-bold bg-[#FF438F] text-white border border-[#151515] px-1.5 py-0.5 rounded-md shrink-0">
                            {conv.unread_count}
                          </span>
                        )}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Active Chat Pane */}
          <div
            className={`lg:col-span-8 flex flex-col bg-white ${
              activeId ? 'flex' : 'hidden lg:flex'
            }`}
          >
            {!activeConv ? (
              <div className="flex-1 flex flex-col items-center justify-center p-8 text-center text-[#55524B]">
                <MessageSquare className="w-10 h-10 mb-2 text-[#151515]" />
                <p className="font-display font-bold text-lg text-[#151515]">
                  Select a conversation
                </p>
              </div>
            ) : (
              <>
                {/* Chat Header with Listing Reference */}
                <div className="p-3.5 border-b-[2.5px] border-[#151515] bg-[#FAF7EF] flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <button
                      type="button"
                      onClick={() => setActiveId(null)}
                      className="lg:hidden min-w-[40px] min-h-[40px] rounded-xl border-2 border-[#151515] bg-white flex items-center justify-center"
                      aria-label="Back to conversations"
                    >
                      <ArrowLeft className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        onNavigate({ screen: 'profile', profileId: activeConv.other_user_id })
                      }
                      className="text-left min-w-0"
                    >
                      <div className="font-display font-extrabold text-base truncate">
                        {activeConv.other_user_name}
                      </div>
                      <div className="text-xs font-semibold text-[#55524B] truncate">
                        {activeConv.other_user_branch}
                      </div>
                    </button>
                  </div>

                  {activeConv.listing_id && activeConv.listing_title && (
                    <button
                      type="button"
                      onClick={() =>
                        onNavigate({
                          screen: 'listing-details',
                          listingId: activeConv.listing_id!,
                        })
                      }
                      className="flex items-center gap-2 bg-white border-2 border-[#151515] rounded-xl p-1.5 pr-3 hover:bg-[#FFE500] transition-colors max-w-xs"
                    >
                      <div className="w-9 h-9 rounded-lg overflow-hidden border border-[#151515] shrink-0">
                        <SafeImage src={activeConv.listing_image} alt={activeConv.listing_title} />
                      </div>
                      <div className="min-w-0 text-left">
                        <div className="text-xs font-extrabold truncate">
                          {activeConv.listing_title}
                        </div>
                        {activeConv.listing_type && (
                          <ExchangeBadge type={activeConv.listing_type} compact />
                        )}
                      </div>
                    </button>
                  )}
                </div>

                {/* Messages Feed */}
                <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-[#FAF7EF]/60">
                  {loadingMsgs ? (
                    <div className="text-center text-sm font-bold py-6">Loading chat...</div>
                  ) : messages.length === 0 ? (
                    <div className="text-center text-xs font-bold text-[#55524B] py-10">
                      Say hello and agree on a safe campus handover spot!
                    </div>
                  ) : (
                    messages.map((msg) => {
                      const mine = msg.sender_id === user.id;
                      return (
                        <div
                          key={msg.id}
                          className={`flex ${mine ? 'justify-end' : 'justify-start'}`}
                        >
                          <div
                            className={`max-w-[82%] sm:max-w-[70%] rounded-2xl border-2 border-[#151515] px-4 py-2.5 shadow-[2px_2px_0px_#151515] ${
                              mine ? 'bg-[#FFE500] text-[#151515]' : 'bg-white text-[#151515]'
                            }`}
                          >
                            <p className="text-sm font-medium whitespace-pre-wrap break-words">
                              {msg.content}
                            </p>
                            <div className="mt-1 flex items-center justify-end gap-1 text-[10px] font-mono text-[#151515]/70">
                              <span>{formatRelativeDate(msg.created_at)}</span>
                              {mine &&
                                (msg.is_read ? (
                                  <CheckCheck className="w-3.5 h-3.5 text-[#8954F6]" />
                                ) : (
                                  <Check className="w-3.5 h-3.5" />
                                ))}
                            </div>
                          </div>
                        </div>
                      );
                    })
                  )}
                  <div ref={bottomRef} />
                </div>

                {/* Message Composer */}
                <form
                  onSubmit={handleSend}
                  className="p-3 border-t-[2.5px] border-[#151515] bg-white flex items-center gap-2"
                >
                  <input
                    type="text"
                    value={input}
                    onChange={(e) => setInput(e.target.value)}
                    placeholder="Type a message..."
                    className="nb-input flex-1 px-4 py-2.5 text-sm font-medium min-h-[44px]"
                  />
                  <button
                    type="submit"
                    disabled={sending || !input.trim()}
                    aria-label="Send message"
                    className="nb-btn bg-[#36DDA5] text-[#151515] px-4 py-2.5 min-h-[44px] inline-flex items-center gap-1.5 text-sm"
                  >
                    <Send className="w-4 h-4" />
                    <span className="hidden sm:inline">Send</span>
                  </button>
                </form>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
