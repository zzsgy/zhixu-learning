import assert from "node:assert/strict";
import test from "node:test";
import { readPrivateAccessConfig, checkPrivateRequest } from "../lib/private-access.mjs";
import { checkLocalApiRequest } from "../lib/local-request-security.mjs";
import { resolveDesktopConnection } from "../desktop/connection.mjs";
import { assertEditVersion, nextEditTimestamp } from "../lib/edit-conflict.mjs";

const environment = { ZHIXU_PRIVATE_ORIGIN: "https://host.tail-test.ts.net", ZHIXU_TAILSCALE_USER: "owner@example.test" };
const config = readPrivateAccessConfig(environment);
const remoteHeaders = { host: config.host, "tailscale-user-login": config.login,
  "x-forwarded-proto": "https", "x-forwarded-host": config.host };
function check(headers, method = "GET", pathname = "/api/notes", address = "127.0.0.1", settings = config) {
  return checkPrivateRequest({ headers, method, socket: { remoteAddress: address } },
    new URL(pathname, "http://127.0.0.1:47821"), 47821, settings, checkLocalApiRequest);
}

test("私有配置默认关闭，错误来源/宽监听/缺失身份/演练模式均启动失败", () => {
  assert.equal(readPrivateAccessConfig({}).enabled, false);
  assert.equal(config.origin, environment.ZHIXU_PRIVATE_ORIGIN);
  for (const origin of ["http://host.tail-test.ts.net", "https://example.com", "https://host.tail-test.ts.net/path",
    "https://host.tail-test.ts.net:8443", "https://name:secret@host.tail-test.ts.net", "https://host.tail-test.ts.net/?a=1"]) {
    assert.throws(() => readPrivateAccessConfig({ ...environment, ZHIXU_PRIVATE_ORIGIN: origin }));
  }
  for (const values of [{ ZHIXU_HOST: "0.0.0.0" }, { ZHIXU_HOST: "::" }, { ZHIXU_TAILSCALE_USER: "" },
    { ZHIXU_TAILSCALE_USER: "owner,friend" }, { ZHIXU_RESTORE_DRILL: "1" }]) {
    assert.throws(() => readPrivateAccessConfig({ ...environment, ...values }));
  }
});

test("所有私有路径都要求回环代理、准确域名、HTTPS 和本人身份", () => {
  for (const route of ["/", "/app.js", "/api/health", "/api/documents/test/download", "/api/notes/test/export"]) {
    assert.equal(check(remoteHeaders, "GET", route), null);
    assert.ok(check({ ...remoteHeaders, "tailscale-user-login": "stranger@example.test" }, "GET", route));
    assert.ok(check({ ...remoteHeaders, "tailscale-user-login": undefined }, "GET", route));
  }
  for (const change of [{ host: "attacker.test" }, { "x-forwarded-proto": "http" }, { "x-forwarded-host": "attacker.test" },
    { "tailscale-funnel-request": "true" }, { host: "127.0.0.1:47821" }]) assert.ok(check({ ...remoteHeaders, ...change }));
  assert.ok(check(remoteHeaders, "GET", "/", "192.168.1.5"));
  assert.ok(check(remoteHeaders, "GET", "/", "100.64.0.5"));
  assert.ok(check(remoteHeaders, "GET", "/", "127.0.0.1", { enabled: false }));
  assert.equal(check({ host: "127.0.0.1:47821" }), null);
});

test("来源防护保留本机 CLI 和配对路由，私有写入必须同源", () => {
  assert.ok(check(remoteHeaders, "PATCH"));
  assert.equal(check({ ...remoteHeaders, origin: config.origin }, "PATCH"), null);
  for (const origin of ["null", "https://evil.test", "http://host.tail-test.ts.net", "http://127.0.0.1:47821"]) {
    assert.ok(check({ ...remoteHeaders, origin }, "PATCH"));
  }
  assert.ok(check({ ...remoteHeaders, origin: config.origin, "sec-fetch-site": "cross-site" }, "POST"));
  const extension = { ...remoteHeaders, origin: "chrome-extension://abcdefghijklmnop" };
  assert.equal(check(extension, "OPTIONS", "/api/browser/captures"), null);
  assert.equal(check(extension, "POST", "/api/browser/pair"), null);
  assert.ok(check(extension, "GET", "/api/notes"));
  assert.ok(check({ ...extension, "tailscale-user-login": undefined }, "POST", "/api/browser/pair"));
});

test("远程桌面断线不能回退成本地实例，任意公网和不安全地址不允许", () => {
  assert.equal(resolveDesktopConnection().canStartLocalService, true);
  assert.equal(resolveDesktopConnection(config.origin).canStartLocalService, false);
  assert.equal(resolveDesktopConnection(config.origin).remote, true);
  for (const address of ["http://192.168.1.5:47821", "https://example.com", "https://host.tail-test.ts.net/path"]) {
    assert.throws(() => resolveDesktopConnection(address));
  }
});

test("编辑令牌支持初始空状态，同毫秒及时间回拨也生成新版本", () => {
  const current = { updatedAt: "2026-09-22T01:00:00.000Z" };
  assert.equal(nextEditTimestamp(current.updatedAt, current.updatedAt), "2026-09-22T01:00:00.001Z");
  assert.equal(nextEditTimestamp(current.updatedAt, "2026-09-21T01:00:00.000Z"), "2026-09-22T01:00:00.001Z");
  assert.doesNotThrow(() => assertEditVersion({ expectedUpdatedAt: null }, { updatedAt: null }, true));
  assert.throws(() => assertEditVersion({}, current, true), { status: 428 });
  assert.throws(() => assertEditVersion({ expectedUpdatedAt: "old" }, current), { status: 409 });
});
