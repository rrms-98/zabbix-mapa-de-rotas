'use strict';

/* Enlace protegido (LAG): junta o estado dos caminhos e diz se a entrega continua. Só contas, nada mexe na tela. */
(function () {
	const STATES = {
		ok: {color: '#2ea44f', label: 'Protegido'},
		tight: {color: '#e0a100', label: 'Reserva insuficiente'},
		partial: {color: '#e8710a', label: 'Sem proteção'},
		down: {color: '#e02f2f', label: 'Fora do ar'},
		unknown: {color: '#8a8f94', label: 'Sem dado'}
	};
	const ORDER = ['ok', 'high', 'unknown', 'down'];
	const NEAR = 30;    // metros: mais perto que isso é o mesmo caminho físico
	const ENTRY = 500;  // metros: na chegada ao POP é normal os cabos se encontrarem
	const SHARED = 200; // metros: trecho comum mínimo, para um cruzamento não contar

	const worst = (states) => states.reduce((a, b) => ORDER.indexOf(b) > ORDER.indexOf(a) ? b : a, 'ok');
	const bps = (value) => {
		const at = value > 0 ? Math.max(0, Math.min(4, Math.floor(Math.log10(value) / 3))) : 0;
		return `${(value / 1000 ** at).toLocaleString('pt-BR', {maximumFractionDigits: 1})} ${['bps', 'Kbps', 'Mbps', 'Gbps', 'Tbps'][at]}`;
	};
	const list = (names) => names.length < 2 ? names.join('') : names.slice(0, -1).join(', ') + ' e ' + names[names.length - 1];
	const busiest = (end) => end?.bps && (end.bps.in !== undefined || end.bps.out !== undefined) ? Math.max(end.bps.in || 0, end.bps.out || 0) : null;
	const either = (link, read) => ['a', 'b'].map((side) => read(link[side])).find((value) => value !== null && value !== undefined) ?? null;
	const total = (values) => values.length && values.every((value) => value !== null) ? values.reduce((a, b) => a + b, 0) : null;

	/* Um trecho do caminho: a rota inteira ou só um par de portas dela. */
	const readMember = ({route, pair}, objects, status) => {
		const object = objects.get(route), now = status[route];
		const links = (now?.links || []).filter((link, index) => pair === undefined || pair === index);
		const states = links.flatMap((link) => Object.values(link).map((end) => ORDER.includes(end.state) ? end.state : 'unknown'));
		return {
			route, pair, name: object?.name || 'Rota apagada', linked: !!object?.links.length,
			state: states.length ? worst(states) : 'unknown',
			traffic: total(links.map((link) => either(link, busiest))),
			capacity: total(links.map((link) => either(link, (end) => end?.bps?.speed || null)))
		};
	};

	const inspect = (group, objects, status, lag = {}) => {
		const paths = group.paths.map((path) => {
			const members = path.map((member) => readMember(member, objects, status));
			const known = (field, pick) => members.every((member) => member[field] !== null) ? pick(...members.map((member) => member[field])) : null;
			return {members, name: members.map(({name}) => name).join(' + '), state: worst(members.map(({state}) => state)),
				traffic: known('traffic', Math.max), capacity: known('capacity', Math.min)};
		});
		const up = paths.filter(({state}) => state === 'ok' || state === 'high'), down = paths.filter(({state}) => state === 'down');
		const blind = paths.length - up.length - down.length;
		const lagDown = ['a', 'b'].some((side) => lag[side]?.state === 'down');
		const traffic = either(lag, busiest) ?? total(paths.map((path) => path.traffic));
		const capacity = total(up.map((path) => path.capacity));
		// O que sobra se o maior caminho cair.
		const spare = capacity !== null && up.length > 1 ? capacity - Math.max(...up.map((path) => path.capacity)) : null;
		const names = (some) => list(some.map(({name}) => name));
		const notes = [];
		let state, text, label;

		if (lagDown || (paths.length && down.length === paths.length)) {
			state = 'down';
			text = lagDown && down.length < paths.length ? 'A porta do LAG está fora do ar, mesmo com caminho funcionando.' : 'Todos os caminhos caíram.';
		}
		else if (down.length && up.length) {
			state = 'partial';
			if (up.length > 1) label = 'Proteção reduzida';
			text = `${names(down)} ${down.length === 1 ? 'caiu' : 'caíram'}. Entrega mantida por ${names(up)}.`;
			if (traffic !== null && capacity && traffic > capacity * .9) notes.push(`O que sobrou está no limite: ${bps(traffic)} de ${bps(capacity)}.`);
		}
		else if (down.length || blind || !paths.length) {
			state = 'unknown';
			text = down.length ? `${names(down)} ${down.length === 1 ? 'caiu' : 'caíram'}, e não há dado para saber se a entrega continua.`
				: `Sem dado de ${names(paths.filter(({state: s}) => s === 'unknown')) || 'nenhum caminho'}.`;
		}
		else if (paths.length === 1) {
			state = 'partial';
			text = 'Só há um caminho cadastrado.';
		}
		else if (traffic !== null && spare !== null && traffic > spare) {
			state = 'tight';
			text = `Se um caminho cair, sobram ${bps(spare)} para ${bps(traffic)} de tráfego.`;
		}
		else {
			state = 'ok';
			text = `${paths.length} caminhos no ar.` + (traffic !== null && spare !== null ? ` Se um cair, sobram ${bps(spare)} para ${bps(traffic)} de tráfego.` : '');
		}

		// Porta no ar, mas sem carregar nada enquanto as outras trabalham.
		if (up.length > 1) for (const path of up) {
			const others = up.filter((other) => other !== path && other.traffic !== null).map((other) => other.traffic);
			const mean = others.reduce((a, b) => a + b, 0) / (others.length || 1);
			if (path.traffic !== null && mean > 5e7 && path.traffic < mean / 1000) notes.push(`${path.name} está no ar, mas quase sem tráfego. A porta pode estar fora do LAG.`);
		}
		for (const {linked, name} of paths.flatMap(({members}) => members)) if (!linked) notes.push(`${name} não tem porta vinculada: não dá para saber se caiu.`);

		return {state, label: label || STATES[state].label, color: STATES[state].color, text, notes: [...new Set(notes)], paths, traffic, capacity};
	};

	/* Metros em que dois traçados passam juntos, fora da chegada às pontas. */
	const shared = (a, b) => {
		const scale = Math.cos(a[0][0][0] * Math.PI / 180) * 111320;
		const flat = (parts) => parts.map((part) => part.map(([lat, lng]) => [lng * scale, lat * 110574]));
		const [one, two] = [flat(a), flat(b)];
		const tips = [one, two].flatMap((parts) => { const last = parts[parts.length - 1]; return [parts[0][0], last[last.length - 1]]; });
		const far = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]);
		const lines = two.flatMap((part) => part.slice(1).map((end, i) => {
			const start = part[i], dx = end[0] - start[0], dy = end[1] - start[1];
			return {start, dx, dy, size: dx * dx + dy * dy, box: [Math.min(start[0], end[0]) - NEAR, Math.max(start[0], end[0]) + NEAR, Math.min(start[1], end[1]) - NEAR, Math.max(start[1], end[1]) + NEAR]};
		}));
		const near = ([x, y]) => lines.some(({start, dx, dy, size, box}) => {
			if (x < box[0] || x > box[1] || y < box[2] || y > box[3]) return false;
			const t = size ? Math.max(0, Math.min(1, ((x - start[0]) * dx + (y - start[1]) * dy) / size)) : 0;
			return Math.hypot(x - start[0] - dx * t, y - start[1] - dy * t) <= NEAR;
		});
		let length = 0, meters = 0;
		for (const part of one) for (let i = 1; i < part.length; i++) length += far(part[i - 1], part[i]);
		const step = Math.max(50, length / 2000);
		for (const part of one) for (let i = 1; i < part.length; i++) {
			const size = far(part[i - 1], part[i]), pieces = Math.max(1, Math.ceil(size / step));
			for (let k = 0; k < pieces; k++) {
				const f = (k + .5) / pieces, p = [0, 1].map((n) => part[i - 1][n] + (part[i][n] - part[i - 1][n]) * f);
				if (tips.every((tip) => far(tip, p) > ENTRY) && near(p)) meters += size / pieces;
			}
		}
		return meters >= SHARED ? meters : 0;
	};

	window.BbLag = {STATES, inspect, shared, bps, list};
})();
