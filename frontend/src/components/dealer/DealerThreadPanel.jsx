import { useCallback, useEffect, useState } from 'react';
import {
  MessageSquare,
  Send,
  ShoppingCart,
  Clock,
  CheckCircle2,
  AlertTriangle,
  Plus,
  Trash2,
  X,
  Loader2,
  Package,
} from 'lucide-react';
import toast from 'react-hot-toast';
import dealerAPI from '@/services/api/dealerAPI';
import { productAPI } from '@/services/api/productAPI';
import { orderAPI } from '@/services/api/orderAPI';
import { useDealerRealtimeRoom, useRealtimeEvent } from '@/services/realtimeClient';
import { formatINR } from '@/utils/storeTransactionHelper';
import { useAuth } from '@/context/MongoAuthContext';

export const DealerThreadPanel = ({ dealerId, dealerName = 'Dealer', visitId = '' }) => {
  const { isCustomer } = useAuth();
  const [messages, setMessages] = useState([]);
  const [loading, setLoading] = useState(false);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);

  // Create order from message modal
  const [orderModalMsg, setOrderModalMsg] = useState(null);
  const [products, setProducts] = useState([]);
  const [orderItems, setOrderItems] = useState([{ productId: '', quantity: 1 }]);
  const [availability, setAvailability] = useState(null);
  const [checkingAvail, setCheckingAvail] = useState(false);
  const [bookingOrder, setBookingOrder] = useState(false);

  useDealerRealtimeRoom(dealerId);

  const loadMessages = useCallback(async () => {
    if (!dealerId) {
      setMessages([]);
      return;
    }
    setLoading(true);
    try {
      const res = await dealerAPI.getMessages(dealerId);
      setMessages(res.data?.data?.messages || []);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to load dealer history');
    } finally {
      setLoading(false);
    }
  }, [dealerId]);

  useEffect(() => {
    loadMessages();
  }, [loadMessages]);

  useRealtimeEvent(
    'conversation:message',
    useCallback(
      (evt) => {
        if (!dealerId || String(evt?.dealerId) !== String(dealerId)) return;
        const incoming = evt?.message;
        if (!incoming?._id) return;
        setMessages((prev) => {
          if (prev.some((m) => String(m._id) === String(incoming._id))) return prev;
          return [...prev, incoming];
        });
      },
      [dealerId]
    )
  );

  const handleSend = async (e) => {
    e.preventDefault();
    if (!draft.trim() || !dealerId) return;
    setSending(true);
    try {
      const res = await dealerAPI.postMessage(dealerId, {
        body: draft.trim(),
        messageType: visitId ? 'VISIT_NOTE' : 'CHAT',
        visitId,
      });
      const created = res.data?.data?.message;
      if (created) {
        setMessages((prev) =>
          prev.some((m) => String(m._id) === String(created._id)) ? prev : [...prev, created]
        );
      }
      setDraft('');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to send message');
    } finally {
      setSending(false);
    }
  };

  const openOrderModal = async (msg) => {
    setOrderModalMsg(msg);
    setAvailability(null);
    setOrderItems([{ productId: '', quantity: 1 }]);
    if (products.length === 0) {
      try {
        const res = await productAPI.getProducts({ limit: 200 });
        setProducts(res.data?.data?.products || []);
      } catch {
        // ignore
      }
    }
  };

  const handleCheckAvailability = async () => {
    const valid = orderItems.filter((i) => i.productId && Number(i.quantity) >= 1);
    if (valid.length === 0) {
      toast.error('Select at least one product first');
      return;
    }
    setCheckingAvail(true);
    try {
      const res = await orderAPI.checkAvailability(valid);
      setAvailability(res.data?.data || null);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Availability check failed');
    } finally {
      setCheckingAvail(false);
    }
  };

  const handleCreateOrderFromMsg = async () => {
    const valid = orderItems.filter((i) => i.productId && Number(i.quantity) >= 1);
    if (valid.length === 0 || !orderModalMsg) {
      toast.error('Select at least one product');
      return;
    }
    setBookingOrder(true);
    try {
      const res = await dealerAPI.createOrderFromMessage(dealerId, orderModalMsg._id, {
        items: valid,
      });
      toast.success(res.data?.message || 'Order booked from conversation');
      setOrderModalMsg(null);
      loadMessages();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to create order');
    } finally {
      setBookingOrder(false);
    }
  };

  if (!dealerId) {
    return (
      <div className="p-4 rounded-xl border border-dashed border-border text-center text-xs text-muted-foreground">
        Link this shop to a unified Dealer profile to unlock cross-salesman conversation continuity.
      </div>
    );
  }

  return (
    <div className="flex flex-col border border-border rounded-2xl bg-card overflow-hidden">
      <div className="px-4 py-3 border-b border-border/80 flex items-center justify-between gap-2 bg-muted/20">
        <div className="flex items-center gap-2 min-w-0">
          <MessageSquare className="w-4 h-4 text-blue-500 shrink-0" />
          <div className="min-w-0">
            <h4 className="text-sm font-semibold truncate">{dealerName} — Continuous Thread</h4>
            <p className="text-[11px] text-muted-foreground truncate">
              {isCustomer
                ? 'Real-time conversation with your assigned Salesman & Support Team'
                : 'Shared history across all salesmen & visits (real-time)'}
            </p>
          </div>
        </div>
        <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-500 border border-emerald-500/30">
          Live
        </span>
      </div>

      <div className="p-3 sm:p-4 space-y-2.5 max-h-80 overflow-y-auto bg-background/40">
        {loading ? (
          <div className="flex items-center justify-center py-8 text-xs text-muted-foreground gap-2">
            <Loader2 className="w-4 h-4 animate-spin" /> Loading conversation history...
          </div>
        ) : messages.length === 0 ? (
          <p className="text-xs text-muted-foreground text-center py-8">
            No discussions recorded yet for {dealerName}. Start the thread below.
          </p>
        ) : (
          messages.map((m) => (
            <div
              key={m._id}
              className={`p-3 rounded-xl border text-xs space-y-1.5 ${
                m.messageType === 'ORDER_CREATED'
                  ? 'bg-emerald-500/10 border-emerald-500/30'
                  : 'bg-card border-border/80'
              }`}
            >
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="flex items-center gap-1.5">
                  <span className="font-semibold text-foreground">{m.senderName}</span>
                  <span className="px-1.5 py-0.5 rounded bg-muted text-[10px] uppercase tracking-wide text-muted-foreground">
                    {m.senderRole}
                  </span>
                  {m.visitId && (
                    <span className="px-1.5 py-0.5 rounded bg-blue-500/10 text-blue-500 text-[10px]">
                      Visit {m.visitId}
                    </span>
                  )}
                </div>
                <span className="text-[10px] text-muted-foreground flex items-center gap-1">
                  <Clock className="w-3 h-3" />
                  {new Date(m.createdAt).toLocaleString()}
                </span>
              </div>

              <p className="text-foreground whitespace-pre-wrap leading-relaxed">{m.body}</p>

              <div className="flex items-center justify-between gap-2 pt-1">
                {m.linkedOrderId ? (
                  <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-500">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Linked Order: {m.linkedOrderNumber || m.linkedOrderId?.orderNumber}
                    {m.linkedOrderId?.status ? ` (${m.linkedOrderId.status})` : ''}
                  </span>
                ) : (
                  <span />
                )}

                {!isCustomer && m.messageType !== 'ORDER_CREATED' && !m.linkedOrderId && (
                  <button
                    type="button"
                    onClick={() => openOrderModal(m)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-blue-600/15 hover:bg-blue-600/25 text-blue-500 font-semibold text-[11px] transition"
                  >
                    <ShoppingCart className="w-3 h-3" />
                    Create Order
                  </button>
                )}
              </div>
            </div>
          ))
        )}
      </div>

      <form onSubmit={handleSend} className="p-3 border-t border-border/80 flex items-center gap-2 bg-card">
        <input
          type="text"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder={
            isCustomer
              ? 'Message your salesman or share order requirements...'
              : 'Log discussion, commitment, or follow-up note...'
          }
          className="flex-1 h-9 px-3 text-xs rounded-xl border border-input bg-background focus:outline-none focus:ring-2 focus:ring-ring"
        />
        <button
          type="submit"
          disabled={sending || !draft.trim()}
          className="h-9 px-3.5 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition"
        >
          {sending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
          Send
        </button>
      </form>

      {orderModalMsg && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-card border border-border rounded-2xl max-w-xl w-full p-5 space-y-4 shadow-xl">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="text-base font-bold font-heading flex items-center gap-2">
                  <Package className="w-4 h-4 text-blue-500" />
                  Book Inventory-Aware Order
                </h3>
                <p className="text-xs text-muted-foreground">
                  From discussion: &ldquo;{orderModalMsg.body.slice(0, 80)}&rdquo;
                </p>
              </div>
              <button
                type="button"
                onClick={() => setOrderModalMsg(null)}
                className="p-1.5 rounded-lg hover:bg-muted"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-2 max-h-60 overflow-y-auto">
              {orderItems.map((row, idx) => (
                <div key={idx} className="flex items-center gap-2">
                  <select
                    value={row.productId}
                    onChange={(e) => {
                      const next = [...orderItems];
                      next[idx].productId = e.target.value;
                      setOrderItems(next);
                      setAvailability(null);
                    }}
                    className="flex-1 h-9 px-2.5 text-xs rounded-xl border border-input bg-background"
                  >
                    <option value="">Select product...</option>
                    {products.map((p) => {
                      const avail = Math.max(0, Number(p.stockQuantity || 0) - Number(p.reservedQuantity || 0));
                      return (
                        <option key={p._id} value={p._id}>
                          {p.name} ({p.sku}) — Avail: {avail} • {formatINR(p.sellingPrice)}
                        </option>
                      );
                    })}
                  </select>
                  <input
                    type="number"
                    min={1}
                    value={row.quantity}
                    onChange={(e) => {
                      const next = [...orderItems];
                      next[idx].quantity = Math.max(1, Number(e.target.value || 1));
                      setOrderItems(next);
                      setAvailability(null);
                    }}
                    className="w-20 h-9 px-2.5 text-xs rounded-xl border border-input bg-background"
                  />
                  {orderItems.length > 1 && (
                    <button
                      type="button"
                      onClick={() => setOrderItems(orderItems.filter((_, i) => i !== idx))}
                      className="p-2 rounded-lg text-rose-500 hover:bg-rose-500/10"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              ))}
              <button
                type="button"
                onClick={() => setOrderItems([...orderItems, { productId: '', quantity: 1 }])}
                className="text-xs font-semibold text-blue-500 hover:underline inline-flex items-center gap-1"
              >
                <Plus className="w-3.5 h-3.5" /> Add item
              </button>
            </div>

            {availability && (
              <div
                className={`p-3 rounded-xl border text-xs space-y-1.5 ${
                  availability.overallStatus === 'FULL'
                    ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-600 dark:text-emerald-400'
                    : availability.overallStatus === 'PARTIAL'
                      ? 'bg-amber-500/10 border-amber-500/30 text-amber-600 dark:text-amber-400'
                      : 'bg-rose-500/10 border-rose-500/30 text-rose-600 dark:text-rose-400'
                }`}
              >
                <div className="font-semibold flex items-center gap-1.5">
                  <AlertTriangle className="w-3.5 h-3.5" />
                  Fulfillment: {availability.overallStatus} • Recommendation: {availability.recommendation}
                </div>
                {availability.lines.map((l) => (
                  <div key={l.productId} className="text-[11px] flex justify-between">
                    <span>{l.productName}</span>
                    <span>
                      Avail {l.available} (OnHand {l.onHand} - Resv {l.reserved}) / Req {l.requestedQuantity}
                    </span>
                  </div>
                ))}
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={handleCheckAvailability}
                disabled={checkingAvail}
                className="h-9 px-3.5 rounded-xl border border-border hover:bg-muted text-xs font-semibold"
              >
                {checkingAvail ? 'Checking...' : 'Check Live Stock'}
              </button>
              <button
                type="button"
                onClick={handleCreateOrderFromMsg}
                disabled={bookingOrder}
                className="h-9 px-4 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold inline-flex items-center gap-1.5"
              >
                {bookingOrder && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                Book Order
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default DealerThreadPanel;
