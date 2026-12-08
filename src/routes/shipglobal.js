
const express = require("express");
const router = express.Router();

const SHIPGLOBAL_URL = "https://app.shipglobal.in";

router.post("/rates/calculate", async (req, res) => {
  try {
    const { package_weight, country_iso_code_2, postcode } = req.body;

    if (!package_weight || !country_iso_code_2 || !postcode) {
      return res.status(400).json({
        success: false,
        message: "package_weight, country_iso_code_2 and postcode are required",
      });
    }

    const username = process.env.SHIPGLOBAL_USERNAME;
    const password = process.env.SHIPGLOBAL_PASSWORD;

    if (!username || !password) {
      return res.status(503).json({
        success: false,
        message: "ShipGlobal API credentials are not configured",
      });
    }

    const response = await fetch(
      `${SHIPGLOBAL_URL}/apiv1/rates/calculate`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
          Username: username,
          Password: password,
        },
        body: JSON.stringify({
          package_weight: String(package_weight),
          country_iso_code_2: String(country_iso_code_2).toUpperCase(),
          postcode: String(postcode),
        }),
      }
    );

    const responseText = await response.text();

    let data;
    try {
      data = JSON.parse(responseText);
    } catch {
      data = { message: responseText };
    }

    return res.status(response.status).json(data);
  } catch (error) {
    console.error("[SHIPGLOBAL RATE ERROR]", error.message);

    return res.status(500).json({
      success: false,
      message: "Unable to calculate ShipGlobal rates",
    });
  }
});

module.exports = router;
