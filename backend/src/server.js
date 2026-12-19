import { app } from './app.js';
import { env } from './config/env.js';
import { startReminderJob } from './jobs/reminders.js';

app.listen(env.port, (err) => {
  if (err) throw err;
  console.log(`Server: http://localhost:${env.port}`);
  startReminderJob();
});
