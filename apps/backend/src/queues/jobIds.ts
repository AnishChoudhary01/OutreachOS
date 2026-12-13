/** Shared by persistence, enqueueing, and recovery. Never contains BullMQ's ':' separator. */
export function stableJobId(emailId: string) {
  if (!emailId) throw new Error('Email ID is required');
  return `email-${encodeURIComponent(emailId)}`;
}

/** Legacy/unrecognized records require operator review; never silently create a second job. */
export function hasCanonicalJobId(emailId: string, storedJobId: string) {
  return storedJobId === stableJobId(emailId);
}
