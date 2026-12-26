import { Check, Copy, Eye, EyeOff, KeyRound, Loader2, Mail, MessageCircle, RefreshCw, X } from 'lucide-react';
import { useState } from 'react';
import {
  buildCredentialsShareMessage,
  buildWhatsAppHref,
  changeUserPasswordByAdmin,
  copyToClipboard,
  generateSecurePassword,
  getStudentLoginUrl,
  sendPasswordResetToUser,
} from '../../lib/adminUserProvisioning.ts';

interface ChangePasswordModalProps {
  studentName: string;
  registerNumber?: string;
  schoolName?: string;
  classNameLabel?: string;
  phone?: string;
  username?: string;
  email: string;
  knownCurrentPassword?: string;
  onClose: () => void;
  onPasswordChanged: (newPassword: string) => void;
}

export function ChangePasswordModal({
  studentName,
  registerNumber,
  schoolName,
  classNameLabel = 'Class 4',
  phone,
  username,
  email,
  knownCurrentPassword = '',
  onClose,
  onPasswordChanged,
}: ChangePasswordModalProps) {
  const [currentPassword, setCurrentPassword] = useState(knownCurrentPassword);
  const [newPassword, setNewPassword] = useState(generateSecurePassword);
  const [updatedPassword, setUpdatedPassword] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [showPasswords, setShowPasswords] = useState(true);
  const [saving, setSaving] = useState(false);
  const [sendingReset, setSendingReset] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleUpdate = async () => {
    setErrorMsg(null);
    setNotice(null);
    const trimmedCurrent = currentPassword.trim();
    const trimmedNext = newPassword.trim();
    if (!trimmedCurrent) {
      setErrorMsg('Enter the student’s current password to update it directly, or use Send Reset Email below.');
      return;
    }
    if (trimmedNext.length < 6) {
      setErrorMsg('New password must be at least 6 characters.');
      return;
    }
    setSaving(true);
    try {
      await changeUserPasswordByAdmin({
        email,
        currentPassword: trimmedCurrent,
        newPassword: trimmedNext,
      });
      setCurrentPassword(trimmedNext);
      setUpdatedPassword(trimmedNext);
      onPasswordChanged(trimmedNext);
      setNotice(`Actual login password updated for ${studentName}! Share the new password below.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not update password.');
    } finally {
      setSaving(false);
    }
  };

  const handleSendReset = async () => {
    setErrorMsg(null);
    setNotice(null);
    setSendingReset(true);
    try {
      await sendPasswordResetToUser(email);
      setNotice(`Password reset link sent to ${email}.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not send reset email.');
    } finally {
      setSendingReset(false);
    }
  };

  const shareMessage = updatedPassword
    ? buildCredentialsShareMessage({
        name: studentName,
        email,
        username: username || registerNumber,
        registerNumber,
        schoolName,
        password: updatedPassword,
        className: classNameLabel,
        role: 'student',
        loginUrl: getStudentLoginUrl(),
      })
    : '';

  const handleCopyUpdated = async () => {
    if (!shareMessage) return;
    const ok = await copyToClipboard(shareMessage);
    if (ok) {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white border border-slate-200 rounded-2xl shadow-2xl w-full max-w-md overflow-hidden">
        <div className="px-5 py-4 bg-[#0B1B4A] text-white flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <KeyRound className="w-5 h-5 text-[#00C2FF]" />
            <div>
              <h3 className="font-display text-base font-bold">Change Student Password</h3>
              <p className="text-xs text-slate-300">
                {studentName}
                {registerNumber ? ` · ${registerNumber}` : ''}
              </p>
            </div>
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
            <div className="bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs px-3.5 py-2.5 rounded-lg space-y-2">
              <p>{notice}</p>
              {updatedPassword && (
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => void handleCopyUpdated()}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold bg-[#0B1B4A] text-white rounded-md hover:bg-[#132866] cursor-pointer"
                  >
                    {copied ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                    {copied ? 'Copied!' : 'Copy New Login'}
                  </button>
                  <a
                    href={buildWhatsAppHref(shareMessage, phone)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold bg-emerald-600 text-white rounded-md hover:bg-emerald-700"
                  >
                    <MessageCircle className="w-3 h-3" />
                    Share on WhatsApp
                  </a>
                </div>
              )}
            </div>
          )}
          {errorMsg && (
            <div className="bg-red-50 border border-red-200 text-red-800 text-xs px-3.5 py-2.5 rounded-lg">
              {errorMsg}
            </div>
          )}

          <div className="bg-[#F8FAFC] border border-slate-200 rounded-xl px-4 py-3 text-xs space-y-1">
            <div className="flex justify-between gap-2">
              <span className="text-slate-500">Username</span>
              <span className="font-mono font-semibold text-[#0B1B4A]">{username || email}</span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-slate-500">Login Email</span>
              <span className="font-mono text-slate-600 truncate">{email}</span>
            </div>
          </div>

          <div className="space-y-3">
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-xs font-semibold text-[#0B1B4A]">Current Password</label>
                <button
                  type="button"
                  onClick={() => setShowPasswords((v) => !v)}
                  className="inline-flex items-center gap-1 text-[11px] text-slate-500 hover:text-[#0B1B4A] cursor-pointer"
                >
                  {showPasswords ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
                  {showPasswords ? 'Hide' : 'Show'}
                </button>
              </div>
              <input
                type={showPasswords ? 'text' : 'password'}
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                placeholder="Enter current password"
                className="w-full px-3 py-2 text-sm font-mono bg-[#F8FAFC] border border-slate-200 rounded-lg"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#0B1B4A] mb-1">
                New Easy Password (6+ chars)
              </label>
              <div className="flex items-center gap-1.5">
                <input
                  type={showPasswords ? 'text' : 'password'}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className="flex-1 px-3 py-2 text-sm font-mono bg-[#F8FAFC] border border-slate-200 rounded-lg"
                />
                <button
                  type="button"
                  onClick={() => setNewPassword(generateSecurePassword())}
                  className="p-2 border border-slate-200 rounded-lg bg-white text-slate-600 hover:text-[#0284C7] cursor-pointer"
                  title="Generate new easy password"
                >
                  <RefreshCw className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => void handleUpdate()}
            disabled={saving}
            className="w-full inline-flex items-center justify-center gap-2 py-2.5 bg-[#0B1B4A] text-white text-xs font-semibold rounded-lg hover:bg-[#132866] cursor-pointer disabled:opacity-50"
          >
            {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <KeyRound className="w-3.5 h-3.5" />}
            {saving ? 'Updating Password...' : 'Update Real Password (Admin Only)'}
          </button>

          <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-2">
            <span className="text-[11px] text-slate-500">
              Don’t have the current password?
            </span>
            <button
              type="button"
              onClick={() => void handleSendReset()}
              disabled={sendingReset}
              className="inline-flex items-center gap-1 px-3 py-1.5 text-[11px] font-medium border border-slate-200 bg-white text-[#0B1B4A] rounded-lg hover:bg-slate-50 cursor-pointer disabled:opacity-50"
            >
              {sendingReset ? <Loader2 className="w-3 h-3 animate-spin" /> : <Mail className="w-3 h-3 text-[#0284C7]" />}
              Send Reset Email
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
