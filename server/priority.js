// STUB of server/priority
module.exports = { priorityLevel: p => Number(String(p || '').replace(/[^0-9]/g, '')) || 4 };
