import { CheckCircle2, Mail, MapPin, ShieldCheck } from 'lucide-react';
import React, { useEffect, useState } from 'react';
import { useArchive } from '../context/ArchiveContext';
import { CorrectionRequest, RequestType } from '../types/archive';

interface ContactPageProps {
  prefilledPhotoId?: string;
  prefilledRequestType?: RequestType;
}

export function ContactPage({
  prefilledPhotoId,
  prefilledRequestType,
}: ContactPageProps) {
  const { publicPhotographs, submitRequest, ensureArchiveLoaded } = useArchive();

  useEffect(() => {
    void ensureArchiveLoaded();
  }, [ensureArchiveLoaded]);

  const [selectedPhotoId, setSelectedPhotoId] = useState(prefilledPhotoId ?? '');
  const [requestType, setRequestType] = useState<RequestType>(
    prefilledRequestType ?? (prefilledPhotoId ? 'removal' : 'correction')
  );
  const [requesterName, setRequesterName] = useState('');
  const [requesterRole, setRequesterRole] = useState('Student');
  const [contactEmail, setContactEmail] = useState('');
  const [details, setDetails] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [receipt, setReceipt] = useState<CorrectionRequest | null>(null);

  useEffect(() => {
    if (prefilledPhotoId) {
      setSelectedPhotoId(prefilledPhotoId);
      setRequestType(prefilledRequestType ?? 'removal');
    } else if (prefilledRequestType) {
      setRequestType(prefilledRequestType);
    }
  }, [prefilledPhotoId, prefilledRequestType]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setReceipt(null);

    if (!requesterName.trim() || !contactEmail.trim() || !details.trim()) {
      setError('Please complete your name, contact email, and request details.');
      return;
    }

    const matchedPhoto = publicPhotographs.find((p) => p.id === selectedPhotoId);

    setSubmitting(true);
    const result = await submitRequest({
      photoId: matchedPhoto?.id ?? '',
      accessionNo: matchedPhoto?.accessionNo ?? '',
      photoTitle: matchedPhoto?.title ?? '',
      requesterName,
      requesterRole,
      contactEmail,
      requestType,
      details,
    });
    setSubmitting(false);

    if (!result.ok) {
      setError(result.error);
      return;
    }

    setReceipt(result.data);
    setRequesterName('');
    setContactEmail('');
    setDetails('');
  };

  return (
    <div className="bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      <div className="mx-auto max-w-[1440px] px-6 py-14 lg:px-12 lg:py-20">
        <div className="max-w-3xl border-b border-[var(--border-hairline)] pb-10">
          <p className="text-xs font-medium tracking-[0.2em] text-[var(--accent-gold)] uppercase">
            Contact &amp; Privacy Desk
          </p>
          <h1 className="mt-3 font-serif text-4xl font-medium text-[var(--text-primary)] sm:text-5xl">
            Archive Desk &amp; Removal Requests
          </h1>
          <p className="mt-4 text-base leading-relaxed text-[var(--text-secondary)]">
            Reach out to the KV Dahod photography curators for credit updates,
            high-resolution permissions, or immediate photograph removal.
          </p>
        </div>

        <div className="mt-12 grid grid-cols-1 gap-12 lg:grid-cols-12">
          {/* Contact Information */}
          <div className="space-y-8 lg:col-span-5">
            <div className="rounded-sm border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-7">
              <h2 className="font-serif text-2xl font-medium text-[var(--text-primary)]">
                Curatorial Coordinates
              </h2>
              <p className="mt-2 text-sm leading-relaxed text-[var(--text-secondary)]">
                Requests submitted through this desk are logged directly in the
                archive database for review by the KV Dahod student and faculty
                curators.
              </p>

              <div className="mt-7 space-y-5 text-sm">
                <div className="flex items-start gap-3.5">
                  <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-[var(--accent-gold)]" />
                  <div>
                    <p className="font-medium text-[var(--text-primary)]">
                      Kendriya Vidyalaya Dahod
                    </p>
                    <p className="mt-0.5 text-[var(--text-secondary)]">
                      Photography Archive &amp; Cultural Wing · Dahod, Gujarat 389151
                    </p>
                  </div>
                </div>

                <div className="flex items-start gap-3.5">
                  <Mail className="mt-0.5 h-4 w-4 shrink-0 text-[var(--accent-gold)]" />
                  <div>
                    <p className="font-medium text-[var(--text-primary)]">Archive Email</p>
                    <p className="mt-0.5 font-mono text-xs text-[var(--text-secondary)]">
                      archive@kvdahod-beyondtheposts.org
                    </p>
                  </div>
                </div>

                <div className="flex items-start gap-3.5">
                  <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[var(--accent-gold)]" />
                  <div>
                    <p className="font-medium text-[var(--text-primary)]">
                      Privacy &amp; Removal Commitment
                    </p>
                    <p className="mt-0.5 text-[var(--text-secondary)]">
                      Verified removal or blur requests from students, parents, or
                      staff are honored within 48 hours.
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Correction or Removal Request Form */}
          <div className="lg:col-span-7">
            <div className="rounded-sm border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-7 sm:p-9">
              <h2 className="font-serif text-2xl font-medium text-[var(--text-primary)]">
                Photo Correction or Removal Request
              </h2>
              <p className="mt-1.5 text-sm text-[var(--text-secondary)]">
                Specify the photograph accession plate if applicable, and describe the
                correction or takedown required.
              </p>

              {receipt && (
                <div
                  role="status"
                  className="mt-6 rounded-sm border border-[#D4A359]/40 bg-[var(--bg-elevated)] p-5"
                >
                  <div className="flex items-start gap-3">
                    <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-[var(--accent-gold)]" />
                    <div>
                      <p className="text-sm font-semibold text-[var(--text-primary)]">
                        Request Saved ·{' '}
                        <span className="font-mono text-[var(--accent-gold)] tabular-nums">
                          {receipt.referenceCode}
                        </span>
                      </p>
                      <p className="mt-1 text-xs leading-relaxed text-[var(--text-secondary)]">
                        Your {receipt.requestType.replace('_', ' ')} request has been
                        logged in the curator queue
                        {receipt.accessionNo
                          ? ` for plate ${receipt.accessionNo}`
                          : ''}
                        . Keep your reference code for follow-up.
                      </p>
                    </div>
                  </div>
                </div>
              )}

              <form onSubmit={handleSubmit} className="mt-6 space-y-5">
                <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="req-type"
                      className="block text-xs font-medium text-[var(--text-primary)]"
                    >
                      Request Type
                    </label>
                    <select
                      id="req-type"
                      value={requestType}
                      onChange={(e) => setRequestType(e.target.value as RequestType)}
                      className="mt-2 w-full rounded-sm border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-sm text-[var(--text-primary)] focus:border-[#D4A359] focus:outline-none"
                    >
                      <option value="removal">Photo Removal Request</option>
                      <option value="correction">Caption or Credit Correction</option>
                      <option value="download_permission">
                        Download Permission Request
                      </option>
                      <option value="general">General Archive Inquiry</option>
                    </select>
                  </div>

                  <div>
                    <label
                      htmlFor="req-photo"
                      className="block text-xs font-medium text-[var(--text-primary)]"
                    >
                      Referenced Photograph (Optional)
                    </label>
                    <select
                      id="req-photo"
                      value={selectedPhotoId}
                      onChange={(e) => setSelectedPhotoId(e.target.value)}
                      className="mt-2 w-full rounded-sm border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-sm text-[var(--text-primary)] focus:border-[#D4A359] focus:outline-none"
                    >
                      <option value="">General / Not specific to one plate</option>
                      {publicPhotographs.map((photo) => (
                        <option key={photo.id} value={photo.id}>
                          {photo.accessionNo} — {photo.title}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="req-name"
                      className="block text-xs font-medium text-[var(--text-primary)]"
                    >
                      Your Full Name
                    </label>
                    <input
                      id="req-name"
                      type="text"
                      value={requesterName}
                      onChange={(e) => setRequesterName(e.target.value)}
                      placeholder="e.g., Priya Solanki"
                      maxLength={120}
                      className="mt-2 w-full rounded-sm border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-secondary)]/50 focus:border-[#D4A359] focus:outline-none"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="req-role"
                      className="block text-xs font-medium text-[var(--text-primary)]"
                    >
                      Affiliation
                    </label>
                    <select
                      id="req-role"
                      value={requesterRole}
                      onChange={(e) => setRequesterRole(e.target.value)}
                      className="mt-2 w-full rounded-sm border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-sm text-[var(--text-primary)] focus:border-[#D4A359] focus:outline-none"
                    >
                      <option value="Student">Current Student</option>
                      <option value="Alumni">Alumni</option>
                      <option value="Parent / Guardian">Parent or Guardian</option>
                      <option value="Faculty / Staff">Faculty or Staff</option>
                      <option value="Photographer">Event Photographer</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="req-email"
                    className="block text-xs font-medium text-[var(--text-primary)]"
                  >
                    Contact Email
                  </label>
                  <input
                    id="req-email"
                    type="email"
                    value={contactEmail}
                    onChange={(e) => setContactEmail(e.target.value)}
                    placeholder="you@example.com"
                    maxLength={160}
                    className="mt-2 w-full rounded-sm border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-secondary)]/50 focus:border-[#D4A359] focus:outline-none"
                  />
                </div>

                <div>
                  <label
                    htmlFor="req-details"
                    className="block text-xs font-medium text-[var(--text-primary)]"
                  >
                    Request Details
                  </label>
                  <textarea
                    id="req-details"
                    rows={4}
                    value={details}
                    onChange={(e) => setDetails(e.target.value)}
                    placeholder="Explain the correction needed, privacy concern, or permission request..."
                    maxLength={2000}
                    className="mt-2 w-full rounded-sm border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-secondary)]/50 focus:border-[#D4A359] focus:outline-none"
                  />
                </div>

                {error && (
                  <p role="alert" className="text-xs font-medium text-amber-400">
                    {error}
                  </p>
                )}

                <div className="pt-2">
                  <button
                    type="submit"
                    disabled={submitting}
                    className="cursor-pointer rounded-sm bg-[var(--btn-primary-bg)] px-6 py-3 text-sm font-semibold text-[var(--btn-primary-text)] transition-colors duration-150 hover:bg-[#E2B46A] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#D4A359] disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    {submitting ? 'Submitting Request...' : 'Submit Archive Request'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
