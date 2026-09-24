/** 私有入口只信任本机 Tailscale Serve；不能用于任意反向代理或公网 Funnel。 */
export function readPrivateAccessConfig(environment = process.env) {
  const origin = String(environment.ZHIXU_PRIVATE_ORIGIN || "").trim();
  const login = String(environment.ZHIXU_TAILSCALE_USER || "").trim();
  if (!origin && !login) return Object.freeze({ enabled: false });
  let parsed;
  try { parsed = new URL(origin); } catch { throw new Error("ZHIXU_PRIVATE_ORIGIN 必须是完整的私有 HTTPS 地址。"); }
  if (parsed.protocol !== "https:" || !/^[a-z0-9-]+\.[a-z0-9-]+\.ts\.net$/.test(parsed.hostname)
    || parsed.port || parsed.username || parsed.password || parsed.pathname !== "/" || parsed.search || parsed.hash) {
    throw new Error("私有入口只支持 https://设备名.网络名.ts.net，不接受路径、端口或公网域名。");
  }
  if (!login || /[\s,\x00-\x1f\x7f]/.test(login) || login.length > 254) {
    throw new Error("请配置唯一的 ZHIXU_TAILSCALE_USER 登录名，不使用显示名称或通配符。");
  }
  if ((environment.ZHIXU_HOST?.trim() || "127.0.0.1") !== "127.0.0.1") {
    throw new Error("启用私有入口时知序必须监听 127.0.0.1，禁止直接暴露网卡。");
  }
  if (environment.ZHIXU_RESTORE_DRILL === "1") throw new Error("恢复演练不能启用私有入口。");
  return Object.freeze({ enabled: true, origin: parsed.origin, host: parsed.host, login });
}

export function isLoopbackAddress(address) {
  return ["127.0.0.1", "::1", "::ffff:127.0.0.1"].includes(address);
}

/** 默认本机校验仍由原模块处理；非空返回值意味着拒绝整个请求（含静态文件）。 */
export function checkPrivateRequest(request, url, port, config, checkLocal) {
  if (!isLoopbackAddress(request.socket?.remoteAddress)) return "只接受本机服务或本机私有代理连接。";
  const headers = request.headers;
  const host = String(headers.host || "").trim().toLowerCase();
  const localHosts = new Set([`127.0.0.1:${port}`, `localhost:${port}`, `[::1]:${port}`]);
  const proxyHeaders = Object.keys(headers).some((key) => /^(tailscale-|x-forwarded-|forwarded$)/i.test(key));
  if (localHosts.has(host)) {
    if (proxyHeaders) return "代理请求不能借用本机地址绕过身份检查。";
    return checkLocal(request, url, port);
  }
  if (!config.enabled || host !== config.host) return "请求的知序服务地址不受信任。";
  if (headers["x-forwarded-proto"] !== "https" || headers["x-forwarded-host"] !== config.host
    || headers["tailscale-funnel-request"] !== undefined) return "只接受配置的私有 HTTPS 代理，不接受公网入口。";
  if (headers["tailscale-user-login"] !== config.login) return "此私有入口只允许已配置的本人账号访问。";
  const origin = String(headers.origin || "");
  const extensionRoute = url.pathname === "/api/browser/pair" || url.pathname === "/api/browser/captures"
    || /^\/api\/browser\/captures\/[^/]+$/.test(url.pathname);
  // 这里只放行来源，后续仍必须经过扩展配对码/令牌验证。
  if (/^(chrome|moz)-extension:\/\/[a-z0-9-]+$/i.test(origin) && extensionRoute) return null;
  if (origin && origin !== config.origin) return "只允许已配置的私有知序页面访问。";
  const writes = !["GET", "HEAD", "OPTIONS"].includes(request.method || "GET");
  if (writes && (origin !== config.origin || headers["sec-fetch-site"] === "cross-site")) {
    return "私有入口修改请求必须来自同一 HTTPS 页面。";
  }
  return null;
}
