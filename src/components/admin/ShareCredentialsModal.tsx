import { Check, Copy, KeyRound, Loader2, Mail, MessageCircle, X } from 'lucide-react';
import { useState } from 'react';
import {
  buildCredentialsShareMessage,
  copyToClipboard,
  getAppLoginUrl,
  sendPasswordResetToUser,
} from '../../lib/adminUserProvisioning.ts';
import type { UserProfile } from '../../types/curriculum.ts';

interface ShareCredentialsModalProps {
  user: UserProfile;
  classNameLabel: string;
  registerNumber?: string;
  schoolName?: string;
  username?: string;
  sessionPassword?: string;
  isAdmin?: boolean;
  onClose: () => void;
}

export function ShareCredentialsModal({
  user,
  classNameLabel,
  registerNumber,
  schoolName,
  username,
  sessionPassword,
  isAdmin = true,
  onClose,
}: ShareCredentialsModalProps) {
  const [copied, setCopied] = useState(false);
  const [sendingReset, setSendingReset] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const shareMessage = buildCredentialsShareMessage({
    name: user.name,
    email: user.email,
    username,
    registerNumber,
    schoolName,
    password: sessionPassword,
    className: classNameLabel,
    role: user.role,
  });

  const waHref = `https://wa.me/?text=${encodeURIComponent(shareMessage)}`;
  const mailHref = `mailto:${encodeURIComponent(user.email)}?subject=${encodeURIComponent('Your NATTON SkillX Junior Login Details')}&body=${encodeURIComponent(shareMessage)}`;

  const handleCopy = async () => {
    const ok = await copyToClipboard(shareMessage);
    if (ok) {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  const handleSendReset = async () => {
    setSendingReset(true);
    setNotice(null);
    setErrorMsg(null);
    try {
      await sendPasswordResetToUser(user.email);
      setNotice(`Password reset link sent to ${user.email}.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not send reset email.');
    } finally {
      setSendingReset(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white border border-slate-200 rounded-2xl shadow-2xl w-full max-w-lg overflow-hidden">
        <div className="px-5 py-4 bg-[#0B1B4A] text-white flex items-center justify-between gap-3">
          <div>
            <h3 className="font-display text-base font-bold">Share Login Details</h3>
            <p className="text-xs text-slate-300">
              {user.name}
              {registerNumber ? ` (${registerNumber})` : ''} · {classNameLabel}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 text-slate-300 hover:text-white cursor-pointer"
            aria-label="Close modal"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {notice && (
            <div className="bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs px-3 py-2.5 rounded-lg">
              {notice}
            </div>
          )}
          {errorMsg && (
            <div className="bg-red-50 border border-red-200 text-red-800 text-xs px-3 py-2.5 rounded-lg">
              {errorMsg}
            </div>
          )}

          <div className="bg-[#F8FAFC] border border-slate-200 rounded-xl p-4 space-y-2 text-xs">
            {registerNumber && (
              <div className="flex justify-between gap-2">
                <span className="text-slate-500">Register No.</span>
                <span className="font-mono font-bold text-[#0284C7]">{registerNumber}</span>
              </div>
            )}
            {schoolName && (
              <div className="flex justify-between gap-2">
                <span className="text-slate-500">School</span>
                <span className="font-medium text-[#0B1B4A]">{schoolName}</span>
              </div>
            )}
            <div className="flex justify-between gap-2">
              <span className="text-slate-500">Login URL</span>
              <span className="font-mono text-[#0B1B4A] truncate">{getAppLoginUrl()}</span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-slate-500">Username</span>
              <span className="font-mono text-[#0B1B4A] font-semibold">{username || user.email}</span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-slate-500">Password</span>
              <span className="font-mono text-[#0284C7] font-semibold">
                {sessionPassword || 'Hidden (Admin can change password)'}
              </span>
            </div>
          </div>

          <textarea
            readOnly
            rows={7}
            value={shareMessage}
            className="w-full p-3 text-xs font-mono bg-white border border-slate-200 rounded-xl text-slate-700"
          />

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void handleCopy()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-[#0B1B4A] text-white rounded-lg hover:bg-[#132866] cursor-pointer"
            >
              {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              {copied ? 'Copied!' : 'Copy Message'}
            </button>
            <a
              href={waHref}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-emerald-600 text-white rounded-lg hover:bg-emerald-700"
            >
              <MessageCircle className="w-3.5 h-3.5" />
              WhatsApp
            </a>
            <a
              href={mailHref}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-[#00A8E8] text-white rounded-lg hover:bg-[#0284C7]"
            >
              <Mail className="w-3.5 h-3.5" />
              Email
            </a>
          </div>

          {isAdmin && !sessionPassword && (
            <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-3">
              <span className="text-[11px] text-slate-500">
                Send password reset email (Admin only):
              </span>
              <button
                type="button"
                onClick={() => void handleSendReset()}
                disabled={sendingReset}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-slate-200 bg-white text-[#0B1B4A] rounded-lg hover:bg-slate-50 cursor-pointer disabled:opacity-50"
              >
                {sendingReset ? (
                  <Loader2 className="w-3 h-3 animate-spin" />
                ) : (
                  <KeyRound className="w-3 h-3 text-[#F15A29]" />
                )}
                Send Reset Email
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
