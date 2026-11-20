-- Synthetic members from the member experience contract. These UUIDs can be reused by API fixtures.
INSERT INTO semesters (id, name) VALUES
  ('20000000-0000-4000-8000-000000000001', 'Fall 2026'),
  ('20000000-0000-4000-8000-000000000002', 'Spring 2027');
INSERT INTO members (id, email, display_name) VALUES
  ('10000000-0000-4000-8000-000000000001', 'alex.new@example.com', 'Alex'),
  ('10000000-0000-4000-8000-000000000002', 'alex.waiting@example.com', 'Alex Rivera'),
  ('10000000-0000-4000-8000-000000000003', 'alex.assigned@example.com', 'Alex Chen');
INSERT INTO member_profiles (member_id, preferred_name, major, cc_year, grad_month, grad_year) VALUES
  ('10000000-0000-4000-8000-000000000002', 'Alex', 'Biology', 26, 5, 2028),
  ('10000000-0000-4000-8000-000000000003', 'Alex', 'Design', 26, 5, 2028);
INSERT INTO leadership_groups (id, semester_id, name) VALUES
  ('30000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000001', 'Oak'),
  ('30000000-0000-4000-8000-000000000002', '20000000-0000-4000-8000-000000000001', 'Pine'),
  ('30000000-0000-4000-8000-000000000003', '20000000-0000-4000-8000-000000000002', 'Spring Oak');
INSERT INTO group_members (group_id, semester_id, member_id) VALUES
  ('30000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000003');
INSERT INTO group_placement_requests (id, semester_id, member_id, requested_at) VALUES
  ('40000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000002', '2026-11-10T16:00:00Z');
INSERT INTO point_requests (id, semester_id, member_id, kind, category, points, activity_date, description) VALUES
  ('50000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000002',
   'OTHER', 'Service', 1, DATE '2026-11-09', 'Food bank setup');
