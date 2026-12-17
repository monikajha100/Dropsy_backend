const test = require("node:test");
const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const expressPath = require.resolve("express");
const requestLoggerPath = require.resolve("../src/middleware/requestLogger");

test("central logger redacts credentials and secret fields", () => {
  const loggerPath = require.resolve("../src/config/logger");
  const script = `
    const logger = require(${JSON.stringify(loggerPath)});
    logger.info({
      req: {
        headers: {
          authorization: "Bearer test-auth",
          cookie: "test-cookie",
          "set-cookie": "test-set-cookie"
        }
      },
      password: "test-password",
      token: "test-token",
      secret: "test-secret",
      apiKey: "test-api-key",
      context: {
        password: "nested-password",
        token: "nested-token",
        secret: "nested-secret"
      }
    }, "redaction test");
  `;
  const output = execFileSync(process.execPath, ["-e", script], {
    encoding: "utf8",
  });

  for (const secret of [
    "test-auth",
    "test-cookie",
    "test-set-cookie",
    "test-password",
    "test-token",
    "test-secret",
    "test-api-key",
    "nested-password",
    "nested-token",
    "nested-secret",
  ]) {
    assert.equal(output.includes(secret), false, `${secret} should be redacted`);
  }

  assert.match(output, /\[REDACTED\]/);
  assert.match(output, /"service":"dropsy-backend"/);
});

test("HTTP logger emits status and path without query or auth headers", () => {
  const script = `
    const express = require(${JSON.stringify(expressPath)});
    const requestLogger = require(${JSON.stringify(requestLoggerPath)});
    const app = express();
    app.use(requestLogger);
    app.get("/probe", (req, res) => res.status(201).send("ok"));

    const server = app.listen(0, "127.0.0.1", async () => {
      try {
        const address = server.address();
        await fetch(
          "http://127.0.0.1:" + address.port + "/probe?token=query-secret",
          { headers: { authorization: "Bearer header-secret" } }
        );
      } catch (error) {
        console.error(error);
        process.exitCode = 1;
      } finally {
        server.close();
      }
    });
  `;
  const output = execFileSync(process.execPath, ["-e", script], {
    encoding: "utf8",
  });

  assert.match(output, /"method":"GET"/);
  assert.match(output, /"url":"\/probe"/);
  assert.match(output, /"statusCode":201/);
  assert.equal(output.includes("query-secret"), false);
  assert.equal(output.includes("header-secret"), false);
});
