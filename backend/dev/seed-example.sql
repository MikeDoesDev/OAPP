-- Run manually after Flyway. Replace the example email before using.
INSERT INTO semesters(id,name) VALUES ('00000000-0000-0000-0000-000000000001','Fall 2026') ON CONFLICT DO NOTHING;
INSERT INTO members(id,email,display_name,role) VALUES ('00000000-0000-0000-0000-000000000002','officer@example.com','Example officer','officer') ON CONFLICT DO NOTHING;
