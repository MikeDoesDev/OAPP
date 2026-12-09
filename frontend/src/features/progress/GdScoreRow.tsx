import {useState, type SyntheticEvent} from 'react';
import {createPortal} from 'react-dom';
import {Check, ChevronRight} from 'lucide-react';
import {Sheet} from '@/components/Dialog';
import {GdOwnRows} from '@/features/gd/GdOwnRows';
import type {GdStatus} from '@/features/progress/api';
import {gdSummary, gdTracks, MAX_DOTS, trackDots, type GdTrack} from '@/features/progress/gdTracks';

/** One small track: a dot per required item (filled as done), or a plain bar when there are too many to draw. */
function Track({track}: {track: GdTrack}) {
  const complete = track.done >= track.required;
  const count = track.key === 'blitz' ? (complete ? 'Done' : 'Not yet') : `${Math.min(track.done, track.required)}/${track.required}`;
  return (
    <div className={'gd-track' + (complete ? ' complete' : '')}>
      <span className="gd-track-label">
        {track.label}
        <span className="gd-track-count">{count}</span>
      </span>
      {track.required <= MAX_DOTS ? (
        <span className="gd-dots">
          {trackDots(track).map((filled, i) => <span key={i} className={filled ? 'gd-dot filled' : 'gd-dot'} />)}
        </span>
      ) : (
        <span className="bar">
          <span style={{width: `${(Math.min(track.done, track.required) / track.required) * 100}%`}} />
        </span>
      )}
    </div>
  );
}

/**
 * Escape in a request form closes only that form. React passes a dialog's cancel event on to the dialogs around it in
 * its tree, so this sheet stops it. (React runs onCancel on any element, though its types list it only for <dialog>.)
 */
const keepCancelInside = {onCancel: (event: SyntheticEvent) => event.stopPropagation()};

/**
 * Gladiator Dash as the fourth row of the scoreboard (T23): its status and three small tracks. The whole row opens a
 * sheet with the full checklist and the request buttons, like the category rows open their points.
 */
export function GdScoreRow({gd}: {gd: GdStatus}) {
  const [open, setOpen] = useState(false);
  return (
    <article className={'progress-card gd-score' + (gd.complete ? ' complete' : '')}>
      <div className="card-top">
        <h2>Gladiator Dash</h2>
        {gd.complete ? (
          <span className="status success">
            <Check size={14} aria-hidden="true" />
            Complete
          </span>
        ) : (
          <span className="status">In progress</span>
        )}
      </div>
      <div className="gd-tracks" aria-hidden="true">
        {gdTracks(gd).map((t) => <Track key={t.key} track={t} />)}
      </div>
      <button type="button" className="card-open" onClick={() => setOpen(true)}>
        <span className="sr-only">{gdSummary(gd)}. See details and request credit</span>
        <ChevronRight className="card-open-chevron" size={20} aria-hidden="true" />
      </button>
      {/* Outside the navy board, so the sheet keeps the light card styles. */}
      {open && createPortal(
        <Sheet open onClose={() => setOpen(false)} title="Gladiator Dash">
          <div {...keepCancelInside}>
            <GdOwnRows gd={gd} />
          </div>
        </Sheet>,
        document.body,
      )}
    </article>
  );
}
