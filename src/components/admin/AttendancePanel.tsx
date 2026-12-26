import { CalendarCheck2, CheckCircle2, Download, Loader2 } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { saveAttendanceBatch } from '../../lib/curriculumService.ts';
import type {
  AttendanceRecord,
  AttendanceStatus,
  ClassLevel,
  Lesson,
  UserProfile,
} from '../../types/curriculum.ts';

interface AttendancePanelProps {
  actor: UserProfile;
  classes: ClassLevel[];
  lessons: Lesson[];
  students: UserProfile[];
  attendanceRecords: AttendanceRecord[];
  attendanceSynced: boolean;
  onRefresh: () => Promise<void>;
}

const STATUS_OPTIONS: Array<{ value: AttendanceStatus; label: string; activeClass: string }> = [
  { value: 'present', label: 'Present', activeClass: 'bg-emerald-600 text-white border-emerald-600' },
  { value: 'absent', label: 'Absent', activeClass: 'bg-red-600 text-white border-red-600' },
  { value: 'late', label: 'Late', activeClass: 'bg-amber-500 text-white border-amber-500' },
  { value: 'excused', label: 'Excused', activeClass: 'bg-sky-600 text-white border-sky-600' },
];

function todayIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function escapeCsvCell(value: unknown): string {
  const str = String(value ?? '');
  return `"${str.replace(/"/g, '""')}"`;
}

export function AttendancePanel({
  actor,
  classes,
  lessons,
  students,
  attendanceRecords,
  attendanceSynced,
  onRefresh,
}: AttendancePanelProps) {
  const [selectedDate, setSelectedDate] = useState(todayIso);
  const [selectedClassId, setSelectedClassId] = useState(classes[0]?.id || 'all');
  const [selectedLessonId, setSelectedLessonId] = useState('');
  const [draftStatus, setDraftStatus] = useState<Record<string, AttendanceStatus>>({});
  const [draftNotes, setDraftNotes] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const visibleStudents = useMemo(() => {
    const filtered =
      selectedClassId === 'all'
        ? students
        : students.filter((s) => (s.classId || 'class_4') === selectedClassId);
    return filtered.sort((a, b) => a.name.localeCompare(b.name));
  }, [students, selectedClassId]);

  const classLessons = useMemo(
    () =>
      lessons
        .filter((l) => (selectedClassId === 'all' ? true : l.classId === selectedClassId))
        .sort((a, b) => a.dayNumber - b.dayNumber),
    [lessons, selectedClassId]
  );

  useEffect(() => {
    const nextStatus: Record<string, AttendanceStatus> = {};
    const nextNotes: Record<string, string> = {};
    for (const s of visibleStudents) {
      const match = attendanceRecords.find(
        (r) =>
          r.date === selectedDate &&
          r.studentId === s.uid &&
          (selectedClassId === 'all' ? true : r.classId === selectedClassId)
      );
      nextStatus[s.uid] = match?.status || 'present';
      nextNotes[s.uid] = match?.note || '';
    }
    setDraftStatus(nextStatus);
    setDraftNotes(nextNotes);
  }, [selectedDate, selectedClassId, visibleStudents, attendanceRecords]);

  const handleMarkAll = (status: AttendanceStatus) => {
    const next: Record<string, AttendanceStatus> = {};
    for (const s of visibleStudents) next[s.uid] = status;
    setDraftStatus(next);
  };

  const handleSave = async () => {
    if (visibleStudents.length === 0) return;
    setSaving(true);
    setNotice(null);
    setErrorMsg(null);
    try {
      const entries = visibleStudents.map((s) => ({
        studentId: s.uid,
        studentName: s.name,
        classId: s.classId || (selectedClassId === 'all' ? 'class_4' : selectedClassId),
        ...(selectedLessonId ? { lessonId: selectedLessonId } : {}),
        date: selectedDate,
        status: draftStatus[s.uid] || 'present',
        note: (draftNotes[s.uid] || '').trim(),
      }));
      const res = await saveAttendanceBatch({
        entries,
        actor: { uid: actor.uid, name: actor.name },
      });
      await onRefresh();
      setNotice(
        res.synced
          ? `Saved attendance for ${res.savedCount} student${res.savedCount === 1 ? '' : 's'} on ${selectedDate} (cloud synced).`
          : `Saved attendance for ${res.savedCount} student${res.savedCount === 1 ? '' : 's'} on ${selectedDate} locally. Deploy updated firestore.rules to sync attendance across all devices.`
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not save attendance.');
    } finally {
      setSaving(false);
    }
  };

  const handleExportCsv = () => {
    const headers = ['Date', 'Student Name', 'Class', 'Status', 'Note', 'Marked By'];
    const rows = attendanceRecords
      .filter((r) => (selectedClassId === 'all' ? true : r.classId === selectedClassId))
      .map((r) => [
        r.date,
        r.studentName,
        classes.find((c) => c.id === r.classId)?.className || r.classId,
        r.status,
        r.note || '',
        r.markedByName,
      ]);
    const csv = [headers, ...rows].map((row) => row.map(escapeCsvCell).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `attendance_${selectedClassId}_${selectedDate}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const studentRate = (uid: string) => {
    const recs = attendanceRecords.filter((r) => r.studentId === uid);
    if (recs.length === 0) return null;
    const attended = recs.filter((r) => r.status === 'present' || r.status === 'late').length;
    return {
      pct: Math.round((attended / recs.length) * 100),
      total: recs.length,
    };
  };

  const todayCount = (status: AttendanceStatus) =>
    visibleStudents.filter((s) => (draftStatus[s.uid] || 'present') === status).length;

  return (
    <div className="space-y-5">
      {!attendanceSynced && (
        <div className="bg-amber-50 border border-amber-200 text-amber-900 text-xs px-4 py-3 rounded-xl">
          Attendance is currently saved in this browser. Deploy the updated <strong>firestore.rules</strong> file to your Firebase project to enable multi-device cloud sync for attendance records.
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

      {/* Controls */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-wrap items-end gap-3">
          <div>
            <label className="block text-xs text-slate-500 mb-1">Session Date</label>
            <input
              type="date"
              value={selectedDate}
              onChange={(e) => setSelectedDate(e.target.value)}
              className="px-3 py-1.5 text-xs border border-slate-200 rounded-lg bg-[#F8FAFC]"
            />
          </div>
          <div>
            <label className="block text-xs text-slate-500 mb-1">Class</label>
            <select
              value={selectedClassId}
              onChange={(e) => setSelectedClassId(e.target.value)}
              className="px-3 py-1.5 text-xs border border-slate-200 rounded-lg bg-[#F8FAFC]"
            >
              <option value="all">All Classes</option>
              {classes.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.className}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs text-slate-500 mb-1">Lesson (Optional)</label>
            <select
              value={selectedLessonId}
              onChange={(e) => setSelectedLessonId(e.target.value)}
              className="px-3 py-1.5 text-xs border border-slate-200 rounded-lg bg-[#F8FAFC] max-w-[220px]"
            >
              <option value="">General Session</option>
              {classLessons.map((l) => (
                <option key={l.id} value={l.id}>
                  Day {l.dayNumber}: {l.title}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => handleMarkAll('present')}
            disabled={visibleStudents.length === 0}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-emerald-300 text-emerald-800 bg-emerald-50 rounded-lg hover:bg-emerald-100 cursor-pointer disabled:opacity-50"
          >
            <CheckCircle2 className="w-3.5 h-3.5" />
            Mark All Present
          </button>
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={attendanceRecords.length === 0}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-slate-200 text-[#0B1B4A] bg-white rounded-lg hover:bg-slate-50 cursor-pointer disabled:opacity-50"
          >
            <Download className="w-3.5 h-3.5" />
            Export CSV
          </button>
          <button
            type="button"
            onClick={() => void handleSave()}
            disabled={saving || visibleStudents.length === 0}
            className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-semibold bg-[#0B1B4A] text-white rounded-lg hover:bg-[#132866] cursor-pointer disabled:opacity-50"
          >
            {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <CalendarCheck2 className="w-3.5 h-3.5" />}
            {saving ? 'Saving...' : 'Save Attendance'}
          </button>
        </div>
      </div>

      {/* Live Summary */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500">Present</div>
          <div className="font-display text-2xl font-bold text-emerald-700 tabular-nums">{todayCount('present')}</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500">Absent</div>
          <div className="font-display text-2xl font-bold text-red-600 tabular-nums">{todayCount('absent')}</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500">Late</div>
          <div className="font-display text-2xl font-bold text-amber-600 tabular-nums">{todayCount('late')}</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500">Excused</div>
          <div className="font-display text-2xl font-bold text-sky-700 tabular-nums">{todayCount('excused')}</div>
        </div>
      </div>

      {/* Roll Call Table */}
      <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
          <h2 className="font-display text-lg font-bold text-[#0B1B4A]">
            Daily Attendance ({visibleStudents.length} student{visibleStudents.length === 1 ? '' : 's'})
          </h2>
          <span className="font-mono text-xs text-slate-500 tabular-nums">{selectedDate}</span>
        </div>
        {visibleStudents.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500">
            No students registered in this class yet. Students can register from the login page.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-[#F8FAFC] text-xs text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="px-6 py-3 font-medium">Student</th>
                  <th className="px-4 py-3 font-medium">Class</th>
                  <th className="px-4 py-3 font-medium">Overall Rate</th>
                  <th className="px-4 py-3 font-medium">Status</th>
                  <th className="px-4 py-3 font-medium">Note</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {visibleStudents.map((s) => {
                  const rate = studentRate(s.uid);
                  const currentStatus = draftStatus[s.uid] || 'present';
                  return (
                    <tr key={s.uid} className="hover:bg-slate-50">
                      <td className="px-6 py-3">
                        <div className="font-medium text-[#0B1B4A]">{s.name}</div>
                        <div className="text-xs text-slate-500">{s.email}</div>
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-600">
                        {classes.find((c) => c.id === s.classId)?.className || 'Class 4'}
                      </td>
                      <td className="px-4 py-3 font-mono text-xs tabular-nums">
                        {rate ? `${rate.pct}% (${rate.total})` : '—'}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap items-center gap-1">
                          {STATUS_OPTIONS.map((opt) => (
                            <button
                              key={opt.value}
                              type="button"
                              onClick={() =>
                                setDraftStatus((prev) => ({ ...prev, [s.uid]: opt.value }))
                              }
                              className={`px-2.5 py-1 text-xs font-medium rounded-md border transition-colors cursor-pointer ${
                                currentStatus === opt.value
                                  ? opt.activeClass
                                  : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                              }`}
                            >
                              {opt.label}
                            </button>
                          ))}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <input
                          type="text"
                          value={draftNotes[s.uid] || ''}
                          onChange={(e) =>
                            setDraftNotes((prev) => ({ ...prev, [s.uid]: e.target.value }))
                          }
                          placeholder="Optional note"
                          maxLength={200}
                          className="w-full min-w-[140px] px-2.5 py-1 text-xs border border-slate-200 rounded-md bg-[#F8FAFC]"
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
