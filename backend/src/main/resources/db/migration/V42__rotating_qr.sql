-- V42: Rotating QR codes (T10, docs/delivery-plan.md).
-- An event's QR code is either its lasting check-in link (STATIC, how every event works today) or a code shown on a
-- screen that changes every 30 seconds (ROTATING), so a shared screenshot soon stops working. rotation_secret signs
-- those codes; it is made when an event first switches to ROTATING and never leaves the server.
-- Additive only. Back up first.

ALTER TABLE events ADD COLUMN qr_mode TEXT NOT NULL DEFAULT 'STATIC' CHECK (qr_mode IN ('STATIC', 'ROTATING'));
ALTER TABLE events ADD COLUMN rotation_secret BYTEA;
