-- A member's personal acknowledgment survives device changes and belongs to one semester.
CREATE TABLE member_points_reviews (
    member_id UUID NOT NULL REFERENCES members(id),
    semester_id UUID NOT NULL REFERENCES semesters(id),
    reviewed_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (member_id, semester_id)
);

CREATE TABLE member_onboarding_dismissals (
    member_id UUID PRIMARY KEY REFERENCES members(id)
);
