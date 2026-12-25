/**
 * GCP 42 区域 & OCI 34 区域 浏览器端实时选区测速引擎
 * 采用「预热连接（丢弃首包 DNS/TCP/TLS 握手）+ 3 次复用连接采样取中位数」算法，
 * 真实测量当前网络环境（直连或代理）到各大云机房地区的网络延迟与抖动。
 */

import { fetchWithTimeout, median, sleep } from "./utils.js?v=f529f678ca";

export const GCP_REGIONS = [
	// 亚太 (11)
	{ id: "asia-east2", provider: "gcp", continent: "apac", nameZh: "中国香港", nameEn: "Hong Kong", code: "HK" },
	{ id: "asia-east1", provider: "gcp", continent: "apac", nameZh: "中国台湾 · 彰化", nameEn: "Taiwan", code: "TW" },
	{ id: "asia-northeast1", provider: "gcp", continent: "apac", nameZh: "日本 · 东京", nameEn: "Tokyo", code: "JP" },
	{ id: "asia-northeast2", provider: "gcp", continent: "apac", nameZh: "日本 · 大阪", nameEn: "Osaka", code: "JP" },
	{ id: "asia-northeast3", provider: "gcp", continent: "apac", nameZh: "韩国 · 首尔", nameEn: "Seoul", code: "KR" },
	{ id: "asia-southeast1", provider: "gcp", continent: "apac", nameZh: "新加坡", nameEn: "Singapore", code: "SG" },
	{ id: "asia-southeast2", provider: "gcp", continent: "apac", nameZh: "印尼 · 雅加达", nameEn: "Jakarta", code: "ID" },
	{ id: "asia-south1", provider: "gcp", continent: "apac", nameZh: "印度 · 孟买", nameEn: "Mumbai", code: "IN" },
	{ id: "asia-south2", provider: "gcp", continent: "apac", nameZh: "印度 · 德里", nameEn: "Delhi", code: "IN" },
	{ id: "australia-southeast1", provider: "gcp", continent: "apac", nameZh: "澳大利亚 · 悉尼", nameEn: "Sydney", code: "AU" },
	{ id: "australia-southeast2", provider: "gcp", continent: "apac", nameZh: "澳大利亚 · 墨尔本", nameEn: "Melbourne", code: "AU" },

	// 北美 (12)
	{ id: "us-west1", provider: "gcp", continent: "na", nameZh: "美西 · 俄勒冈", nameEn: "Oregon", code: "US" },
	{ id: "us-west2", provider: "gcp", continent: "na", nameZh: "美西 · 洛杉矶", nameEn: "Los Angeles", code: "US" },
	{ id: "us-west3", provider: "gcp", continent: "na", nameZh: "美西 · 盐湖城", nameEn: "Salt Lake City", code: "US" },
	{ id: "us-west4", provider: "gcp", continent: "na", nameZh: "美西 · 拉斯维加斯", nameEn: "Las Vegas", code: "US" },
	{ id: "us-central1", provider: "gcp", continent: "na", nameZh: "美中 · 爱荷华", nameEn: "Iowa", code: "US" },
	{ id: "us-south1", provider: "gcp", continent: "na", nameZh: "美南 · 达拉斯", nameEn: "Dallas", code: "US" },
	{ id: "us-east1", provider: "gcp", continent: "na", nameZh: "美东 · 南卡罗来纳", nameEn: "South Carolina", code: "US" },
	{ id: "us-east4", provider: "gcp", continent: "na", nameZh: "美东 · 弗吉尼亚", nameEn: "N. Virginia", code: "US" },
	{ id: "us-east5", provider: "gcp", continent: "na", nameZh: "美东 · 哥伦布", nameEn: "Columbus", code: "US" },
	{ id: "northamerica-northeast1", provider: "gcp", continent: "na", nameZh: "加拿大 · 蒙特利尔", nameEn: "Montreal", code: "CA" },
	{ id: "northamerica-northeast2", provider: "gcp", continent: "na", nameZh: "加拿大 · 多伦多", nameEn: "Toronto", code: "CA" },
	{ id: "northamerica-south1", provider: "gcp", continent: "na", nameZh: "墨西哥 · 克雷塔罗", nameEn: "Queretaro", code: "MX" },

	// 欧洲 (13)
	{ id: "europe-west3", provider: "gcp", continent: "eu", nameZh: "德国 · 法兰克福", nameEn: "Frankfurt", code: "DE" },
	{ id: "europe-west10", provider: "gcp", continent: "eu", nameZh: "德国 · 柏林", nameEn: "Berlin", code: "DE" },
	{ id: "europe-west2", provider: "gcp", continent: "eu", nameZh: "英国 · 伦敦", nameEn: "London", code: "GB" },
	{ id: "europe-west4", provider: "gcp", continent: "eu", nameZh: "荷兰 · 埃姆斯哈文", nameEn: "Netherlands", code: "NL" },
	{ id: "europe-west1", provider: "gcp", continent: "eu", nameZh: "比利时 · 圣吉兰", nameEn: "Belgium", code: "BE" },
	{ id: "europe-west9", provider: "gcp", continent: "eu", nameZh: "法国 · 巴黎", nameEn: "Paris", code: "FR" },
	{ id: "europe-west6", provider: "gcp", continent: "eu", nameZh: "瑞士 · 苏黎世", nameEn: "Zurich", code: "CH" },
	{ id: "europe-west8", provider: "gcp", continent: "eu", nameZh: "意大利 · 米兰", nameEn: "Milan", code: "IT" },
	{ id: "europe-west12", provider: "gcp", continent: "eu", nameZh: "意大利 · 都灵", nameEn: "Turin", code: "IT" },
	{ id: "europe-southwest1", provider: "gcp", continent: "eu", nameZh: "西班牙 · 马德里", nameEn: "Madrid", code: "ES" },
	{ id: "europe-north1", provider: "gcp", continent: "eu", nameZh: "芬兰 · 哈米纳", nameEn: "Finland", code: "FI" },
	{ id: "europe-north2", provider: "gcp", continent: "eu", nameZh: "瑞典 · 斯德哥尔摩", nameEn: "Stockholm", code: "SE" },
	{ id: "europe-central2", provider: "gcp", continent: "eu", nameZh: "波兰 · 华沙", nameEn: "Warsaw", code: "PL" },

	// 其他大洲 (6)
	{ id: "southamerica-east1", provider: "gcp", continent: "other", nameZh: "巴西 · 圣保罗", nameEn: "Sao Paulo", code: "BR" },
	{ id: "southamerica-west1", provider: "gcp", continent: "other", nameZh: "智利 · 圣地亚哥", nameEn: "Santiago", code: "CL" },
	{ id: "me-west1", provider: "gcp", continent: "other", nameZh: "以色列 · 特拉维夫", nameEn: "Tel Aviv", code: "IL" },
	{ id: "me-central1", provider: "gcp", continent: "other", nameZh: "卡塔尔 · 多哈", nameEn: "Doha", code: "QA" },
	{ id: "me-central2", provider: "gcp", continent: "other", nameZh: "沙特 · 达曼", nameEn: "Dammam", code: "SA" },
	{ id: "africa-south1", provider: "gcp", continent: "other", nameZh: "南非 · 约翰内斯堡", nameEn: "Johannesburg", code: "ZA" },
].map((r) => ({
	...r,
	key: `gcp:${r.id}`,
	endpoint: `https://storage.${r.id}.rep.googleapis.com/`,
}));

export const OCI_REGIONS = [
	// 亚太 (10)
	{ id: "ap-tokyo-1", provider: "oci", continent: "apac", nameZh: "日本 · 东京", nameEn: "Tokyo", code: "JP" },
	{ id: "ap-osaka-1", provider: "oci", continent: "apac", nameZh: "日本 · 大阪", nameEn: "Osaka", code: "JP" },
	{ id: "ap-seoul-1", provider: "oci", continent: "apac", nameZh: "韩国 · 首尔", nameEn: "Seoul", code: "KR" },
	{ id: "ap-chuncheon-1", provider: "oci", continent: "apac", nameZh: "韩国 · 春川", nameEn: "Chuncheon", code: "KR" },
	{ id: "ap-singapore-1", provider: "oci", continent: "apac", nameZh: "新加坡 1 (SIN)", nameEn: "Singapore 1", code: "SG" },
	{ id: "ap-singapore-2", provider: "oci", continent: "apac", nameZh: "新加坡 2 (XSP)", nameEn: "Singapore 2", code: "SG" },
	{ id: "ap-mumbai-1", provider: "oci", continent: "apac", nameZh: "印度 · 孟买", nameEn: "Mumbai", code: "IN" },
	{ id: "ap-hyderabad-1", provider: "oci", continent: "apac", nameZh: "印度 · 海得拉巴", nameEn: "Hyderabad", code: "IN" },
	{ id: "ap-sydney-1", provider: "oci", continent: "apac", nameZh: "澳大利亚 · 悉尼", nameEn: "Sydney", code: "AU" },
	{ id: "ap-melbourne-1", provider: "oci", continent: "apac", nameZh: "澳大利亚 · 墨尔本", nameEn: "Melbourne", code: "AU" },

	// 北美 (7)
	{ id: "us-sanjose-1", provider: "oci", continent: "na", nameZh: "美西 · 圣何塞", nameEn: "San Jose", code: "US" },
	{ id: "us-phoenix-1", provider: "oci", continent: "na", nameZh: "美西 · 凤凰城", nameEn: "Phoenix", code: "US" },
	{ id: "us-chicago-1", provider: "oci", continent: "na", nameZh: "美中 · 芝加哥", nameEn: "Chicago", code: "US" },
	{ id: "us-ashburn-1", provider: "oci", continent: "na", nameZh: "美东 · 阿什本", nameEn: "Ashburn", code: "US" },
	{ id: "ca-toronto-1", provider: "oci", continent: "na", nameZh: "加拿大 · 多伦多", nameEn: "Toronto", code: "CA" },
	{ id: "ca-montreal-1", provider: "oci", continent: "na", nameZh: "加拿大 · 蒙特利尔", nameEn: "Montreal", code: "CA" },
	{ id: "mx-queretaro-1", provider: "oci", continent: "na", nameZh: "墨西哥 · 克雷塔罗", nameEn: "Queretaro", code: "MX" },

	// 欧洲 (9)
	{ id: "eu-frankfurt-1", provider: "oci", continent: "eu", nameZh: "德国 · 法兰克福", nameEn: "Frankfurt", code: "DE" },
	{ id: "uk-london-1", provider: "oci", continent: "eu", nameZh: "英国 · 伦敦", nameEn: "London", code: "GB" },
	{ id: "eu-amsterdam-1", provider: "oci", continent: "eu", nameZh: "荷兰 · 阿姆斯特丹", nameEn: "Amsterdam", code: "NL" },
	{ id: "eu-paris-1", provider: "oci", continent: "eu", nameZh: "法国 · 巴黎", nameEn: "Paris", code: "FR" },
	{ id: "eu-marseille-1", provider: "oci", continent: "eu", nameZh: "法国 · 马赛", nameEn: "Marseille", code: "FR" },
	{ id: "eu-zurich-1", provider: "oci", continent: "eu", nameZh: "瑞士 · 苏黎世", nameEn: "Zurich", code: "CH" },
	{ id: "eu-milan-1", provider: "oci", continent: "eu", nameZh: "意大利 · 米兰", nameEn: "Milan", code: "IT" },
	{ id: "eu-stockholm-1", provider: "oci", continent: "eu", nameZh: "瑞典 · 斯德哥尔摩", nameEn: "Stockholm", code: "SE" },
	{ id: "eu-madrid-1", provider: "oci", continent: "eu", nameZh: "西班牙 · 马德里", nameEn: "Madrid", code: "ES" },

	// 其他大洲 (8)
	{ id: "sa-saopaulo-1", provider: "oci", continent: "other", nameZh: "巴西 · 圣保罗", nameEn: "Sao Paulo", code: "BR" },
	{ id: "sa-vinhedo-1", provider: "oci", continent: "other", nameZh: "巴西 · 维涅杜", nameEn: "Vinhedo", code: "BR" },
	{ id: "sa-santiago-1", provider: "oci", continent: "other", nameZh: "智利 · 圣地亚哥", nameEn: "Santiago", code: "CL" },
	{ id: "me-dubai-1", provider: "oci", continent: "other", nameZh: "阿联酋 · 迪拜", nameEn: "Dubai", code: "AE" },
	{ id: "me-abudhabi-1", provider: "oci", continent: "other", nameZh: "阿联酋 · 阿布扎比", nameEn: "Abu Dhabi", code: "AE" },
	{ id: "me-jeddah-1", provider: "oci", continent: "other", nameZh: "沙特 · 吉达", nameEn: "Jeddah", code: "SA" },
	{ id: "il-jerusalem-1", provider: "oci", continent: "other", nameZh: "以色列 · 耶路撒冷", nameEn: "Jerusalem", code: "IL" },
	{ id: "af-johannesburg-1", provider: "oci", continent: "other", nameZh: "南非 · 约翰内斯堡", nameEn: "Johannesburg", code: "ZA" },
].map((r) => ({
	...r,
	key: `oci:${r.id}`,
	endpoint: `https://objectstorage.${r.id}.oraclecloud.com/`,
}));

export const ALL_CLOUD_REGIONS = [...GCP_REGIONS, ...OCI_REGIONS];

async function pingEndpointOnce(endpoint, timeoutMs, signal) {
	const url = endpoint;
	const start = performance.now();
	// 纯 TCP/TLS 握手计时：使用 no-cors HEAD，且不读响应内容。
	// GCP regional rep.googleapis.com 与 OCI objectstorage 对根路径返回 400/404 是
	// 正常的「无有效对象」响应；握手成功即代表该区域可达，console 里的网络层
	// 状态码由 Chrome 打印，不影响测速结果。
	await fetchWithTimeout(
		url,
		{
			method: "HEAD",
			mode: "no-cors",
			cache: "no-store",
			referrerPolicy: "no-referrer",
			credentials: "omit",
			signal,
		},
		timeoutMs,
	);
	return Math.max(1, Math.round(performance.now() - start));
}

/**
 * 预热 1 次（丢弃首包握手）+ 连续 3 次采样计算中位数 / 最小值 / 抖动
 */
export async function probeCloudRegion(region, signal) {
	try {
		await pingEndpointOnce(region.endpoint, 3500, signal);
	} catch {
		return { ok: false, median: null, min: null, jitter: null, samples: [] };
	}

	const samples = [];
	for (let i = 0; i < 3; i += 1) {
		if (signal?.aborted) break;
		await sleep(50);
		try {
			const ms = await pingEndpointOnce(region.endpoint, 2800, signal);
			samples.push(ms);
		} catch {
			// 忽略单次波动
		}
	}

	if (!samples.length) {
		return { ok: false, median: null, min: null, jitter: null, samples: [] };
	}

	const min = Math.min(...samples);
	const max = Math.max(...samples);
	return {
		ok: true,
		median: median(samples),
		min,
		jitter: max - min,
		samples,
	};
}

/**
 * 批量并发测速指定区域列表
 */
export async function runCloudRegionTests(regions, { onUpdate, onDone, signal, concurrency = 6 }) {
	const queue = [...regions];
	const workers = Array.from({ length: Math.min(concurrency, queue.length) }, async () => {
		while (queue.length > 0) {
			if (signal?.aborted) break;
			const region = queue.shift();
			if (!region) break;
			const res = await probeCloudRegion(region, signal);
			if (!signal?.aborted) {
				onUpdate?.(region, res);
			}
		}
	});
	await Promise.all(workers);
	if (!signal?.aborted) onDone?.();
}
