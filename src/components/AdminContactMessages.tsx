import React, { useState, useEffect } from 'react';
import { Mail, Phone, MessageSquare, Check, CheckCheck, Clock, Trash2, ExternalLink, RefreshCw, Search, Filter, AlertCircle, Eye, CornerUpLeft } from 'lucide-react';

interface ContactMessage {
  id: string;
  name: string;
  email: string;
  phone?: string;
  subject: string;
  message: string;
  status: 'unread' | 'read' | 'replied';
  createdAt: string;
  ip?: string;
}

interface AdminContactMessagesProps {
  onUnreadCountChange?: (count: number) => void;
}

export function AdminContactMessages({ onUnreadCountChange }: AdminContactMessagesProps) {
  const [messages, setMessages] = useState<ContactMessage[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [selectedMessage, setSelectedMessage] = useState<ContactMessage | null>(null);
  const [filter, setFilter] = useState<'all' | 'unread' | 'replied'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [actionLoading, setActionLoading] = useState<string | null>(null);

  const fetchMessages = async () => {
    setLoading(true);
    setError('');
    try {
      const token = sessionStorage.getItem('tizzitech_admin_token') || '';
      const res = await fetch('/api/admin/contact-messages', {
        headers: {
          'Authorization': `Bearer ${token}`
        }
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setMessages(data.messages || []);
        if (onUnreadCountChange) {
          onUnreadCountChange(data.unreadCount || 0);
        }
      } else {
        setError(data.message || 'Failed to fetch contact inquiries');
      }
    } catch (err: any) {
      setError('Network error while fetching messages');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchMessages();
  }, []);

  const handleUpdateStatus = async (id: string, newStatus: 'read' | 'replied' | 'unread') => {
    setActionLoading(id);
    try {
      const token = sessionStorage.getItem('tizzitech_admin_token') || '';
      const res = await fetch(`/api/admin/contact-messages/${id}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({ status: newStatus })
      });
      if (res.ok) {
        setMessages(prev => prev.map(m => m.id === id ? { ...m, status: newStatus } : m));
        if (selectedMessage && selectedMessage.id === id) {
          setSelectedMessage({ ...selectedMessage, status: newStatus });
        }
        const updated = messages.map(m => m.id === id ? { ...m, status: newStatus } : m);
        const unread = updated.filter(m => m.status === 'unread').length;
        if (onUnreadCountChange) onUnreadCountChange(unread);
      }
    } catch (err) {
      console.error(err);
    } finally {
      setActionLoading(null);
    }
  };

  const handleDelete = async (id: string) => {
    if (!window.confirm('Are you sure you want to delete this message?')) return;
    setActionLoading(id);
    try {
      const token = sessionStorage.getItem('tizzitech_admin_token') || '';
      const res = await fetch(`/api/admin/contact-messages/${id}`, {
        method: 'DELETE',
        headers: {
          'Authorization': `Bearer ${token}`
        }
      });
      if (res.ok) {
        setMessages(prev => prev.filter(m => m.id !== id));
        if (selectedMessage && selectedMessage.id === id) {
          setSelectedMessage(null);
        }
      }
    } catch (err) {
      console.error(err);
    } finally {
      setActionLoading(null);
    }
  };

  const filteredMessages = messages.filter(m => {
    if (filter === 'unread' && m.status !== 'unread') return false;
    if (filter === 'replied' && m.status !== 'replied') return false;
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      const matchName = m.name?.toLowerCase().includes(q);
      const matchEmail = m.email?.toLowerCase().includes(q);
      const matchSubject = m.subject?.toLowerCase().includes(q);
      const matchMsg = m.message?.toLowerCase().includes(q);
      const matchPhone = m.phone?.toLowerCase().includes(q);
      return matchName || matchEmail || matchSubject || matchMsg || matchPhone;
    }
    return true;
  });

  const unreadCount = messages.filter(m => m.status === 'unread').length;

  return (
    <div className="space-y-6 animate-in fade-in duration-300">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-neutral-900 pb-6">
        <div>
          <div className="flex items-center gap-3">
            <h1 className="text-2xl font-serif font-black uppercase text-white tracking-wider">
              Customer Inquiries & Inbox
            </h1>
            {unreadCount > 0 && (
              <span className="bg-blue-600 text-white text-xs font-bold px-2.5 py-0.5 rounded-full">
                {unreadCount} New
              </span>
            )}
          </div>
          <p className="text-neutral-400 text-sm mt-1">
            Read, manage, and instantly reply to customer inquiries submitted via the Contact Us page.
          </p>
        </div>
        <div className="flex items-center gap-3">
          <button
            onClick={fetchMessages}
            disabled={loading}
            className="flex items-center gap-2 bg-neutral-900 hover:bg-neutral-800 text-neutral-300 hover:text-white px-3 py-2 rounded-lg text-xs font-bold uppercase tracking-wider transition-colors border border-neutral-800"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>
      </div>

      {/* Info notice explaining how messages work */}
      <div className="p-4 bg-blue-950/20 border border-blue-900/50 rounded-lg flex items-start gap-3 text-sm text-neutral-300">
        <Mail className="w-5 h-5 text-blue-400 shrink-0 mt-0.5" />
        <div className="space-y-1">
          <p className="font-semibold text-white">How You Receive Customer Messages:</p>
          <p className="text-xs text-neutral-400 leading-relaxed">
            1. <strong>Directly Here in this Inbox:</strong> Every submission through the Contact Us form appears here instantly.<br />
            2. <strong>Admin Email Notification:</strong> A copy is sent to your registered admin email automatically.<br />
            3. <strong>Instant Reply:</strong> Click "Reply via Email" to compose a message or "Chat on WhatsApp" if the customer left their phone number!
          </p>
        </div>
      </div>

      {/* Controls: Search & Tabs */}
      <div className="flex flex-col sm:flex-row gap-4 items-stretch sm:items-center justify-between">
        <div className="flex items-center gap-2 bg-neutral-950 p-1 rounded-lg border border-neutral-900">
          <button
            onClick={() => setFilter('all')}
            className={`px-3 py-1.5 rounded-md text-xs font-bold uppercase tracking-wider transition-colors ${filter === 'all' ? 'bg-blue-600 text-white' : 'text-neutral-400 hover:text-white'}`}
          >
            All ({messages.length})
          </button>
          <button
            onClick={() => setFilter('unread')}
            className={`px-3 py-1.5 rounded-md text-xs font-bold uppercase tracking-wider transition-colors ${filter === 'unread' ? 'bg-blue-600 text-white' : 'text-neutral-400 hover:text-white'}`}
          >
            Unread ({unreadCount})
          </button>
          <button
            onClick={() => setFilter('replied')}
            className={`px-3 py-1.5 rounded-md text-xs font-bold uppercase tracking-wider transition-colors ${filter === 'replied' ? 'bg-blue-600 text-white' : 'text-neutral-400 hover:text-white'}`}
          >
            Replied ({messages.filter(m => m.status === 'replied').length})
          </button>
        </div>

        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-neutral-500 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            placeholder="Search inquiries by name, email, keyword..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full bg-neutral-950 border border-neutral-800 rounded-lg pl-9 pr-4 py-2 text-sm text-white placeholder-neutral-500 focus:outline-none focus:border-blue-500"
          />
        </div>
      </div>

      {/* Messages List / Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Inquiries List */}
        <div className={`${selectedMessage ? 'lg:col-span-5' : 'lg:col-span-12'} space-y-3`}>
          {loading ? (
            <div className="p-12 text-center text-neutral-500 bg-neutral-950 rounded-lg border border-neutral-900">
              <RefreshCw className="w-6 h-6 animate-spin mx-auto mb-2 text-blue-500" />
              Loading customer inquiries...
            </div>
          ) : filteredMessages.length === 0 ? (
            <div className="p-12 text-center text-neutral-500 bg-neutral-950 rounded-lg border border-neutral-900">
              <Mail className="w-8 h-8 mx-auto mb-2 opacity-50" />
              <p className="text-base font-semibold text-neutral-400">No customer inquiries found</p>
              <p className="text-xs text-neutral-600 mt-1">
                {searchQuery ? 'Try matching another keyword or filter.' : 'When customers send messages through Contact Us, they will appear right here.'}
              </p>
            </div>
          ) : (
            filteredMessages.map(msg => {
              const isSelected = selectedMessage?.id === msg.id;
              const dateStr = new Date(msg.createdAt).toLocaleDateString('en-NG', {
                month: 'short',
                day: 'numeric',
                year: 'numeric',
                hour: '2-digit',
                minute: '2-digit'
              });

              return (
                <div
                  key={msg.id}
                  onClick={() => {
                    setSelectedMessage(msg);
                    if (msg.status === 'unread') {
                      handleUpdateStatus(msg.id, 'read');
                    }
                  }}
                  className={`p-4 rounded-lg border cursor-pointer transition-all ${
                    isSelected
                      ? 'bg-neutral-900 border-blue-500 shadow-md'
                      : msg.status === 'unread'
                      ? 'bg-neutral-950 border-blue-900/60 hover:border-neutral-700'
                      : 'bg-neutral-950/70 border-neutral-900 hover:border-neutral-800'
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        {msg.status === 'unread' && (
                          <span className="w-2 h-2 rounded-full bg-blue-500 shrink-0" />
                        )}
                        <h3 className="font-bold text-white text-sm truncate">{msg.name}</h3>
                        <span className="text-xs text-neutral-500 truncate">({msg.email})</span>
                      </div>
                      <p className="text-xs font-semibold text-neutral-300 mt-1 truncate">
                        {msg.subject || 'Customer Inquiry'}
                      </p>
                    </div>

                    <div className="flex flex-col items-end shrink-0 gap-1">
                      <span className="text-[10px] text-neutral-500">{dateStr}</span>
                      <span className={`text-[10px] px-2 py-0.5 rounded font-bold uppercase ${
                        msg.status === 'unread'
                          ? 'bg-blue-950 text-blue-400 border border-blue-800'
                          : msg.status === 'replied'
                          ? 'bg-emerald-950 text-emerald-400 border border-emerald-800'
                          : 'bg-neutral-900 text-neutral-400'
                      }`}>
                        {msg.status}
                      </span>
                    </div>
                  </div>

                  <p className="text-xs text-neutral-400 mt-2 line-clamp-2 leading-relaxed">
                    {msg.message}
                  </p>

                  {msg.phone && (
                    <div className="mt-2 flex items-center gap-1.5 text-[11px] text-emerald-400">
                      <Phone className="w-3 h-3" />
                      <span>{msg.phone}</span>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>

        {/* Message Details Pane */}
        {selectedMessage && (
          <div className="lg:col-span-7 bg-neutral-950 border border-neutral-800 rounded-lg p-6 space-y-6">
            <div className="flex items-start justify-between gap-4 border-b border-neutral-900 pb-4">
              <div>
                <span className={`text-[10px] px-2 py-0.5 rounded font-bold uppercase inline-block mb-2 ${
                  selectedMessage.status === 'unread'
                    ? 'bg-blue-950 text-blue-400 border border-blue-800'
                    : selectedMessage.status === 'replied'
                    ? 'bg-emerald-950 text-emerald-400 border border-emerald-800'
                    : 'bg-neutral-900 text-neutral-400'
                }`}>
                  Status: {selectedMessage.status}
                </span>
                <h2 className="text-xl font-bold text-white leading-tight">
                  {selectedMessage.subject || 'Customer Inquiry'}
                </h2>
                <div className="flex flex-wrap items-center gap-3 text-xs text-neutral-400 mt-2">
                  <span>From: <strong className="text-white">{selectedMessage.name}</strong></span>
                  <span>&bull;</span>
                  <a href={`mailto:${selectedMessage.email}`} className="text-blue-400 hover:underline">
                    {selectedMessage.email}
                  </a>
                  {selectedMessage.phone && (
                    <>
                      <span>&bull;</span>
                      <span className="text-emerald-400 flex items-center gap-1">
                        <Phone className="w-3 h-3" />
                        {selectedMessage.phone}
                      </span>
                    </>
                  )}
                </div>
                <div className="text-[11px] text-neutral-500 mt-1">
                  Received on {new Date(selectedMessage.createdAt).toLocaleString('en-NG')}
                </div>
              </div>

              <button
                onClick={() => setSelectedMessage(null)}
                className="text-neutral-500 hover:text-white text-xs font-bold uppercase tracking-wider p-1"
              >
                Close
              </button>
            </div>

            {/* Message Body */}
            <div className="bg-black border border-neutral-900 rounded-lg p-5">
              <p className="text-xs font-bold text-neutral-500 uppercase tracking-widest mb-3">Message Content:</p>
              <div className="text-sm text-neutral-200 whitespace-pre-wrap leading-relaxed">
                {selectedMessage.message}
              </div>
            </div>

            {/* Quick Actions */}
            <div className="space-y-3 pt-2">
              <p className="text-xs font-bold text-neutral-500 uppercase tracking-widest">Quick Reply & Actions:</p>
              <div className="flex flex-wrap items-center gap-3">
                {/* Reply by Email */}
                <a
                  href={`mailto:${selectedMessage.email}?subject=${encodeURIComponent(`Re: ${selectedMessage.subject || 'Your Inquiry with Tizzi Tech'}`)}`}
                  onClick={() => handleUpdateStatus(selectedMessage.id, 'replied')}
                  className="flex items-center gap-2 bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold px-4 py-2.5 rounded-lg transition-colors uppercase tracking-wider"
                >
                  <Mail className="w-4 h-4" />
                  Reply via Email
                </a>

                {/* Reply on WhatsApp */}
                {selectedMessage.phone ? (
                  <a
                    href={`https://wa.me/${selectedMessage.phone.replace(/[^0-9]/g, '')}?text=${encodeURIComponent(`Hello ${selectedMessage.name}, thank you for reaching out to Tizzi Tech regarding "${selectedMessage.subject || 'your inquiry'}". How can we assist you today?`)}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => handleUpdateStatus(selectedMessage.id, 'replied')}
                    className="flex items-center gap-2 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold px-4 py-2.5 rounded-lg transition-colors uppercase tracking-wider"
                  >
                    <MessageSquare className="w-4 h-4" />
                    Chat on WhatsApp
                  </a>
                ) : null}

                {/* Mark status toggle */}
                {selectedMessage.status !== 'replied' ? (
                  <button
                    onClick={() => handleUpdateStatus(selectedMessage.id, 'replied')}
                    disabled={actionLoading === selectedMessage.id}
                    className="flex items-center gap-1.5 bg-neutral-900 hover:bg-neutral-800 text-neutral-300 text-xs font-bold px-3 py-2.5 rounded-lg border border-neutral-800"
                  >
                    <CheckCheck className="w-3.5 h-3.5 text-emerald-400" />
                    Mark as Replied
                  </button>
                ) : (
                  <button
                    onClick={() => handleUpdateStatus(selectedMessage.id, 'unread')}
                    disabled={actionLoading === selectedMessage.id}
                    className="flex items-center gap-1.5 bg-neutral-900 hover:bg-neutral-800 text-neutral-300 text-xs font-bold px-3 py-2.5 rounded-lg border border-neutral-800"
                  >
                    <CornerUpLeft className="w-3.5 h-3.5 text-blue-400" />
                    Mark as Unread
                  </button>
                )}

                {/* Delete button */}
                <button
                  onClick={() => handleDelete(selectedMessage.id)}
                  disabled={actionLoading === selectedMessage.id}
                  className="flex items-center gap-1.5 border border-rose-950/50 hover:bg-rose-950/30 text-rose-400 text-xs font-bold px-3 py-2.5 rounded-lg transition-colors ml-auto"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Delete
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
