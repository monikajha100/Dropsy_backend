const pinoHttp = require("pino-http");
const logger = require("../config/logger");

module.exports = pinoHttp({
  logger,
  customLogLevel(req, res, error) {
    if (error || res.statusCode >= 500) {
      return "error";
    }

    if (res.statusCode >= 400) {
      return "warn";
    }

    return "info";
  },
  serializers: {
    req(req) {
      return {
        id: req.id,
        method: req.method,
        url: req.url.split("?")[0],
      };
    },
    res(res) {
      return { statusCode: res.statusCode };
    },
  },
});
