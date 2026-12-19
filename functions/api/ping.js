import { json, meInfo } from "../_lib.js";

export async function onRequestGet({ request }) {
  const m = meInfo(request);
  return json({
    ok: true,
    serverTimeMs: Date.now(),
    isLocalDev: m.isLocalDev,
    ip: m.ip,
    version: m.version,
    colo: m.colo,
    httpProtocol: m.httpProtocol,
    tlsVersion: m.tlsVersion,
    tlsCipher: m.tlsCipher,
    tcpRtt: m.tcpRtt,
    quicRtt: m.quicRtt,
    edgeHandshakeRtt: m.edgeHandshakeRtt,
  });
}
