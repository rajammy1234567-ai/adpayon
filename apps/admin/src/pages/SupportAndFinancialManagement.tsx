import React, { useCallback, useEffect, useState } from 'react';
import { LifeBuoy, Landmark, Plus, Loader2, ShieldAlert, Send } from 'lucide-react';
import { api } from '../services/api';

export const SupportAndFinancialManagement: React.FC = () => {
  const [tab, setTab] = useState<'SUPPORT' | 'FINANCIAL_PRODUCTS' | 'FINANCIAL_LEADS'>('SUPPORT');
  const [tickets, setTickets] = useState<any[]>([]);
  const [products, setProducts] = useState<any[]>([]);
  const [leads, setLeads] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [msg, setMsg] = useState('');

  // Financial Product Preview Form
  const [showProductForm, setShowProductForm] = useState(false);
  const [pTitle, setPTitle] = useState('');
  const [pPartner, setPPartner] = useState('');
  const [pCategory, setPCategory] = useState('BANK_ACCOUNT');
  const [pDesc, setPDesc] = useState('');
  const [pEligibility, setPEligibility] = useState('Age 18+, valid PAN & Aadhaar KYC');
  const [pBenefits, setPBenefits] = useState('Zero balance preview | Digital KYC workflow');
  const [pDocs, setPDocs] = useState('PAN Card | Aadhaar Card');
  const [pIndicative, setPIndicative] = useState('Subject to Partner Launch');
  const [saving, setSaving] = useState(false);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [tRes, pRes, lRes] = await Promise.all([
        api.listSupportTickets(),
        api.listFinancialProducts(),
        api.listFinancialLeads(),
      ]);
      setTickets(tRes.data?.tickets || []);
      setProducts(pRes.data?.products || []);
      setLeads(lRes.data?.leads || []);
    } catch (err: any) {
      setError(err?.message || 'Failed to load Support & Financial Catalogue data');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const handleReplyTicket = async (id: string, status: 'IN_PROGRESS' | 'RESOLVED' | 'CLOSED') => {
    const reply = window.prompt('Enter admin response for the customer:', 'Our support team has reviewed your request.');
    if (reply === null) return;
    try {
      await api.replySupportTicket(id, { status, adminReply: reply.trim() });
      setMsg('Support ticket updated.');
      await loadAll();
    } catch (err: any) {
      setError(err?.message || 'Failed to update ticket');
    }
  };

  const handleCreateProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      await api.createFinancialProduct({
        title: pTitle.trim(),
        partnerName: pPartner.trim(),
        category: pCategory,
        shortDescription: pDesc.trim(),
        eligibilitySummary: pEligibility.trim(),
        keyBenefits: pBenefits.split('|').map((s) => s.trim()).filter(Boolean),
        requiredDocuments: pDocs.split('|').map((s) => s.trim()).filter(Boolean),
        indicativeRewardLabel: pIndicative.trim(),
        status: 'PREVIEW_ONLY',
      });
      setMsg('Preview financial product added (live operations strictly disabled).');
      setShowProductForm(false);
      setPTitle('');
      setPPartner('');
      setPDesc('');
      await loadAll();
    } catch (err: any) {
      setError(err?.message || 'Failed to create financial preview product');
    } finally {
      setSaving(false);
    }
  };

  const handleUpdateLead = async (id: string, status: 'UNDER_REVIEW' | 'PARTNER_PENDING' | 'CLOSED') => {
    const adminNotes = window.prompt('Add review notes (preview mode only):', 'Verified preview inquiry details.') || '';
    try {
      await api.updateFinancialLeadStatus(id, { status, adminNotes });
      setMsg('Preview lead status updated.');
      await loadAll();
    } catch (err: any) {
      setError(err?.message || 'Failed to update lead');
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-white flex items-center gap-2">
          <LifeBuoy className="w-6 h-6 text-emerald-400" />
          Help &amp; Support + Financial Catalogue Preview
        </h1>
        <p className="text-sm text-slate-400 mt-1">
          Respond to customer support tickets and curate preview-only financial products &amp; lead inquiries.
        </p>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-sm text-rose-300">
          {error}
        </div>
      )}
      {msg && (
        <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-300">
          {msg}
        </div>
      )}

      <div className="flex flex-wrap gap-2 border-b border-slate-800 pb-3">
        <button
          onClick={() => setTab('SUPPORT')}
          className={`px-4 py-2 rounded-xl text-sm font-semibold ${
            tab === 'SUPPORT'
              ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
              : 'bg-slate-900 text-slate-400'
          }`}
        >
          Support Tickets ({tickets.length})
        </button>
        <button
          onClick={() => setTab('FINANCIAL_PRODUCTS')}
          className={`px-4 py-2 rounded-xl text-sm font-semibold ${
            tab === 'FINANCIAL_PRODUCTS'
              ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
              : 'bg-slate-900 text-slate-400'
          }`}
        >
          Financial Catalogue Preview ({products.length})
        </button>
        <button
          onClick={() => setTab('FINANCIAL_LEADS')}
          className={`px-4 py-2 rounded-xl text-sm font-semibold ${
            tab === 'FINANCIAL_LEADS'
              ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
              : 'bg-slate-900 text-slate-400'
          }`}
        >
          Lead Inquiries Preview ({leads.length})
        </button>
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-10 text-slate-400">
          <Loader2 className="w-5 h-5 animate-spin mr-2" /> Loading...
        </div>
      ) : tab === 'SUPPORT' ? (
        <div className="grid gap-3">
          {tickets.length === 0 ? (
            <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-8 text-center text-slate-400">
              No support tickets submitted yet.
            </div>
          ) : (
            tickets.map((t) => (
              <div
                key={t.id}
                className="rounded-2xl border border-slate-800 bg-slate-900/80 p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-mono text-emerald-400">{t.ticketNumber}</span>
                    <span className="font-semibold text-white">{t.subject}</span>
                    <span className="text-xs px-2 py-0.5 rounded bg-slate-800 text-slate-300">{t.status}</span>
                    <span className="text-xs px-2 py-0.5 rounded bg-indigo-500/15 text-indigo-300">{t.category}</span>
                  </div>
                  <p className="text-xs text-slate-300">{t.message}</p>
                  <p className="text-xs text-slate-400">
                    From: {t.user?.name || 'Customer'} ({t.user?.mobile})
                  </p>
                  {t.adminReply ? (
                    <p className="text-xs text-emerald-300">Admin Reply: {t.adminReply}</p>
                  ) : null}
                </div>
                <div className="flex gap-2">
                  <button
                    onClick={() => handleReplyTicket(t.id, 'IN_PROGRESS')}
                    className="px-3 py-1.5 rounded-lg bg-amber-500/20 text-amber-300 text-xs font-semibold"
                  >
                    In Progress
                  </button>
                  <button
                    onClick={() => handleReplyTicket(t.id, 'RESOLVED')}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-500 text-slate-950 text-xs font-semibold"
                  >
                    <Send className="w-3.5 h-3.5" /> Resolve &amp; Reply
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      ) : tab === 'FINANCIAL_PRODUCTS' ? (
        <div className="space-y-4">
          <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-xs text-amber-200 flex items-center gap-2">
            <ShieldAlert className="w-4 h-4 shrink-0" />
            Compliance Guard Active: Live financial onboarding, payouts, and partner commissions remain strictly disabled (`operationsEnabled: false`) pending signed partner agreements and compliance verification.
          </div>
          <div className="flex justify-end">
            <button
              onClick={() => setShowProductForm(!showProductForm)}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-emerald-500 text-slate-950 font-semibold text-sm"
            >
              <Plus className="w-4 h-4" /> Add Preview Product
            </button>
          </div>

          {showProductForm && (
            <form onSubmit={handleCreateProduct} className="rounded-2xl border border-slate-800 bg-slate-900 p-5 space-y-3">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <input
                  required
                  placeholder="Product Title (e.g. Zero-Fee Savings Preview)"
                  value={pTitle}
                  onChange={(e) => setPTitle(e.target.value)}
                  className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
                />
                <input
                  required
                  placeholder="Partner Name (e.g. Partner Bank TBC)"
                  value={pPartner}
                  onChange={(e) => setPPartner(e.target.value)}
                  className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
                />
                <select
                  value={pCategory}
                  onChange={(e) => setPCategory(e.target.value)}
                  className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
                >
                  {['BANK_ACCOUNT', 'DEMAT', 'CREDIT_CARD', 'INSURANCE', 'LOAN', 'MUTUAL_FUND', 'OTHER'].map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
                <input
                  required
                  placeholder="Short Description"
                  value={pDesc}
                  onChange={(e) => setPDesc(e.target.value)}
                  className="md:col-span-2 rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
                />
                <input
                  placeholder="Indicative Label (Preview only)"
                  value={pIndicative}
                  onChange={(e) => setPIndicative(e.target.value)}
                  className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
                />
              </div>
              <button
                type="submit"
                disabled={saving}
                className="px-4 py-2 rounded-xl bg-emerald-500 text-slate-950 font-semibold text-sm"
              >
                {saving ? 'Saving...' : 'Create Preview Product'}
              </button>
            </form>
          )}

          <div className="grid gap-3">
            {products.map((p) => (
              <div key={p.id} className="rounded-2xl border border-slate-800 bg-slate-900/80 p-4 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <Landmark className="w-4 h-4 text-amber-400" />
                  <span className="font-semibold text-white">{p.title}</span>
                  <span className="text-xs px-2 py-0.5 rounded bg-amber-500/15 text-amber-300">
                    PREVIEW_ONLY (Ops Disabled)
                  </span>
                  <span className="text-xs text-slate-400">Partner: {p.partnerName}</span>
                </div>
                <p className="text-xs text-slate-400">{p.shortDescription}</p>
              </div>
            ))}
          </div>
        </div>
      ) : (
        <div className="grid gap-3">
          {leads.length === 0 ? (
            <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-8 text-center text-slate-400">
              No financial preview inquiries recorded yet.
            </div>
          ) : (
            leads.map((l) => (
              <div
                key={l.id}
                className="rounded-2xl border border-slate-800 bg-slate-900/80 p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
              >
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-mono text-amber-400">{l.leadNumber}</span>
                    <span className="font-semibold text-white">{l.applicantName}</span>
                    <span className="text-xs px-2 py-0.5 rounded bg-slate-800 text-slate-300">{l.status}</span>
                  </div>
                  <p className="text-xs text-slate-300">
                    Product: {l.product?.title || 'Product'} • Mobile: {l.applicantMobile} • City: {l.applicantCity || 'N/A'}
                  </p>
                  {l.adminNotes ? <p className="text-xs text-emerald-300">Notes: {l.adminNotes}</p> : null}
                </div>
                <div className="flex gap-2">
                  <button
                    onClick={() => handleUpdateLead(l.id, 'UNDER_REVIEW')}
                    className="px-3 py-1.5 rounded-lg bg-slate-800 text-xs text-slate-200"
                  >
                    Mark Under Review
                  </button>
                  <button
                    onClick={() => handleUpdateLead(l.id, 'PARTNER_PENDING')}
                    className="px-3 py-1.5 rounded-lg bg-amber-500/20 text-amber-300 text-xs"
                  >
                    Partner Pending
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
};
