import {useEffect, useMemo, useState} from 'react';
import {geoAlbersUsa, geoPath} from 'd3-geo';
import {feature, mesh} from 'topojson-client';
import type {GeometryCollection, Topology} from 'topojson-specification';
import statesUrl from 'us-atlas/states-albers-10m.json?url';
import {ErrorMessage} from '@/components/ErrorMessage';
import {SkeletonRows} from '@/components/kit';
import {Link} from '@/lib/router';
import {ONCE, useLiveQuery} from '@/lib/useLiveQuery';

type MapMember = {id: string; display_name: string; employer: string | null; job_title: string | null; industry: string | null};
type Metro = {id: string; name: string; state: string; lat: number; lon: number; people: number; members: MapMember[]};

/** us-atlas's states-albers file is already projected with this projection, so metro dots line up with it. */
const projection = geoAlbersUsa().scale(1300).translate([487.5, 305]);
const WIDTH = 975;
const HEIGHT = 610;

/**
 * Where alumni work (docs/decisions.md D7: US only). One dot per metro, sized by how many people chose it; selecting one
 * lists them. The same information is always available as a list below the map, so nothing depends on seeing it.
 */
export default function AlumniMap({industry}: {industry: string}) {
  const live = useLiveQuery<Metro[]>('/api/alumni/map', ONCE);
  const [shapes, setShapes] = useState<{land: string; borders: string} | null>(null);
  const [mapError, setMapError] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    fetch(statesUrl)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((topo: Topology) => {
        if (!live) return;
        const states = topo.objects.states as GeometryCollection;
        const path = geoPath();
        setShapes({land: path(feature(topo, states)) ?? '', borders: path(mesh(topo, states, (a, b) => a !== b)) ?? ''});
      })
      .catch(() => live && setMapError(true));
    return () => {
      live = false;
    };
  }, []);

  // Filters shared with the list: an industry filter narrows each metro to the people who match.
  const metros = useMemo(() => {
    const all = Array.isArray(live.data) ? live.data : [];
    return all
      .map((m) => {
        const members = industry ? m.members.filter((p) => p.industry === industry) : m.members;
        return {...m, members, people: members.length};
      })
      .filter((m) => m.people > 0);
  }, [live.data, industry]);
  const total = metros.reduce((n, m) => n + m.people, 0);
  const max = Math.max(1, ...metros.map((m) => m.people));
  const chosen = metros.find((m) => m.id === selected) ?? null;

  if (live.error) return <ErrorMessage message={live.error} />;
  if (!live.data) return <SkeletonRows count={3} label="Loading the alumni map" />;
  if (metros.length === 0)
    return <p className="muted">No alumni have shared a work city{industry ? ' in this industry' : ''} yet.</p>;

  return (
    <div className="alumni-map">
      {!mapError && (
        <figure className="map-figure">
          <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} role="group" aria-label={`Shared work locations: ${total} ${total === 1 ? 'person' : 'people'} in ${metros.length} ${metros.length === 1 ? 'city' : 'cities'}`}>
            {shapes && (
              <g aria-hidden="true">
                <path d={shapes.land} className="map-land" />
                <path d={shapes.borders} className="map-borders" />
              </g>
            )}
            {metros.map((m) => {
              const point = projection([Number(m.lon), Number(m.lat)]);
              if (!point) return null;
              // Big enough to tap on a phone, where the map is drawn at about half size.
              const r = 15 + 21 * Math.sqrt(m.people / max);
              const label = `${m.name}, ${m.state}: ${m.people} ${m.people === 1 ? 'person' : 'people'}`;
              return (
                <g
                  key={m.id}
                  className={'map-dot' + (m.id === selected ? ' selected' : '')}
                  role="button"
                  tabIndex={0}
                  aria-label={label}
                  aria-pressed={m.id === selected}
                  onClick={() => setSelected(m.id === selected ? null : m.id)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setSelected(m.id === selected ? null : m.id);
                    }
                  }}
                >
                  <circle cx={point[0]} cy={point[1]} r={r} />
                  <text x={point[0]} y={point[1]} dy="0.35em" textAnchor="middle" aria-hidden="true" fontSize={r > 22 ? 20 : 16}>{m.people}</text>
                </g>
              );
            })}
          </svg>
          <figcaption className="muted small">Shared work locations. Each dot is a city, not an address.</figcaption>
        </figure>
      )}
      {chosen && (
        <section className="panel map-people" aria-live="polite" aria-labelledby="map-city">
          <h3 id="map-city">{chosen.name}, {chosen.state}</h3>
          <ul className="member-list">
            {chosen.members.map((p) => (
              <li key={p.id}>
                <Link className="member-row" to={'/members/' + p.id}>
                  <span className="member-text">
                    <strong>{p.display_name}</strong>
                    <span className="muted small">{[p.job_title, p.employer].filter(Boolean).join(', ') || p.industry || 'Alumnus'}</span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
      <details className="map-list" open={mapError}>
        <summary>All cities as a list</summary>
        <ul>
          {metros.map((m) => (
            <li key={m.id}>
              <button type="button" className="link-button" onClick={() => setSelected(m.id)}>
                {m.name}, {m.state}
              </button>{' '}
              <span className="muted small">{m.people} {m.people === 1 ? 'person' : 'people'}</span>
            </li>
          ))}
        </ul>
      </details>
    </div>
  );
}
