ALTER TABLE events ADD COLUMN password_hash TEXT;
ALTER TABLE events ADD COLUMN password_version INTEGER NOT NULL DEFAULT 0;
ALTER TABLE attendance ADD COLUMN revoked BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE attendance ADD COLUMN source TEXT NOT NULL DEFAULT 'member' CHECK (source IN ('member','officer'));
ALTER TABLE attendance ADD COLUMN recorded_by UUID REFERENCES members(id);
CREATE TABLE password_attempts (
 member_id UUID REFERENCES members(id), event_id UUID REFERENCES events(id),
 password_version INTEGER NOT NULL, failures INTEGER NOT NULL DEFAULT 0,
 window_start TIMESTAMPTZ NOT NULL, PRIMARY KEY(member_id,event_id)
);
CREATE TABLE point_adjustments (
 id UUID PRIMARY KEY, member_id UUID NOT NULL REFERENCES members(id),
 semester_id UUID NOT NULL REFERENCES semesters(id),
 category TEXT NOT NULL CHECK (category IN ('Service','Brotherhood','Leadership')),
 delta INTEGER NOT NULL CHECK (delta BETWEEN -1000 AND 1000 AND delta<>0),
 reason TEXT NOT NULL, created_by UUID NOT NULL REFERENCES members(id),
 created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp()
);
CREATE TABLE point_audit (
 id UUID PRIMARY KEY, request_id UUID NOT NULL, fingerprint TEXT NOT NULL,
 actor_id UUID NOT NULL REFERENCES members(id), member_id UUID NOT NULL REFERENCES members(id),
 semester_id UUID NOT NULL REFERENCES semesters(id), attendance_id UUID REFERENCES attendance(id),
 category TEXT NOT NULL, delta INTEGER NOT NULL, action TEXT NOT NULL,
 reason TEXT NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(actor_id,request_id)
);
CREATE INDEX point_adjustments_member_idx ON point_adjustments(member_id,semester_id);
CREATE INDEX point_audit_member_idx ON point_audit(member_id,semester_id);
