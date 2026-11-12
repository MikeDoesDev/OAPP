-- Launch performance: indexes for lookups by event or by semester alone (officer views, per-event counts).
CREATE INDEX IF NOT EXISTS attendance_event_idx ON attendance(event_id);
CREATE INDEX IF NOT EXISTS attendance_semester_idx ON attendance(semester_id);
CREATE INDEX IF NOT EXISTS point_adjustments_semester_idx ON point_adjustments(semester_id);
CREATE INDEX IF NOT EXISTS absence_requests_event_idx ON absence_requests(event_id);
CREATE INDEX IF NOT EXISTS personal_goals_group_idx ON personal_goals(group_id);
CREATE INDEX IF NOT EXISTS goal_updates_goal_idx ON goal_updates(goal_id);
CREATE INDEX IF NOT EXISTS group_members_group_idx ON group_members(group_id);

-- When an event was closed. Closed before check-in opened = cancelled: never "missed", even after its date passes.
ALTER TABLE events ADD COLUMN IF NOT EXISTS closed_at TIMESTAMPTZ;
