/** 远程客户端只连接主机，连接失败时绝不能启动第二个可写知识库。 */
export function resolveDesktopConnection(value = "") {
  const url = new URL(value || "http://127.0.0.1:47821");
  const local = url.protocol === "http:" && ["127.0.0.1", "localhost", "[::1]"].includes(url.hostname)
    && url.port === "47821";
  const privateRemote = url.protocol === "https:" && /^[a-z0-9-]+\.[a-z0-9-]+\.ts\.net$/.test(url.hostname) && !url.port;
  if ((!local && !privateRemote) || url.username || url.password || url.pathname !== "/" || url.search || url.hash) {
    throw new Error("桌面入口只接受默认本机地址或受保护的 Tailscale HTTPS 主机地址。");
  }
  return { url: url.origin, remote: !local, canStartLocalService: local };
}
