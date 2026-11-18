-- Officers can edit any event in full (name, time, place, points). An edited event is the officer's from then on:
-- a later calendar import leaves it alone instead of putting the Google version back.
ALTER TABLE events ADD COLUMN edited_at TIMESTAMPTZ;
ALTER TABLE events ADD COLUMN edited_by UUID REFERENCES members(id);
