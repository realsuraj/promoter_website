const problems = {
  BACKGROUND_PERMISSION_REQUIRED: ['Location allowed only while using the app', 'Open App info → Permissions → Location. Choose “Allow all the time” and enable precise location.'],
  PERMISSION_REQUIRED: ['Location access missing', 'Open app permissions and allow precise location all the time.'],
  PRECISE_REQUIRED: ['Precise location unavailable', 'Enable precise location in app permissions.'],
  GPS_DISABLED: ['Phone location switched off', 'Turn on location services and reopen the app.'],
  LOCATION_UNAVAILABLE: ['Location fix unavailable', 'Check GPS reception and retry in an open area.'],
  BACKGROUND_RESTRICTED: ['Android restricts background activity', 'Open App info → Battery and allow background use.'],
  SERVICE_STOPPED: ['Tracking service stopped', 'The app attempted a restart. Check for the attendance notification.'],
  SERVICE_START_FAILED: ['Tracking could not start', 'Open the app and check location and notification permissions.'],
  NOTIFICATIONS_DISABLED: ['Attendance notifications blocked', 'Enable app notifications and the attendance tracking channel.'],
  SAVE_FAILED: ['Phone could not save a GPS fix', 'Check free space on the phone and reopen the app.'],
  UPLOAD_FAILED: ['GPS upload failed', 'Check connectivity and reopen the app to retry saved fixes.'],
};

export function trackingSummary(day) {
  const punch = day.presenceReports?.at(-1);
  const start = Date.parse(punch?.checkedInAt);
  const now = Date.parse(day.generatedAt);
  const active = !punch?.checkedOutAt && now >= start && now < start + 86400000;
  const fix = Date.parse(day.lastSampleAt);
  const hasFix = fix >= start && fix <= now;
  const minutes = Math.floor((now - (hasFix ? fix : start)) / 60000);
  // Match the attendance service's five-minute upload grace period.
  const overdue = active && now - (hasFix ? fix : start) > (day.presenceIntervalMinutes + 5) * 60000;
  const reason = problems[punch?.trackingIssue];
  const laterFix = hasFix && fix > Date.parse(punch?.trackingIssueAt);
  const warning = active && (overdue || Boolean(reason && !laterFix));
  let title = !punch ? 'No synced punch' : !active ? 'Tracking period ended'
    : overdue ? 'GPS update overdue' : hasFix ? 'GPS update received' : 'Waiting for the first GPS update';
  let action = '';
  if (active && reason && !laterFix) {
    title = reason[0];
    action = reason[1];
  } else if (overdue) {
    action = 'The phone has not confirmed a cause. Check connectivity, background permissions and battery restrictions.';
  }
  return {title, warning, action, active, minutes, hasFix, laterFix,
    problem: reason?.[0], reportedAt: punch?.trackingIssueAt};
}
