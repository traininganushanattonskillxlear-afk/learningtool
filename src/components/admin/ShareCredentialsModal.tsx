import { Check, CheckCircle2, Copy, KeyRound, Loader2, Mail, MessageCircle, Phone, Save, ShieldCheck, X } from 'lucide-react';
import { useState } from 'react';
import {
  buildCredentialsShareMessage,
  buildWhatsAppHref,
  changeUserPasswordByAdmin,
  copyToClipboard,
  getAppLoginUrl,
  getStudentLoginUrl,
  INSTITUTION_NAME,
  sendPasswordResetToUser,
  verifyUserCredentialsByAdmin,
} from '../../lib/adminUserProvisioning.ts';
import type { UserProfile } from '../../types/curriculum.ts';

interface ShareCredentialsModalProps {
  user: UserProfile;
  classNameLabel: string;
  registerNumber?: string;
  schoolName?: string;
  username?: string;
  phone?: string;
  sessionPassword?: string;
  isAdmin?: boolean;
  onSavePhone?: (phone: string) => Promise<void> | void;
  onSaveDetails?: (details: { schoolName: string; phone: string }) => Promise<void> | void;
  onSavePassword?: (password: string) => void;
  onClose: () => void;
}

export function ShareCredentialsModal({
  user,
  classNameLabel,
  registerNumber,
  schoolName = '',
  username,
  phone = '',
  sessionPassword,
  isAdmin = true,
  onSavePhone,
  onSaveDetails,
  onSavePassword,
  onClose,
}: ShareCredentialsModalProps) {
  const isStudent = user.role !== 'teacher' && user.role !== 'admin' && user.role !== 'super_admin';
  const loginUrl = isStudent ? getStudentLoginUrl() : getAppLoginUrl();
  const [schoolInput, setSchoolInput] = useState(schoolName);
  const [phoneInput, setPhoneInput] = useState(phone);
  const [verifiedPassword, setVerifiedPassword] = useState(sessionPassword || '');
  const [passwordInput, setPasswordInput] = useState(sessionPassword || '');
  const [passwordBusy, setPasswordBusy] = useState(false);
  const [savingDetails, setSavingDetails] = useState(false);
  const [copied, setCopied] = useState(false);
  const [sendingReset, setSendingReset] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const trimmedPassInput = passwordInput.trim();
  const isPasswordChanged = trimmedPassInput !== verifiedPassword;

  // Always share the verified/actual password (never an unsaved/unverified draft)
  const shareMessage = buildCredentialsShareMessage({
    name: user.name,
    email: user.email,
    username,
    registerNumber,
    schoolName: schoolInput.trim() || undefined,
    password: verifiedPassword || undefined,
    className: classNameLabel,
    role: user.role,
    loginUrl,
  });

  const waHref = buildWhatsAppHref(shareMessage, phoneInput);
  const mailHref = `mailto:${encodeURIComponent(user.email)}?subject=${encodeURIComponent('Your nattonskillxjunior Login Details')}&body=${encodeURIComponent(shareMessage)}`;

  const canSaveDetails = Boolean(onSaveDetails || onSavePhone);
  const hasDetailChanges =
    schoolInput.trim() !== schoolName.trim() || phoneInput.trim() !== phone.trim();

  const handleVerifyOrUpdatePassword = async () => {
    setNotice(null);
    setErrorMsg(null);
    if (!trimmedPassInput) {
      setErrorMsg('Enter the student’s password first.');
      return;
    }
    if (trimmedPassInput.length < 6) {
      setErrorMsg('Password must be at least 6 characters.');
      return;
    }

    setPasswordBusy(true);
    try {
      if (verifiedPassword && verifiedPassword !== trimmedPassInput) {
        // Admin is changing an existing student's real Firebase Auth password
        await changeUserPasswordByAdmin({
          email: user.email,
          currentPassword: verifiedPassword,
          newPassword: trimmedPassInput,
        });
        setVerifiedPassword(trimmedPassInput);
        setPasswordInput(trimmedPassInput);
        onSavePassword?.(trimmedPassInput);
        setNotice(`Actual login password updated to "${trimmedPassInput}" and synced into WhatsApp message.`);
      } else {
        // Verify entered password directly against Firebase Auth before saving/sharing
        await verifyUserCredentialsByAdmin({
          email: user.email,
          password: trimmedPassInput,
        });
        setVerifiedPassword(trimmedPassInput);
        setPasswordInput(trimmedPassInput);
        onSavePassword?.(trimmedPassInput);
        setNotice('Verified! This matches the student’s actual login password and is ready to share.');
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not verify or update student password.');
    } finally {
      setPasswordBusy(false);
    }
  };

  const handleSaveDetails = async () => {
    if (!canSaveDetails) return;
    setSavingDetails(true);
    setNotice(null);
    setErrorMsg(null);
    try {
      if (onSaveDetails) {
        await onSaveDetails({
          schoolName: schoolInput.trim(),
          phone: phoneInput.trim(),
        });
      } else if (onSavePhone) {
        await onSavePhone(phoneInput.trim());
      }
      setNotice('Student details saved across all devices.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not save student details.');
    } finally {
      setSavingDetails(false);
    }
  };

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
      <div className="bg-white border border-slate-200 rounded-2xl shadow-2xl w-full max-w-lg max-h-[92vh] overflow-y-auto">
        <div className="px-5 py-4 bg-[#0B1B4A] text-white flex items-center justify-between gap-3 sticky top-0 z-10">
          <div className="flex items-center gap-3 min-w-0">
            <img
              src="/assets/aistudio/skillx_junior_aa8762b5.png"
              alt={INSTITUTION_NAME}
              referrerPolicy="no-referrer"
              className="h-10 w-auto rounded-md bg-white px-1.5 py-1 object-contain shrink-0"
            />
            <div className="min-w-0">
              <h3 className="font-display text-base font-bold truncate">Share Login Details</h3>
              <p className="text-xs text-slate-300 truncate">
                {user.name}
                {registerNumber ? ` (${registerNumber})` : ''} · {classNameLabel}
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
            <div className="flex justify-between gap-2">
              <span className="text-slate-500">Institution</span>
              <span className="font-semibold text-[#0B1B4A]">{INSTITUTION_NAME}</span>
            </div>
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
              <span className="text-slate-500">{isStudent ? 'Student Portal' : 'Login URL'}</span>
              <span className="font-mono text-[#0B1B4A] truncate">{loginUrl}</span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-slate-500">Username</span>
              <span className="font-mono text-[#0B1B4A] font-semibold">{username || user.email}</span>
            </div>
            <div className="pt-2 mt-2 border-t border-slate-200 space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label className="text-[11px] font-medium text-slate-600">
                  Actual Login Password
                </label>
                {verifiedPassword && !isPasswordChanged && (
                  <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-emerald-700">
                    <CheckCircle2 className="w-3 h-3" />
                    Verified
                  </span>
                )}
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={passwordInput}
                  onChange={(e) => setPasswordInput(e.target.value)}
                  placeholder={verifiedPassword ? 'Enter new password to change' : 'Enter actual student password'}
                  className="flex-1 px-2.5 py-1.5 text-xs font-mono bg-white border border-slate-200 rounded-lg text-[#0284C7] font-semibold focus:outline-none focus:ring-2 focus:ring-[#0284C7]/30"
                />
                {isStudent && isAdmin && (
                  <button
                    type="button"
                    onClick={() => void handleVerifyOrUpdatePassword()}
                    disabled={passwordBusy || !trimmedPassInput || (!isPasswordChanged && Boolean(verifiedPassword))}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold bg-[#0B1B4A] text-white rounded-lg hover:bg-[#132866] cursor-pointer disabled:opacity-40 whitespace-nowrap"
                  >
                    {passwordBusy ? (
                      <Loader2 className="w-3 h-3 animate-spin" />
                    ) : verifiedPassword && isPasswordChanged ? (
                      <KeyRound className="w-3 h-3" />
                    ) : (
                      <ShieldCheck className="w-3 h-3" />
                    )}
                    {verifiedPassword && isPasswordChanged ? 'Update Real' : 'Verify'}
                  </button>
                )}
              </div>
              {verifiedPassword && !isPasswordChanged ? (
                <p className="text-[10px] text-emerald-700">
                  Actual password verified — included automatically in WhatsApp, Copy &amp; Email. Edit above and click <strong>Update Real</strong> to change it.
                </p>
              ) : verifiedPassword && isPasswordChanged ? (
                <p className="text-[10px] text-amber-700">
                  Click <strong>Update Real</strong> to actually change this student’s login password and update the WhatsApp message below.
                </p>
              ) : (
                <p className="text-[10px] text-amber-700">
                  Enter the student’s actual password and click <strong>Verify</strong> so it is confirmed against login before sharing.
                </p>
              )}
            </div>
            {isStudent && onSaveDetails && (
              <div className="pt-2 mt-2 border-t border-slate-200">
                <label className="block text-[11px] font-medium text-slate-600 mb-1">
                  School Name
                </label>
                <input
                  type="text"
                  value={schoolInput}
                  onChange={(e) => setSchoolInput(e.target.value)}
                  placeholder="Enter school name"
                  className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg text-[#0B1B4A] focus:outline-none focus:ring-2 focus:ring-[#0284C7]/30"
                />
              </div>
            )}
            <div className="pt-2 mt-2 border-t border-slate-200">
              <label className="flex items-center gap-1.5 text-[11px] font-medium text-slate-600 mb-1">
                <Phone className="w-3 h-3 text-emerald-600" />
                Student / Parent WhatsApp Number
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="tel"
                  value={phoneInput}
                  onChange={(e) => setPhoneInput(e.target.value)}
                  placeholder="e.g., 9876543210 or +91 98765 43210"
                  className="flex-1 px-2.5 py-1.5 text-xs font-mono bg-white border border-slate-200 rounded-lg text-[#0B1B4A] focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
                />
                {canSaveDetails && (
                  <button
                    type="button"
                    onClick={() => void handleSaveDetails()}
                    disabled={savingDetails || !hasDetailChanges}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold bg-white border border-slate-200 text-[#0B1B4A] rounded-lg hover:bg-slate-100 cursor-pointer disabled:opacity-40"
                  >
                    {savingDetails ? <Loader2 className="w-3 h-3 animate-spin" /> : <Save className="w-3 h-3" />}
                    Save
                  </button>
                )}
              </div>
              <p className="text-[10px] text-slate-500 mt-1">
                10-digit numbers automatically use +91 for WhatsApp.
              </p>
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

          {isAdmin && !verifiedPassword && (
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
