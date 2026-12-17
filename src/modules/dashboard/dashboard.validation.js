function parseSellerId(value) {
  const sellerId = Number(value);

  if (!Number.isInteger(sellerId) || sellerId <= 0) {
    return null;
  }

  return sellerId;
}

module.exports = { parseSellerId };
