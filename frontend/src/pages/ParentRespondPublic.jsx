import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ShieldCheck, CheckCircle2, Loader2, AlertCircle } from 'lucide-react';
import { parentApi } from '../api/endpoints.js';
import { extractApiError } from '../api/client.js';
import { formatDate, formatEnumLabel, formatTime12h } from '../utils/formatters.js';

export function ParentRespondPublic() {
  const [searchParams] = useSearchParams();
  const token = searchParams.get('token') || '';

  const [loading, setLoading] = useState(true);
  const [context, setContext] = useState(null);
  const [error, setError] = useState('');

  const [responseType, setResponseType] = useState('');
  const [responseMessage, setResponseMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);

  useEffect(() => {
    if (!token) {
      setError('Response link is missing a valid token.');
      setLoading(false);
      return;
    }
    let active = true;
    parentApi
      .getContext(token)
      .then(({ data }) => {
        if (!active) return;
        const ctx = data?.data;
        setContext(ctx);
        if (ctx?.alreadyResponded) {
          setSubmitted(true);
        } else if (ctx?.options?.[0]?.key) {
          setResponseType(ctx.options[0].key);
        }
      })
      .catch((err) => {
        if (!active) return;
        setError(extractApiError(err, 'Invalid or expired response link.').message);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [token]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      await parentApi.submitResponse({
        token,
        responseType,
        responseMessage: responseMessage.trim() || null,
      });
      setSubmitted(true);
    } catch (err) {
      setError(extractApiError(err).message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-slate-50 px-4 py-10">
      <div className="mb-6 flex items-center gap-2.5">
        <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-600 text-white">
          <ShieldCheck className="h-5 w-5" />
        </div>
        <span className="font-display text-lg font-extrabold text-slate-900">AttendAlert</span>
      </div>

      <div className="w-full max-w-lg rounded-3xl border border-slate-200 bg-white p-7 shadow-xl shadow-slate-900/5">
        {loading ? (
          <div className="flex flex-col items-center gap-3 py-12">
            <Loader2 className="h-7 w-7 animate-spin text-indigo-600" />
            <p className="text-sm text-slate-500">Loading attendance alert…</p>
          </div>
        ) : error && !context ? (
          <div className="py-8 text-center">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-rose-100 text-rose-600">
              <AlertCircle className="h-6 w-6" />
            </div>
            <h2 className="mt-4 text-lg font-bold text-slate-900">Link Unavailable</h2>
            <p className="mt-2 text-sm text-slate-600">{error}</p>
          </div>
        ) : submitted ? (
          <div className="py-8 text-center">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-emerald-100 text-emerald-600">
              <CheckCircle2 className="h-6 w-6" />
            </div>
            <h2 className="mt-4 text-xl font-bold text-slate-900">Response Recorded</h2>
            <p className="mt-2 text-sm text-slate-600">
              Thank you. Your response for <strong>{context?.studentName}</strong> has been shared
              with the tuition centre.
            </p>
            {context?.existingResponse && (
              <div className="mt-4 rounded-xl bg-slate-50 p-3 text-left text-xs text-slate-600">
                <p>
                  <strong>Selection:</strong> {formatEnumLabel(context.existingResponse.responseType)}
                </p>
                {context.existingResponse.responseMessage && (
                  <p className="mt-1">
                    <strong>Message:</strong> {context.existingResponse.responseMessage}
                  </p>
                )}
              </div>
            )}
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-5">
            <div>
              <h1 className="text-xl font-bold text-slate-900">Absence Notification Reply</h1>
              <div className="mt-3 rounded-xl bg-indigo-50/70 p-4 text-sm text-slate-700">
                <p className="font-semibold text-slate-900">
                  {context?.studentName} ({context?.className})
                </p>
                <p className="mt-0.5 text-xs text-slate-600">
                  {context?.batchName} · {formatDate(context?.date)} ·{' '}
                  {formatTime12h(context?.scheduledTime)}
                </p>
              </div>
            </div>

            {error && (
              <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-medium text-rose-700">
                {error}
              </div>
            )}

            <div className="space-y-2">
              <p className="text-sm font-semibold text-slate-800">Select your response:</p>
              {(context?.options || []).map((opt) => (
                <label
                  key={opt.key}
                  className={`flex cursor-pointer items-center gap-3 rounded-xl border px-4 py-3 text-sm transition ${
                    responseType === opt.key
                      ? 'border-indigo-500 bg-indigo-50/70 font-medium text-indigo-900'
                      : 'border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  <input
                    type="radio"
                    name="responseType"
                    value={opt.key}
                    checked={responseType === opt.key}
                    onChange={(e) => setResponseType(e.target.value)}
                    className="h-4 w-4 text-indigo-600"
                  />
                  <span>{opt.label}</span>
                </label>
              ))}
            </div>

            <div>
              <label className="mb-1.5 block text-sm font-medium text-slate-700">
                Additional message {responseType === 'OTHER' ? '*' : '(optional)'}
              </label>
              <textarea
                rows={3}
                required={responseType === 'OTHER'}
                value={responseMessage}
                onChange={(e) => setResponseMessage(e.target.value)}
                placeholder="Write a note for the teacher…"
                className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20"
              />
            </div>

            <button
              type="submit"
              disabled={submitting || !responseType}
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-3 text-sm font-semibold text-white transition hover:bg-indigo-700 disabled:opacity-60"
            >
              {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
              Submit Response
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
