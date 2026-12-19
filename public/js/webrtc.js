/**
 * WebRTC 本地与反射公网 IP 泄露检测（4 路 STUN 探测 + UDP/TCP/候选类型解析）
 * 利用 RTCPeerConnection + 多节点 STUN 采集 ICE Candidate 中的 IP 地址，
 * 区分局域网 IP、代理虚拟网卡、mDNS 隐私保护与公网 IPv4 / IPv6 反射泄露。
 */

const STUN_SERVERS = [
	{ urls: "stun:stun.cloudflare.com:3478" },
	{ urls: "stun:stun.l.google.com:19302" },
	{ urls: "stun:stun1.l.google.com:19302" },
	{ urls: "stun:global.stun.twilio.com:3478" },
];

const PRIVATE_V4_RE = /^(10\.|127\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.|192\.168\.)/;
const TUN_FAKE_IP_RE = /^198\.(18|19)\./;
const PRIVATE_V6_RE = /^(::1$|fe80:|fc|fd)/i;

function classifyAddress(rawAddress) {
	if (!rawAddress) return null;
	const address = String(rawAddress).trim().replace(/^\[|\]$/g, "");
	if (!address) return null;
	if (address.endsWith(".local")) {
		return { address, kind: "mdns", label: "mDNS 已保护", labelEn: "mDNS Protected" };
	}
	if (address.includes(".")) {
		if (TUN_FAKE_IP_RE.test(address)) {
			return { address, kind: "local", label: "代理虚拟网卡", labelEn: "Proxy TUN" };
		}
		return PRIVATE_V4_RE.test(address)
			? { address, kind: "local", label: "局域网 IPv4", labelEn: "Private IPv4" }
			: { address, kind: "public", label: "反射公网 IPv4", labelEn: "Public IPv4" };
	}
	if (address.includes(":")) {
		return PRIVATE_V6_RE.test(address)
			? { address, kind: "local", label: "本地私有 IPv6", labelEn: "Private IPv6" }
			: { address, kind: "public", label: "反射公网 IPv6", labelEn: "Public IPv6" };
	}
	return null;
}

function parseCandidateMeta(candidateObj) {
	const line = candidateObj?.candidate || "";
	const parts = line.trim().split(/\s+/);
	let address = candidateObj?.address || null;
	let protocol = candidateObj?.protocol || "udp";
	let port = candidateObj?.port || null;
	let candType = candidateObj?.type || "";

	// 标准 SDP candidate: candidate:<foundation> <component> <protocol> <priority> <ip> <port> typ <type>
	if (parts.length >= 8 && parts[0].startsWith("candidate:")) {
		if (!protocol && parts[2]) protocol = parts[2].toLowerCase();
		if (!address && parts[4]) address = parts[4];
		if (!port && parts[5]) port = Number(parts[5]) || null;
		const typIdx = parts.indexOf("typ");
		if (!candType && typIdx >= 0 && parts[typIdx + 1]) {
			candType = parts[typIdx + 1];
		}
	}

	return {
		address,
		protocol: String(protocol || "udp").toUpperCase(),
		port,
		candType: candType || "-",
	};
}

export function runWebRtcCheck(timeout = 3800) {
	return new Promise((resolve) => {
		const RTCPC =
			window.RTCPeerConnection || window.webkitRTCPeerConnection || window.mozRTCPeerConnection;

		if (!RTCPC) {
			resolve({
				supported: false,
				entries: [],
				candidates: [],
				hasPublic: false,
				hasUdpSrflx: false,
				stunCount: STUN_SERVERS.length,
				status: "浏览器未启用 WebRTC",
			});
			return;
		}

		const foundByIp = new Map();
		const detailedCandidates = new Map();
		let settled = false;
		let pc;

		const finish = () => {
			if (settled) return;
			settled = true;
			clearTimeout(timer);
			try {
				pc?.close();
			} catch {
				// 忽略关闭异常
			}
			const entries = Array.from(foundByIp.values());
			const candidates = Array.from(detailedCandidates.values());
			const hasPublic = entries.some((e) => e.kind === "public");
			const hasMdns = entries.some((e) => e.kind === "mdns");
			const hasUdpSrflx = candidates.some((c) => c.protocol === "UDP" && c.candType === "srflx");

			let status = "未检测到公网泄露";
			if (hasPublic) {
				status = "检测到公网反射 IP";
			} else if (hasMdns && entries.length === 1) {
				status = "mDNS 隐私保护生效";
			} else if (entries.length === 0) {
				status = "已屏蔽或无可用候选";
			}

			resolve({
				supported: true,
				entries,
				candidates,
				hasPublic,
				hasUdpSrflx,
				stunCount: STUN_SERVERS.length,
				status,
			});
		};

		const timer = setTimeout(finish, timeout);

		try {
			pc = new RTCPC({ iceServers: STUN_SERVERS });
			pc.createDataChannel("iptest");

			pc.onicecandidate = (event) => {
				if (!event?.candidate) {
					finish();
					return;
				}
				const meta = parseCandidateMeta(event.candidate);
				const classified = classifyAddress(meta.address);
				if (!classified) return;

				if (!foundByIp.has(classified.address)) {
					foundByIp.set(classified.address, {
						...classified,
						protocol: meta.protocol,
						candType: meta.candType,
						port: meta.port,
					});
				}
				const detailKey = `${classified.address}|${meta.protocol}|${meta.candType}`;
				if (!detailedCandidates.has(detailKey)) {
					detailedCandidates.set(detailKey, {
						...classified,
						protocol: meta.protocol,
						candType: meta.candType,
						port: meta.port,
					});
				}
			};

			pc.onicegatheringstatechange = () => {
				if (pc.iceGatheringState === "complete") {
					finish();
				}
			};

			pc.createOffer()
				.then((offer) => pc.setLocalDescription(offer))
				.catch(finish);
		} catch {
			finish();
		}
	});
}
