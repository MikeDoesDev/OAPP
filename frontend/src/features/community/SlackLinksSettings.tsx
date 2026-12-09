import {useState} from 'react';
import {useToast} from '@/components/feedback';
import {Field, Section} from '@/components/kit';
import {Button} from '@/components/ui/button';
import {api} from '@/lib/api';
import {ONCE, useLiveQuery} from '@/lib/useLiveQuery';
import type {SlackLinks} from '@/lib/slack';

const TOPICS: Array<{key: keyof SlackLinks; title: string; hint: string}> = [
  {key: 'general', title: 'General', hint: 'Used when a topic has no channel of its own.'},
  {key: 'Service', title: 'Service', hint: 'Shown on Service events.'},
  {key: 'Brotherhood', title: 'Brotherhood', hint: 'Shown on Brotherhood events.'},
  {key: 'Leadership', title: 'Leadership', hint: 'Shown on Leadership events.'},
  {key: 'officers', title: 'Officers', hint: 'Only officers ever receive this one.'},
];

/**
 * "Discuss in Slack" links (docs/decisions.md D17). Ordinary links to channels: nothing is posted to Slack, and Slack
 * decides who can open each channel.
 */
export function SlackLinksSettings() {
  const live = useLiveQuery<SlackLinks>('/api/slack/links', ONCE);
  const data = live.data && typeof live.data === 'object' && !Array.isArray(live.data) ? live.data : {};
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  return (
    <Section title="Slack channel links">
      <p className="muted small">Events and documents show "Discuss in Slack" with these. Copy a channel's link in Slack (Copy link) and paste it here.</p>
      {TOPICS.map((t) => (
        <form
          key={t.key + (live.data ? 'loaded' : '')}
          className="form-row slack-row"
          aria-label={`${t.title} channel`}
          onSubmit={async (e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            setBusy(true);
            try {
              await api.post(`/api/officer/slack/links/${t.key}`, {label: String(f.get('label') ?? ''), url: String(f.get('url') ?? '')});
              toast.success(String(f.get('url') ?? '').trim() ? 'Link saved' : 'Link removed');
              live.refresh();
            } catch (err) {
              toast.error((err as Error).message);
            } finally {
              setBusy(false);
            }
          }}
        >
          <Field label={`${t.title}: channel name`} optional hint={t.hint}>
            <input name="label" maxLength={80} placeholder={'#' + t.title.toLowerCase()} defaultValue={data[t.key]?.label ?? ''} />
          </Field>
          <Field label={`${t.title}: link`} optional>
            <input name="url" type="url" maxLength={300} placeholder="https://yourteam.slack.com/archives/…" defaultValue={data[t.key]?.url ?? ''} />
          </Field>
          <Button variant="secondary" disabled={busy}>Save<span className="sr-only"> {t.title} channel</span></Button>
        </form>
      ))}
    </Section>
  );
}
