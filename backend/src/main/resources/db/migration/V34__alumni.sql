-- V34: alumni (docs/product-plan.md B10-B11, decisions D6-D7).
-- Additive. Back up first (scripts\backup.ps1, then scripts\restore-check.ps1).
--
-- An alumnus is a member with active = FALSE and alumni_since set. Every existing "active member" query (roster,
-- attendance denominators, at-risk lists, groups) therefore leaves alumni out with no change. Sign-in lets them in,
-- and AlumniGate limits them to their own profile, the directory and the map: never anything about points (D6d).
ALTER TABLE members ADD COLUMN alumni_since DATE;
CREATE INDEX members_alumni_idx ON members(alumni_since) WHERE alumni_since IS NOT NULL;

-- Every change between member, alumnus and inactive, with who made it.
CREATE TABLE membership_history (
  id         UUID PRIMARY KEY,
  member_id  UUID NOT NULL REFERENCES members(id),
  change     TEXT NOT NULL CHECK (change IN ('BECAME_ALUMNUS', 'RETURNED', 'JOINED_AS_ALUMNUS')),
  actor_id   UUID REFERENCES members(id),
  note       TEXT CHECK (note IS NULL OR length(note) <= 300),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Invitations can bring someone in as an alumnus (the existing alumni list, D6e).
ALTER TABLE invitations ADD COLUMN as_alumnus BOOLEAN NOT NULL DEFAULT FALSE;

-- US metro areas for the work city (D7: US only). Chosen from a list, so nothing is ever geocoded and no
-- personal data leaves the server. Coordinates are the metro's main city, to two decimals.
CREATE TABLE metros (
  id     TEXT PRIMARY KEY CHECK (id ~ '^[a-z-]{2,40}$'),
  name   TEXT NOT NULL UNIQUE,
  state  TEXT NOT NULL,
  lat    NUMERIC(5,2) NOT NULL,
  lon    NUMERIC(6,2) NOT NULL
);
INSERT INTO metros (id, name, state, lat, lon) VALUES
 ('houston','Houston','TX',29.76,-95.37),('dallas','Dallas–Fort Worth','TX',32.78,-96.80),('austin','Austin','TX',30.27,-97.74),
 ('san-antonio','San Antonio','TX',29.42,-98.49),('college-station','Bryan–College Station','TX',30.63,-96.33),('el-paso','El Paso','TX',31.76,-106.49),
 ('corpus-christi','Corpus Christi','TX',27.80,-97.40),('mcallen','McAllen','TX',26.20,-98.23),('midland','Midland–Odessa','TX',32.00,-102.08),
 ('lubbock','Lubbock','TX',33.58,-101.86),('waco','Waco','TX',31.55,-97.15),('beaumont','Beaumont','TX',30.08,-94.13),
 ('tyler','Tyler','TX',32.35,-95.30),('amarillo','Amarillo','TX',35.22,-101.83),('killeen','Killeen–Temple','TX',31.12,-97.73),
 ('new-york','New York','NY',40.71,-74.01),('los-angeles','Los Angeles','CA',34.05,-118.24),('chicago','Chicago','IL',41.88,-87.63),
 ('washington','Washington, D.C.','DC',38.91,-77.04),('san-francisco','San Francisco Bay Area','CA',37.77,-122.42),('san-jose','San Jose','CA',37.34,-121.89),
 ('boston','Boston','MA',42.36,-71.06),('philadelphia','Philadelphia','PA',39.95,-75.17),('atlanta','Atlanta','GA',33.75,-84.39),
 ('miami','Miami','FL',25.76,-80.19),('phoenix','Phoenix','AZ',33.45,-112.07),('seattle','Seattle','WA',47.61,-122.33),
 ('denver','Denver','CO',39.74,-104.99),('minneapolis','Minneapolis–St. Paul','MN',44.98,-93.27),('san-diego','San Diego','CA',32.72,-117.16),
 ('tampa','Tampa','FL',27.95,-82.46),('orlando','Orlando','FL',28.54,-81.38),('jacksonville','Jacksonville','FL',30.33,-81.66),
 ('charlotte','Charlotte','NC',35.23,-80.84),('raleigh','Raleigh–Durham','NC',35.78,-78.64),('nashville','Nashville','TN',36.16,-86.78),
 ('memphis','Memphis','TN',35.15,-90.05),('new-orleans','New Orleans','LA',29.95,-90.07),('baton-rouge','Baton Rouge','LA',30.45,-91.15),
 ('lafayette','Lafayette','LA',30.22,-92.02),('shreveport','Shreveport','LA',32.53,-93.75),('oklahoma-city','Oklahoma City','OK',35.47,-97.52),
 ('tulsa','Tulsa','OK',36.15,-95.99),('little-rock','Little Rock','AR',34.75,-92.29),('kansas-city','Kansas City','MO',39.10,-94.58),
 ('st-louis','St. Louis','MO',38.63,-90.20),('detroit','Detroit','MI',42.33,-83.05),('cleveland','Cleveland','OH',41.50,-81.69),
 ('columbus','Columbus','OH',39.96,-83.00),('cincinnati','Cincinnati','OH',39.10,-84.51),('pittsburgh','Pittsburgh','PA',40.44,-80.00),
 ('indianapolis','Indianapolis','IN',39.77,-86.16),('milwaukee','Milwaukee','WI',43.04,-87.91),('baltimore','Baltimore','MD',39.29,-76.61),
 ('richmond','Richmond','VA',37.54,-77.44),('norfolk','Virginia Beach–Norfolk','VA',36.85,-76.29),('las-vegas','Las Vegas','NV',36.17,-115.14),
 ('salt-lake-city','Salt Lake City','UT',40.76,-111.89),('portland','Portland','OR',45.52,-122.68),('sacramento','Sacramento','CA',38.58,-121.49),
 ('albuquerque','Albuquerque','NM',35.08,-106.65),('tucson','Tucson','AZ',32.22,-110.97),('birmingham','Birmingham','AL',33.52,-86.80),
 ('huntsville','Huntsville','AL',34.73,-86.59),('louisville','Louisville','KY',38.25,-85.76),('omaha','Omaha','NE',41.26,-95.93),
 ('colorado-springs','Colorado Springs','CO',38.83,-104.82),('boise','Boise','ID',43.62,-116.20),('charleston','Charleston','SC',32.78,-79.93),
 ('greenville','Greenville','SC',34.85,-82.40),('savannah','Savannah','GA',32.08,-81.09),('hartford','Hartford','CT',41.76,-72.67),
 ('buffalo','Buffalo','NY',42.89,-78.88),('honolulu','Honolulu','HI',21.31,-157.86),('anchorage','Anchorage','AK',61.22,-149.90);

-- Work profile (D6b). Any member may fill it in; it matters most for alumni. Contact email is shown to signed-in
-- members and alumni unless its owner hides it (D6c).
CREATE TABLE member_work (
  member_id             UUID PRIMARY KEY REFERENCES members(id),
  employer              TEXT CHECK (employer IS NULL OR length(employer) <= 120),
  job_title             TEXT CHECK (job_title IS NULL OR length(job_title) <= 120),
  industry              TEXT CHECK (industry IS NULL OR length(industry) <= 60),
  metro_id              TEXT REFERENCES metros(id),
  contact_email         VARCHAR(254),
  contact_email_visible BOOLEAN NOT NULL DEFAULT TRUE,
  mentoring             BOOLEAN NOT NULL DEFAULT FALSE,
  career_questions      BOOLEAN NOT NULL DEFAULT FALSE,
  confirmed_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX member_work_metro_idx ON member_work(metro_id) WHERE metro_id IS NOT NULL;
