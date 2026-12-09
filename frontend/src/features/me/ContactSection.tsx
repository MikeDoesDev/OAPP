import {useEffect, useId, useState} from 'react';
import {Check, Copy} from 'lucide-react';
import {useToast} from '@/components/feedback';
import {Row} from '@/components/kit';
import {Button} from '@/components/ui/button';
import {contactItems, type ContactItem} from '@/features/me/contact';
import type {SharedContact} from '@/features/me/Profile';
import './contact.css';

const COPIED_MS = 2000;

/** Copies one item. The button shows "Copied" for a moment, and the toast announces it to screen readers. */
function CopyButton({item}: {item: ContactItem}) {
  const [copied, setCopied] = useState(false);
  const toast = useToast();
  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(false), COPIED_MS);
    return () => window.clearTimeout(timer);
  }, [copied]);
  async function copy() {
    try {
      await navigator.clipboard.writeText(item.copy);
      setCopied(true);
      toast.success(`${item.label} copied`);
    } catch {
      toast.error('Could not copy. Your browser blocked the clipboard. Press and hold the text to copy it.');
    }
  }
  return (
    <Button type="button" variant="quiet" className={'contact-copy' + (copied ? ' copied' : '')} onClick={() => void copy()} aria-label={`${copied ? 'Copied' : 'Copy'} ${item.label.toLowerCase()} ${item.text}`}>
      {copied ? <Check size={16} aria-hidden="true" /> : <Copy size={16} aria-hidden="true" />}
      <span aria-hidden="true">{copied ? 'Copied' : 'Copy'}</span>
    </Button>
  );
}

/**
 * A profile's Contact section: only the items its owner shares (D18). Tap the text to open mail, the phone or
 * Venmo, or Copy to copy it. Shows nothing when nothing is shared.
 */
export function ContactSection({contact}: {contact: SharedContact | null | undefined}) {
  const headingId = useId();
  const items = contactItems(contact);
  if (items.length === 0) return null;
  return (
    <section className="contact-section" aria-labelledby={headingId}>
      <h3 className="profile-subhead" id={headingId}>Contact</h3>
      <ul className="card-rows contact-list">
        {items.map((item) => (
          <Row
            key={item.key}
            title={
              <>
                <span className="contact-label">{item.label}</span>
                {item.href ? (
                  <a href={item.href} {...(item.href.startsWith('https:') ? {target: '_blank', rel: 'noopener noreferrer'} : {})}>
                    {item.text}
                  </a>
                ) : (
                  item.text
                )}
              </>
            }
            trailing={<CopyButton item={item} />}
          />
        ))}
      </ul>
    </section>
  );
}
