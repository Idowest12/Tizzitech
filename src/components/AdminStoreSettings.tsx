import React, { useState, useEffect } from 'react';
import { Phone, Mail, MapPin, MessageSquare, Save, ExternalLink, CheckCircle2, AlertCircle, Loader2, Sparkles, ShieldCheck } from 'lucide-react';

interface StoreContactSettings {
  whatsappNumber: string;
  phone: string;
  email: string;
  address: string;
  whatsappWelcomeMessage: string;
}

export function AdminStoreSettings() {
  const [settings, setSettings] = useState<StoreContactSettings>({
    whatsappNumber: '',
    phone: '',
    email: 'hello@tizzitech.com.ng',
    address: 'Computer Village, Ikeja, Lagos, Nigeria',
    whatsappWelcomeMessage: 'Hello Tizzi Tech, I would like to make an inquiry about your gadgets.'
  });

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [successMsg, setSuccessMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  // Load existing settings
  useEffect(() => {
    const fetchSettings = async () => {
      setLoading(true);
      try {
        const res = await fetch('/api/settings');
        if (res.ok) {
          const data = await res.json();
          if (data.storeContact) {
            setSettings({
              whatsappNumber: data.storeContact.whatsappNumber || '',
              phone: data.storeContact.phone || '',
              email: data.storeContact.email || 'hello@tizzitech.com.ng',
              address: data.storeContact.address || 'Computer Village, Ikeja, Lagos, Nigeria',
              whatsappWelcomeMessage: data.storeContact.whatsappWelcomeMessage || 'Hello Tizzi Tech, I would like to make an inquiry about your gadgets.'
            });
          }
        }
      } catch (err) {
        console.warn('Failed to load store settings:', err);
      } finally {
        setLoading(false);
      }
    };
    fetchSettings();
  }, []);

  // Format clean digits for WhatsApp URL
  const cleanWhatsAppDigits = (raw: string) => {
    let digits = raw.replace(/[^0-9]/g, '');
    if (digits.startsWith('0') && digits.length === 11) {
      // Nigerian local format e.g. 08012345678 -> 2348012345678
      digits = '234' + digits.substring(1);
    }
    return digits;
  };

  const previewWhatsAppLink = () => {
    const digits = cleanWhatsAppDigits(settings.whatsappNumber);
    if (!digits) return '';
    return `https://wa.me/${digits}?text=${encodeURIComponent(settings.whatsappWelcomeMessage)}`;
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSuccessMsg('');
    setErrorMsg('');

    try {
      const token = sessionStorage.getItem('tizzitech_admin_token') || '';
      const res = await fetch('/api/admin/store-settings', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({ storeContact: settings })
      });

      const data = await res.json();
      if (res.ok && data.success) {
        setSuccessMsg('Store & WhatsApp contact information saved successfully! Your storefront has been updated.');
        setTimeout(() => setSuccessMsg(''), 5000);
      } else {
        setErrorMsg(data.error || 'Failed to save store settings.');
      }
    } catch (err: any) {
      setErrorMsg('Network error while saving settings.');
    } finally {
      setSaving(false);
    }
  };

  const whatsAppLink = previewWhatsAppLink();

  return (
    <div className="space-y-6 animate-in fade-in duration-300 max-w-4xl">
      {/* Header */}
      <div className="border-b border-neutral-900 pb-6">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-lg bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center text-emerald-400">
            <MessageSquare className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-2xl font-serif font-black uppercase text-white tracking-wider">
              Store Contact & WhatsApp Settings
            </h1>
            <p className="text-neutral-400 text-sm mt-1">
              Add and configure your official WhatsApp phone number, phone, email, and storefront contact info.
            </p>
          </div>
        </div>
      </div>

      {successMsg && (
        <div className="p-4 bg-emerald-950/60 border border-emerald-500/50 rounded-lg flex items-center gap-3 text-emerald-400 text-sm animate-in fade-in">
          <CheckCircle2 className="w-5 h-5 shrink-0" />
          <span>{successMsg}</span>
        </div>
      )}

      {errorMsg && (
        <div className="p-4 bg-rose-950/60 border border-rose-500/50 rounded-lg flex items-center gap-3 text-rose-400 text-sm animate-in fade-in">
          <AlertCircle className="w-5 h-5 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {loading ? (
        <div className="p-12 text-center text-neutral-500 bg-neutral-950 rounded-lg border border-neutral-900">
          <Loader2 className="w-6 h-6 animate-spin mx-auto mb-2 text-emerald-500" />
          Loading store settings...
        </div>
      ) : (
        <form onSubmit={handleSave} className="space-y-8">
          {/* WhatsApp Card */}
          <div className="bg-neutral-950 border border-neutral-900 rounded-xl p-6 space-y-6">
            <div className="flex items-center justify-between border-b border-neutral-900 pb-4">
              <div className="flex items-center gap-2">
                <MessageSquare className="w-5 h-5 text-emerald-400" />
                <h2 className="text-base font-bold text-white uppercase tracking-wider">
                  WhatsApp Direct Integration
                </h2>
              </div>
              <span className="text-[10px] bg-emerald-500/10 text-emerald-400 font-bold px-2 py-0.5 rounded border border-emerald-500/20 uppercase tracking-widest">
                High Conversion Channel
              </span>
            </div>

            <p className="text-xs text-neutral-400 leading-relaxed">
              When you add your WhatsApp phone number here, it powers:
              <br />&bull; <strong>The Floating WhatsApp Chat button</strong> on all store pages so customers can reach you immediately.
              <br />&bull; <strong>The Contact Us page</strong> WhatsApp button and phone details.
              <br />&bull; <strong>The website Footer</strong> "WhatsApp Us" quick link.
            </p>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div>
                <label className="block text-xs font-bold text-neutral-400 uppercase tracking-wider mb-2">
                  WhatsApp Phone Number <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  value={settings.whatsappNumber}
                  onChange={(e) => setSettings({ ...settings, whatsappNumber: e.target.value })}
                  placeholder="e.g. +2348012345678 or 08012345678"
                  className="w-full bg-black border border-neutral-800 rounded-lg px-4 py-3 text-white text-sm focus:outline-none focus:border-emerald-500 font-mono"
                  required
                />
                <p className="text-[11px] text-neutral-500 mt-1.5">
                  Tip: Supports Nigerian local format (e.g. <code className="text-neutral-300">0803...</code>) or international (<code className="text-neutral-300">+234803...</code>).
                </p>
              </div>

              <div>
                <label className="block text-xs font-bold text-neutral-400 uppercase tracking-wider mb-2">
                  Default Customer Greeting Message
                </label>
                <input
                  type="text"
                  value={settings.whatsappWelcomeMessage}
                  onChange={(e) => setSettings({ ...settings, whatsappWelcomeMessage: e.target.value })}
                  placeholder="e.g. Hello Tizzi Tech, I would like to make an inquiry..."
                  className="w-full bg-black border border-neutral-800 rounded-lg px-4 py-3 text-white text-sm focus:outline-none focus:border-emerald-500"
                />
                <p className="text-[11px] text-neutral-500 mt-1.5">
                  Pre-fills this message in WhatsApp when a customer clicks your WhatsApp button.
                </p>
              </div>
            </div>

            {/* Live WhatsApp Test Box */}
            <div className="bg-black/80 border border-neutral-800/80 rounded-lg p-4 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-neutral-400 uppercase tracking-wider">
                  Live WhatsApp Test & Link:
                </span>
                {whatsAppLink && (
                  <a
                    href={whatsAppLink}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center gap-1.5 text-xs text-emerald-400 hover:text-emerald-300 font-bold uppercase tracking-wider bg-emerald-950/40 border border-emerald-900/60 px-3 py-1.5 rounded-lg transition-colors"
                  >
                    <span>Test WhatsApp Link</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                )}
              </div>
              <div className="text-xs font-mono text-neutral-400 bg-neutral-950 p-2.5 rounded border border-neutral-900 truncate">
                {whatsAppLink || 'Please enter a valid WhatsApp phone number above to generate your link.'}
              </div>
            </div>
          </div>

          {/* General Contact Info Card */}
          <div className="bg-neutral-950 border border-neutral-900 rounded-xl p-6 space-y-6">
            <div className="border-b border-neutral-900 pb-4">
              <h2 className="text-base font-bold text-white uppercase tracking-wider">
                Store Contact Information (Contact Us Page)
              </h2>
              <p className="text-xs text-neutral-500 mt-1">
                These details are displayed on the public Contact Us page and footer.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div>
                <label className="block text-xs font-bold text-neutral-400 uppercase tracking-wider mb-2">
                  Customer Support Call Phone
                </label>
                <div className="relative">
                  <Phone className="w-4 h-4 text-neutral-500 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={settings.phone}
                    onChange={(e) => setSettings({ ...settings, phone: e.target.value })}
                    placeholder="+234 (0) 800 000 0000"
                    className="w-full bg-black border border-neutral-800 rounded-lg pl-9 pr-4 py-3 text-white text-sm focus:outline-none focus:border-blue-500 font-mono"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-neutral-400 uppercase tracking-wider mb-2">
                  Customer Support Email
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-neutral-500 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="email"
                    value={settings.email}
                    onChange={(e) => setSettings({ ...settings, email: e.target.value })}
                    placeholder="hello@tizzitech.com.ng"
                    className="w-full bg-black border border-neutral-800 rounded-lg pl-9 pr-4 py-3 text-white text-sm focus:outline-none focus:border-blue-500 font-mono"
                  />
                </div>
              </div>

              <div className="md:col-span-2">
                <label className="block text-xs font-bold text-neutral-400 uppercase tracking-wider mb-2">
                  Physical Office / Store Location Address
                </label>
                <div className="relative">
                  <MapPin className="w-4 h-4 text-neutral-500 absolute left-3 top-3" />
                  <input
                    type="text"
                    value={settings.address}
                    onChange={(e) => setSettings({ ...settings, address: e.target.value })}
                    placeholder="Computer Village, Ikeja, Lagos, Nigeria"
                    className="w-full bg-black border border-neutral-800 rounded-lg pl-9 pr-4 py-3 text-white text-sm focus:outline-none focus:border-blue-500"
                  />
                </div>
              </div>
            </div>
          </div>

          {/* Submit Button */}
          <div className="flex items-center justify-end gap-4 pt-4 border-t border-neutral-900">
            <button
              type="submit"
              disabled={saving}
              className="flex items-center gap-2 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white font-bold uppercase tracking-wider text-xs px-6 py-3.5 rounded-lg shadow-lg shadow-emerald-950 transition-all cursor-pointer"
            >
              {saving ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Saving Settings...
                </>
              ) : (
                <>
                  <Save className="w-4 h-4" />
                  Save Contact Settings
                </>
              )}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
