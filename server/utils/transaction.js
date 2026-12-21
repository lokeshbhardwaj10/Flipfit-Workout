const mongoose = require('mongoose');

const isTransactionUnsupported = (error) => (
  error && (
    error.code === 20 ||
    error.codeName === 'IllegalOperation' ||
    /transactions are not supported|replica set member or mongos|transaction numbers are only allowed/i.test(error.message || '')
  )
);

const withTransactionOrFallback = async (operation, fallback) => {
  const session = await mongoose.startSession();
  try {
    let result;
    await session.withTransaction(async () => {
      result = await operation(session);
    });
    return result;
  } catch (error) {
    if (!isTransactionUnsupported(error)) throw error;
    return fallback();
  } finally {
    await session.endSession();
  }
};

module.exports = { withTransactionOrFallback, isTransactionUnsupported };