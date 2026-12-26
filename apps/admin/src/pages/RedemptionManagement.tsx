import React, { useCallback, useEffect, useState } from 'react';
import { api } from '../services/api';
import { Modal } from '../components/common/Modal';
import { Sparkles, CheckCircle2, XCircle, ShieldAlert, History } from 'lucide-react';

export const RedemptionManagement: React.FC = () => {
  const [livePayoutsEnabled, setLivePayoutsEnabled] = useState(false);
  const [emergencyDisabled, setEmergencyDisabled] = useState(false);
  const [inrEnabled, setInrEnabled] = useState(false);
  const [enabled, setEnabled] = useState(false); // usdEnabled
  const [methods, setMethods] = useState({ upi: false, inrBank: false, usdInternationalBank: false });
  const [supportedCountries, setSupportedCountries] = useState('IN, US');
  const [kycRequired, setKycRequired] = useState(true);
  const [beneficiaryVerificationRequired, setBeneficiaryVerificationRequired] = useState(true);
  const [inrLimits, setInrLimits] = useState({
    minMinor: 10000,
    maxMinor: 1000000,
    dailyLimitMinor: 2500000,
    monthlyLimitMinor: 20000000,
    feePercentBps: 0,
    fixedFeeMinor: 0,
  });
  const [usdLimits, setUsdLimits] = useState({
    minMinor: 1000,
    maxMinor: 50000,
    dailyLimitMinor: 100000,
    monthlyLimitMinor: 500000,
    feePercentBps: 0,
    fixedFeeMinor: 0,
  });
  const [rate, setRate] = useState('');
  const [instructions, setInstructions] = useState('');

  const [items, setItems] = useState<any[]>([]);
  const [beneficiaries, setBeneficiaries] = useState<any[]>([]);
  const [recon, setRecon] = useState<{ summaryByCurrencyAndStatus: any[]; auditLogs: any[] }>({
    summaryByCurrencyAndStatus: [],
    auditLogs: [],
  });
  const [status, setStatus] = useState('ALL');
  const [page, setPage] = useState(1);
  const [pages, setPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [selected, setSelected] = useState<any>(null);
  const [decision, setDecision] = useState('PROCESSING');
  const [notes, setNotes] = useState('');
  const [reference, setReference] = useState('');
  const [paidConfirmed, setPaidConfirmed] = useState(false);

  // App, Attendance & Support Settings
  const [attendanceRewardsStr, setAttendanceRewardsStr] = useState('5,10,15,20,25,30,50');
  const [minWithdrawalCoins, setMinWithdrawalCoins] = useState(5000);
  const [supportWhatsapp, setSupportWhatsapp] = useState('+91 9546252445');
  const [supportEmail, setSupportEmail] = useState('support@adpayon.com');
  const [supportBusinessEmail, setSupportBusinessEmail] = useState('business@adpayon.com');
  const [supportTimings, setSupportTimings] = useState('10:00 AM - 7:00 PM (सोमवार - शनिवार)');
  const [supportAddress, setSupportAddress] = useState('Adpayon Digital Private Limited, India');
  const [configSaving, setConfigSaving] = useState(false);

  const loadAppConfig = useCallback(async () => {
    try {
      const r = await api.getAppConfig();
      if (r.data) {
        if (Array.isArray(r.data.attendanceRewards)) setAttendanceRewardsStr(r.data.attendanceRewards.join(','));
        if (r.data.minWithdrawalCoins) setMinWithdrawalCoins(r.data.minWithdrawalCoins);
        if (r.data.supportDetails) {
          setSupportWhatsapp(r.data.supportDetails.whatsappNumber || '');
          setSupportEmail(r.data.supportDetails.email || '');
          setSupportBusinessEmail(r.data.supportDetails.businessEmail || '');
          setSupportTimings(r.data.supportDetails.timings || '');
          setSupportAddress(r.data.supportDetails.officeAddress || '');
        }
      }
    } catch {
      // Ignored
    }
  }, []);

  const saveAppConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    setConfigSaving(true);
    setError('');
    setMessage('');
    try {
      const rewards = attendanceRewardsStr.split(',').map((s) => parseInt(s.trim(), 10));
      if (rewards.length !== 7 || rewards.some((n) => !Number.isInteger(n) || n < 0)) {
        throw new Error('Attendance rewards must be exactly 7 comma-separated integers (D1 to D7).');
      }
      await api.updateAppConfig({
        attendanceRewards: rewards,
        minWithdrawalCoins: Number(minWithdrawalCoins),
        supportDetails: {
          whatsappNumber: supportWhatsapp,
          email: supportEmail,
          businessEmail: supportBusinessEmail,
          timings: supportTimings,
          officeAddress: supportAddress,
        },
      });
      setMessage('Attendance rewards, payout threshold & support details saved.');
    } catch (err: any) {
      setError(err.message || 'Failed to save app config.');
    } finally {
      setConfigSaving(false);
    }
  };

  const loadPolicy = useCallback(async () => {
    try {
      const r = await api.getRedemptionPolicy();
      const d = r.data;
      setLivePayoutsEnabled(Boolean(d.livePayoutsEnabled));
      setEmergencyDisabled(Boolean(d.emergencyDisabled));
      setInrEnabled(Boolean(d.inrEnabled));
      setEnabled(Boolean(d.usdEnabled));
      if (d.methods) setMethods(d.methods);
      if (Array.isArray(d.supportedCountries)) setSupportedCountries(d.supportedCountries.join(', '));
      setKycRequired(d.kycRequired !== false);
      setBeneficiaryVerificationRequired(d.beneficiaryVerificationRequired !== false);
      if (d.inrLimits) setInrLimits(d.inrLimits);
      if (d.usdLimits) setUsdLimits(d.usdLimits);
      setRate(d.paisePerUsd ? (d.paisePerUsd / 100).toFixed(2) : '');
      setInstructions(d.usdInstructions || '');
    } catch {
      // Ignored
    }
  }, []);

  const loadQueue = useCallback(async () => {
    const [r, benRes, recRes] = await Promise.all([
      api.listPayoutRequests(status, page),
      api.listAdminBeneficiaries('ALL').catch(() => ({ data: { beneficiaries: [] } })),
      api.getWithdrawalReconciliation().catch(() => ({ data: { summaryByCurrencyAndStatus: [], auditLogs: [] } })),
    ]);
    if (!Array.isArray(r.data?.withdrawals)) throw new Error('Invalid withdrawal response');
    setItems(r.data.withdrawals);
    setPages(r.data.pagination.pages || 1);
    setBeneficiaries(benRes.data?.beneficiaries || []);
    setRecon(recRes.data || { summaryByCurrencyAndStatus: [], auditLogs: [] });
  }, [status, page]);

  useEffect(() => {
    setLoading(true);
    setError('');
    Promise.all([loadPolicy(), loadQueue(), loadAppConfig()])
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }, [loadPolicy, loadQueue, loadAppConfig]);

  const savePolicy = async (e?: React.FormEvent, emergencyOverride?: boolean) => {
    if (e) e.preventDefault();
    setBusy(true);
    setError('');
    setMessage('');
    try {
      if (rate && !/^\d+(\.\d{1,2})?$/.test(rate)) throw new Error('Enter INR per USD with at most two decimals.');
      const countries = supportedCountries
        .split(',')
        .map((c) => c.trim().toUpperCase())
        .filter((c) => c.length >= 2 && c.length <= 3);

      const emerg = typeof emergencyOverride === 'boolean' ? emergencyOverride : emergencyDisabled;
      await api.saveRedemptionPolicy({
        livePayoutsEnabled: emerg ? false : livePayoutsEnabled,
        emergencyDisabled: emerg,
        inrEnabled,
        usdEnabled: enabled,
        methods,
        supportedCountries: countries.length > 0 ? countries : ['IN'],
        kycRequired,
        beneficiaryVerificationRequired,
        inrLimits,
        usdLimits,
        paisePerUsd: rate ? Math.round(Number(rate) * 100) : null,
        usdInstructions: instructions,
      });
      await Promise.all([loadPolicy(), loadQueue()]);
      setMessage(emerg ? 'Emergency withdrawal lock activated.' : 'INR & USD withdrawal policy updated.');
    } catch (e: any) {
      setError(e.message || 'Could not save policy.');
    } finally {
      setBusy(false);
    }
  };

  const reviewBeneficiary = async (id: string, verificationStatus: 'VERIFIED' | 'REJECTED') => {
    setBusy(true);
    setError('');
    try {
      await api.reviewAdminBeneficiary(id, {
        verificationStatus,
        rejectionReason: verificationStatus === 'REJECTED' ? 'Rejected by admin compliance review' : undefined,
      });
      await loadQueue();
      setMessage(`Beneficiary ${verificationStatus.toLowerCase()}.`);
    } catch (e: any) {
      setError(e.message || 'Failed to update beneficiary');
    } finally {
      setBusy(false);
    }
  };

  const review = async () => {
    if (!selected || (decision === 'PAID' && !paidConfirmed)) return;
    if ((decision === 'REJECTED' || decision === 'FAILED') && notes.trim().length < 5) {
      setError('Reason (at least 5 characters) is required when rejecting or failing.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      await api.reviewPayoutRequest(selected.id, {
        status: decision,
        adminReviewNotes: notes,
        payoutReference: reference || undefined,
      });
      setSelected(null);
      await loadQueue();
      setMessage('Payout determination recorded. Reserved funds and notifications updated.');
    } catch (e: any) {
      setError(e.message || 'Review failed.');
    } finally {
      setBusy(false);
    }
  };

  const inputClass = 'w-full bg-obsidian-950 rounded-lg border border-obsidian-700 p-2 text-white text-xs';

  return (
    <div className="text-slate-200 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-white tracking-tight">INR &amp; USD Withdrawal Control Center</h1>
          <p className="text-xs text-slate-400 mt-1">
            Dual-currency limits, payout methods, beneficiary verification, queue review &amp; financial reconciliation.
          </p>
        </div>
        <button
          type="button"
          disabled={busy}
          onClick={() => savePolicy(undefined, true)}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-xs font-bold text-white"
        >
          <ShieldAlert className="w-4 h-4" /> Emergency Disable Withdrawals
        </button>
      </div>

      {/* INR & USD Withdrawal Policy Form */}
      <form onSubmit={(e) => savePolicy(e)} className="bg-obsidian-900 border border-obsidian-700 rounded-xl p-5 space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-sm font-bold text-white">INR &amp; USD Payout Policy</h2>
            <p className="text-xs text-slate-400">Keep live payouts OFF until authorized payout providers and compliance checks are complete.</p>
          </div>
          <button type="submit" disabled={busy} className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-bold text-white">
            {busy ? 'Saving...' : 'Save Withdrawal Policy'}
          </button>
        </div>

        <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-xs">
          <label className="flex items-center justify-between rounded-lg border border-obsidian-700 bg-obsidian-950 p-2.5">
            <span>Live Payouts Enabled</span>
            <input type="checkbox" checked={livePayoutsEnabled} onChange={(e) => setLivePayoutsEnabled(e.target.checked)} />
          </label>
          <label className="flex items-center justify-between rounded-lg border border-obsidian-700 bg-obsidian-950 p-2.5">
            <span>Emergency Lock</span>
            <input type="checkbox" checked={emergencyDisabled} onChange={(e) => setEmergencyDisabled(e.target.checked)} />
          </label>
          <label className="flex items-center justify-between rounded-lg border border-obsidian-700 bg-obsidian-950 p-2.5">
            <span>INR Enabled</span>
            <input type="checkbox" checked={inrEnabled} onChange={(e) => setInrEnabled(e.target.checked)} />
          </label>
          <label className="flex items-center justify-between rounded-lg border border-obsidian-700 bg-obsidian-950 p-2.5">
            <span>USD Enabled</span>
            <input type="checkbox" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} />
          </label>
          <label className="flex items-center justify-between rounded-lg border border-obsidian-700 bg-obsidian-950 p-2.5">
            <span>Method: UPI</span>
            <input type="checkbox" checked={methods.upi} onChange={(e) => setMethods({ ...methods, upi: e.target.checked })} />
          </label>
          <label className="flex items-center justify-between rounded-lg border border-obsidian-700 bg-obsidian-950 p-2.5">
            <span>Method: INR Bank</span>
            <input type="checkbox" checked={methods.inrBank} onChange={(e) => setMethods({ ...methods, inrBank: e.target.checked })} />
          </label>
          <label className="flex items-center justify-between rounded-lg border border-obsidian-700 bg-obsidian-950 p-2.5">
            <span>Method: USD Bank</span>
            <input type="checkbox" checked={methods.usdInternationalBank} onChange={(e) => setMethods({ ...methods, usdInternationalBank: e.target.checked })} />
          </label>
          <label className="flex items-center justify-between rounded-lg border border-obsidian-700 bg-obsidian-950 p-2.5">
            <span>Require KYC &amp; Beneficiary</span>
            <input type="checkbox" checked={kycRequired && beneficiaryVerificationRequired} onChange={(e) => { setKycRequired(e.target.checked); setBeneficiaryVerificationRequired(e.target.checked); }} />
          </label>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
          <label className="block">
            <span className="text-slate-400 block mb-1">Supported Countries (ISO)</span>
            <input className={inputClass} value={supportedCountries} onChange={(e) => setSupportedCountries(e.target.value)} />
          </label>
          <label className="block">
            <span className="text-slate-400 block mb-1">Explicit Admin INR per 1 USD (never hardcoded)</span>
            <input className={inputClass} placeholder="Leave blank until set" value={rate} onChange={(e) => setRate(e.target.value)} />
          </label>
          <label className="block">
            <span className="text-slate-400 block mb-1">USD Wire Instructions</span>
            <input className={inputClass} value={instructions} onChange={(e) => setInstructions(e.target.value)} />
          </label>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
          <div className="rounded-lg border border-obsidian-800 bg-obsidian-950 p-3 space-y-2">
            <div className="font-bold text-emerald-400">INR Limits &amp; Charges (paise / bps)</div>
            <div className="grid grid-cols-3 gap-2">
              {(['minMinor', 'maxMinor', 'dailyLimitMinor', 'monthlyLimitMinor', 'feePercentBps', 'fixedFeeMinor'] as const).map((k) => (
                <label key={k} className="block">
                  <span className="text-[10px] text-slate-400">{k}</span>
                  <input type="number" className={inputClass} value={inrLimits[k]} onChange={(e) => setInrLimits({ ...inrLimits, [k]: Number(e.target.value) || 0 })} />
                </label>
              ))}
            </div>
          </div>
          <div className="rounded-lg border border-obsidian-800 bg-obsidian-950 p-3 space-y-2">
            <div className="font-bold text-cyan-400">USD Limits &amp; Charges (cents / bps)</div>
            <div className="grid grid-cols-3 gap-2">
              {(['minMinor', 'maxMinor', 'dailyLimitMinor', 'monthlyLimitMinor', 'feePercentBps', 'fixedFeeMinor'] as const).map((k) => (
                <label key={k} className="block">
                  <span className="text-[10px] text-slate-400">{k}</span>
                  <input type="number" className={inputClass} value={usdLimits[k]} onChange={(e) => setUsdLimits({ ...usdLimits, [k]: Number(e.target.value) || 0 })} />
                </label>
              ))}
            </div>
          </div>
        </div>
      </form>

      {/* App, Attendance Rewards & Support Details Control */}
      <form onSubmit={saveAppConfig} className="bg-obsidian-900 border border-obsidian-700 rounded-xl p-5 space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-sm font-bold text-white">Attendance Rewards, Payout Threshold &amp; Support Details</h2>
            <p className="text-xs text-slate-400">Changes reflect immediately in Mobile Home Attendance &amp; Help/Contact screens.</p>
          </div>
          <button type="submit" disabled={configSaving} className="px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-xs font-bold text-white disabled:opacity-50">
            {configSaving ? 'Saving...' : 'Save App Settings'}
          </button>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <label className="block">
            <span className="text-xs text-slate-400 block mb-1">7-Day Attendance Coins (D1..D7 comma-separated)</span>
            <input className={inputClass} value={attendanceRewardsStr} onChange={(e) => setAttendanceRewardsStr(e.target.value)} />
          </label>
          <label className="block">
            <span className="text-xs text-slate-400 block mb-1">Minimum Withdrawal Coins</span>
            <input type="number" min={100} className={inputClass} value={minWithdrawalCoins} onChange={(e) => setMinWithdrawalCoins(Number(e.target.value) || 5000)} />
          </label>
          <label className="block">
            <span className="text-xs text-slate-400 block mb-1">Support WhatsApp Number</span>
            <input className={inputClass} value={supportWhatsapp} onChange={(e) => setSupportWhatsapp(e.target.value)} />
          </label>
          <label className="block">
            <span className="text-xs text-slate-400 block mb-1">Support Email</span>
            <input className={inputClass} value={supportEmail} onChange={(e) => setSupportEmail(e.target.value)} />
          </label>
          <label className="block">
            <span className="text-xs text-slate-400 block mb-1">Business Email</span>
            <input className={inputClass} value={supportBusinessEmail} onChange={(e) => setSupportBusinessEmail(e.target.value)} />
          </label>
          <label className="block">
            <span className="text-xs text-slate-400 block mb-1">Support Timings</span>
            <input className={inputClass} value={supportTimings} onChange={(e) => setSupportTimings(e.target.value)} />
          </label>
        </div>
        <label className="block">
          <span className="text-xs text-slate-400 block mb-1">Registered Office Address</span>
          <input className={inputClass} value={supportAddress} onChange={(e) => setSupportAddress(e.target.value)} />
        </label>
      </form>

      {error && <p role="alert" className="p-3 bg-rose-950/40 border border-rose-500/40 rounded-xl text-rose-300 text-xs">{error}</p>}
      {message && <p role="status" className="p-3 bg-emerald-950/40 border border-emerald-500/40 rounded-xl text-emerald-300 text-xs">{message}</p>}

      {/* Beneficiary Verification Queue */}
      {beneficiaries.length > 0 && (
        <div className="bg-obsidian-900 border border-obsidian-700 rounded-xl p-5 space-y-3 text-xs">
          <h2 className="text-sm font-bold text-white">Beneficiary Verification Queue ({beneficiaries.length})</h2>
          {beneficiaries.map((b) => (
            <div key={b.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-obsidian-800 bg-obsidian-950 p-3">
              <div>
                <div className="font-bold text-white">
                  {b.label} ({b.currency} • {b.method}) — {b.user?.name || 'User'}
                </div>
                <div className="text-slate-400">
                  {b.details?.accountHolderName} • {b.details?.upiId || b.details?.accountNumberMasked || b.details?.swiftBic} ({b.countryCode}) • Status: <strong className="text-amber-300">{b.verificationStatus}</strong>
                </div>
              </div>
              {b.verificationStatus === 'PENDING' && (
                <div className="flex gap-2">
                  <button onClick={() => reviewBeneficiary(b.id, 'VERIFIED')} className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-emerald-600 text-white font-bold">
                    <CheckCircle2 className="w-3.5 h-3.5" /> Verify
                  </button>
                  <button onClick={() => reviewBeneficiary(b.id, 'REJECTED')} className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-rose-600 text-white font-bold">
                    <XCircle className="w-3.5 h-3.5" /> Reject
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {loading ? (
        <p className="text-xs text-slate-400">Loading payout queue...</p>
      ) : (
        <>
          <div className="flex items-center gap-1 overflow-x-auto p-1 bg-obsidian-900 border border-obsidian-700 rounded-xl w-fit">
            {['ALL', 'REQUESTED', 'APPROVED', 'PROCESSING', 'PAID', 'REJECTED', 'FAILED'].map((s) => (
              <button
                key={s}
                onClick={() => { setStatus(s); setPage(1); }}
                className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition whitespace-nowrap ${
                  status === s ? 'bg-rose-600 text-white' : 'text-slate-400 hover:text-white hover:bg-obsidian-800'
                }`}
              >
                {s}
              </button>
            ))}
          </div>

          {!items.length ? (
            <div className="p-8 text-center text-slate-500 bg-obsidian-900 border border-obsidian-800 rounded-xl text-xs">
              No withdrawal requests found matching status.
            </div>
          ) : (
            <div className="space-y-3">
              {items.map((w) => {
                const points = w.pointsAmount || Math.floor((w.amountPaise || 0) / 10);
                const usd = w.usdAmount || Number((points * 0.001).toFixed(2));
                const b = w.beneficiaryDetails || {};

                return (
                  <article key={w.id} className="bg-obsidian-900 border border-obsidian-700 rounded-xl p-5 space-y-3">
                    <div className="flex justify-between items-start">
                      <div>
                        <h3 className="font-bold text-white text-sm">
                          {w.referenceNumber} — {w.user?.name || 'User'} {w.user?.mobile ? `(${w.user.mobile})` : ''}
                        </h3>
                        <p className="text-xs text-slate-400 mt-0.5 font-mono">
                          Currency: <strong className="text-white">{w.currency || 'INR'}</strong> · Method:{' '}
                          <strong className="text-cyan-400">{w.payoutMode}</strong> · Status:{' '}
                          <span className="font-bold text-amber-300">{w.status}</span>
                        </p>
                      </div>
                      <div className="flex items-center gap-1 font-bold text-amber-300 text-xs bg-obsidian-950 px-3 py-1 rounded-lg border border-obsidian-700">
                        <Sparkles className="w-3.5 h-3.5 text-amber-400" />
                        <span>{w.currency === 'USD' ? `$${((w.payoutMinor || 0) / 100).toFixed(2)}` : `₹${((w.payoutMinor ?? w.amountPaise ?? 0) / 100).toFixed(2)}`}</span>
                      </div>
                    </div>

                    <div className="bg-obsidian-950 p-3 rounded-lg border border-obsidian-800 text-xs space-y-1">
                      <p><strong className="text-slate-400">Account Holder:</strong> <span className="text-white">{b.accountHolderName || 'N/A'}</span></p>
                      {b.upiId && <p><strong className="text-slate-400">UPI ID:</strong> <span className="font-mono text-cyan-300">{b.upiId}</span></p>}
                      {b.accountNumberMasked && <p><strong className="text-slate-400">Account:</strong> <span className="font-mono text-white">{b.accountNumberMasked}</span></p>}
                      {b.ifscCode && <p><strong className="text-slate-400">IFSC:</strong> <span className="font-mono text-cyan-300">{b.ifscCode}</span></p>}
                      {b.swiftBic && <p><strong className="text-slate-400">SWIFT/BIC:</strong> <span className="font-mono text-cyan-300">{b.swiftBic}</span></p>}
                    </div>

                    {w.payoutReference && (
                      <p className="text-xs text-slate-300">
                        Payment Reference: <span className="font-mono text-emerald-400">{w.payoutReference}</span>
                      </p>
                    )}

                    {w.adminReviewNotes && (
                      <p className="text-xs text-slate-400">
                        Review notes: <span className="text-slate-300">{w.adminReviewNotes}</span>
                      </p>
                    )}

                    {['REQUESTED', 'UNDER_REVIEW', 'APPROVED', 'PROCESSING'].includes(w.status) && (
                      <div className="pt-1">
                        <button
                          className="bg-rose-600 hover:bg-rose-700 px-4 py-1.5 rounded-lg text-white font-bold text-xs shadow transition"
                          onClick={() => {
                            setSelected(w);
                            setNotes('');
                            setReference('');
                            setDecision('APPROVED');
                            setPaidConfirmed(false);
                          }}
                        >
                          Review &amp; Settle
                        </button>
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          )}

          <div className="flex gap-4 items-center justify-center pt-2 text-xs">
            <button disabled={page <= 1} onClick={() => setPage((p) => p - 1)} className="px-3 py-1.5 rounded-lg border border-obsidian-700 bg-obsidian-800 disabled:opacity-40">Previous</button>
            <span>Page {page} of {pages}</span>
            <button disabled={page >= pages} onClick={() => setPage((p) => p + 1)} className="px-3 py-1.5 rounded-lg border border-obsidian-700 bg-obsidian-800 disabled:opacity-40">Next</button>
          </div>
        </>
      )}

      {/* Financial Reconciliation & Audit Logs */}
      <div className="bg-obsidian-900 border border-obsidian-700 rounded-xl p-5 space-y-3 text-xs">
        <h2 className="text-sm font-bold text-white flex items-center gap-2">
          <History className="w-4 h-4 text-emerald-400" />
          Payout Reconciliation &amp; Financial Audit Logs
        </h2>
        {recon.summaryByCurrencyAndStatus.length === 0 ? (
          <p className="text-slate-500">No withdrawal requests recorded yet.</p>
        ) : (
          <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
            {recon.summaryByCurrencyAndStatus.map((row, idx) => (
              <div key={idx} className="rounded-lg border border-obsidian-800 bg-obsidian-950 p-2.5">
                <div className="font-bold text-white">{row._id.currency} • {row._id.status}</div>
                <div className="text-slate-400">Count: {row.count} • Net: {row.netMinor}</div>
              </div>
            ))}
          </div>
        )}
        {recon.auditLogs.length > 0 && (
          <div className="space-y-1 pt-2">
            {recon.auditLogs.slice(0, 8).map((l) => (
              <div key={l._id} className="flex justify-between text-slate-400 border-b border-obsidian-800 pb-1">
                <span className="font-mono text-emerald-300">{l.action}</span>
                <span>{new Date(l.createdAt).toLocaleString()}</span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Review Modal */}
      <Modal title="Record Payout Determination" isOpen={!!selected} onClose={() => { if (!busy) setSelected(null); }}>
        <div className="space-y-4 text-slate-200 text-xs">
          <label className="block">
            <span className="text-slate-400 font-bold block mb-1">Determination</span>
            <select className={inputClass} value={decision} onChange={(e) => setDecision(e.target.value)}>
              <option value="APPROVED">APPROVE (Queue for Payout)</option>
              <option value="PROCESSING">PROCESSING (Hold Reserved)</option>
              <option value="PAID">Mark PAID (Record Payment Reference / UTR)</option>
              <option value="REJECTED">REJECT (Release Hold Back to Cash Balance)</option>
              <option value="FAILED">FAILED (Release Hold Back to Cash Balance)</option>
            </select>
          </label>
          <label className="block">
            <span className="text-slate-400 font-bold block mb-1">Review Notes / Rejection Reason</span>
            <textarea className={inputClass} rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Minimum 5 characters..." />
          </label>
          {decision === 'PAID' && (
            <div className="space-y-2">
              <label className="block">
                <span className="text-slate-400 font-bold block mb-1">Payment Reference / UTR (min 5 chars)</span>
                <input className={inputClass} value={reference} onChange={(e) => setReference(e.target.value)} />
              </label>
              <label className="flex items-center gap-2 pt-1 text-slate-300">
                <input type="checkbox" checked={paidConfirmed} onChange={(e) => setPaidConfirmed(e.target.checked)} />
                <span>I confirm the exact net amount was settled to the verified beneficiary.</span>
              </label>
            </div>
          )}
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" disabled={busy} onClick={() => setSelected(null)} className="px-4 py-2 rounded-lg border border-obsidian-700 text-slate-300">Cancel</button>
            <button
              disabled={busy || notes.trim().length < 5 || (decision === 'PAID' && (!paidConfirmed || reference.trim().length < 5))}
              className="px-4 py-2 rounded-lg font-bold text-white bg-emerald-600 disabled:opacity-40"
              onClick={review}
            >
              {busy ? 'Saving...' : 'Save Determination'}
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
};
export default RedemptionManagement;
