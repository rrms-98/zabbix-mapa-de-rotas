'use strict';

/* Serviços (L2VC, VPLS, L3VPN, transporte): curvas entre os locais e lugar das etiquetas. Só contas, nada mexe na tela. */
(function () {
	const KINDS = {
		l2vc: {label: 'L2VC', color: '#a855f7', dash: '11 7', code: 'VC ID', hint: 'Ex.: 1042', vlan: true},
		vpls: {label: 'VPLS', color: '#ec4899', dash: '5 6', code: 'VSI (ID ou nome)', hint: 'Ex.: 2050', vlan: true, multi: true},
		vpn: {label: 'L3VPN', color: '#f08a24', dash: '1 9', code: 'Nome da VRF', hint: 'Ex.: ESCOLAS', multi: true},
		trans: {label: 'Transporte', color: '#12a594', dash: '18 6 3 6', code: 'Identificação', hint: 'Ex.: VLAN 310'}
	};
	const STEPS = 40;
	// Do meio para as pontas: a etiqueta fica no primeiro lugar livre.
	const SPOTS = [.5, .44, .56, .38, .62, .32, .68, .26, .74, .2, .8, .14, .86];

	const pairKey = (a, b) => [a, b].map((p) => p.map((n) => n.toFixed(3)).join()).sort().join('|');

	/* Curva de a até b, sempre para o mesmo lado. Vários serviços entre os mesmos locais abrem em leque. */
	const arc = (map, a, b, index = 0, count = 1, base = .3) => {
		const flip = a[1] > b[1] || a[1] === b[1] && a[0] < b[0];
		const p = map.project(flip ? b : a, 12), q = map.project(flip ? a : b, 12);
		const bend = base + index * Math.min(.13, .7 / count);
		const cx = (p.x + q.x) / 2 + (q.y - p.y) * bend, cy = (p.y + q.y) / 2 - (q.x - p.x) * bend;
		const points = [];
		for (let i = 0; i <= STEPS; i++) {
			const t = i / STEPS, u = 1 - t;
			points.push(map.unproject([u * u * p.x + 2 * u * t * cx + t * t * q.x, u * u * p.y + 2 * u * t * cy + t * t * q.y], 12));
		}
		return flip ? points.reverse() : points;
	};

	/* Todos falam com todos: em vez de um arco por par, cada local se liga a um centro comum. */
	const isMesh = ({info, geom}) => !!info.mesh && geom.length > 1;
	const star = (map, points) => {
		const flat = points.map((point) => map.project(point, 12)), mean = (axis) => flat.reduce((sum, p) => sum + p[axis], 0) / flat.length;
		const {lat, lng} = map.unproject([mean('x'), mean('y')], 12);
		return {center: [lat, lng], arcs: points.map((point) => arc(map, [lat, lng], point, 0, 1, .1))};
	};

	/* Posição de cada arco no leque: "serviço/arco" => [ordem, total]. */
	const fan = (services) => {
		const pairs = new Map(), result = new Map();
		for (const {objectid, geom} of services.filter((service) => !isMesh(service))) geom.forEach(([a, b], i) => {
			const key = pairKey(a, b);
			pairs.set(key, [...(pairs.get(key) || []), `${objectid}/${i}`]);
		});
		for (const ids of pairs.values()) ids.forEach((id, i) => result.set(id, [i, ids.length]));
		return result;
	};

	/* Junta as curvas que ligam os mesmos lugares. Locais a menos de "near" pixels um do outro, no zoom de agora, contam como
	   um lugar só, no ponto do que tem mais serviços. Volta só onde há mais de um serviço. */
	const bundles = (map, services, near = 30) => {
		const sites = new Map(), groups = new Map(), leads = [];
		const site = (at) => {
			const key = at.map((n) => n.toFixed(3)).join();
			if (!sites.has(key)) sites.set(key, {at, count: 0});
			return sites.get(key);
		};
		const arcs = services.filter((service) => !isMesh(service)).flatMap(({objectid, geom}) => geom.map(([a, b], i) => ({id: objectid, i, ends: [site(a), site(b)]})));
		for (const {ends} of arcs) for (const end of ends) end.count++;
		for (const one of [...sites.values()].sort((a, b) => b.count - a.count)) {
			const p = map.project(one.at);
			one.lead = leads.find((lead) => map.project(lead.at).distanceTo(p) < near) || one;
			if (one.lead === one) leads.push(one);
		}
		for (const {id, i, ends} of arcs) {
			// Dentro do mesmo lugar vale o par exato: a curva é curta, mas não some.
			const [a, b] = ends[0].lead === ends[1].lead ? ends : ends.map(({lead}) => lead), key = pairKey(a.at, b.at);
			if (!groups.has(key)) groups.set(key, {a: a.at, b: b.at, items: []});
			groups.get(key).items.push({id, i, flip: groups.get(key).a !== a.at});
		}
		return [...groups.values()].map((group) => ({...group, ids: [...new Set(group.items.map(({id}) => id))]})).filter(({ids}) => ids.length > 1);
	};

	/* Lugares possíveis da etiqueta ao longo de um traçado. */
	const spots = (parts) => {
		const line = parts.reduce((best, part) => part.length > best.length ? part : best, []).map((p) => L.latLng(p));
		const at = [0];
		for (let i = 1; i < line.length; i++) at.push(at[i - 1] + line[i - 1].distanceTo(line[i]));
		const total = at[at.length - 1];
		return SPOTS.map((share) => {
			const goal = total * share;
			let low = 1, high = line.length - 1;
			while (low < high) { const mid = low + high >> 1; if (at[mid] < goal) low = mid + 1; else high = mid; }
			const f = (goal - at[low - 1]) / (at[low] - at[low - 1] || 1), p = line[low - 1], q = line[low];
			return L.latLng(p.lat + (q.lat - p.lat) * f, p.lng + (q.lng - p.lng) * f);
		});
	};

	/* Primeiro lugar dentro da tela sem cobrir outra etiqueta. Sem lugar, ela só aparece ao aproximar. */
	const place = (map, options, width, taken) => {
		const size = map.getSize();
		for (const latlng of options) {
			const p = map.latLngToContainerPoint(latlng), box = [p.x - width / 2 - 3, p.x + width / 2 + 3, p.y - 13, p.y + 13];
			if (box[0] < 0 || box[1] > size.x || box[2] < 0 || box[3] > size.y - 40) continue;
			if (taken.some((other) => box[0] < other[1] && box[1] > other[0] && box[2] < other[3] && box[3] > other[2])) continue;
			taken.push(box);
			return latlng;
		}
		return null;
	};

	/* 17900000000 => 17,9G */
	const short = (value) => {
		if (value === undefined) return '–';
		const at = value > 0 ? Math.max(0, Math.min(4, Math.floor(Math.log10(value) / 3))) : 0;
		return (value / 1000 ** at).toLocaleString('pt-BR', {maximumFractionDigits: 1}) + ['b', 'K', 'M', 'G', 'T'][at];
	};
	const flow = (end) => end?.bps && (end.bps.in !== undefined || end.bps.out !== undefined) && end.state !== 'unknown' ? `↓${short(end.bps.in)} ↑${short(end.bps.out)}` : '';

	/* VLAN de uma porta: Vlanif1042, Vlan-interface10 ou subinterface 100GE0/0/1.310. A descrição não conta: pode citar outra. */
	const vlanOf = ({port, label}) => {
		for (const text of [String(port ?? ''), String(label ?? '').split('(')[0]]) {
			const found = text.match(/\bvlan(?:if|-?interface)?[\s-]*(\d{1,4})\b/i) || text.match(/[a-z][a-z-]*\d+(?:\/\d+)*\.(\d{1,4})\s*$/i);
			if (found && +found[1] >= 1 && +found[1] <= 4094) return String(+found[1]);
		}
		return null;
	};

	window.BbService = {vlanOf, isMesh, star, KINDS, arc, fan, bundles, spots, place, short, flow};
})();
