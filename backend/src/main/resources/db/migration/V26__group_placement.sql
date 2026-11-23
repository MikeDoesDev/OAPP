-- group_members remains the source of membership, including assignments made before V26.
CREATE TABLE group_placement_requests (
  id UUID PRIMARY KEY,
  semester_id UUID NOT NULL REFERENCES semesters(id),
  member_id UUID NOT NULL REFERENCES members(id),
  request_order BIGINT GENERATED ALWAYS AS IDENTITY,
  requested_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  state TEXT NOT NULL DEFAULT 'PENDING' CHECK (state IN ('PENDING', 'WITHDRAWN', 'APPROVED', 'DECLINED')),
  group_id UUID REFERENCES leadership_groups(id),
  decided_by UUID REFERENCES members(id),
  decided_at TIMESTAMPTZ,
  note TEXT,
  CHECK ((state = 'APPROVED') = (group_id IS NOT NULL)),
  CHECK ((state IN ('APPROVED', 'DECLINED')) = (decided_by IS NOT NULL)),
  CHECK ((state IN ('APPROVED', 'DECLINED')) = (decided_at IS NOT NULL)),
  CHECK (note IS NULL OR (state = 'DECLINED' AND char_length(note) <= 500))
);

CREATE UNIQUE INDEX group_placement_one_pending ON group_placement_requests (semester_id, member_id)
  WHERE state = 'PENDING';
CREATE INDEX group_placement_latest ON group_placement_requests (semester_id, member_id, request_order DESC);
CREATE INDEX group_placement_queue ON group_placement_requests (semester_id, requested_at, id)
  WHERE state = 'PENDING';
