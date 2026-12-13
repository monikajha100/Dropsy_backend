const router = require('express').Router();
const crypto = require('crypto');
const pool = require('./pool');

// Test ke liye sandbox. Live URL .env me SHIPGLOBAL_API_URL me daalo
const API_URL = process.env.SHIPGLOBAL_API_URL || 'https://v1.sandbox.shipglobal.in/apiv1';

// Sirf logged-in seller
router.use(async (req, res, next) => {
  try {
    const token = (req.headers.authorization || '').replace(/^Bearer\s+/i, '');
    const hash = crypto.createHash('sha256').update(token).digest('hex');
    const [rows] = await pool.query(
      `SELECT seller_id FROM seller_login_sessions
       WHERE session_token = ? AND status = 'active' AND expires_at > NOW() LIMIT 1`,
      [hash]
    );
    if (!rows.length) return res.status(401).json({ message: 'Seller login required' });
    next();
  } catch (e) {
    console.error('[COURIER AUTH]', e);
    res.status(500).json({ message: 'Authentication failed' });
  }
});

// GET /api/couriers/rates?weight=1&country=GB&postcode=AB32
router.get('/rates', async (req, res) => {
  const { weight, country, postcode } = req.query;
  const { SHIPGLOBAL_API_USERNAME: user, SHIPGLOBAL_API_PASSWORD: pass } = process.env;
  if (!weight || !country || !postcode) {
    return res.status(400).json({ message: 'Weight, country code aur postcode chahiye' });
  }
  if (!user || !pass) {
    return res.status(500).json({ message: '.env me ShipGlobal username/password nahi hai' });
  }
  try {
    const response = await fetch(`${API_URL}/rates/calculate`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        Authorization: 'Basic ' + Buffer.from(`${user}:${pass}`).toString('base64'),
      },
      body: JSON.stringify({
        package_weight: String(weight),
        country_iso_code_2: String(country).toUpperCase(),
        postcode: String(postcode),
      }),
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok || !data.success) {
      console.error('[SHIPGLOBAL RATES]', response.status, data);
      return res.status(502).json({ message: data.message || `ShipGlobal error (${response.status})` });
    }
    const billed = data.billed_weight_unit === 'GM' ? data.billed_weight / 1000 : data.billed_weight;
    res.json({
      couriers: (data.services || []).map((s) => ({
        id: s.title,
        name: s.title,
        service: 'International',
        eta: s.transit_time,
        weight: billed,
        charge: s.subtotal_fee,
      })),
    });
  } catch (e) {
    console.error('[SHIPGLOBAL RATES]', e);
    res.status(500).json({ message: 'ShipGlobal se rates nahi aaye' });
  }
});

module.exports = router;