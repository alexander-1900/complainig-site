const validatePhone = (phone) => {
  if (typeof phone !== 'string') return null;
  const cleanPhone = phone.replace(/\s/g, '').trim();
  return /^0[567][0-9]{8}$/.test(cleanPhone) ? cleanPhone : null;
};

const validateNIN = (nin) => {
  if (typeof nin !== 'string' && typeof nin !== 'number') return null;
  const cleanNIN = String(nin).trim();
  return /^\d{18}$/.test(cleanNIN) ? cleanNIN : null;
};

const normalizeUsername = (username) => {
  if (typeof username !== 'string') return '';
  return username.toLowerCase().replace(/\s+/g, '').trim();
};

const VALID_PRIORITIES = ['normal', 'urgent', 'very_urgent'];
const validatePriority = (p) => {
  return VALID_PRIORITIES.includes(p) ? p : null;
};

module.exports = { validatePhone, validateNIN, normalizeUsername, validatePriority };
