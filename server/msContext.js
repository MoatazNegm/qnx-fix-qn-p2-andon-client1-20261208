// STUB of server/msContext (shared MS context; tests set .db). Fixed answers: every moment is in shift 1 (06:00, 8 h).
module.exports = { db: null, shiftPlans: () => [], planAt: () => ({ startH: 6, startM: 0, durMs: 8 * 3600000 }),
  inScheduledShift: () => true, shiftLabelAtWall: () => 'Shift 1', logAudit: () => {}, ANDON: {}, andonClockStartMs: () => 0,
  andonEscalationEvent: () => null, andonSeenMap: () => new Map(), andonSlaForPriority: () => 15, andonSlaStats: () => ({}),
  sweepAndonSla: () => {} };
