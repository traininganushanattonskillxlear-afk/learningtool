import {
  Check,
  CheckCircle2,
  Copy,
  Download,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Mail,
  MessageCircle,
  Plus,
  RefreshCw,
  Share2,
  Trash2,
  UserPlus,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import {
  buildCredentialsShareMessage,
  copyToClipboard,
  createAccountByAdmin,
  generateSecurePassword,
  getAppLoginUrl,
  STUDENT_LOGIN_DOMAIN,
  usernameToAuthEmail,
  type ProvisionAccountResult,
} from '../../lib/adminUserProvisioning.ts';
import {
  formatRegisterNumber,
  getNextRegisterSequence,
  logAuditEvent,
  saveStudentDirectoryEntry,
} from '../../lib/curriculumService.ts';
import { mergeClassesWithDefaults } from '../../lib/classOptions.ts';
import type {
  ClassLevel,
  StudentDirectoryEntry,
  UserProfile,
} from '../../types/curriculum.ts';
import { ChangePasswordModal } from './ChangePasswordModal.tsx';
import { ShareCredentialsModal } from './ShareCredentialsModal.tsx';

interface RegisterRow {
  id: string;
  registerNumber: string;
  name: string;
  schoolName: string;
  classId: string;
  username: string;
  password: string;
}

interface StudentRegisterPanelProps {
  actor: UserProfile;
  isAdmin: boolean;
  classes: ClassLevel[];
  students: UserProfile[];
  directory: StudentDirectoryEntry[];
  directorySynced: boolean;
  sessionPasswords: Record<string, string>;
  onUpdateSessionPasswords: (patch: Record<string, string>) => void;
  onRefresh: () => Promise<void>;
}

function escapeCsvCell(val: unknown): string {
  return `"${String(val ?? '').replace(/"/g, '""')}"`;
}

export function StudentRegisterPanel({
  actor,
  isAdmin,
  classes,
  students,
  directory,
  directorySynced,
  sessionPasswords,
  onUpdateSessionPasswords,
  onRefresh,
}: StudentRegisterPanelProps) {
  const allClasses = useMemo(() => mergeClassesWithDefaults(classes), [classes]);
  const defaultClass = allClasses[0]?.id || 'class_4';
  const nextBaseSeq = useMemo(() => getNextRegisterSequence(directory), [directory]);

  const makeRow = (seq: number, classId: string, schoolName: string): RegisterRow => {
    const regNo = formatRegisterNumber(seq);
    return {
      id: `reg_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      registerNumber: regNo,
      name: '',
      schoolName,
      classId,
      username: regNo,
      password: generateSecurePassword(),
    };
  };

  const [entryMode, setEntryMode] = useState<'rows' | 'paste'>('rows');
  const [defaultSchoolName, setDefaultSchoolName] = useState(
    directory[directory.length - 1]?.schoolName || ''
  );
  const [defaultClassId, setDefaultClassId] = useState(defaultClass);
  const [rows, setRows] = useState<RegisterRow[]>(() => [
    makeRow(nextBaseSeq, defaultClass, directory[directory.length - 1]?.schoolName || ''),
  ]);
  const [pasteText, setPasteText] = useState('');
  const [showPasswords, setShowPasswords] = useState(true);
  const [registering, setRegistering] = useState(false);
  const [progressText, setProgressText] = useState('');
  const [lastResults, setLastResults] = useState<ProvisionAccountResult[] | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [classFilter, setClassFilter] = useState('all');
  const [shareTarget, setShareTarget] = useState<{
    user: UserProfile;
    dir?: StudentDirectoryEntry;
  } | null>(null);
  const [passwordTarget, setPasswordTarget] = useState<{
    uid: string;
    name: string;
    email: string;
    registerNumber?: string;
    username?: string;
  } | null>(null);

  const getClassName = (classId?: string) =>
    allClasses.find((c) => c.id === classId)?.className || classId || 'Class 4';

  const resequenceRows = (list: RegisterRow[], startSeq: number): RegisterRow[] =>
    list.map((r, idx) => {
      const regNo = formatRegisterNumber(startSeq + idx);
      const prevAuto = r.username === r.registerNumber || !r.username.trim();
      return {
        ...r,
        registerNumber: regNo,
        username: prevAuto ? regNo : r.username,
      };
    });

  useEffect(() => {
    setRows((prev) => resequenceRows(prev, nextBaseSeq));
  }, [nextBaseSeq]);

  const handleAddRows = (count: number) => {
    setRows((prev) => {
      const next = [
        ...prev,
        ...Array.from({ length: count }, (_, idx) =>
          makeRow(nextBaseSeq + prev.length + idx, defaultClassId, defaultSchoolName)
        ),
      ];
      return resequenceRows(next, nextBaseSeq);
    });
  };

  const handleRemoveRow = (id: string) => {
    setRows((prev) => {
      if (prev.length <= 1) return prev;
      return resequenceRows(prev.filter((r) => r.id !== id), nextBaseSeq);
    });
  };

  const handleUpdateRow = (id: string, patch: Partial<RegisterRow>) => {
    setRows((prev) => prev.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  };

  const handleApplyDefaults = () => {
    setRows((prev) =>
      prev.map((r) => ({
        ...r,
        classId: defaultClassId,
        schoolName: defaultSchoolName || r.schoolName,
      }))
    );
  };

  const handleParsePaste = () => {
    setErrorMsg(null);
    const lines = pasteText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    if (!lines.length) {
      setErrorMsg('Paste at least one student line first.');
      return;
    }
    const parsed: RegisterRow[] = lines.map((line, idx) => {
      const parts = line.split(/[,\t;]+/).map((p) => p.trim());
      const name = parts[0] || '';
      const schoolName = parts[1] || defaultSchoolName || '';
      const matchedClass = parts[2]
        ? allClasses.find((c) => c.className.toLowerCase() === parts[2].toLowerCase())?.id
        : undefined;
      const regNo = formatRegisterNumber(nextBaseSeq + idx);
      return {
        id: `reg_${Date.now()}_${idx}_${Math.random().toString(36).slice(2, 6)}`,
        registerNumber: regNo,
        name,
        schoolName,
        classId: matchedClass || defaultClassId,
        username: regNo,
        password: generateSecurePassword(),
      };
    });
    setRows(parsed);
    setEntryMode('rows');
  };

  const filledRows = rows.filter((r) => r.name.trim());

  const handleRegisterAll = async () => {
    setErrorMsg(null);
    setNotice(null);
    if (!filledRows.length) {
      setErrorMsg('Enter at least one student name to register.');
      return;
    }

    const prepared = filledRows.map((r, idx) => {
      const regNo = r.registerNumber.trim().toLowerCase() || formatRegisterNumber(nextBaseSeq + idx);
      const username = (r.username.trim().toLowerCase() || regNo).replace(/[^a-z0-9._-]/g, '');
      const schoolName = (r.schoolName.trim() || defaultSchoolName.trim() || 'SkillX Junior School').slice(0, 160);
      const password = r.password.trim().length >= 6 ? r.password.trim() : generateSecurePassword();
      const email = usernameToAuthEmail(username, STUDENT_LOGIN_DOMAIN);
      return {
        ...r,
        registerNumber: regNo,
        username,
        schoolName,
        password,
        email,
      };
    });

    setRegistering(true);
    const results: ProvisionAccountResult[] = [];
    const newPassMap: Record<string, string> = {};

    for (let i = 0; i < prepared.length; i += 1) {
      const item = prepared[i];
      setProgressText(`Registering ${item.registerNumber} — ${item.name} (${i + 1}/${prepared.length})...`);
      const res = await createAccountByAdmin({
        name: item.name,
        email: item.email,
        password: item.password,
        classId: item.classId,
        role: 'student',
        sendVerification: false,
      });

      if (res.success && res.uid) {
        await saveStudentDirectoryEntry({
          uid: res.uid,
          registerNumber: item.registerNumber,
          name: item.name,
          schoolName: item.schoolName,
          classId: item.classId,
          username: item.username,
          email: item.email,
          createdBy: actor.uid,
        });
        newPassMap[res.uid] = item.password;
      }

      results.push({
        ...res,
        registerNumber: item.registerNumber,
        schoolName: item.schoolName,
        username: item.username,
      });
    }

    const succeeded = results.filter((r) => r.success);
    if (succeeded.length > 0) {
      onUpdateSessionPasswords(newPassMap);
      await logAuditEvent({
        actorId: actor.uid,
        actorName: actor.name,
        action: 'students_registered',
        targetType: 'user',
        targetId: `${succeeded.length}_students`,
        summary: `Registered ${succeeded.length} student(s): ${succeeded.map((s) => s.registerNumber).join(', ')}`,
      }).catch(() => undefined);
      await onRefresh();
    }

    setLastResults(results);
    setRegistering(false);
    setProgressText('');

    const nextSeqAfter = nextBaseSeq + succeeded.length;
    setRows([makeRow(nextSeqAfter, defaultClassId, defaultSchoolName)]);

    if (succeeded.length > 0) {
      setNotice(
        `Registered ${succeeded.length} student${succeeded.length === 1 ? '' : 's'}! Share their Username & Password below.`
      );
    }
    if (succeeded.length < results.length) {
      setErrorMsg(`${results.length - succeeded.length} student row(s) could not be created. See details below.`);
    }
  };

  // Merge student directory with existing user profiles so older students also appear cleanly
  const combinedStudents = useMemo(() => {
    const dirByUid = new Map<string, StudentDirectoryEntry>();
    for (const d of directory) dirByUid.set(d.uid, d);

    const rowsMap = new Map<string, { user: UserProfile; dir?: StudentDirectoryEntry }>();
    for (const u of students) {
      rowsMap.set(u.uid, { user: u, dir: dirByUid.get(u.uid) });
    }
    for (const d of directory) {
      if (!rowsMap.has(d.uid)) {
        rowsMap.set(d.uid, {
          user: {
            uid: d.uid,
            name: d.name,
            email: d.email,
            role: 'student',
            classId: d.classId,
            status: 'active',
          },
          dir: d,
        });
      }
    }

    return Array.from(rowsMap.values())
      .filter(({ user, dir }) => {
        if (classFilter !== 'all' && (user.classId || dir?.classId || 'class_4') !== classFilter) {
          return false;
        }
        if (searchQuery.trim()) {
          const q = searchQuery.trim().toLowerCase();
          return `${dir?.registerNumber || ''} ${user.name} ${dir?.schoolName || ''} ${dir?.username || ''} ${user.email}`
            .toLowerCase()
            .includes(q);
        }
        return true;
      })
      .sort((a, b) => {
        const ra = a.dir?.registerNumber || 'zzz';
        const rb = b.dir?.registerNumber || 'zzz';
        return ra.localeCompare(rb, undefined, { numeric: true });
      });
  }, [students, directory, classFilter, searchQuery]);

  const handleCopyCredentials = async (key: string, message: string) => {
    const ok = await copyToClipboard(message);
    if (ok) {
      setCopiedKey(key);
      setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 2000);
    }
  };

  const handleExportCsv = () => {
    const loginUrl = getAppLoginUrl();
    const headers = ['Register No.', 'Name', 'School Name', 'Class', 'Username', 'Login Email', 'Login URL'];
    const csvRows = combinedStudents.map(({ user, dir }) => [
      dir?.registerNumber || '',
      user.name,
      dir?.schoolName || '',
      getClassName(user.classId || dir?.classId),
      dir?.username || user.email,
      user.email,
      loginUrl,
    ]);
    const csv = [headers, ...csvRows].map((row) => row.map(escapeCsvCell).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `skillx_student_register_${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const handleExportLastBatchCsv = () => {
    if (!lastResults) return;
    const loginUrl = getAppLoginUrl();
    const headers = ['Register No.', 'Name', 'School Name', 'Class', 'Username', 'Password', 'Login URL', 'Status'];
    const csvRows = lastResults.map((r) => [
      r.registerNumber || '',
      r.name,
      r.schoolName || '',
      getClassName(r.classId),
      r.username || r.email,
      r.success ? r.password : '',
      loginUrl,
      r.success ? 'Registered' : `Failed: ${r.error || 'Error'}`,
    ]);
    const csv = [headers, ...csvRows].map((row) => row.map(escapeCsvCell).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `skillx_new_student_logins_${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  return (
    <div className="space-y-6">
      {!directorySynced && (
        <div className="bg-amber-50 border border-amber-200 text-amber-900 text-xs px-4 py-3 rounded-xl">
          Student Register details (Register No. &amp; School Name) are saved in this browser. Deploy the updated <strong>firestore.rules</strong> file to your Firebase project to sync them across all devices.
        </div>
      )}
      {notice && (
        <div className="bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm px-4 py-3 rounded-lg">
          {notice}
        </div>
      )}
      {errorMsg && (
        <div className="bg-red-50 border border-red-200 text-red-800 text-sm px-4 py-3 rounded-lg">
          {errorMsg}
        </div>
      )}

      {/* Registration Card */}
      <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
        <div className="px-6 py-4 bg-[#0B1B4A] text-white flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-lg font-bold flex items-center gap-2">
              <UserPlus className="w-5 h-5 text-[#00C2FF]" />
              Student Register (Auto ID: {formatRegisterNumber(nextBaseSeq)}+)
            </h2>
            <p className="text-xs text-slate-300 mt-0.5">
              Register students with Name, Class &amp; School Name. Register numbers (na001, na002...), usernames, and easy passwords generate automatically.
            </p>
          </div>
          <div className="flex items-center gap-1 p-1 bg-white/10 rounded-lg text-xs font-semibold">
            <button
              type="button"
              onClick={() => setEntryMode('rows')}
              className={`px-3 py-1 rounded-md cursor-pointer ${
                entryMode === 'rows' ? 'bg-white text-[#0B1B4A]' : 'text-slate-200 hover:text-white'
              }`}
            >
              Add Rows
            </button>
            <button
              type="button"
              onClick={() => setEntryMode('paste')}
              className={`px-3 py-1 rounded-md cursor-pointer ${
                entryMode === 'paste' ? 'bg-white text-[#0B1B4A]' : 'text-slate-200 hover:text-white'
              }`}
            >
              Bulk Paste
            </button>
          </div>
        </div>

        <div className="p-5 space-y-4">
          {/* Defaults Bar */}
          <div className="bg-[#F8FAFC] border border-slate-200 rounded-xl p-4 flex flex-wrap items-end gap-3">
            <div className="flex-1 min-w-[200px]">
              <label className="block text-[11px] font-medium text-slate-500 mb-1">
                Default School Name
              </label>
              <input
                type="text"
                value={defaultSchoolName}
                onChange={(e) => setDefaultSchoolName(e.target.value)}
                placeholder="e.g., National Public School"
                className="w-full px-3 py-1.5 text-xs border border-slate-200 rounded-lg bg-white"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-500 mb-1">
                Default Class
              </label>
              <select
                value={defaultClassId}
                onChange={(e) => setDefaultClassId(e.target.value)}
                className="px-3 py-1.5 text-xs border border-slate-200 rounded-lg bg-white"
              >
                {allClasses.map((c) => (
                  <option key={c.id} value={c.id}>{c.className}</option>
                ))}
              </select>
            </div>
            {entryMode === 'rows' && (
              <button
                type="button"
                onClick={handleApplyDefaults}
                className="px-3 py-1.5 text-xs font-medium bg-white border border-slate-200 text-[#0B1B4A] rounded-lg hover:bg-slate-100 cursor-pointer"
              >
                Apply to All Rows
              </button>
            )}
          </div>

          {entryMode === 'paste' ? (
            <div className="space-y-3">
              <p className="text-xs text-slate-600">
                Paste one student per line: <strong>Full Name</strong> (or <span className="font-mono text-[#0284C7]">Full Name, School Name, Class 5</span>). Register numbers, usernames &amp; passwords will be created automatically.
              </p>
              <textarea
                rows={6}
                value={pasteText}
                onChange={(e) => setPasteText(e.target.value)}
                placeholder={`Aarav Sharma\nDiya Patel, National Public School, Class 5\nRohan Verma, National Public School, Class 6`}
                className="w-full p-3 text-sm font-mono border border-slate-200 rounded-xl bg-white"
              />
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={handleParsePaste}
                  className="px-4 py-2 text-xs font-semibold bg-[#0B1B4A] text-white rounded-lg hover:bg-[#132866] cursor-pointer"
                >
                  Load into Table
                </button>
              </div>
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleAddRows(1)}
                    className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium bg-white border border-slate-200 text-[#0B1B4A] rounded-lg hover:bg-slate-50 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Add Student
                  </button>
                  <button
                    type="button"
                    onClick={() => handleAddRows(5)}
                    className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium bg-white border border-slate-200 text-[#0B1B4A] rounded-lg hover:bg-slate-50 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Add 5 Rows
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => setShowPasswords((v) => !v)}
                  className="inline-flex items-center gap-1 text-xs text-slate-600 hover:text-[#0B1B4A] cursor-pointer"
                >
                  {showPasswords ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                  {showPasswords ? 'Hide Passwords' : 'Show Passwords'}
                </button>
              </div>

              <div className="border border-slate-200 rounded-xl overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-xs text-left">
                    <thead className="bg-[#F8FAFC] text-slate-500 border-b border-slate-200">
                      <tr>
                        <th className="px-3 py-2.5 font-medium">Reg. No.</th>
                        <th className="px-3 py-2.5 font-medium min-w-[160px]">Student Name *</th>
                        <th className="px-3 py-2.5 font-medium min-w-[170px]">School Name *</th>
                        <th className="px-3 py-2.5 font-medium min-w-[115px]">Class</th>
                        <th className="px-3 py-2.5 font-medium min-w-[110px]">Username (Auto)</th>
                        <th className="px-3 py-2.5 font-medium min-w-[140px]">Easy Password (Auto)</th>
                        <th className="px-3 py-2.5 font-medium text-right">Remove</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {rows.map((row) => (
                        <tr key={row.id} className="hover:bg-slate-50">
                          <td className="px-3 py-2 font-mono font-bold text-[#0284C7] whitespace-nowrap">
                            {row.registerNumber}
                          </td>
                          <td className="px-3 py-2">
                            <input
                              type="text"
                              value={row.name}
                              onChange={(e) => handleUpdateRow(row.id, { name: e.target.value })}
                              placeholder="Full name"
                              className="w-full px-2.5 py-1.5 border border-slate-200 rounded-md bg-white"
                            />
                          </td>
                          <td className="px-3 py-2">
                            <input
                              type="text"
                              value={row.schoolName}
                              onChange={(e) => handleUpdateRow(row.id, { schoolName: e.target.value })}
                              placeholder={defaultSchoolName || 'School name'}
                              className="w-full px-2.5 py-1.5 border border-slate-200 rounded-md bg-white"
                            />
                          </td>
                          <td className="px-3 py-2">
                            <select
                              value={row.classId}
                              onChange={(e) => handleUpdateRow(row.id, { classId: e.target.value })}
                              className="w-full px-2 py-1.5 border border-slate-200 rounded-md bg-white"
                            >
                              {allClasses.map((c) => (
                                <option key={c.id} value={c.id}>{c.className}</option>
                              ))}
                            </select>
                          </td>
                          <td className="px-3 py-2">
                            <input
                              type="text"
                              value={row.username}
                              onChange={(e) =>
                                handleUpdateRow(row.id, { username: e.target.value.toLowerCase().replace(/\s+/g, '') })
                              }
                              className="w-full px-2.5 py-1.5 font-mono border border-slate-200 rounded-md bg-[#F8FAFC]"
                            />
                          </td>
                          <td className="px-3 py-2">
                            <div className="flex items-center gap-1">
                              <input
                                type={showPasswords ? 'text' : 'password'}
                                value={row.password}
                                onChange={(e) => handleUpdateRow(row.id, { password: e.target.value })}
                                className="w-full px-2.5 py-1.5 font-mono border border-slate-200 rounded-md bg-[#F8FAFC]"
                              />
                              <button
                                type="button"
                                onClick={() => handleUpdateRow(row.id, { password: generateSecurePassword() })}
                                className="p-1 text-slate-400 hover:text-[#0284C7] cursor-pointer"
                                title="Generate easy password"
                              >
                                <RefreshCw className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </td>
                          <td className="px-3 py-2 text-right">
                            <button
                              type="button"
                              onClick={() => handleRemoveRow(row.id)}
                              disabled={rows.length === 1}
                              className="p-1 text-slate-400 hover:text-red-600 cursor-pointer disabled:opacity-30"
                              aria-label="Remove row"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <div className="text-xs text-slate-500">
                  {registering
                    ? progressText
                    : `Students log in via "Student Login" using their Username (e.g., ${rows[0]?.registerNumber || 'na001'}) & Password.`}
                </div>
                <button
                  type="button"
                  onClick={() => void handleRegisterAll()}
                  disabled={registering || filledRows.length === 0}
                  className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-semibold bg-[#0B1B4A] text-white rounded-lg hover:bg-[#132866] cursor-pointer disabled:opacity-50"
                >
                  {registering ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <UserPlus className="w-3.5 h-3.5 text-[#00C2FF]" />}
                  {registering ? 'Registering...' : `Register ${filledRows.length} Student${filledRows.length === 1 ? '' : 's'}`}
                </button>
              </div>
            </>
          )}
        </div>
      </div>

      {/* Just-Created Credentials Share Strip */}
      {lastResults && (
        <div className="bg-emerald-50/60 border border-emerald-200 rounded-2xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-emerald-200 flex flex-wrap items-center justify-between gap-3">
            <div className="text-sm font-bold text-[#0B1B4A] flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-600" />
              Ready to Share — Newly Registered Logins
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  const allMsg = lastResults
                    .filter((r) => r.success)
                    .map((r) =>
                      buildCredentialsShareMessage({
                        name: r.name,
                        email: r.email,
                        username: r.username,
                        registerNumber: r.registerNumber,
                        schoolName: r.schoolName,
                        password: r.password,
                        className: getClassName(r.classId),
                        role: 'student',
                      })
                    )
                    .join('\n\n-------------------------\n\n');
                  void handleCopyCredentials('__all__', allMsg);
                }}
                className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold bg-[#0B1B4A] text-white rounded-lg hover:bg-[#132866] cursor-pointer"
              >
                {copiedKey === '__all__' ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                {copiedKey === '__all__' ? 'Copied All' : 'Copy All'}
              </button>
              <button
                type="button"
                onClick={handleExportLastBatchCsv}
                className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold bg-white border border-emerald-300 text-[#0B1B4A] rounded-lg hover:bg-emerald-100 cursor-pointer"
              >
                <Download className="w-3 h-3" />
                Download Credentials CSV
              </button>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left bg-white">
              <thead className="bg-[#F8FAFC] text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="px-4 py-2.5 font-medium">Reg. No.</th>
                  <th className="px-4 py-2.5 font-medium">Student / School</th>
                  <th className="px-4 py-2.5 font-medium">Username</th>
                  <th className="px-4 py-2.5 font-medium">Password</th>
                  <th className="px-4 py-2.5 font-medium">Status</th>
                  <th className="px-4 py-2.5 font-medium text-right">Share</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {lastResults.map((r) => {
                  const msg = r.success
                    ? buildCredentialsShareMessage({
                        name: r.name,
                        email: r.email,
                        username: r.username,
                        registerNumber: r.registerNumber,
                        schoolName: r.schoolName,
                        password: r.password,
                        className: getClassName(r.classId),
                        role: 'student',
                      })
                    : '';
                  return (
                    <tr key={`${r.registerNumber}_${r.email}`}>
                      <td className="px-4 py-2.5 font-mono font-bold text-[#0284C7]">{r.registerNumber}</td>
                      <td className="px-4 py-2.5">
                        <div className="font-semibold text-[#0B1B4A]">{r.name}</div>
                        <div className="text-[11px] text-slate-500">{r.schoolName} · {getClassName(r.classId)}</div>
                      </td>
                      <td className="px-4 py-2.5 font-mono text-[#0B1B4A]">{r.username || r.email}</td>
                      <td className="px-4 py-2.5 font-mono font-semibold text-emerald-700">
                        {r.success ? r.password : '—'}
                      </td>
                      <td className="px-4 py-2.5">
                        {r.success ? (
                          <span className="text-emerald-700 font-semibold">Registered</span>
                        ) : (
                          <span className="text-red-700 font-medium">{r.error || 'Failed'}</span>
                        )}
                      </td>
                      <td className="px-4 py-2.5 text-right whitespace-nowrap">
                        {r.success && (
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => void handleCopyCredentials(r.email, msg)}
                              className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold border border-slate-200 bg-white rounded-md hover:bg-slate-50 cursor-pointer"
                            >
                              {copiedKey === r.email ? <Check className="w-3 h-3 text-emerald-600" /> : <Copy className="w-3 h-3" />}
                              Copy
                            </button>
                            <a
                              href={`https://wa.me/?text=${encodeURIComponent(msg)}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold bg-emerald-600 text-white rounded-md hover:bg-emerald-700"
                            >
                              <MessageCircle className="w-3 h-3" />
                              WhatsApp
                            </a>
                            <a
                              href={`mailto:${encodeURIComponent(r.email)}?subject=${encodeURIComponent('Your NATTON SkillX Junior Student Login')}&body=${encodeURIComponent(msg)}`}
                              className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold bg-[#00A8E8] text-white rounded-md hover:bg-[#0284C7]"
                            >
                              <Mail className="w-3 h-3" />
                              Email
                            </a>
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Registered Students Directory */}
      <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="font-display text-base font-bold text-[#0B1B4A]">
              Registered Students ({combinedStudents.length})
            </h3>
            <p className="text-xs text-slate-500">
              Only Admins can change student passwords. Students cannot reset passwords from their login.
            </p>
          </div>
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={combinedStudents.length === 0}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold border border-slate-200 bg-white text-[#0B1B4A] rounded-lg hover:bg-slate-50 cursor-pointer disabled:opacity-50"
          >
            <Download className="w-3.5 h-3.5" />
            Export Register CSV
          </button>
        </div>

        <div className="px-6 py-3 bg-[#F8FAFC] border-b border-slate-200 space-y-2.5">
          <div className="flex flex-wrap items-center gap-3">
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search by Reg. No. (na001), name, school, or username..."
              className="flex-1 min-w-[200px] px-3 py-1.5 text-xs border border-slate-200 rounded-lg bg-white"
            />
            <select
              value={classFilter}
              onChange={(e) => setClassFilter(e.target.value)}
              className="px-3 py-1.5 text-xs border border-slate-200 rounded-lg bg-white"
            >
              <option value="all">All Classes (4–9)</option>
              {allClasses.map((c) => (
                <option key={c.id} value={c.id}>{c.className}</option>
              ))}
            </select>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setClassFilter('all')}
              className={`px-2.5 py-1 text-[11px] font-semibold rounded-md border cursor-pointer transition-colors ${
                classFilter === 'all'
                  ? 'bg-[#0B1B4A] text-white border-[#0B1B4A]'
                  : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
              }`}
            >
              All
            </button>
            {allClasses.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => setClassFilter(c.id)}
                className={`px-2.5 py-1 text-[11px] font-semibold rounded-md border cursor-pointer transition-colors ${
                  classFilter === c.id
                    ? 'bg-[#00A8E8] text-[#06102E] border-[#00A8E8]'
                    : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                }`}
              >
                {c.className}
              </button>
            ))}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-[#F8FAFC] text-xs text-slate-500 border-b border-slate-200">
              <tr>
                <th className="px-5 py-3 font-medium">Reg. No.</th>
                <th className="px-4 py-3 font-medium">Student Name</th>
                <th className="px-4 py-3 font-medium">School Name</th>
                <th className="px-4 py-3 font-medium">Class</th>
                <th className="px-4 py-3 font-medium">Username</th>
                <th className="px-5 py-3 font-medium text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {combinedStudents.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-5 py-10 text-center text-sm text-slate-500">
                    No students registered yet. Add your first student above — ID starts automatically at <strong>na001</strong>.
                  </td>
                </tr>
              ) : (
                combinedStudents.map(({ user, dir }) => (
                  <tr key={user.uid} className="hover:bg-slate-50">
                    <td className="px-5 py-3 font-mono text-xs font-bold text-[#0284C7]">
                      {dir?.registerNumber || '—'}
                    </td>
                    <td className="px-4 py-3 font-medium text-[#0B1B4A]">{user.name}</td>
                    <td className="px-4 py-3 text-xs text-slate-600">{dir?.schoolName || '—'}</td>
                    <td className="px-4 py-3 text-xs text-slate-600">
                      {getClassName(user.classId || dir?.classId)}
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-slate-700">
                      {dir?.username || user.email}
                    </td>
                    <td className="px-5 py-3 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => setShareTarget({ user, dir })}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium border border-sky-200 text-[#0284C7] bg-sky-50 rounded-md hover:bg-sky-100 mr-1.5 cursor-pointer"
                      >
                        <Share2 className="w-3 h-3" />
                        Share
                      </button>
                      {isAdmin && (
                        <button
                          type="button"
                          onClick={() =>
                            setPasswordTarget({
                              uid: user.uid,
                              name: user.name,
                              email: user.email,
                              registerNumber: dir?.registerNumber,
                              username: dir?.username,
                            })
                          }
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium border border-slate-200 text-[#0B1B4A] bg-white rounded-md hover:bg-slate-50 cursor-pointer"
                        >
                          <KeyRound className="w-3 h-3 text-[#F15A29]" />
                          Password
                        </button>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {shareTarget && (
        <ShareCredentialsModal
          user={shareTarget.user}
          classNameLabel={getClassName(shareTarget.user.classId || shareTarget.dir?.classId)}
          registerNumber={shareTarget.dir?.registerNumber}
          schoolName={shareTarget.dir?.schoolName}
          username={shareTarget.dir?.username}
          sessionPassword={sessionPasswords[shareTarget.user.uid]}
          isAdmin={isAdmin}
          onClose={() => setShareTarget(null)}
        />
      )}

      {passwordTarget && (
        <ChangePasswordModal
          studentName={passwordTarget.name}
          registerNumber={passwordTarget.registerNumber}
          username={passwordTarget.username}
          email={passwordTarget.email}
          knownCurrentPassword={sessionPasswords[passwordTarget.uid]}
          onClose={() => setPasswordTarget(null)}
          onPasswordChanged={(nextPass) => {
            onUpdateSessionPasswords({ [passwordTarget.uid]: nextPass });
          }}
        />
      )}
    </div>
  );
}
