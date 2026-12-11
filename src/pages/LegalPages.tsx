import { Link } from 'react-router-dom';
import { ShieldCheck } from 'lucide-react';

export function PrivacyPolicyPage() {
  return (
    <div className="min-h-screen bg-slate-50 py-10 px-4">
      <div className="max-w-3xl mx-auto bg-white border border-slate-200 rounded-lg p-7 space-y-5 shadow-sm">
        <div className="flex items-center justify-between border-b border-slate-100 pb-4">
          <div className="flex items-center gap-2 text-blue-700">
            <ShieldCheck className="w-5 h-5" />
            <h1 className="text-xl font-bold text-slate-900">Privacy Policy & Data Protection Notice</h1>
          </div>
          <Link to="/login" className="text-xs font-medium text-blue-700 hover:underline">
            &larr; Return to Portal
          </Link>
        </div>

        <div className="space-y-4 text-sm text-slate-700 leading-relaxed">
          <section className="space-y-1.5">
            <h2 className="font-semibold text-slate-900">1. Information We Collect</h2>
            <p>
              The Land Acquisition Portal collects your name, verified mobile number, email address, district, land parcel survey details (survey number, sub-division, area, boundaries, valuation, encumbrances), and supporting documents (RTC/Pahani, Sale Deeds, Tax Receipts) solely for statutory acquisition processing under RFCTLARR guidelines.
            </p>
          </section>

          <section className="space-y-1.5">
            <h2 className="font-semibold text-slate-900">2. Encryption & PII Masking</h2>
            <p>
              Sensitive personal identifiers—including mobile phone numbers, Aadhaar references, and bank account details—are encrypted at rest using AES-256-GCM. Only masked representations (for example last 4 digits) are displayed in operational views.
            </p>
          </section>

          <section className="space-y-1.5">
            <h2 className="font-semibold text-slate-900">3. Strict Row-Level Access Control</h2>
            <p>
              Landowners can access, view, download, and update only their own registered parcels, documents, grievances, and compensation records. Authorized Government Officers are strictly restricted to their assigned functional role and district jurisdiction. Every access and status change is recorded in an immutable audit trail.
            </p>
          </section>

          <section className="space-y-1.5">
            <h2 className="font-semibold text-slate-900">4. Retention & Citizen Rights</h2>
            <p>
              Parcel records and statutory compensation awards are preserved for statutory audit compliance. Citizens may download their consolidated land record PDF at any time or raise a grievance for data corrections after official notification.
            </p>
          </section>
        </div>
      </div>
    </div>
  );
}

export function TermsOfServicePage() {
  return (
    <div className="min-h-screen bg-slate-50 py-10 px-4">
      <div className="max-w-3xl mx-auto bg-white border border-slate-200 rounded-lg p-7 space-y-5 shadow-sm">
        <div className="flex items-center justify-between border-b border-slate-100 pb-4">
          <div className="flex items-center gap-2 text-blue-700">
            <ShieldCheck className="w-5 h-5" />
            <h1 className="text-xl font-bold text-slate-900">Terms of Service</h1>
          </div>
          <Link to="/login" className="text-xs font-medium text-blue-700 hover:underline">
            &larr; Return to Portal
          </Link>
        </div>

        <div className="space-y-4 text-sm text-slate-700 leading-relaxed">
          <section className="space-y-1.5">
            <h2 className="font-semibold text-slate-900">1. Account Eligibility & Role Integrity</h2>
            <p>
              Self-registration is available exclusively to landowners and authorized parcel holders. Government Officer accounts cannot be self-created and must be provisioned by an appointed Super Admin.
            </p>
          </section>

          <section className="space-y-1.5">
            <h2 className="font-semibold text-slate-900">2. Accuracy of Land Submissions & Lock Policy</h2>
            <p>
              Landowners must upload authentic PDF or JPG scans (up to 5 MB per file) and accurate survey/sub-division numbers. Parcels saved as Draft or Submitted may be updated until field survey or statutory notice issuance. Once a parcel enters Surveyed, Notified, or Approved status, direct edits are locked and discrepancies must be filed through the official Grievance channel.
            </p>
          </section>

          <section className="space-y-1.5">
            <h2 className="font-semibold text-slate-900">3. Security & Session Governance</h2>
            <p>
              Sessions automatically expire after periods of inactivity. Unauthorized attempts to access another citizen's parcel records or elevate privileges are blocked and logged for security review.
            </p>
          </section>
        </div>
      </div>
    </div>
  );
}
