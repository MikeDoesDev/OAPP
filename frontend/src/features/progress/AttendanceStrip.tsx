import {Award, Flame} from 'lucide-react';
import type {AttendanceSummary, RecordStatus} from '@/features/events/api';

const WORDS: Partial<Record<RecordStatus, string>> = {
  ATTENDED: 'attended',
  MISSED: 'missed',
  WAITING: 'waiting for an officer',
  EXCUSED: 'excused',
  CREDIT_REMOVED: 'credit removed',
};

/**
 * The attendance strip at the bottom of the scoreboard (spec decisions 2–6): streak, this semester's percentage,
 * a High attendance badge, and the last 8 mandatory events as squares (green attended, red missed, yellow waiting,
 * gray excused). Each square's meaning is also in the bar's label, so colour is never the only signal.
 */
export function AttendanceStrip({summary}: {summary: AttendanceSummary | undefined}) {
  if (!summary) return null;
  const recent = Array.isArray(summary.recent) ? summary.recent : [];
  const percent = typeof summary.semesterPercent === 'number' ? summary.semesterPercent : null;
  if (recent.length === 0 && percent === null) {
    return <p className="attendance-strip-empty">Your attendance shows here after the first event this semester.</p>;
  }
  return (
    <div className="attendance-strip" aria-label="Attendance this semester" role="group">
      <p className="attendance-strip-line">
        <Flame size={16} aria-hidden="true" />
        <span>
          <strong>{summary.streak}</strong> in a row
        </span>
        {percent !== null && (
          <span>
            · <strong>{percent}%</strong> of events this semester
          </span>
        )}
        {summary.highAttendance && (
          <span className="status success attendance-high">
            <Award size={13} aria-hidden="true" /> High attendance
          </span>
        )}
      </p>
      {recent.length > 0 && (
        <div
          className="history-bar"
          role="img"
          aria-label={`Last ${recent.length} mandatory events, oldest first: ` + recent.map((s) => WORDS[s] ?? s.toLowerCase()).join(', ')}
        >
          {recent.map((s, i) => (
            <span key={i} className={'seg seg-' + s.toLowerCase()} />
          ))}
        </div>
      )}
    </div>
  );
}
