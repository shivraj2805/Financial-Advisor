import React, { useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { Sparkles, Send, ShieldCheck, AlertTriangle } from 'lucide-react';
import { mutualFundApi } from '../../services/mutualFundApi';

const PRESET_QUESTIONS = [
  'Why does this fund match my preferences?',
  'Explain its historical returns',
  'What is its Riskometer and major risks?',
  'Explain its expense ratio',
  'Explain historical SIP XIRR vs CAGR',
  'What should I examine before investing?'
];

const AiFundAssistantPanel = ({
  schemeCode,
  schemeName,
  compareCandidates = [],
  preferences = null
}) => {
  const [question, setQuestion] = useState(PRESET_QUESTIONS[1]);
  const [compareSchemeCode, setCompareSchemeCode] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState(null);

  const askGemini = async (qText) => {
    const trimmed = (qText || question).trim();
    if (!trimmed) return;
    setLoading(true);
    setError('');
    try {
      const res = await mutualFundApi.getAiExplanation({
        schemeCode,
        compareSchemeCode: compareSchemeCode || null,
        question: trimmed,
        preferences
      });
      if (res.success) {
        setResult(res.data);
      } else {
        setError(res.error || 'Failed to get AI explanation');
      }
    } catch (err) {
      setError(
        err.response?.data?.error ||
          'Gemini AI explanation service unavailable. Verify GEMINI_API_KEY and try again.'
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="bg-gradient-to-br from-purple-50 via-white to-blue-50 border border-purple-200 rounded-xl p-4 sm:p-6 space-y-4 shadow-sm">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
        <div className="flex items-start gap-2.5">
          <div className="p-2 rounded-lg bg-purple-100 text-purple-700 shrink-0">
            <Sparkles className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-base sm:text-lg font-bold text-gray-900">
              AI Fund Intelligence (Gemini)
            </h3>
            <p className="text-xs text-gray-600">
              Explains verified NAV, returns, SIP XIRR, risk metrics, and missing/stale disclosures for{' '}
              <strong>{schemeName || `#${schemeCode}`}</strong>.
            </p>
          </div>
        </div>
      </div>

      {/* Preset Quick Questions */}
      <div className="flex flex-wrap gap-1.5">
        {PRESET_QUESTIONS.map((q) => (
          <button
            key={q}
            type="button"
            onClick={() => {
              setQuestion(q);
              askGemini(q);
            }}
            className="text-xs px-2.5 py-1.5 rounded-full bg-white border border-purple-200 text-purple-800 hover:bg-purple-100 transition-colors"
          >
            {q}
          </button>
        ))}
      </div>

      {/* Optional Compare-With Scheme + Custom Question */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-2.5">
        {compareCandidates.length > 0 && (
          <select
            value={compareSchemeCode}
            onChange={(e) => setCompareSchemeCode(e.target.value)}
            aria-label="Optional second scheme to compare"
            className="px-3 py-2 border border-purple-200 rounded-lg text-xs bg-white"
          >
            <option value="">No comparison scheme</option>
            {compareCandidates
              .filter((c) => c.schemeCode !== schemeCode)
              .map((c) => (
                <option key={c.schemeCode} value={c.schemeCode}>
                  Compare: {c.schemeName.slice(0, 40)} (#{c.schemeCode})
                </option>
              ))}
          </select>
        )}

        <div
          className={`flex gap-2 ${
            compareCandidates.length > 0 ? 'md:col-span-3' : 'md:col-span-4'
          }`}
        >
          <input
            type="text"
            maxLength={500}
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder="Ask about historical returns, SIP XIRR, risks, or comparison..."
            className="flex-1 px-3 py-2 border border-purple-200 rounded-lg text-sm bg-white"
          />
          <button
            type="button"
            disabled={loading || !question.trim()}
            onClick={() => askGemini(question)}
            className="inline-flex items-center gap-1.5 bg-purple-600 hover:bg-purple-700 disabled:bg-purple-300 text-white px-4 py-2 rounded-lg text-sm font-semibold shrink-0"
          >
            <Send className="w-4 h-4" />
            {loading ? 'Asking...' : 'Ask Gemini'}
          </button>
        </div>
      </div>

      {error && (
        <div className="bg-red-50 border border-red-200 text-red-700 rounded-lg p-3 text-xs sm:text-sm">
          {error}
        </div>
      )}

      {result && (
        <div className="bg-white border border-purple-100 rounded-xl p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-gray-100 text-xs">
            <span className="inline-flex items-center gap-1.5 text-emerald-700 font-medium">
              <ShieldCheck className="w-4 h-4" />
              Backend-verified context (#{result.verifiedContext?.schemeCode},{' '}
              {result.verifiedContext?.observationsCount || 0} NAV observations)
            </span>
            {result.dataFreshness?.isStale && (
              <span className="inline-flex items-center gap-1 text-amber-700 font-medium">
                <AlertTriangle className="w-3.5 h-3.5" />
                Stale NAV ({result.dataFreshness.isoDate || 'unavailable'})
              </span>
            )}
          </div>

          <div className="prose prose-sm max-w-none text-gray-800">
            <ReactMarkdown remarkPlugins={[remarkGfm]}>{result.explanation}</ReactMarkdown>
          </div>

          <p className="text-[11px] text-gray-500 pt-2 border-t border-gray-100">
            {result.complianceNotice}
          </p>
        </div>
      )}
    </div>
  );
};

export default AiFundAssistantPanel;
