const dashboardRepository = require("./dashboard.repository");

async function getOverview(sellerId) {
  const seller = await dashboardRepository.findSeller(sellerId);

  if (!seller) {
    return null;
  }

  const stats = await dashboardRepository.getStats(sellerId);
  const recentOrders = await dashboardRepository.getRecentOrders(sellerId);
  const recentShipments =
    await dashboardRepository.getRecentShipments(sellerId);

  return {
    seller,
    stats,
    recentOrders,
    recentShipments,
  };
}

module.exports = { getOverview };
