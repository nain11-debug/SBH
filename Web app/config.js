(() => {
  const localHosts = new Set(["localhost", "127.0.0.1", "::1", "[::1]"]);
  const isLocalDevelopment = localHosts.has(window.location.hostname)
    && window.location.port !== "8080";
  const apiBaseUrl = isLocalDevelopment
    ? "http://localhost:3000/api"
    : "https://api.sulu.msp.com/api";
  const partnerPortalBaseUrl = isLocalDevelopment
    ? "http://localhost:5173/partners"
    : "https://sbh-partners.vercel.app";

  window.SBH_CONFIG = Object.freeze({ apiBaseUrl, partnerPortalBaseUrl });
})();
