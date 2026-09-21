const validatePhone = (phone) => {
  const cleanPhone = phone.replace(/\s/g, '');
  return /^0[567][0-9]{8}$/.test(cleanPhone) ? cleanPhone : null;
};

const validateNIN = (nin) => {
  return /^\d{18}$/.test(nin) ? nin : null;
};

module.exports = { validatePhone, validateNIN };
