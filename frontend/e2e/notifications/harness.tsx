import React from 'react';
import {createRoot} from 'react-dom/client';
import {FeedbackProvider} from '../../src/components/feedback';
import {NotificationBell, NotificationPreferences, PhoneNotifications, SlackMessages, CalendarFeedSettings} from '../../src/features/notifications';
import '../../src/styles.css';

createRoot(document.getElementById('root')!).render(<FeedbackProvider><main style={{maxWidth: 760, margin: 'auto', padding: 16}}>
  <h1>Member updates</h1>
  <NotificationBell semester="semester" />
  <NotificationPreferences />
  <PhoneNotifications />
  <SlackMessages />
  <CalendarFeedSettings semester="semester" semesterName="Fall 2026" />
</main></FeedbackProvider>);
