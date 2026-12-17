const path = require("path");

require("dotenv").config({
  path: path.join(__dirname, ".env"),
});

const app = require("./src/app");
const logger = require("./src/config/logger");
const PORT = process.env.PORT || 5000;

app.listen(PORT, "0.0.0.0", () => {
  logger.info({ port: PORT }, "Dropshy backend started");
});
