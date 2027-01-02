'use strict';

/* Equipamento em 3D: posição das portas, fontes e ventiladores de cada modelo e o desenho. */
(function () {
	// Traseira do gabinete S6730-S/H de 44 cm: 4 ventiladores e 2 fontes.
	const REAR = [
		{type: 'M', n: 1, side: 'back', box: [16.43, 17.98, -1.4, -.2, -20.85]},
		{type: 'fan', n: 1, side: 'back', leds: [[13.945, 1.54]], box: [10.35, 14.35, -2.05, 1.9, -20.9]},
		{type: 'fan', n: 2, side: 'back', leds: [[9.745, 1.58]], box: [6.15, 10.15, -2.05, 1.9, -20.9]},
		{type: 'fan', n: 3, side: 'back', leds: [[5.53, 1.58]], box: [1.95, 5.95, -2.05, 1.9, -20.9]},
		{type: 'fan', n: 4, side: 'back', leds: [[1.31, 1.575]], box: [-2.3, 1.75, -2.05, 1.9, -20.9]},
		{type: 'power', n: 1, side: 'back', dc: 'PDC1000S12-DB', leds: [[-3.69, 1.374]], box: [-11.8, -2.75, -2.05, 1.9, -20.9]},
		{type: 'power', n: 2, side: 'back', dc: 'PDC1000S12-DB', leds: [[-13.345, 1.374]], box: [-21.45, -12.4, -2.05, 1.9, -20.9]}
	];

	/* Huawei MA5800-X7: medidas da frente em unidades do desenho, tiradas das fotos (u para a direita, v para baixo), e a conta para centímetros. */
	const OLT = (() => {
		const X = (u) => (u - 709) * .03294, Y = (v) => (413.5 - v) * .0319;
		// Lugar de cada slot: [u esquerda, u direita, v alto, v baixo].
		const bay = (slot) => slot === 0 ? [66, 618, 24, 104] : slot > 9 ? [640 + (slot - 10) * 292, 930 + (slot - 10) * 292, 24, 104] : slot > 7 ? [66, 1222, 615 + (slot - 8) * 94, 707 + (slot - 8) * 94] : [66, 1222, 109 + (slot - 1) * 72, 179 + (slot - 1) * 72];
		// Porta 0 na direita, como na serigrafia.
		const pon = (slot, n) => { const v = bay(slot)[2]; return [150 + (15 - n) * 60, 210 + (15 - n) * 60, v + 16, v + 55]; };
		const uplink = (slot, n) => { const v = bay(slot)[2]; return [455 + (3 - n) * 62, 517 + (3 - n) * 62, v + 26, v + 67]; };
		return {X, Y, bay, pon, uplink, box: ([u0, u1, v0, v1], z) => [X(u0), X(u1), Y(v1), Y(v0), z]};
	})();

	/* As placas da OLT agora: o modelo com as peças de cada uma. "sign" muda quando uma placa ou um módulo entra ou sai. */
	const oltCards = (data) => {
		const {X, Y} = OLT, FACE = 21.2, ports = new Map((data?.ports || []).flatMap((port) => {
			const at = `${port.port}`.match(/^(?:PON |ethernet)0\/(\d+)\/(\d+)$/i);
			return at ? [[`${+at[1]}/${+at[2]}`, port]] : [];
		}));
		const cards = [], pieces = [];
		for (const {slot, type, state, active} of data?.boards || []) {
			if (!(slot >= 0 && slot < 12)) continue;
			const own = [...ports.keys()].map((key) => key.split('/').map(Number)).filter(([at]) => at === slot).map(([, n]) => n);
			const code = type.replace(/^H\d{3}/, '').replace(/-.*/, '') || 'Placa';
			const kind = slot > 9 ? 'power' : slot > 7 ? 'control' : slot === 0 ? 'universal' : own.length || /^(GP|XG|XS|CG|CS|TW|FL)/.test(code) ? 'pon' : 'other';
			const count = kind === 'pon' ? Math.max(...own, 0) < 8 && (own.length > 0 || /D$/.test(code)) ? 8 : 16 : kind === 'control' ? 4 : 0;
			const card = {slot, type, code, kind, plugs: []}, [u0, u1, v0] = OLT.bay(slot), led = kind === 'power' ? [u1 - 62, v0 + 59] : kind === 'control' ? [1156, v0 + 46] : kind === 'universal' ? [530, v0 + 50] : [1135, v0 + 45];
			for (let n = 0; n < count; n++) {
				const port = ports.get(`${slot}/${n}`), up = ['ok', 'high'].includes(port?.state), lit = port?.onu ? port.onu.online > 0 : up;
				const plug = card.plugs[n] = !port || !(port.module || up || port.onu?.total) ? 0 : lit ? 2 : 1, pon = kind === 'pon', spot = pon ? OLT.pon(slot, n) : OLT.uplink(slot, n);
				const glow = pon ? [[X(spot[0] + 12), Y(v0 + 9), 'lamp', 'both']] : [[X(779), Y(v0 + 31 + n * 11), 'lamp', 'link'], [X(793), Y(v0 + 31 + n * 11), 'lamp', 'traffic']];
				pieces.push({type: pon ? 'P' : 'E', id: `${pon ? 'P' : 'E'}${slot}/${n}`, n, title: `${pon ? 'PON ' : 'ethernet'}0/${slot}/${n}`, box: OLT.box(spot, FACE + (plug ? .35 : .13)), glow, flat: FACE + .02});
			}
			pieces.push({type: kind === 'power' ? 'power' : 'card', id: `slot${slot}`, n: slot, at: slot, title: `${kind === 'power' ? 'Fonte' : 'Placa'} ${slot} · ${code}`, about: [type, kind === 'control' && active !== null ? active ? 'controladora ativa' : 'controladora reserva' : ''].filter(Boolean).join(' · '),
				state, box: OLT.box(OLT.bay(slot), FACE + .03), leds: [[X(led[0]), Y(led[1])]], flat: FACE + .02});
			cards.push(card);
		}
		pieces.push({type: 'fan', id: 'fan1', n: 1, title: 'Ventilação', box: OLT.box([1250, 1382, 12, 815], FACE + .13), leds: [[X(1316), Y(363.5)]], flat: FACE + .13});
		return {cards, pieces, sign: JSON.stringify(cards.map(({slot, type, plugs}) => [slot, type, plugs.join('')])),
			note: cards.length ? 'As placas aparecem conforme o que o Zabbix lê em cada slot. A traseira está sem detalhes no desenho.' : 'O Zabbix ainda não informou as placas desta OLT. Elas aparecem sozinhas quando o host tiver os itens de placa.'};
	};

	// MikroTik RB4011: centro de cada conector de rede.
	const RB_JACKS = [-6.34, -4.92, -3.5, -2.08, -.66, 4.11, 5.53, 6.95, 8.37, 9.79];
	const UPLINKS = [[14.135, 16.116], [16.713, 18.694], [19.287, 21.268]].map(([x0, x1], i) => ({type: 'C', first: 1 + i * 2, cols: 1, box: [x0, x1, -1.456, 1.097, 21.5]}));
	// Medidas do próprio modelo: [x esquerda, x direita, y baixo, y alto, z]. As portas ímpares ficam embaixo.
	// "cols": portas em pares, da esquerda para a direita. "side": em que face está. "leds": LEDs de estado da peça, [x, y].
	const MODELS = {
		'S6730-H24X4Y4C': {
			label: 'CloudEngine S6730-H24X4Y4C', match: /S6730-H24X4Y4C/i, note: 'Neste modelo as fontes ficam na frente.',
			blocks: [
				{type: 'X', first: 1, cols: 6, box: [-10.017, -1.318, -1.21, 1.39, 9.05]},
				{type: 'X', first: 13, cols: 6, box: [-.312, 8.387, -1.21, 1.39, 9.05]},
				{type: 'Y', first: 1, cols: 2, box: [9.458, 12.456, -1.292, 1.329, 9.05]},
				{type: 'C', first: 1, cols: 2, dark: true, box: [13.49, 17.455, -1.247, 1.364, 9.05]}
			],
			parts: [
				{type: 'M', n: 1, box: [17.95, 19.5, -1.2, -.05, 9.02]},
				{type: 'power', n: 1, leds: [[-10.512, 1.232], [-18.21, -1.52]], box: [-21.46, -16.6, -1.8, 2.2, 9.83]},
				{type: 'power', n: 2, leds: [[-10.512, .922]], box: [-16.47, -11.9, -1.8, 2.2, 9.83]}
			]
		},
		'S6730-S24X6Q': {
			label: 'CloudEngine S6730-S24X6Q', match: /S6730-S24X6Q/i,
			blocks: [
				{type: 'X', first: 1, cols: 8, box: [-21.305, -9.79, -1.49, 1.136, 21.5]},
				{type: 'X', first: 17, cols: 4, box: [-9.478, -3.688, -1.431, 1.111, 21.5]},
				{type: 'Q', first: 1, cols: 1, box: [14.135, 16.116, -1.456, 1.097, 21.5]},
				{type: 'Q', first: 3, cols: 1, box: [16.713, 18.694, -1.456, 1.097, 21.5]},
				{type: 'Q', first: 5, cols: 1, box: [19.287, 21.268, -1.456, 1.097, 21.5]}
			],
			parts: REAR
		},
		// A Huawei não publica o 3D destes dois. O gabinete é o do S24X6Q: muda o texto da frente e, no de 48, entram mais portas.
		'S6730-H24X6C': {
			label: 'CloudEngine S6730-H24X6C', match: /S6730-H24X6C/i, file: 'S6730-S24X6Q', print: 'S6730-H24X6C',
			blocks: [
				{type: 'X', first: 1, cols: 8, box: [-21.305, -9.79, -1.49, 1.136, 21.5]},
				{type: 'X', first: 17, cols: 4, box: [-9.478, -3.688, -1.431, 1.111, 21.5]},
				...UPLINKS
			],
			parts: REAR
		},
		'S6730-H48X6C': {
			label: 'CloudEngine S6730-H48X6C', match: /S6730-H48X6C/i, file: 'S6730-S24X6Q', print: 'S6730-H48X6C', copies: [11.79, 23.58],
			blocks: [
				...[0, 11.79, 23.58].map((x, i) => ({type: 'X', first: 1 + i * 16, cols: 8, box: [-21.305 + x, -9.79 + x, -1.49, 1.136, 21.5]})),
				...UPLINKS
			],
			parts: REAR
		},
		// Gabinete montado em CHASSIS, com as portas do arquivo do S24X6Q.
		'S6720-50L-HI-48S': {
			label: 'S6720-50L-HI-48S', match: /S6720-50L-HI-48S/i, file: 'S6730-S24X6Q', note: 'As portas 45 a 48 e as duas 100GE são de uso alternado.',
			blocks: [
				...[0, 11.79, 23.58].map((x, i) => ({type: 'X', first: 1 + i * 16, cols: 8, box: [-21.305 + x, -9.79 + x, -1.49, 1.136, 21.5]})),
				...UPLINKS.map((block, i) => ({...block, type: i ? 'Q' : 'C'}))
			],
			parts: [
				{type: 'M', n: 1, side: 'back', box: [.25, 1.75, -1.2, -.02, -20.85]},
				{type: 'power', n: 1, side: 'back', swap: true, leds: [[20.15, 1]], box: [11.65, 22, -2.05, 2.05, -20.85]},
				{type: 'fan', n: 1, side: 'back', leds: [[10.45, 1]], box: [2.35, 11.55, -2.05, 2.05, -20.85]},
				{type: 'fan', n: 2, side: 'back', leds: [[-3.28, 1]], box: [-11.4, -2.2, -2.05, 2.05, -20.85]},
				{type: 'power', n: 2, side: 'back', swap: true, leds: [[-13.4, 1]], box: [-21.9, -11.55, -2.05, 2.05, -20.85]}
			]
		},
		'S6720-54C-EI-48S-DC': {
			label: 'S6720-54C-EI-48S-DC', match: /S6720-54C-EI-48S-DC/i, file: 'S6730-S24X6Q',
			blocks: [
				...[0, 1, 2, 3].map((i) => ({type: 'X', first: 1 + i * 12, cols: 6, box: [-20.2 + i * 8.83, -11.515 + i * 8.83, -1.431, 1.111, 21.5]})),
				{type: 'Q', first: 1, cols: 1, box: [15.93, 17.911, -1.456, 1.097, 21.5]}
			],
			parts: [
				{type: 'M', n: 1, box: [18.45, 19.9, -1.3, -.19, 21.25]},
				{type: 'fan', n: 1, side: 'back', leds: [[7.6, 1]], box: [-1.27, 8.65, -2, 2, -21.32]},
				{type: 'power', n: 2, side: 'back', box: [-11.32, -1.37, -2, 2, -21.32]},
				{type: 'power', n: 1, side: 'back', leds: [[-12.8, 1]], box: [-22, -11.42, -2, 2, -21.32]}
			]
		},
		'DM4370': {
			label: 'Datacom DM4370 4GT+4GX+4XS', match: /DM4370/i, make: 'datacom', tint: .6,
			// Abre no ângulo da foto do fabricante, em diagonal e a mais de um metro. De frente, a tampa quadrada parecia grande demais.
			lens: 7, tilt: .27, turn: -.38, fill: .54, arrows: [-.45, -.15, .15, .45],
			blocks: [
				{type: 'G', first: 1, cols: 2, fill: .747, shape: 'rj45', box: [-3.3, .04, -1.41, 1.11, 21.38]},
				...[['G', 5, 1.09], ['G', 7, 3], ['T', 1, 4.9], ['T', 3, 6.8]].map(([type, first, x]) => ({type, first, cols: 1, fill: .69, box: [x - .81, x + .81, -1.42, 1.12, 21.46]}))
			],
			parts: [
				{type: 'fan', n: 1, side: 'back', box: [1.33, 4.98, -1.76, 1.89, 2.25]},
				{type: 'power', n: 1, side: 'back', box: [-7.75, -4.35, -1.05, 1.45, 2]},
				{type: 'power', n: 2, side: 'back', box: [-3.77, -2.71, -1.47, -.2, 2.15], spare: 'Entrada 12 V de reserva: sem fonte externa ligada, é normal ficar sem energia.'}
			]
		},
		'DM4050': {
			// O 24GT tem outra frente.
			label: 'Datacom DM4050 24GX+6XS', match: /DM4050(?!.*24GT)/i, make: 'datacom4050', tint: .6, arrows: [-.45, -.15, .15, .45], note: 'Neste modelo as fontes ficam na frente. A traseira está sem detalhes no desenho.',
			blocks: [
				...[-4.5, 4.64].map((x, i) => ({type: 'G', first: 1 + i * 12, cols: 6, fill: .69, box: [x, x + 8.7, -1.42, 1.12, 21.46]})),
				...[15.4, 17.26, 19.13].map((x, i) => ({type: 'T', first: 1 + i * 2, cols: 1, fill: .69, box: [x - .81, x + .81, -1.42, 1.12, 21.46]}))
			],
			parts: [
				{type: 'power', n: 1, leds: [[-18.66, -1.26]], box: [-22.05, -15.27, -2, 2.08, 21.3]},
				{type: 'power', n: 2, leds: [[-11.48, -1.26]], box: [-14.87, -8.09, -2, 2.08, 21.3]}
			]
		},
		// O chassi é fixo; as placas entram conforme o que o Zabbix lê em cada slot.
		'MA5800-X7': {
			label: 'Huawei SmartAX MA5800-X7', match: /MA5800-?X7\b/i, make: 'ma5800x7', tint: .5, tilt: .2, fill: 1.3, front: 21.2, screws: [9.86, -8.62], blocks: [], parts: [], plug: (data) => oltCards(data),
			// O nome do sistema não diz o tamanho do chassi: as fontes nos slots 10 e 11 dizem.
			fits: ({boards = []}) => boards.some(({slot, type}) => (slot === 10 || slot === 11) && /^H\d+PI/.test(type)) && boards.every(({slot}) => slot < 12)
		},
		// Os LEDs das dez portas ficam juntos, no meio da frente; os de cada porta seguem os outros modelos. O modelo com Wi-Fi tem antenas e não é este.
		'RB4011iGS': {
			label: 'MikroTik RB4011iGS+RM', match: /RB4011iGS(?!\+?5)/i, make: 'rb4011', tint: .6, lens: 8, tilt: .3, turn: -.3, fill: .62, front: 21.2, blocks: [],
			parts: [
				{type: 'S', n: 1, box: [-9.2, -7.65, -.93, .4, 21.3], glow: [[-9.61, -.49, 'dot', 'both']]},
				...RB_JACKS.map((x, i) => ({type: 'R', n: i + 1, shape: 'rj45', latch: 'up', box: [x - .62, x + .62, -1.1, .28, 21.34], glow: [[x - .51, .17, 'lamp', 'traffic'], [x + .51, .17, 'lamp', 'link'], [.7 + i % 5 * .507, i < 5 ? .09 : -.49, 'dot', 'link']]})),
				{type: 'power', n: 1, side: 'back', box: [-6.75, -5.86, -.4, .36, 9.2]}
			]
		},
		// Uma peça só: a bateria toda. Os LEDs do desenho seguem a carga e os alertas.
		'ZXESM-R311': {
			label: 'ZTE ZXESM R311 (bateria)', match: /ZXESM[ -]?R311/i, make: 'r311', tilt: .24, turn: -.3, lens: 12, fill: .8, front: 21.2, note: 'A traseira está sem detalhes no desenho.', blocks: [], plug: (data) => batteryLights(data),
			parts: [{type: 'battery', n: 1, title: 'Bateria', box: [-22.04, 22.04, -6.46, 6.46, 24.96], flat: 24.96, shade: .12}]
		},
		// Os retificadores entram conforme a quantidade que o Zabbix lê; gaveta vazia vira tampa.
		'ETP4890': {
			label: 'Huawei ETP4890 (fonte -48 V)', match: /ETP4890/i, make: 'etp4890', tint: .6, tilt: .26, turn: -.3, lens: 12, fill: 1, front: 21.2, screws: [3.91, -3.71], blocks: [], parts: [], plug: (data) => etpModules(data),
			note: 'O Zabbix não informa a gaveta de cada retificador: o desenho segue a ordem dos números.'
		},
		// Sem arquivo 3D: a caixa é desenhada aqui. Neste as portas ímpares ficam em cima.
		'InstantOn-1930-48G': {
			label: 'Instant On 1930 48G', match: /Instant ?On 1930 48G|JL68[56]A/i, size: [44.2, 4.4, 25.7], title: ['Instant On', 'Switch Series 1930'],
			blocks: [
				{type: 'N', first: 1, cols: 6, oddTop: true, fill: .9, shape: 'rj45', box: [-21.56, -12.88, -1.55, 1.11, 12.88]},
				{type: 'N', first: 13, cols: 6, oddTop: true, fill: .9, shape: 'rj45', box: [-12.52, -3.81, -1.55, 1.11, 12.88]},
				{type: 'N', first: 25, cols: 6, oddTop: true, fill: .9, shape: 'rj45', box: [-3.45, 5.27, -1.55, 1.11, 12.88]},
				{type: 'N', first: 37, cols: 6, oddTop: true, fill: .9, shape: 'rj45', box: [5.58, 14.34, -1.55, 1.11, 12.88]},
				{type: 'N', first: 49, cols: 1, oddTop: true, fill: .9, dark: true, box: [15, 16.6, -1.55, 1.11, 12.88]},
				{type: 'N', first: 51, cols: 1, oddTop: true, fill: .9, dark: true, box: [17, 18.6, -1.55, 1.11, 12.88]}
			],
			parts: [{type: 'power', n: 1, side: 'back', box: [-20.5, -16.5, -1.6, 1.6, -12.88]}]
		}
	};
	// Nome da porta no Zabbix para cada tipo desenhado.
	const PORTS = {
		X: {test: 'XGigabitEthernet|XGE|10GE|Ten-?GigabitEthernet', name: 'XGigabitEthernet'},
		Y: {test: '25GE', name: '25GE'},
		Q: {test: '40GE', name: '40GE'},
		C: {test: '100GE|40GE', name: '100GE'},
		M: {test: 'MEth', name: 'MEth'},
		// Datacom: gigabit-ethernet-1/1/5. Nele a placa é a 1.
		G: {test: 'gigabit-ethernet-', name: 'gigabit-ethernet-', card: 1},
		T: {test: 'ten-gigabit-ethernet-', name: 'ten-gigabit-ethernet-', card: 1},
		// OLT: a placa muda, então o slot faz parte do nome da peça. PON 0/1/15 é a P1/15.
		P: {test: 'PON ', slot: true},
		E: {test: 'ethernet', slot: true},
		// MikroTik: o nome pode ter um complemento, como ether4-CLIENTE. "ether1.100" é uma VLAN.
		R: {plain: /^ether(\d+)(?![\d.])/i, name: 'ether'},
		S: {plain: /^sfp-sfpplus(\d+)(?![\d.])/i, name: 'sfp-sfpplus'},
		// Só o número, como "Porta 5" ou "5".
		N: {plain: /^(?:porta |port )?(\d+)$/i, name: 'Porta '}
	};
	const PARTS = {power: 'Fonte', fan: 'Ventilador', card: 'Placa', battery: 'Bateria', feed: 'Distribuição', rectifier: 'Retificador', smu: 'Controladora'};
	const isPort = (type) => !!PORTS[type];

	/* Peças do modelo, uma por porta, fonte ou ventilador. */
	const slots = (model) => [
		...model.blocks.flatMap(({type, first, cols, oddTop = false, fill = .64, shape, dark, box: [x0, x1, y0, y1, z]}) => {
			const w = (x1 - x0) / cols, h = (y1 - y0) / 2 * fill;
			return Array.from({length: cols * 2}, (none, i) => {
				const x = x0 + w * Math.floor(i / 2), top = !!(i % 2) !== oddTop;
				return {id: type + (first + i), type, n: first + i, shape, dark, top, mid: (y0 + y1) / 2, side: 'front', box: [x + w * .07, x + w * .93, top ? y1 - .06 - h : y0 + .06, top ? y1 - .06 : y0 + .06 + h, z]};
			});
		}),
		...model.parts.map((part) => ({side: 'front', ...part, id: part.type + part.n})),
		...(model.pieces || []).map((piece) => ({side: 'front', ...piece}))
	];

	/* O modelo com as placas que este equipamento tem agora. Nos de porta fixa é sempre o mesmo. */
	const fitted = new WeakMap();
	const fit = (name, data) => {
		const model = MODELS[name];
		if (!model?.plug) return model;
		if (!data) return {...model, ...model.plug(null)};
		const known = fitted.get(data) || new Map();
		fitted.set(data, known);
		if (!known.has(name)) known.set(name, {...model, ...model.plug(data)});
		return known.get(name);
	};

	/* Porta do Zabbix de uma peça: XGigabitEthernet0/0/5 é a peça X5 do equipamento 0 da pilha. */
	const portOf = (port, model) => {
		const all = slots(model), drawn = new Set(all.map(({id}) => id));
		let other = null;
		for (const text of [String(port.port ?? ''), String(port.label ?? '').split('(')[0]]) {
			for (const type of new Set(all.map((slot) => slot.type).filter(isPort))) {
				const {plain, test, card = 0, slot} = PORTS[type];
				if (plain) {
					const number = text.trim().match(plain);
					if (number) return {unit: 0, id: type + +number[1]};
					continue;
				}
				const found = text.match(new RegExp(`(?:^|\\s)(?:${test})(\\d+)/${slot ? '(\\d+/\\d+)' : card + '/(\\d+)'}\\s*$`, 'i'));
				if (!found) continue;
				// Há modelos com 40GE em dois tipos de porta: vale o que tem esse número. O número do meio é a placa: nos Huawei, 0 é o próprio equipamento.
				const at = {unit: +found[1], id: type + (slot ? found[2] : +found[2])};
				if (drawn.has(at.id)) return at;
				other ??= at;
			}
		}
		return other;
	};

	/* Número da fonte ou do ventilador no nome do item: "POWER Card 0/PWR2" é a 2 e "Fonte 0/5" é a 5. */
	const partNumber = ({name, kind, n}) => {
		if (n) return n;
		const words = kind === 'fan' ? 'fan|ventilador|ventoinha|cooler' : 'pwr|psu|power|fonte';
		const near = [...name.matchAll(new RegExp(`(?:${words})\\D{0,10}?(?:\\d+/)*(\\d+)`, 'gi'))].pop();
		const first = near || name.match(/(\d+)(?!.*\d)/);
		return first ? +first[1] : null;
	};

	/* Itens de mesmo nome, um por peça ("#0: Fan status" duas vezes): o que os separa é a ordem em que foram criados. Devolve item => número da peça. */
	const twins = (parts, kind, count) => {
		const found = new Map(), own = parts.filter((part) => part.kind === kind).sort((a, b) => a.itemid - b.itemid), names = new Map();
		if (count < 2 || new Set(own.map(partNumber)).size > 1) return found;
		for (const part of own) names.set(part.name, [...names.get(part.name) || [], part]);
		const same = [...names.values()];
		if (same.some((list) => list.length > count) || !same.some((list) => list.length > 1)) return found;
		// O que não se repete, como "potência total", é do conjunto e não de uma peça.
		for (const list of same) if (list.length > 1) list.forEach((part, i) => found.set(part, i + 1));
		return found;
	};

	/* Itens de uma peça. Os números do Zabbix podem começar em 0 ou pular: vale a ordem. */
	const partItems = (parts, kind, n, count) => {
		const own = parts.filter((part) => part.kind === kind);
		// Uma peça só, como a bandeja com dois ventiladores do S6720-EI: é tudo dela.
		if (count === 1) return {items: own, shared: []};
		const twin = twins(parts, kind, count);
		if (twin.size) return {items: own.filter((part) => twin.get(part) === n), shared: own.filter((part) => !twin.has(part))};
		const numbers = [...new Set(own.map(partNumber).filter((one) => one !== null))].sort((a, b) => a - b);
		const at = numbers.every((one) => one >= 1 && one <= count) ? n : numbers[n - 1];
		const items = own.filter((part) => partNumber(part) === at && at !== undefined);
		return {items, shared: own.filter((part) => partNumber(part) === null)};
	};

	/* Lê "normal", "abnormal", "not supply"... O ruim vem antes: "abnormal" contém "normal". */
	const health = (items) => {
		if (items.some(({problems}) => problems.length)) return 'down';
		const words = items.map(({value}) => String(value ?? '').toLowerCase());
		if (words.some((word) => /abnormal|anormal|fail|falha|fault|not ?suppl|notsupply|absent|ausente|sem fornecer|sem energia|n[ãa]o fornec|sem comunica|em prote[cç]|cortado|falta de fase|tens[ãa]o (alta|baixa)|\bdown\b|\boffline\b|alarm|critical|unregist/.test(word))) return 'down';
		return words.some((word) => /^(normal|ok|up|on|online|(des)?carregando|suppl(y|ied)|fornecendo|presente?|registered|active|ativ[oa]|good|running)\b/.test(word)) ? 'ok' : null;
	};

	/* Situação de uma peça do desenho. Entrada de reserva sem energia não é defeito, a não ser que haja alerta. */
	/* Tipo da fonte, ac ou dc: diz o item de tipo de alimentação ou o modelo do módulo (PDC..., PAC...). Sem isso, null. */
	const supplyOf = (items) => ['dc', 'ac'].find((kind) => items.some(({name, value}) => new RegExp(`\\bP${kind}[-\\d]`, 'i').test(`${name} ${value ?? ''}`)
		|| (/tipo|type|mod[eo]|aliment/i.test(name) && (kind === 'dc' ? /^\s*(dc|cc|corrente cont[ií]nua)\b/i : /^\s*(ac|ca|corrente alternada)\b/i).test(value ?? '')))) ?? null;

	const partHealth = (slot, items) => {
		const now = slot?.state === 'down' ? 'down' : health(items);
		return now === 'down' && slot?.spare && !items.some(({problems}) => problems.length) ? null : now;
	};

	/* Contorno de uma peça, do centro. O conector de rede tem o encaixe da trava, para cima ou para baixo. */
	const outline = (slot, w, h, top) => {
		const x = w / 2, y = h / 2, k = top ? 1 : -1;
		return slot.shape !== 'rj45' ? [[-x, -y], [x, -y], [x, y], [-x, y]]
			: [[-x, -y * k], [x, -y * k], [x, y * .35 * k], [x * .62, y * .35 * k], [x * .62, y * .7 * k], [x * .34, y * .7 * k], [x * .34, y * k],
				[-x * .34, y * k], [-x * .34, y * .7 * k], [-x * .62, y * .7 * k], [-x * .62, y * .35 * k], [-x, y * .35 * k]];
	};
	const isTop = ({box, latch}) => latch ? latch === 'up' : box[2] + box[3] > -.4;

	/* Equipamento sem arquivo 3D: uma caixa com a frente e a traseira pintadas a partir da posição das peças. */
	const build = (T, model) => {
		const [w, h, d] = model.size, SCALE = 90;
		const paint = (side) => {
			const canvas = document.createElement('canvas'), c = canvas.getContext('2d'), k = side === 'back' ? -1 : 1;
			canvas.width = w * SCALE;
			canvas.height = h * SCALE;
			// Mesmas medidas do modelo: centro no meio, y para cima. A traseira é vista do outro lado.
			const at = ([x, y]) => [(x * k + w / 2) * SCALE, (h / 2 - y) * SCALE];
			const text = (words, x, y, size, align = 'center', bold = false) => { c.font = `${bold ? 'bold ' : ''}${size * SCALE}px Arial, sans-serif`; c.textAlign = align; c.fillStyle = '#333'; c.fillText(words, ...at([x, y])); };
			const shape = (points, color) => { c.beginPath(); points.forEach((point, i) => c[i ? 'lineTo' : 'moveTo'](...at(point))); c.closePath(); c.fillStyle = color; c.fill(); };
			c.fillStyle = '#f3f4f4';
			c.fillRect(0, 0, canvas.width, canvas.height);
			c.strokeStyle = '#9aa0a4';
			c.lineWidth = .08 * SCALE;
			c.strokeRect(0, 0, canvas.width, canvas.height);
			if (side === 'front') {
				for (const {box: [x0, x1, y0, y1]} of model.blocks) shape([[x0, y0 - .08], [x1, y0 - .08], [x1, y1 + .08], [x0, y1 + .08]], '#c3c7ca');
				model.title.forEach((line, i) => text(line, 18.9, 1.45 - i * .42, .33, 'left', true));
			}
			else for (let x = -12; x < 19; x += .8) for (let y = -1.2; y <= 1.2; y += .6) shape([[x - .25, y - .16], [x + .25, y - .16], [x + .25, y + .16], [x - .25, y + .16]], '#6d7377');
			for (const slot of slots(model)) {
				if (slot.side !== side) continue;
				const [x0, x1, y0, y1] = slot.box, cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
				shape(outline(slot, x1 - x0, y1 - y0, isTop(slot)).map(([x, y]) => [cx + x, cy + y]), isPort(slot.type) ? '#505355' : '#d4d8da');
				if (isPort(slot.type)) text(String(slot.n), cx + (isTop(slot) ? -.32 : .32), 1.4, .3);
				else {
					shape([[cx - 1.2, cy - .8], [cx + 1.2, cy - .8], [cx + 1.2, cy + .5], [cx + .8, cy + .9], [cx - .8, cy + .9], [cx - 1.2, cy + .5]], '#26292b');
					for (const [x, y] of [[-.55, -.1], [0, .35], [.55, -.1]]) shape([[cx + x - .08, cy + y - .25], [cx + x + .08, cy + y - .25], [cx + x + .08, cy + y + .25], [cx + x - .08, cy + y + .25]], '#b9bec2');
				}
			}
			const map = new T.CanvasTexture(canvas);
			map.colorSpace = T.SRGBColorSpace;
			map.anisotropy = 8;
			return new T.MeshStandardMaterial({map, roughness: .8});
		};
		const plain = () => new T.MeshStandardMaterial({color: '#a9b0b5', roughness: .8});
		return new T.Mesh(new T.BoxGeometry(w, h, d), [plain(), plain(), plain(), plain(), paint('front'), paint('back')]);
	};

	/* Adapta o arquivo do S24X6Q: troca os textos do adesivo da frente e, no de 48 portas, repete o bloco de 16. */
	const adapt = (T, device, {print, copies = []}) => {
		const decal = device.getObjectByName('3D_Texture'), image = decal.material.map.image;
		const canvas = document.createElement('canvas'), c = canvas.getContext('2d'), {width: w, height: h} = image;
		canvas.width = w;
		canvas.height = h;
		c.drawImage(image, 0, 0);
		// A imagem vem de cabeça para baixo: daqui em diante y conta de cima do painel.
		c.setTransform(1, 0, 0, -1, 0, h);
		const write = (text, x, y, size, clear) => {
			c.clearRect(...clear);
			c.font = `${size}px Arial, sans-serif`;
			c.fillText(text, x, y);
		};
		c.fillStyle = '#111';
		c.textAlign = 'center';
		write(print, 798, h - 13, 21, [716, h - 36, 162, 36]);
		write('100G/40G', 3154, h - 13, 19, [3096, h - 36, 116, 36]);
		if (copies.length) {
			c.clearRect(975, 0, 470, 34);
			const px = (x) => (x + 21.491) / 43.477 * w, step = 11.515 / 8;
			copies.forEach((x, i) => {
				for (let k = 0; k < 8; k++) {
					const n = 17 + i * 16 + k * 2;
					write(`${n}▼▲${n + 1}`, px(-21.305 + x + step * (k + .5)), 24, 17, [0, 0, 0, 0]);
				}
			});
			device.updateMatrixWorld(true);
			const block = device.getObjectByName('optical_interface_16');
			device.getObjectByName('optical_interface_12').visible = false;
			for (const x of copies) {
				const copy = block.clone();
				block.parent.add(copy);
				device.attach(copy);
				copy.position.x += x;
				// O painel não tem furo aqui: um fundo escuro faz as vezes do interior.
				const inside = new T.Mesh(new T.PlaneGeometry(11.4, 2.5), new T.MeshBasicMaterial({color: '#1b1d1f'}));
				inside.position.set(-15.547 + x, -.177, 21.225);
				device.add(inside);
			}
		}
		const map = new T.CanvasTexture(canvas);
		map.flipY = false;
		map.colorSpace = T.SRGBColorSpace;
		map.anisotropy = 8;
		decal.material.map.dispose();
		decal.material.map = map;
	};

	/* S6720: a Huawei não publica o 3D. O gabinete é montado aqui, com as medidas e as figuras do manual, e as portas são as
	   peças do S24X6Q, que são do mesmo tamanho. Tudo em centímetros, com o centro do painel no zero; atrás, x é o de quem olha. */
	const FRONT = 21.2;
	const painter = (T, width, height, S = 90) => {
		const canvas = document.createElement('canvas'), c = canvas.getContext('2d');
		canvas.width = Math.round(width * S);
		canvas.height = Math.round(height * S);
		const X = (x) => (x + width / 2) * S, Y = (y) => (height / 2 - y) * S;
		const p = {
			c,
			path: (points, color, line) => {
				c.beginPath();
				points.forEach(([x, y], i) => c[i ? 'lineTo' : 'moveTo'](X(x), Y(y)));
				c.closePath();
				if (color) { c.fillStyle = color; c.fill(); }
				if (line) { c.strokeStyle = line; c.lineWidth = .05 * S; c.stroke(); }
			},
			rect: (x0, x1, y0, y1, color, line) => p.path([[x0, y0], [x1, y0], [x1, y1], [x0, y1]], color, line),
			dot: (x, y, r, color, line) => { c.beginPath(); c.arc(X(x), Y(y), r * S, 0, 7); c.fillStyle = color; c.fill(); if (line) { c.strokeStyle = line; c.lineWidth = .05 * S; c.stroke(); } },
			text: (words, x, y, size, color = '#222', align = 'left', bold = false, family = 'Arial') => { c.font = `${bold ? 'bold ' : ''}${size * S}px ${family}, sans-serif`; c.textAlign = align; c.textBaseline = 'middle'; c.fillStyle = color; c.fillText(words, X(x), Y(y)); },
			hex: (x, y, r, color) => p.path([0, 1, 2, 3, 4, 5].map((k) => [x + r * Math.sin(k * Math.PI / 3), y + r * Math.cos(k * Math.PI / 3)]), color),
			map: () => { const map = new T.CanvasTexture(canvas); map.colorSpace = T.SRGBColorSpace; map.anisotropy = 8; return map; }
		};
		return p;
	};
	/* Ferramentas dos modelos feitos aqui: material, contornos, caixas e chapas recortadas. */
	const tools = (T) => {
		const std = (color, roughness, metalness = 0, more = {}) => new T.MeshStandardMaterial({color, roughness, metalness, ...more});
		const round = (Kind, x0, x1, y0, y1, r) => {
			const s = new Kind();
			s.moveTo(x0 + r, y0); s.lineTo(x1 - r, y0); s.quadraticCurveTo(x1, y0, x1, y0 + r); s.lineTo(x1, y1 - r); s.quadraticCurveTo(x1, y1, x1 - r, y1);
			s.lineTo(x0 + r, y1); s.quadraticCurveTo(x0, y1, x0, y1 - r); s.lineTo(x0, y0 + r); s.quadraticCurveTo(x0, y0, x0 + r, y0);
			return s;
		};
		const path = (Kind, points) => new Kind(points.map(([x, y]) => new T.Vector2(x, y)));
		const circle = (Kind, x, y, r) => { const s = new Kind(); s.absarc(x, y, r, 0, Math.PI * 2, true); return s; };
		const put = (group, geometry, material, x = 0, y = 0, z = 0) => { const mesh = new T.Mesh(geometry, material); mesh.position.set(x, y, z); group.add(mesh); return mesh; };
		const block = (group, material, x0, x1, y0, y1, z0, z1) => put(group, new T.BoxGeometry(x1 - x0, y1 - y0, z1 - z0), material, (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
		// Chapa recortada, com a quina levemente quebrada. "z" é a face da frente.
		const sheet = (group, shape, holes, depth, material, z, bevel = .02) => {
			shape.holes.push(...holes);
			return put(group, new T.ExtrudeGeometry(shape, {depth, curveSegments: 8, bevelEnabled: bevel > 0, bevelSize: bevel, bevelOffset: -bevel, bevelThickness: bevel, bevelSegments: 2}), material, 0, 0, z - depth - bevel);
		};
		return {std, round, path, circle, put, block, sheet};
	};

	/* Conectores, grades, parafusos e LEDs com relevo dos painéis pintados. Cada peça entra no grupo e pede o seu furo na chapa.
	   Medidas do painel, vistas de quem olha: x para a direita, y para cima e z zero na chapa. */
	const fittings = (T, group) => {
		const {std, path, circle, put, block, sheet} = tools(T), holes = [], turn = Math.PI / 2;
		const steel = std('#c6cacc', .4, .3), gold = std('#d9a441', .35, .4), black = std('#1c1d1f', .6), rim = std('#2b2d30', .5), grey = std('#8d9194', .5, .2);
		const hollow = std('#141516', .9, 0, {side: T.BackSide}), lens = std('#63676a', .35), dark = std('#0c0d0e', .8);
		const box = (x0, x1, y0, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
		const cut = (points) => holes.push(path(T.Path, points));
		const well = (x0, x1, y0, y1, depth) => put(group, new T.BoxGeometry(x1 - x0 + .02, y1 - y0 + .02, depth), hollow, (x0 + x1) / 2, (y0 + y1) / 2, -depth / 2 + .01);
		const disc = (material, x, y, r, z0, z1, sides = 28) => { put(group, new T.CylinderGeometry(r, r, z1 - z0, sides), material, x, y, (z0 + z1) / 2).rotation.x = turn; };
		return {
			holes,
			// Rede: a trava fica para cima ou para baixo e os oito contatos, do outro lado.
			rj45: (x0, x1, y0, y1, up) => {
				const x = (x0 + x1) / 2, y = (y0 + y1) / 2, w = (x1 - x0) * .8, h = (y1 - y0) * .82, k = up ? 1 : -1;
				cut(box(x0 + .04, x1 - .04, y0 + .04, y1 - .04));
				sheet(group, path(T.Shape, box(x0, x1, y0, y1)), [path(T.Path, outline({shape: 'rj45'}, w, h, up).map(([a, b]) => [x + a, y + b]))], .45, steel, .07, .02);
				well(x - w / 2 - .02, x + w / 2 + .02, y - h / 2 - .02, y + h / 2 + .02, 1.6);
				for (let i = 0; i < 8; i++) {
					const wire = block(group, gold, x + (i - 3.5) * w * .092 - .02, x + (i - 3.5) * w * .092 + .02, y - .02, y + .02, -.85, -.12);
					wire.position.y = y - k * h * .27;
					wire.rotation.x = k * .42;
				}
			},
			// USB em pé: a capa de metal e a lingueta com os quatro contatos.
			usb: (x0, x1, y0, y1) => {
				const w = x1 - x0, h = y1 - y0, t = .07;
				cut(box(x0 + .03, x1 - .03, y0 + .03, y1 - .03));
				sheet(group, path(T.Shape, box(x0, x1, y0, y1)), [path(T.Path, box(x0 + t, x1 - t, y0 + t, y1 - t))], .9, steel, .08, .015);
				well(x0 + t, x1 - t, y0 + t, y1 - t, 1.3);
				block(group, std('#e4e6e4', .5), x0 + w * .5, x0 + w * .72, y0 + h * .13, y1 - h * .13, -1.2, -.1);
				for (let i = 0; i < 4; i++) block(group, gold, x0 + w * .46, x0 + w * .5, y0 + h * (.24 + i * .16), y0 + h * (.28 + i * .16), -1.1, -.16);
			},
			// Entrada DC, como a do S6730: duas câmaras, cada uma com a sua lâmina.
			dc: (x0, x1, y0, y1) => {
				const x = (x0 + x1) / 2, y = (y0 + y1) / 2, rooms = [y + .06, y0 + .14].map((from, i) => box(x0 + .14, x1 - .14, from, i ? y - .06 : y1 - .14));
				cut(box(x0 + .04, x1 - .04, y0 + .04, y1 - .04));
				sheet(group, path(T.Shape, box(x0, x1, y0, y1)), rooms.map((points) => path(T.Path, points)), .6, rim, .16, .03);
				for (const [[a, c], , [b, d]] of rooms) {
					well(a, b, c, d, 1.6);
					block(group, gold, x - .29, x + .29, (c + d) / 2 - .05, (c + d) / 2 + .05, -1.5, -.12);
				}
			},
			// Tomada AC deitada: moldura, poço com os cantos quebrados e três pinos.
			ac: (x0, x1, y0, y1) => {
				const x = (x0 + x1) / 2, y = (y0 + y1) / 2, w = x1 - x0, h = y1 - y0, edge = (k) => [[x0, y0], [x1 - w * .26, y0], [x1, y0 + h * .2], [x1, y1 - h * .2], [x1 - w * .26, y1], [x0, y1]].map(([a, b]) => [x + (a - x) * k, y + (b - y) * k]);
				cut(edge(1));
				sheet(group, path(T.Shape, edge(1.12)), [path(T.Path, edge(.97))], .2, black, .14, .03);
				sheet(group, path(T.Shape, edge(1.02)), [path(T.Path, edge(.96))], 1.5, dark, .1, 0);
				block(group, dark, x0, x1, y0, y1, -1.65, -1.5);
				for (const [a, b] of [[.36, .28], [.64, 0], [.36, -.28]]) block(group, steel, x0 + w * a - .2, x0 + w * a + .2, y + h * b - .07, y + h * b + .07, -1.5, -.15);
			},
			// Grade de colmeia furada, com o canto de cima cortado, como nos módulos da Huawei.
			vent: (x0, x1, y0, y1, r, color, cutted = .9) => {
				const edge = [[x0, y0], [x1, y0], [x1, y1], [x0 + cutted, y1], [x0, y1 - cutted]], side = r + .06, wide = x1 - x0 - side * 2, tall = y1 - y0 - side * 2, cells = [];
				// O espaço entre os furos se ajusta para a grade encher a moldura.
				const rows = Math.round(tall / (r * 1.75)) + 1, cols = Math.round(wide / (r * 2.02) + .5), dx = wide / (cols - .5), dy = tall / (rows - 1);
				for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
					const x = x0 + side + i * dx + (j % 2 ? dx / 2 : 0), y = y0 + side + j * dy;
					if (x - x0 + y1 - y < cutted + side * 1.42) continue;
					cells.push(path(T.Path, [0, 1, 2, 3, 4, 5].map((k) => [x + r * .97 * Math.sin(k * Math.PI / 3), y + r * .97 * Math.cos(k * Math.PI / 3)])));
				}
				cut(edge);
				sheet(group, path(T.Shape, edge.map(([x, y]) => [x + Math.sign(x - (x0 + x1) / 2) * .05, y + Math.sign(y - (y0 + y1) / 2) * .05])), cells, .14, std(color, .55, .25), .05, 0);
			},
			// Ventilador visto por trás da grade.
			hub: (x, y, r) => {
				disc(std('#26282b', .5), x, y, r + .35, -1.5, -1.1);
				disc(std('#d4d6d7', .6), x, y, r, -1.1, -.6);
				block(group, std('#b89a63', .6), x + .05, x + .5, y - r * .88, y + r * .88, -.61, -.59);
			},
			hole: (x, y, r) => { holes.push(circle(T.Path, x, y, r)); put(group, new T.CylinderGeometry(r, r, 1.2, 28, 1, true), hollow, x, y, -.59).rotation.x = turn; },
			slot: (x0, x1, y0, y1) => { cut(box(x0, x1, y0, y1)); well(x0, x1, y0, y1, .5); },
			screw: (x, y, r = .32) => {
				disc(grey, x, y, r, 0, .06);
				disc(std('#3a3c3f', .5, .3), x, y, r * .86, .06, .16);
				block(group, dark, x - r * .55, x + r * .55, y - .045, y + .045, .13, .165);
				block(group, dark, x - .045, x + .045, y - r * .55, y + r * .55, .13, .165);
			},
			// LED de estado apagado: o aro e a lente. A luz vem de addLights().
			led: (x, y) => { disc(dark, x, y, .18, 0, .035); disc(lens, x, y, .125, .035, .055); }
		};
	};

	const pairs = (p, x0, step, first, cols, color) => {
		p.rect(x0, x0 + step * cols, 1.16, 1.5, color);
		for (let k = 0; k < cols; k++) p.text(`${first + k * 2}▼▲${first + k * 2 + 1}`, x0 + step * (k + .5), 1.33, .24, '#111', 'center');
	};
	const STEP = 11.515 / 8, BLUE = '#2ba9e0', YELLOW = '#f5e71c';

	const CHASSIS = {
		'S6720-50L-HI-48S': {
			height: 4.36, depth: 42,
			cages: [['optical_interface_16', 0], ['optical_interface_16', 11.79], ['optical_interface_16', 23.58], ['optical_ports_12-40GE', 0], ['optical_ports_12-40GE_1', 0], ['optical_ports_12-40GE_2', 0]],
			holes: [[-21.305, -9.79], [-9.515, 2], [2.275, 13.79], [14.135, 16.116], [16.713, 18.694], [19.287, 21.268]],
			front: (p) => {
				p.rect(-22.1, 22.1, -2.18, 2.18, '#dfe1e2');
				p.rect(-22.1, 22.1, 1.78, 2.18, '#2c2d2f');
				p.rect(-22.1, 22.1, -2.18, -2.1, '#2c2d2f');
				[0, 11.79, 23.58].forEach((x, i) => pairs(p, -21.305 + x, STEP, 1 + i * 16, 8, BLUE));
				[[14.135, 1, '40G/100G'], [16.713, 3, '40G'], [19.287, 5, '40G']].forEach(([x, n, speed]) => { pairs(p, x, 1.981, n, 1, YELLOW); p.text(speed, x + .99, -1.78, .3, '#222', 'center'); });
				for (const x of [16.415, 18.99]) for (let y = -1.2; y < 1.1; y += .48) p.hex(x, y, .15, '#222');
				[['SYS', -21.1], ['MST', -19.85], ['ID', -18.5]].forEach(([word, x]) => { p.text(word, x, -1.83, .26); p.dot(x + .72, -1.83, .1, '#fff', '#444'); });
				p.text('HUAWEI', -17.2, -1.83, .36, '#111', 'left', true);
				p.text('S6720-50L-HI-48S', -15.4, -1.83, .33);
				p.text('10G/1G', -3.8, -1.83, .27, '#222', 'center');
				p.text('Dual-purpose Port 45/46 10G or Port 2 100G', 10.8, -1.68, .2, '#222', 'right');
				p.text('Dual-purpose Port 47/48 10G or Port 1 100G', 10.8, -1.94, .2, '#222', 'right');
				[10.92, 12.36].forEach((x, i) => { p.rect(x, x + 1.4, -1.9, -1.62, YELLOW); p.text(String(2 - i), x + .7, -1.76, .24, '#111', 'center'); });
			},
			handles: [-17.9, -6.52, 7.27, 15.64],
			back: (p, f, dc) => {
				p.rect(-22.1, 22.1, -2.18, 2.18, '#2b2b2d');
				const power = (x, id) => {
					p.rect(x, x + 10.45, -2.1, 2.1, '#303032', '#141415');
					f.screw(x + .82, 1.45);
					p.text('STATUS', x + 1.35, 1.5, .26, '#ddd');
					f.led(x + 1.9, 1);
					f.vent(x + 2.16, x + 5.85, -1.6, 1.6, .27, '#5b5d60');
					if (dc?.has(id)) {
						f.dc(x + 7.05, x + 8.25, -1.4, 1.35);
						for (const [y, word] of [[.65, 'RTN(+)'], [-.7, 'NEG(-)']]) p.text(word, x + 8.45, y, .27, '#ddd');
						p.text('-48V~-60V', x + 6.6, -1.84, .26, '#ddd');
						return;
					}
					p.rect(x + 6.05, x + 9.5, -1.55, 1.55, '#3b3b3e', '#8b8e90');
					f.slot(x + 6.5, x + 7.25, -.95, .95);
					f.ac(x + 7.65, x + 9.2, -1.2, 1.2);
					f.hole(x + 9.95, 0, .22);
					p.text('PAC-600WA-B', x + .6, -1.86, .3, '#eee');
					p.text('~100-240V;50/60 Hz;8A', x + 6, -1.86, .24, '#ddd');
				};
				const fan = (x) => {
					p.rect(x, x + 9.3, -2.1, 2.1, '#303032', '#141415');
					f.screw(x + .4, 1.45);
					p.text('STATUS', x + .85, 1.5, .24, '#ddd');
					f.led(x + 1.15, 1);
					f.vent(x + 1.5, x + 8.75, -1.6, 1.6, .27, '#5b5d60');
					p.text('FAN-40HA-B', x + .25, -1.86, .28, '#eee');
				};
				power(-22.05, 'power1'); fan(-11.6); fan(2.13); power(11.5, 'power2');
				p.rect(-1.8, -.2, 1.25, 1.62, '#f3b9b3');
				p.text('CONSOLE', -1, 1.43, .24, '#7a2018', 'center');
				f.rj45(-1.75, -.25, .02, 1.2, true);
				f.rj45(-1.75, -.25, -1.2, -.02, false);
				p.rect(-1.8, -.2, -1.62, -1.25, '#f3b9b3');
				p.text('ETH', -1, -1.43, .24, '#7a2018', 'center');
				p.text('HUAWEI', 1.95, 1.8, .3, '#fff', 'right', true);
				[['SYS', 1.3], ['MST', .85]].forEach(([word, y]) => { p.text(word, .95, y, .22, '#ddd'); p.dot(1.75, y, .08, '#8d9092'); });
				[['ACT', .3], ['L/A', -.4], ['ID', -.95]].forEach(([word, y]) => p.text(word, .1, y, .2, '#ddd'));
				f.usb(1.05, 1.6, -1.3, .1);
				p.text('◀PWR1 FAN1', -1.95, -1.88, .22, '#ddd');
				p.text('FAN2 PWR2▶', 2, -1.88, .22, '#ddd', 'right');
			}
		},
		'S6720-54C-EI-48S-DC': {
			height: 4.44, depth: 42.47,
			// Grupos de 12 portas: o bloco de 8 duas vezes, com duas colunas uma sobre a outra.
			cages: [...[0, 1, 2, 3].flatMap((i) => [0, 2].map((k) => ['optical_interface_12', 9.478 - 20.2 + i * 8.83 + k * 5.79 / 4])), ['optical_ports_12-40GE', 15.93 - 14.135]],
			holes: [...[0, 1, 2, 3].map((i) => [-20.2 + i * 8.83, -11.515 + i * 8.83]), [15.93, 17.911]],
			front: (p, f) => {
				p.rect(-22.1, 22.1, -2.22, 2.22, '#d6d8d9');
				p.rect(-22.1, 22.1, 1.98, 2.22, '#2c2d2f');
				p.rect(-22.1, 22.1, -2.22, -2.02, '#2c2d2f');
				for (let x = -20.05; x < 17.9; x += .43) p.hex(x, 1.74, .16, '#1b1c1d');
				for (let y = -1.4; y < 1.6; y += .42) p.hex(15.36, y, .16, '#1b1c1d');
				for (let i = 0; i < 4; i++) pairs(p, -20.2 + i * 8.83, 5.79 / 4, 1 + i * 12, 6, BLUE);
				pairs(p, 15.93, 1.981, 1, 1, YELLOW);
				p.text('40G', 16.92, -1.76, .3, '#222', 'center');
				p.text('S6720-54C-EI-48S', -20.2, -1.76, .36, '#111');
				p.rect(-22.1, -20.45, -2.02, 1.98, '#3c3d40');
				p.text('HUAWEI', -21.28, 1.7, .33, '#fff', 'center', true);
				['PWR1', 'PWR2', 'SYS', 'STAT', 'SPED', 'STCK'].forEach((word, i) => { p.text(word, -21.85, 1.2 - i * .36, .24, '#eee'); p.dot(-20.75, 1.2 - i * .36, .1, '#8d9092', '#111'); });
				p.rect(-21.75, -20.8, -1.62, -1.24, '#2a2b2d', '#77797b');
				p.text('MODE', -21.28, -1.43, .22, '#eee', 'center');
				p.rect(18.4, 19.95, 1.02, 1.36, '#f3b9b3');
				p.text('CONSOLE', 19.18, 1.19, .23, '#7a2018', 'center');
				f.rj45(18.45, 19.9, -.13, .98, true);
				f.rj45(18.45, 19.9, -1.3, -.19, false);
				p.rect(18.4, 19.95, -1.7, -1.36, '#f3b9b3');
				p.text('ETH', 19.18, -1.53, .23, '#7a2018', 'center');
				p.text('▼', 20.75, 1, .3, '#222', 'center');
				f.usb(20.4, 21.1, -1.2, .55);
				p.text('USB', 20.75, -1.55, .24, '#222', 'center');
			},
			handles: [-3.8, 15.2],
			back: (p, f) => {
				p.rect(-22.1, 22.1, -2.22, 2.22, '#2b2b2d');
				p.dot(-20.47, 1.2, .5, '#c9cccd', '#77797b');
				p.rect(-20.72, -20.22, 1.15, 1.25, '#444');
				p.rect(-20.52, -20.42, .95, 1.45, '#444');
				p.rect(-19.75, -18.8, .75, 1.65, '#f2c500', '#7a6400');
				p.dot(-19.28, 1.2, .33, '#f2c500', '#222');
				p.rect(-19.31, -19.25, 1.2, 1.47, '#222');
				[[.18, 1.2], [.12, 1.1], [.06, 1]].forEach(([w, y]) => p.rect(-19.28 - w, -19.28 + w, y - .02, y + .02, '#222'));
				p.rect(-21.95, -18.8, -2, -1.62, null, '#ccc');
				p.text('CARD  FAN  PWR2  PWR1', -20.38, -1.81, .23, '#ddd', 'center');
				for (const [x0, x1] of [[-18.67, -8.7], [1.32, 11.37]]) p.rect(x0, x1, -2.05, 2.05, '#3d3c3b', '#141415');
				f.screw(-18.2, 0);
				f.screw(-9.15, 0);
				p.rect(-8.7, 1.32, -2.05, 2.05, '#303032', '#141415');
				p.text('STATUS', -8.15, 1.55, .27, '#ddd');
				f.led(-7.6, 1);
				f.vent(-7.28, -.23, -1.65, 1.55, .2, '#5b5d60');
				for (const x of [-5.84, -1.75]) f.hub(x, 0, 1.08);
				p.text('FAN-060B-B', -8.5, -1.88, .26, '#eee');
				f.screw(.72, 0);
				p.rect(11.37, 22.05, -2.05, 2.05, '#303032', '#141415');
				f.screw(11.75, 1.5);
				p.text('STATUS', 12.25, 1.55, .27, '#ddd');
				f.led(12.8, 1);
				f.vent(13.07, 16.8, -1.6, 1.6, .3, '#c3c6c8');
				p.text('PDC-350WA-B', 11.6, -1.87, .28, '#eee');
				f.dc(18.85, 20.05, -1.6, 1.15);
				p.text('RTN(+)', 20.25, .45, .27, '#ddd');
				p.text('NEG(-)', 20.25, -.9, .27, '#ddd');
				p.text('-48V~-60V;11A', 18, -1.84, .26, '#ddd');
			}
		}
	};

	const chassis = (T, source, {cages, holes, height, depth, front, back, handles}) => {
		const W = 44.2, H = height, group = new T.Group(), rear = FRONT - depth;
		const add = (geometry, material, x = 0, y = 0, z = 0) => { const mesh = new T.Mesh(geometry, material); mesh.position.set(x, y, z); group.add(mesh); return mesh; };
		const shell = new T.MeshStandardMaterial({color: '#3a3c3f', roughness: .55, metalness: .25}), none = new T.MeshBasicMaterial({visible: false});
		add(new T.BoxGeometry(W, H, depth), [shell, shell, shell, shell, none, none], 0, 0, FRONT - depth / 2);
		// Por dentro é escuro: sem isto, dava para ver o fundo da janela através das portas.
		add(new T.BoxGeometry(W - .1, H - .1, FRONT - 14.8), new T.MeshBasicMaterial({color: '#0d0d0e', side: T.BackSide}), 0, 0, (FRONT + 14.8) / 2 - .02);

		add(new T.BoxGeometry(W - .1, H - .1, 6), new T.MeshBasicMaterial({color: '#0d0d0e', side: T.BackSide}), 0, 0, rear + 3.02);

		// Painel: a chapa pintada, vazada nas portas e nas peças com relevo.
		const box = (x0, x1, y0, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]].map((point) => new T.Vector2(...point));
		const panel = (draw, open = []) => {
			const side = new T.Group(), p = painter(T, W, H), f = fittings(T, side), face = new T.Shape(box(-W / 2, W / 2, -H / 2, H / 2));
			draw(p, f);
			for (const [x0, x1] of open) face.holes.push(new T.Path(box(x0 + .04, x1 - .04, -1.42, 1.08).reverse()));
			face.holes.push(...f.holes);
			const plate = new T.ShapeGeometry(face), {position, uv} = plate.attributes;
			for (let i = 0; i < position.count; i++) uv.setXY(i, position.getX(i) / W + .5, position.getY(i) / H + .5);
			side.add(new T.Mesh(plate, new T.MeshStandardMaterial({map: p.map(), roughness: .7})));
			group.add(side);
			return side;
		};
		panel(front, holes).position.z = FRONT;
		let behind = null;
		// Trocar o conector das fontes DC refaz a traseira.
		group.userData.supply = (dc) => {
			behind?.traverse(({geometry, material}) => { geometry?.dispose(); material?.map?.dispose(); material?.dispose(); });
			behind?.removeFromParent();
			behind = panel((p, f) => back(p, f, dc));
			behind.rotation.y = Math.PI;
			behind.position.z = rear;
		};
		group.userData.supply();

		source.updateMatrixWorld(true);
		for (const [name, x] of cages) {
			const from = source.getObjectByName(name), cage = from.clone();
			from.matrixWorld.decompose(cage.position, cage.quaternion, cage.scale);
			cage.position.x += x;
			group.add(cage);
		}
		const metal = new T.MeshStandardMaterial({color: '#d3d6d8', roughness: .35, metalness: .3});
		for (const x of handles) {
			add(new T.CylinderGeometry(.19, .19, 3, 16), metal, -x, 0, rear - 1.7);
			for (const y of [-1.4, 1.4]) add(new T.CylinderGeometry(.17, .17, 1.7, 12), metal, -x, y, rear - .85).rotation.x = Math.PI / 2;
		}
		return group;
	};

	/* Fonte DC do S6730, pelas fotos do módulo PDC1000S12-DB: o corpo é o da fonte AC do arquivo; mudam a tomada e a etiqueta.
	   Devolve uma função que liga e desliga a troca. Medidas a partir do centro da fonte, vista de trás. */
	const dcPower = (T, device, {dc: name, box: [x0, x1]}) => {
		const cx = (x0 + x1) / 2, [L, R, B, U] = [.95, 4.42, -1.98, 1.82], hole = [2.2, 3.52, -1.5, .83], ray = new T.Raycaster();
		device.updateMatrixWorld(true);
		const hit = (u, y) => { ray.set(new T.Vector3(cx - u, y, -80), new T.Vector3(0, 0, 1)); return ray.intersectObject(device, true)[0]; };
		const panel = hit(1.05, -1.7), handle = hit(-.28, .9), mesh = panel?.object;
		if (!mesh || !handle) return () => {};

		// Tira a tomada AC: os triângulos que cabem na área nova.
		const whole = mesh.geometry, cut = whole.clone(), {position} = whole.attributes, order = whole.index, left = [], v = new T.Vector3();
		for (let i = 0; i < (order?.count ?? position.count); i += 3) {
			const three = [0, 1, 2].map((k) => order ? order.getX(i + k) : i + k);
			const inside = three.every((k) => { v.fromBufferAttribute(position, k).applyMatrix4(mesh.matrixWorld); return cx - v.x > L && cx - v.x < R && v.y > B && v.y < U && v.z < panel.point.z + 3; });
			if (!inside) left.push(...three);
		}
		cut.setIndex(left);

		const group = new T.Group(), rect = (Kind, [a, b, c, d]) => new Kind([[a, c], [b, c], [b, d], [a, d]].map((point) => new T.Vector2(...point)));
		const put = (geometry, material, x = 0, y = 0, z = 0) => { const one = new T.Mesh(geometry, material); one.position.set(x, y, z); group.add(one); return one; };
		const std = (color, roughness, metalness = 0, more = {}) => new T.MeshStandardMaterial({color, roughness, metalness, ...more});
		const [a, b, c, d] = hole, mx = (a + b) / 2, my = (c + d) / 2;
		// Chapa na mesma cor da fonte: usa o material dela, com a cor de um ponto liso.
		const face = rect(T.Shape, [L, R, B, U]);
		face.holes.push(rect(T.Path, hole));
		const plate = new T.ShapeGeometry(face);
		if (panel.uv) for (let i = 0; i < plate.attributes.uv.count; i++) plate.attributes.uv.setXY(i, panel.uv.x, panel.uv.y);
		put(plate, mesh.material, 0, 0, .015);
		const rim = rect(T.Shape, hole);
		rim.holes.push(rect(T.Path, [a + .16, b - .16, c + .16, d - .16]));
		put(new T.ExtrudeGeometry(rim, {depth: .3, bevelEnabled: true, bevelSize: .03, bevelOffset: -.03, bevelThickness: .03, bevelSegments: 2}), std('#2b2d30', .5), 0, 0, -.1);
		put(new T.BoxGeometry(b - a, d - c, 1.5), std('#0c0d0e', .8, 0, {side: T.BackSide}), mx, my, -.74);
		put(new T.BoxGeometry(b - a - .3, .1, 1.1), std('#1c1d1f', .7), mx, my, -.5);
		for (const y of [my + .52, my - .52]) put(new T.BoxGeometry(.56, .09, 1.1), std('#d9a441', .35, .6), mx, y, -.75);

		const ink = painter(T, R - L, U - B, 130), ox = (L + R) / 2, oy = (B + U) / 2;
		const word = (text, x, y, size) => ink.text(text, x - ox, y - oy, size, '#222', 'center');
		word('NEG(-)', 1.62, .18, .24);
		word('RTN(+)', 1.62, -1, .24);
		ink.rect(3.74 - ox, 4.26 - ox, -1.43 - oy, .85 - oy, '#f1f2f2', '#b5b8ba');
		const down = (p, text, x, y, size, color) => { p.c.save(); p.c.translate(x, y); p.c.rotate(Math.PI / 2); p.c.font = `${size}px Arial, sans-serif`; p.c.fillStyle = color; p.c.textAlign = 'center'; p.c.textBaseline = 'middle'; p.c.fillText(text, 0, 0); p.c.restore(); };
		down(ink, '⎓ -48~-60 V; 30 A', (4 - L) * 130, (U + .29) * 130, 31, '#222');
		put(new T.PlaneGeometry(R - L, U - B), std('#fff', .6, 0, {map: ink.map(), transparent: true}), ox, oy, .025);

		// Etiqueta vermelha da alça, por cima da original.
		const tag = painter(T, .7, 2.4, 200), {c: t} = tag;
		t.fillStyle = '#e2231a';
		t.beginPath();
		t.roundRect(4, 4, 132, 472, 66);
		t.fill();
		tag.text('AIR OUT', 0, .8, .13, '#fff', 'center');
		tag.dot(0, .5, .13, '#e2231a', '#fff');
		down(tag, 'PWR', 92, 245, 25, '#fff');
		down(tag, name, 50, 320, 25, '#fff');
		put(new T.PlaneGeometry(.7, 2.4), std('#fff', .45, 0, {map: tag.map(), transparent: true}), -.28, -.07, panel.point.z - handle.point.z + .02);

		group.position.set(cx, 0, panel.point.z);
		group.rotation.y = Math.PI;
		return (on) => {
			mesh.geometry = on ? cut : whole;
			if (on) device.add(group); else group.removeFromParent();
		};
	};

	/* Peças comuns aos Datacom, de W por H centímetros: materiais, chapa pintada, conectores de rede e gaiolas SFP. "S": pontos por centímetro. */
	const datacomKit = (T, W, H, S) => {
		const grain = (() => {
			const canvas = document.createElement('canvas'), c = canvas.getContext('2d'), size = canvas.width = canvas.height = 256, data = c.createImageData(size, size);
			for (let i = 0; i < data.data.length; i += 4) { data.data[i] = data.data[i + 1] = data.data[i + 2] = 90 + Math.random() * 120; data.data[i + 3] = 255; }
			c.putImageData(data, 0, 0);
			const map = new T.CanvasTexture(canvas);
			map.wrapS = map.wrapT = T.RepeatWrapping;
			return map;
		})();
		const rough = (x, y = x) => { const map = grain.clone(); map.repeat.set(x, y); return map; };
		const kit = tools(T), {std, round, path, circle, put, block, sheet} = kit;
		const paint = std('#2a2b2e', .62, .25, {bumpMap: rough(.35), bumpScale: .5});
		const nickel = std('#d6d1c8', .34, .9), zinc = std('#c3c8cb', .42, .8), pin = std('#e2e4e5', .22, 1), gold = std('#d9a441', .3, .9);
		const plastic = std('#101113', .55), pinned = std('#3c3e41', .4, .6), hollow = std('#08090a', .9, 0, {side: T.BackSide}), tunnel = std('#1d1a16', .8, .3, {side: T.BackSide, envMapIntensity: .2}), dull = std('#0d0e0f', 1, 0, {envMapIntensity: .3});

		const jack = (cx, cy, up) => outline({shape: 'rj45'}, 1.2, .98, up).map(([x, y]) => [cx + x, cy + y]);
		const panel = (group, holes, draw, x0 = -W / 2 + .1, x1 = W / 2 - .1) => {
			const shape = path(T.Shape, [[x0, -2.1], [x1, -2.1], [x1, 2.1], [x0, 2.1]]);
			shape.holes.push(...holes);
			const plate = new T.ShapeGeometry(shape, 8), {position, uv} = plate.attributes;
			for (let i = 0; i < position.count; i++) uv.setXY(i, position.getX(i) / W + .5, position.getY(i) / H + .5);
			const p = painter(T, W, H, S);
			p.rect(-W / 2, W / 2, -H / 2, H / 2, '#2a2b2e');
			draw(p);
			put(group, plate, std('#fff', .62, .25, {map: p.map(), bumpMap: rough(6, 1.4), bumpScale: .5}));
		};
		const white = '#e9ebec', ink = '#2a2b2e';
		const net = (front, {x0, x1, jacks}) => {
			const spots = jacks.flatMap((x) => [[x, .56, true], [x, -.86, false]]);
			// Blindagem de metal, com uma janela por conector; dentro dela, o corpo preto com o encaixe.
			sheet(front, round(T.Shape, x0 + .02, x1 - .02, -1.45, 1.16, .05), spots.map(([x, y]) => path(T.Path, [[x - .76, y - .53], [x + .76, y - .53], [x + .76, y + .53], [x - .76, y + .53]])), .5, nickel, .16, .025);
			for (const [x, y, up] of spots) {
				const k = up ? 1 : -1;
				sheet(front, path(T.Shape, [[x - .78, y - .55], [x + .78, y - .55], [x + .78, y + .55], [x - .78, y + .55]]), [path(T.Path, jack(x, y, up))], .3, plastic, .1, 0);
				put(front, new T.BoxGeometry(1.24, 1.02, 1.5), hollow, x, y, -.85);
				for (let i = 0; i < 8; i++) { const wire = block(front, gold, x - .41 + i * .11, x - .37 + i * .11, y - .02, y + .02, -.62, .02); wire.position.y = y - k * .27; wire.rotation.x = k * .42; }
				for (const [side, color] of [[-1, '#573616'], [1, '#234a2e']]) block(front, std(color, .3), x + side * .62 - .11, x + side * .62 + .11, y + k * .41 - .085, y + k * .41 + .085, 0, .125);
			}
		};
		// "half": metade da largura. Gaiolas coladas umas nas outras não têm molas de contato por fora.
		const cage = (front, x, half = .78, springs = true) => {
			const triangles = [0, 1, 2, 3].map((i) => { const a = x - .45 + i * .3, k = i % 2 ? 1 : -1; return path(T.Path, [[a - .1, -.13 - k * .1], [a + .1, -.13 - k * .1], [a, -.13 + k * .1]]); });
			sheet(front, round(T.Shape, x - half, x + half, -1.44, 1.14, .04), [round(T.Path, x - half + .08, x + half - .08, .2, 1.06, .03), round(T.Path, x - half + .08, x + half - .08, -1.36, -.46, .03), ...triangles], .06, nickel, .24, .015);
			block(front, plastic, x - half + .08, x + half - .08, -.42, .16, .05, .15);
			// Corpo da gaiola atravessando o painel, com as molas de contato nos lados.
			for (const side of [-1, 1]) {
				block(front, nickel, x + side * (half - .02) - .02, x + side * (half - .02) + .02, -1.44, 1.14, -.6, .2);
				for (let i = 0; springs && i < 9; i++) block(front, nickel, x + side * .81 - .02, x + side * .81 + .02, -1.3 + i * .27, -1.14 + i * .27, .02, .17);
			}
			for (const y of [-.91, .63]) {
				put(front, new T.BoxGeometry(half * 2 - .16, .88, 4), tunnel, x, y, -1.8);
				block(front, plastic, x - .55, x + .55, y - .22, y + .1, -3.7, -2.4);
				for (let i = 0; i < 10; i++) block(front, gold, x - .47 + i * .1, x - .43 + i * .1, y + .1, y + .12, -3.4, -2.42);
				// Trava do módulo, uma lingueta com furo.
				const tongue = sheet(front, path(T.Shape, [[x - .22, y > 0 ? .2 : -.62], [x + .22, y > 0 ? .2 : -.62], [x + .16, y > 0 ? .36 : -.46], [x - .16, y > 0 ? .36 : -.46]]), [circle(T.Path, x, y > 0 ? .27 : -.55, .05)], .03, nickel, .2, 0);
				tongue.rotation.x = y > 0 ? .1 : -.1;
			}
		};
		// Avisos de eletricidade estática e de laser, pintados com o centro em x.
		const esd = (p, x) => {
			p.path([[x - .4, -1.76], [x + .4, -1.76], [x, -1.07]], ink, white);
			p.path([[x - .2, -1.66], [x - .1, -1.42], [x - .01, -1.36], [x + .07, -1.45], [x + .14, -1.6], [x + .07, -1.66]], white);
			p.path([[x - .21, -1.36], [x - .19, -1.33], [x + .23, -1.68], [x + .21, -1.71]], ink, white);
		};
		const laser = (p, x) => {
			p.path([[x - .4, -1.76], [x + .4, -1.76], [x, -1.07]], ink, white);
			for (let k = 0; k < 12; k++) { const a = k * Math.PI / 6, r = k % 2 ? .12 : .19; p.path([[x - .012 * Math.sin(a), -1.52 + .012 * Math.cos(a)], [x + .012 * Math.sin(a), -1.52 - .012 * Math.cos(a)], [x + r * Math.cos(a), -1.52 + r * Math.sin(a)]], white); }
			p.dot(x, -1.52, .055, white);
			p.rect(x, x + .27, -1.532, -1.508, white);
		};
		return {...kit, paint, nickel, zinc, pin, gold, plastic, pinned, hollow, dull, rough, panel, net, cage, esd, laser, white, ink};
	};

	/* Datacom DM4370, modelado pelas fotos do fabricante: chapa, conectores, grades, ventilador e tomada com relevo.
	   Centímetros, centro do painel no zero. A traseira é montada de frente para quem olha e depois virada. */
	const datacom = (T) => {
		const W = 19.1, H = 4.38, DEPTH = 18.9, REAR_Z = FRONT - DEPTH, all = new T.Group();
		const {std, round, path, circle, put, block, sheet, paint, zinc, pin, gold, nickel, plastic, pinned, hollow, dull, panel, net, cage, esd, laser, white} = datacomKit(T, W, H, 170);

		/* ----- frente ----- */
		const front = new T.Group(), cages = [1.09, 3, 4.9, 6.8], vents = [0, 1, 2, 3, 4].map((i) => [7.83, 8.88, 1.39 - i * .5, 1.68 - i * .5]);
		const nets = [{x0: -7.5, x1: -5.77, jacks: [-6.635]}, {x0: -3.37, x1: .11, jacks: [-2.465, -.795]}];
		panel(front, [
			...nets.map(({x0, x1}) => round(T.Path, x0, x1, -1.47, 1.18, .04)), ...cages.map((x) => round(T.Path, x - .8, x + .8, -1.46, 1.16, .04)),
			...vents.map(([x0, x1, y0, y1]) => round(T.Path, x0, x1, y0, y1, .04)), path(T.Path, [[-4.45, -1.02], [-3.6, -1.02], [-3.6, -1.28], [-3.74, -1.46], [-4.31, -1.46], [-4.45, -1.28]])
		], (p) => {
			const {c} = p;
			c.save();
			c.letterSpacing = '7px';
			c.translate((-9.02 + W / 2) * 170, 0);
			c.scale(1.12, 1);
			c.translate(-(-9.02 + W / 2) * 170, 0);
			p.text('DATACOM', -9.02, 1.66, .38, white, 'left', false, '"Segoe UI Light", "Segoe UI", Arial');
			c.restore();
			const word = (text, x, y, size = .21, align = 'center') => p.text(text, x, y, size, white, align, false, '"Segoe UI", "Noto Sans", Arial');
			word('DM4370 4GT+4GX+4XS', -6.48, 1.65, .28, 'left');
			word('MGMT', -6.635, 1.35);
			word('CONSOLE', -6.635, -1.66);
			word('PWR', -8.1, -1.03);
			word('ALARM', -5.07, -.84);
			word('FAIL', -5.07, -1.05);
			word('CONSOLE', -4.03, -1.66);
			[[-2.465, 1, 2], [-.795, 3, 4], [1.09, 5, 6], [3, 7, 8], [4.9, 1, 2], [6.8, 3, 4]].forEach(([x, low, high]) => { word(String(high), x, 1.34, .23); word(String(low), x, -1.66, .23); });
			for (const [x0, x1, x, text] of [[-3.37, 3.8, .24, 'GE'], [4.1, 7.6, 5.85, '10GE']]) { p.rect(x0, x1, -1.895, -1.872, white); p.rect(x - .3, x + .3, -1.98, -1.78, '#2a2b2e'); word(text, x, -1.885, .2); }
			// Símbolo do USB.
			p.rect(-4.36, -3.74, -.76, -.735, white);
			p.dot(-4.36, -.747, .065, white);
			p.path([[-3.74, -.67], [-3.6, -.747], [-3.74, -.825]], white);
			p.path([[-4.2, -.76], [-4.05, -.62], [-3.93, -.62], [-3.93, -.645], [-4.04, -.645], [-4.165, -.76]], white);
			p.rect(-3.95, -3.87, -.67, -.595, white);
			p.path([[-4.1, -.735], [-3.98, -.86], [-3.88, -.86], [-3.88, -.835], [-3.97, -.835], [-4.065, -.735]], white);
			p.dot(-3.87, -.847, .042, white);
			esd(p, -8.83);
			laser(p, 8.78);
		});
		for (const x of [-8.1, -5.07]) { block(front, plastic, x - .12, x + .12, -1.52, -1.28, -.02, .015); block(front, std('#a9ab9f', .35), x - .08, x + .08, -1.48, -1.32, 0, .04); }
		for (const one of nets) net(front, one);
		for (const x of cages) cage(front, x);
		put(front, new T.BoxGeometry(.86, .46, .9), hollow, -4.025, -1.24, -.46);
		sheet(front, path(T.Shape, [[-4.47, -1], [-3.58, -1], [-3.58, -1.29], [-3.73, -1.48], [-4.32, -1.48], [-4.47, -1.29]]), [path(T.Path, [[-4.4, -1.06], [-3.65, -1.06], [-3.65, -1.27], [-3.77, -1.42], [-4.28, -1.42], [-4.4, -1.27]])], .5, nickel, .05, .012);
		block(front, plastic, -4.24, -3.81, -1.26, -1.16, -.6, .01);
		for (let i = 0; i < 5; i++) block(front, gold, -4.18 + i * .07, -4.15 + i * .07, -1.16, -1.15, -.5, 0);
		for (const [x0, x1, y0, y1] of vents) sheet(front, round(T.Shape, x0 - .035, x1 + .035, y0 - .035, y1 + .035, .06), [round(T.Path, x0, x1, y0, y1, .04)], .1, zinc, .012, 0);
		front.position.z = FRONT;
		all.add(front);

		/* ----- traseira ----- */
		const back = new T.Group(), cells = [];
		for (let i = 0; i < 6; i++) for (let j = 0; j < 6; j++) if (!([0, 5].includes(i) && [0, 5].includes(j))) cells.push([-4.93 + i * .595, 1.29 - j * .595]);
		const plug = [[5.15, 1.05], [6.95, 1.05], [7.35, .65], [7.35, -.65], [4.75, -.65], [4.75, .65]];
		panel(back, [...cells.map(([x, y]) => round(T.Path, x, x + .53, y, y + .53, .05)), round(T.Path, 4.5, 7.6, -.9, 1.3, .3), round(T.Path, 2.82, 3.66, -1.36, -.31, .05)], () => {});
		const fan = new T.Group(), blade = std('#26282b', .45), cx = -3.145, cy = .07;
		put(fan, new T.CylinderGeometry(2.05, 2.05, 1, 48, 1, true), hollow, 0, 0, -.6).rotation.x = Math.PI / 2;
		put(fan, new T.CylinderGeometry(.95, .95, .9, 40), blade, 0, 0, -.7).rotation.x = Math.PI / 2;
		for (let i = 0; i < 7; i++) {
			const arm = new T.Group(), wing = put(arm, new T.BoxGeometry(1.15, .95, .05), blade, 1.42, 0, -.7);
			wing.rotation.x = .65;
			arm.rotation.z = i * Math.PI * 2 / 7;
			fan.add(arm);
		}
		const tag = painter(T, 1.8, 1.8, 220);
		tag.rect(-.9, .9, -.9, .9, '#e8ebea');
		tag.rect(-.2, .05, -.9, .9, '#2e9d57');
		for (let i = 0; i < 6; i++) tag.rect(.2, .62 - (i % 3) * .1, .42 - i * .15, .46 - i * .15, '#8b9190');
		for (let i = 0; i < 3; i++) tag.rect(-.62, -.32, .25 - i * .22, .33 - i * .22, '#4b5150');
		put(fan, new T.CircleGeometry(.86, 40), std('#fff', .4, 0, {map: tag.map()}), 0, 0, -.24);
		[['#c8322b', .75], ['#d9a62c', .95], ['#17181a', 1.12]].forEach(([color, y]) => {
			put(fan, new T.TubeGeometry(new T.CatmullRomCurve3([[.75, y - .35, -.3], [1.2, y - .05, -.2], [1.6, y + .35, -.25], [2, y + .5, -.5]].map((point) => new T.Vector3(...point))), 16, .05, 8), std(color, .5));
		});
		fan.position.set(cx, cy, 0);
		back.add(fan);
		put(back, new T.BoxGeometry(4.3, 4, .1), new T.MeshBasicMaterial({color: '#050506'}), cx, cy, -1.4);
		// Tomada de energia: moldura com a quina arredondada e os três pinos lá dentro.
		sheet(back, round(T.Shape, 4.4, 7.7, -1, 1.4, .35), [path(T.Path, plug)], .3, plastic, .28, .07);
		sheet(back, path(T.Shape, plug.map(([x, y]) => [6.05 + (x - 6.05) * 1.02, .2 + (y - .2) * 1.02])), [path(T.Path, plug.map(([x, y]) => [6.05 + (x - 6.05) * .95, .2 + (y - .2) * .94]))], 1.5, dull, .16, 0);
		block(back, dull, 4.7, 7.4, -.7, 1.1, -1.6, -1.4);
		for (const [x, y] of [[5.33, -.02], [6.05, .42], [6.77, -.02]]) block(back, pin, x - .1, x + .1, y - .2, y + .2, -1.4, -.05);
		sheet(back, round(T.Shape, 2.76, 3.72, -1.42, -.25, .07), [circle(T.Path, 3.24, -.75, .32)], .5, plastic, .12, .03);
		put(back, new T.CylinderGeometry(.33, .33, 1, 32, 1, true), std('#b9bcbe', .3, .9, {side: T.BackSide}), 3.24, -.75, -.42).rotation.x = Math.PI / 2;
		put(back, new T.CircleGeometry(.33, 32), plastic, 3.24, -.75, -.9);
		put(back, new T.CylinderGeometry(.08, .08, .8, 20), pin, 3.24, -.75, -.45).rotation.x = Math.PI / 2;
		back.rotation.y = Math.PI;
		back.position.z = REAR_Z;
		all.add(back);

		/* ----- gabinete ----- */
		sheet(all, round(T.Shape, -W / 2, W / 2, -2.08, H / 2, .22), [round(T.Path, -W / 2 + .12, W / 2 - .12, -1.99, H / 2 - .12, .14)], DEPTH + .36, paint, FRONT + .24, .03);
		block(all, zinc, -W / 2 + .12, W / 2 - .12, -2.17, -2.08, REAR_Z - .1, FRONT + .2);
		for (let x = -9.2; x < 9.1; x += .72) block(all, plastic, x, x + .46, -2.15, -2.09, FRONT + .1, FRONT + .215);
		put(all, new T.BoxGeometry(W - .3, H - .4, DEPTH - .2), new T.MeshBasicMaterial({color: '#060607', side: T.BackSide}), 0, 0, FRONT - DEPTH / 2);
		const sides = painter(T, DEPTH, H, 110);
		for (let j = 0; j < 5; j++) for (let i = 0; i < 13; i++) {
			const x = -2.6 + i * .72 + (j % 2 ? .36 : 0), y = 1.15 - j * .55;
			sides.dot(x, y - .02, .155, '#55585c');
			sides.dot(x, y, .14, '#040405');
		}
		put(all, new T.PlaneGeometry(DEPTH, H), std('#fff', .7, 0, {map: sides.map(), transparent: true}), -W / 2 - .008, 0, FRONT - DEPTH / 2).rotation.y = -Math.PI / 2;
		for (const [x, z] of [[-1, 14.5], [-1, 2.2], [1, 14.5], [1, 5]]) {
			const screw = new T.Group();
			put(screw, new T.CylinderGeometry(.15, .2, .06, 24), pinned).rotation.z = -Math.PI / 2;
			block(screw, plastic, .035, .045, -.12, .12, -.02, .02);
			block(screw, plastic, .035, .045, -.02, .02, -.12, .12);
			screw.position.set(x * (W / 2 - .01), -1.25, REAR_Z + z);
			if (x < 0) screw.rotation.y = Math.PI;
			all.add(screw);
		}
		return all;
	};

	/* Datacom DM4050 24GX+6XS, modelado por uma foto da frente. A foto não mostra a traseira: ela fica como chapa lisa, só com o ponto de terra do manual. */
	const datacom4050 = (T) => {
		const W = 44.7, H = 4.33, DEPTH = 22.95, REAR_Z = FRONT - DEPTH, all = new T.Group(), front = new T.Group();
		const {std, round, path, put, block, sheet, zinc, pin, plastic, pinned, hollow, dull, panel, net, cage, esd, laser, white, ink} = datacomKit(T, W, H, 120), paint = std(ink, .62, .25);
		const giga = [-4.5, 4.64].flatMap((x) => Array.from({length: 6}, (none, i) => x + 1.45 * (i + .5))), ten = [15.4, 17.26, 19.13], jacks = {x0: -6.65, x1: -4.93, jacks: [-5.79]};
		const vents = [...Array.from({length: 24}, (none, i) => [-7.56 + i * 1.2287, -6.6 + i * 1.2287, 1.47, 1.76]), [-7.56, -7.28, .2, 1.18], [13.87, 14.13, .06, 1.17], [13.87, 14.13, -1.17, -.06]];
		const word = (p, text, x, y, size = .21, align = 'center') => p.text(text, x, y, size, white, align, false, '"Segoe UI", "Noto Sans", Arial');

		/* ----- portas ----- */
		panel(front, [
			round(T.Path, jacks.x0, jacks.x1, -1.47, 1.18, .04), ...[-4.5, 4.64].map((x) => round(T.Path, x, x + 8.7, -1.46, 1.16, .04)), ...ten.map((x) => round(T.Path, x - .8, x + .8, -1.46, 1.16, .04)),
			...vents.map(([x0, x1, y0, y1]) => round(T.Path, x0, x1, y0, y1, .04)), round(T.Path, -7.44, -6.82, -1.44, -.02, .06)
		], (p) => {
			p.text('DATACOM', 20.14, 1.24, .34, white, 'left', false, '"Segoe UI Light", "Segoe UI", Arial');
			word(p, 'DM4050', 20.14, .86, .27, 'left');
			word(p, '24GX+6XS', 20.14, .5, .27, 'left');
			word(p, 'PWR', -6.62, -1.74);
			word(p, 'ALARM', -5.32, -1.66, .18);
			word(p, 'FAIL', -5.32, -1.86, .18);
			giga.forEach((x, i) => word(p, String(i * 2 + 1), x, -1.66, .23));
			ten.forEach((x, i) => word(p, String(i * 2 + 1), x, -1.66, .23));
			for (const [x0, x1, x, text] of [[-4.5, 13.34, 4.42, 'GE'], [14.6, 19.93, 17.26, '10GE']]) { p.rect(x0, x1, -1.905, -1.88, white); p.rect(x - .32, x + .32, -2, -1.79, ink); word(p, text, x, -1.893, .2); }
			// Nomes das duas portas de gerência, de pé ao lado do conector.
			for (const [text, y] of [['MGMT', .56], ['CONSOLE', -.86]]) {
				const {c} = p;
				c.save();
				c.translate((-4.73 + W / 2) * 120, (H / 2 - y) * 120);
				c.rotate(-Math.PI / 2);
				c.font = '22px "Segoe UI", Arial, sans-serif';
				c.textAlign = 'center';
				c.textBaseline = 'middle';
				c.fillStyle = white;
				c.fillText(text, 0, 0);
				c.restore();
			}
			esd(p, 21.55);
			laser(p, 20.62);
		}, -7.95, W / 2 - .12);
		net(front, jacks);
		for (const x of giga) cage(front, x, .715, false);
		for (const x of ten) cage(front, x);
		for (const [x0, x1, y0, y1] of vents) {
			sheet(front, round(T.Shape, x0 - .035, x1 + .035, y0 - .035, y1 + .035, .06), [round(T.Path, x0, x1, y0, y1, .04)], .1, pinned, .012, 0);
			block(front, dull, x0 - .1, x1 + .1, y0 - .1, y1 + .1, -.4, -.35); // sem isto, apareciam por dentro as gaiolas
		}
		for (const x of [-7.12, -5.83]) { block(front, plastic, x - .11, x + .11, -1.85, -1.63, -.02, .015); block(front, std('#a9ab9f', .35), x - .07, x + .07, -1.81, -1.67, 0, .04); }
		// USB em pé.
		sheet(front, round(T.Shape, -7.47, -6.79, -1.47, .01, .08), [round(T.Path, -7.39, -6.87, -1.39, -.07, .04)], .9, zinc, .1, .015);
		put(front, new T.BoxGeometry(.54, 1.34, 1.2), hollow, -7.13, -.73, -.58);
		block(front, std('#e4e6e4', .5), -7.28, -7.12, -1.28, -.18, -1, -.05);
		block(front, zinc, -7.97, W / 2 - .1, 2, 2.1, -.3, .16);

		/* ----- fontes: módulos removíveis, presos por dois parafusos recartilhados ----- */
		for (const [x0, x1] of [[-22.05, -15.27], [-14.87, -8.09]]) {
			const x = (x0 + x1) / 2, wide = x1 - x0, bay = new T.Group(), low = -2.02;
			const p = painter(T, wide, H, 150), say = (text, y, size) => p.text(text, 0, y, size, white, 'center', false, 'Arial');
			p.rect(-wide / 2, wide / 2, -H / 2, H / 2, ink);
			p.path([[-.5, .98], [.5, .98], [0, 1.86]], ink, white);
			p.path([[.07, 1.6], [-.15, 1.3], [-.02, 1.31], [-.1, 1.08], [.14, 1.36], [.01, 1.36]], white);
			say('PSU85', .47, .38);
			say('~100-240V 50/60Hz  0,9A', -.04, .37);
			say('⎓48/60V 2,3/1,9A', -.51, .37);
			say('ON', -1.74, .25);
			// Os dois cantos de baixo são vazados.
			const plate = new T.ShapeGeometry(path(T.Shape, [[-wide / 2, 2.08], [-wide / 2, -1.45], [-2.3, -1.45], [-2.3, low], [2.3, low], [2.3, -1.45], [wide / 2, -1.45], [wide / 2, 2.08]])), {position, uv} = plate.attributes;
			for (let i = 0; i < position.count; i++) uv.setXY(i, position.getX(i) / wide + .5, position.getY(i) / H + .5);
			put(bay, plate, std('#fff', .62, .25, {map: p.map()}), 0, 0, .06);
			block(bay, dull, -wide / 2, wide / 2, -2.08, -1.3, -1.4, -.4);
			block(bay, plastic, -.1, .1, -1.45, -1.07, .03, .07);
			for (const side of [-1, 1]) {
				const knob = put(bay, new T.CylinderGeometry(.38, .38, .75, 40), zinc, side * 2.8, 1.47, .46);
				knob.rotation.x = Math.PI / 2;
				put(bay, new T.CylinderGeometry(.33, .38, .05, 40), zinc, side * 2.8, 1.47, .86).rotation.x = Math.PI / 2;
				for (let i = 0; i < 24; i++) { const a = i * Math.PI / 12, rib = put(bay, new T.BoxGeometry(.03, .03, .6), pinned, side * 2.8 + .38 * Math.cos(a), 1.47 + .38 * Math.sin(a), .46); rib.rotation.z = a; }
			}
			bay.position.x = x;
			front.add(bay);
		}
		// Trilhos claros entre as fontes, mais largos embaixo.
		for (const x of [-22.17, -15.07, -8.02]) { block(front, zinc, x - .1, x + .1, -2.05, 2.08, -.3, .12); if (x > -22) block(front, zinc, x - (x < -10 ? .27 : .12), x + (x < -10 ? .27 : .12), -2.05, -1.4, -.3, .13); }
		front.position.z = FRONT;
		all.add(front);

		/* ----- gabinete ----- */
		sheet(all, round(T.Shape, -W / 2, W / 2, -2.08, H / 2, .1), [round(T.Path, -W / 2 + .1, W / 2 - .1, -1.99, H / 2 - .1, .05)], DEPTH + .1, paint, FRONT + .16, .02);
		block(all, zinc, -W / 2 + .1, W / 2 - .1, -2.165, -2.08, REAR_Z, FRONT + .15);
		for (let x = -7.8; x < 22; x += .72) block(all, plastic, x, x + .46, -2.15, -2.09, FRONT + .1, FRONT + .165);
		put(all, new T.BoxGeometry(W - .3, H - .4, DEPTH - .2), new T.MeshBasicMaterial({color: '#060607', side: T.BackSide}), 0, 0, FRONT - DEPTH / 2);
		const back = new T.Group();
		put(back, new T.PlaneGeometry(W - .1, H - .15), paint);
		block(back, zinc, 19.2, 20.6, -.7, .7, 0, .03);
		put(back, new T.CylinderGeometry(.32, .32, .3, 6), pin, 19.9, 0, .16).rotation.x = Math.PI / 2;
		back.rotation.y = Math.PI;
		back.position.z = REAR_Z;
		all.add(back);
		// Furos de ventilação na lateral das fontes.
		const sides = painter(T, DEPTH, H, 90);
		for (let j = 0; j < 5; j++) for (let i = 0; i < 24; i++) sides.dot(-9.4 + i * .72 + (j % 2 ? .36 : 0), 1.2 - j * .56, .15, '#040405');
		put(all, new T.PlaneGeometry(DEPTH, H), std('#fff', .7, 0, {map: sides.map(), transparent: true}), -W / 2 - .012, 0, FRONT - DEPTH / 2).rotation.y = -Math.PI / 2;
		// Abas de fixação no rack, com dois furos ovais cada.
		for (const side of [-1, 1]) {
			const at = (x) => side * x, [a, b] = [at(22.4), at(24.1)].sort((m, n) => m - n), [c, d] = [at(22.85), at(23.8)].sort((m, n) => m - n);
			sheet(all, round(T.Shape, a, b, -2, 2, .35), [1.4, -1.4].map((y) => round(T.Path, c, d, y - .32, y + .32, .3)), .15, zinc, FRONT - .1, .02);
			block(all, zinc, ...[at(22.36), at(22.5)].sort((m, n) => m - n), -1.9, 1.9, FRONT - 3.4, FRONT - .15);
		}
		for (const x of [-20.5, -7, 7.5, 21]) put(all, new T.CylinderGeometry(.24, .28, .06, 24), pinned, x, H / 2 + .02, FRONT - .55);
		return all;
	};
	/* Huawei MA5800-X7, modelada por fotos: chassi de 6 U, tampas com travas, placas com alavancas, fontes e gaveta de ventilação.
	   Só as placas de "cards" são montadas; os outros slots ficam com a tampa. O que se repete vira uma malha só, para o desenho ficar leve. */
	const ma5800x7 = (T, {cards = []}) => {
		const {X, Y} = OLT, DEPTH = 26.9, all = new T.Group(), front = new T.Group();
		const {std, round, path, circle, put, block, sheet, nickel, zinc, gold, plastic, hollow, rough} = datacomKit(T, 44.6, 26.4, 20);
		const paint = std('#3b3943', .55, .35, {bumpMap: rough(.35), bumpScale: .4}), steel = std('#8f9296', .42, .8), clip = std('#c9cdd0', .5), shade = std('#8f9498', .5, .5), dark = std('#2b2c30', .6, .3), night = new T.MeshBasicMaterial({color: '#060607', side: T.BackSide});
		const ink = '#26272b', piles = new Map();
		// Junta as formas do mesmo material numa malha só.
		const add = (material, ...shapes) => piles.set(material, [...piles.get(material) || [], ...shapes]);
		const fuse = (shapes) => {
			const flat = shapes.map((one) => one.index ? one.toNonIndexed() : one), whole = new T.BufferGeometry();
			for (const [name, size] of [['position', 3], ['normal', 3], ['uv', 2]]) {
				const list = new Float32Array(flat.reduce((sum, one) => sum + one.attributes[name].array.length, 0));
				let at = 0;
				for (const one of flat) { list.set(one.attributes[name].array, at); at += one.attributes[name].array.length; }
				whole.setAttribute(name, new T.BufferAttribute(list, size));
			}
			return whole;
		};
		const cube = (x0, x1, y0, y1, z0, z1) => new T.BoxGeometry(x1 - x0, y1 - y0, z1 - z0).translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
		const cut = (shape, holes, z0, z1, bevel = 0) => { shape.holes.push(...holes); return new T.ExtrudeGeometry(shape, {depth: z1 - z0 - bevel * 2, curveSegments: 6, bevelEnabled: bevel > 0, bevelSize: bevel, bevelOffset: -bevel, bevelThickness: bevel, bevelSegments: 2}).translate(0, 0, z0 + bevel); };
		const rod = (x, y, r, z0, z1, sides = 28, r1 = r) => new T.CylinderGeometry(r1, r, z1 - z0, sides).rotateX(Math.PI / 2).translate(x, y, (z0 + z1) / 2);
		const repeat = (material, shapes, spots) => {
			if (!spots.length) return;
			const mesh = new T.InstancedMesh(fuse(shapes), material, spots.length), at = new T.Matrix4();
			spots.forEach(([x, y], i) => mesh.setMatrixAt(i, at.makeTranslation(x, y, 0)));
			front.add(mesh);
		};

		/* Pintura de uma chapa, nas unidades do painel. */
		const canvas = ([u0, u1, v0, v1], S = 56) => {
			const p = painter(T, X(u1) - X(u0), Y(v0) - Y(v1), S), cx = X((u0 + u1) / 2), cy = Y((v0 + v1) / 2), at = (u, v) => [X(u) - cx, Y(v) - cy];
			const q = {
				rect: (a, b, c, d, color, line) => { const [x0, y1] = at(a, c), [x1, y0] = at(b, d); p.rect(x0, x1, y0, y1, color, line); },
				path: (points, color, line) => p.path(points.map(([u, v]) => at(u, v)), color, line),
				dot: (u, v, r, color) => p.dot(...at(u, v), r * .0325, color),
				text: (words, u, v, size, color = ink, align = 'center', bold = false) => p.text(words, ...at(u, v), size * .034, color, align, bold),
				// Texto deitado, como na serigrafia das placas.
				down: (words, u, v, size, color = ink, bold = false) => {
					const [x, y] = at(u, v), {c} = p;
					c.save();
					c.translate((x + (X(u1) - X(u0)) / 2) * S, ((Y(v0) - Y(v1)) / 2 - y) * S);
					c.rotate(Math.PI / 2);
					c.font = `${bold ? 'bold ' : ''}${size * .034 * S}px Arial, sans-serif`;
					c.textAlign = 'center';
					c.textBaseline = 'middle';
					c.fillStyle = color;
					c.fillText(words, 0, 0);
					c.restore();
				},
				fan: (u, v, size, color) => { for (let k = 0; k < 4; k++) { const a = k * Math.PI / 2, turn = (x, y) => [u + size * (x * Math.cos(a) - y * Math.sin(a)), v + size * (x * Math.sin(a) + y * Math.cos(a))]; q.path([[.6, -1.2], [1.8, -3.6], [1, -6.6], [-2.6, -9.4], [2.4, -9.6], [6, -7], [6.6, -3.4], [4.6, -1.2]].map((one) => turn(...one)), color); } q.dot(u, v, 1.6 * size, color); },
				tag: (u, v, words, w = 62, h = 18) => {
					q.rect(u, u + w, v, v + h, '#fcfcfa', '#b7b6b1');
					q.text(words, u + 4, v + 6, 7, ink, 'left');
					for (const [k, wide] of [[11, w - 26], [14.5, w - 32]]) q.rect(u + 4, u + 4 + wide, v + k, v + k + 1, '#85868a');
					for (let i = 0; i < 5; i++) for (let j = 0; j < 5; j++) if ((i * 7 + j * 5 + i * j) % 3) q.rect(u + w - 16 + i * 2.5, u + w - 13.5 + i * 2.5, v + h / 2 - 6 + j * 2.5, v + h / 2 - 3.5 + j * 2.5, ink);
				},
				map: p.map
			};
			return q;
		};
		// Chapa pintada com os furos das portas e a dobra em volta.
		const plate = (area, color, draw, holes = [], z = 0, more = {}) => {
			const [u0, u1, v0, v1] = area, w = X(u1) - X(u0), h = Y(v0) - Y(v1), square = (Kind, [a, b, c, d]) => path(Kind, [[X(a), Y(d)], [X(b), Y(d)], [X(b), Y(c)], [X(a), Y(c)]]);
			const shape = square(T.Shape, area), q = canvas(area);
			shape.holes.push(...holes.map((one) => square(T.Path, one)));
			const face = new T.ShapeGeometry(shape), {position, uv} = face.attributes;
			for (let i = 0; i < position.count; i++) uv.setXY(i, (position.getX(i) - X(u0)) / w, (position.getY(i) - Y(v1)) / h);
			q.rect(u0, u1, v0, v1, color);
			q.rect(u0, u1, v0, v0 + 1.6, 'rgba(255, 255, 255, .6)');
			q.rect(u0, u1, v1 - 2.4, v1, 'rgba(0, 0, 0, .28)');
			draw(q);
			put(front, face, std('#fff', .46, .3, {map: q.map(), ...more}), 0, 0, z);
			add(shade, cube(X(u0), X(u1), Y(v0) - .05, Y(v0), -1, z - .005), cube(X(u0), X(u1), Y(v1), Y(v1) + .05, -1, z - .005));
		};

		/* ----- travas brancas das tampas e alavancas das placas ----- */
		const latch = (u, v0, v1, d) => {
			const x = X(u), y = Y((v0 + v1) / 2), side = [[0, 0], [0, 1.25], [.35, 1.6], [1.15, 1.6], [1.42, 1.35], [1.42, 1.02], [.52, 1.02], [.42, .85], [.42, 0]];
			add(clip, new T.ExtrudeGeometry(path(T.Shape, side.map(([a, z]) => [d * a, z])), {depth: .84, bevelEnabled: true, bevelSize: .03, bevelOffset: -.03, bevelThickness: .03, bevelSegments: 2}).rotateX(Math.PI / 2).translate(x, y + .44, 0),
				cut(round(T.Shape, Math.min(x + d * .9, x + d * 1.75), Math.max(x + d * .9, x + d * 1.75), y - .56, y + .38, .16), [], 0, .4, .04), ...[.28, .62, .96].map((a) => cube(x + d * a - .025 + .1 * d, x + d * a + .025 + .1 * d, y - .22, y + .22, 1.6, 1.625)));
		};
		const lever = (u, [, , v0, v1], length, words, d, thick) => {
			const at = (a, v) => [X(u + d * a), Y(v)], base = v1 - thick - 1, s = new T.Shape(), curve = (a, b, c, e) => s.quadraticCurveTo(...at(a, b), ...at(c, e));
			s.moveTo(...at(0, base - 15)); s.lineTo(...at(22, base - 15)); curve(27, base - 14, 33, base - 7); curve(39, base, 47, base); s.lineTo(...at(length, base));
			s.lineTo(...at(length, base + thick)); s.lineTo(...at(40, base + thick)); curve(24, base + thick, 14, base + 4); s.lineTo(...at(0, base - 2));
			const [a, b] = [X(u), X(u + d * 25)].sort((m, n) => m - n), [c, e] = [X(u + d * 17), X(u + d * 42)].sort((m, n) => m - n), low = Y(base - 3), top = Y(v0 + 7);
			add(steel, cut(s, [], .72, 1.62, .04), cut(round(T.Shape, a, b, low, top, .06), [], .3, 1.72, .04), ...length > 200 ? [cube(...[X(u + d * 60), X(u + d * (length - 8))].sort((m, n) => m - n), Y(base + 2), Y(base), .1, .74)] : []);
			add(dark, cube(c, e, Y(base - 14), Y(v0 + 10), 0, 1.1), cube(a, b, low, top, 0, .3));
			const tag = painter(T, .5, top - low - .12, 150);
			tag.rect(-1, 1, -3, 3, '#fbfbf9');
			tag.c.translate(tag.c.canvas.width / 2, tag.c.canvas.height / 2);
			tag.c.rotate(Math.PI / 2);
			tag.c.font = `bold ${Math.min(48, tag.c.canvas.height / words.length * 1.45)}px Arial, sans-serif`;
			tag.c.textAlign = 'center';
			tag.c.textBaseline = 'middle';
			tag.c.fillStyle = ink;
			tag.c.fillText(words, 0, 0);
			put(front, new T.PlaneGeometry(.5, top - low - .12), std('#fff', .6, 0, {map: tag.map()}), (a + b) / 2, (low + top) / 2, 1.73);
		};

		/* ----- slots ----- */
		const PLATE = '#d3d1c9', BLANK = '#d4d8cc', gone = {pon: [], uplink: [], jack: [], usb: []}, plugs = {pon: [[], []], uplink: [[], []]}, middle = ([a, b, c, d]) => [X((a + b) / 2), Y((c + d) / 2)];
		for (let slot = 0; slot < 12; slot++) {
			const area = OLT.bay(slot), [u, end, v, low] = area, card = cards.find((one) => one.slot === slot);
			if (!card) {
				plate(area, BLANK, (q) => {
					if (slot < 1 || slot > 7) return;
					q.tag(u + 46, v + 4, 'SLOT ' + slot, 52, 18);
					const x = end - 228, y = (v + low) / 2;
					q.path([[x, y - 3], [x + 17, y - 3], [x + 17, y - 9], [x + 30, y], [x + 17, y + 9], [x + 17, y + 3], [x, y + 3]], '#1f2023');
					q.fan(x + 62, y, 1.45, '#1f2023');
				});
				latch(u + 1, v, low, 1);
				latch(end - 1, v, low, -1);
				continue;
			}
			const {kind, code, type} = card, lamp = (q, a, b, words) => { q.dot(a, b, 4.4, '#8d8c88'); if (words) q.down(words, a, b - 24, 7); };
			if (kind === 'pon') {
				const count = card.plugs.length, spots = card.plugs.map((none, n) => OLT.pon(slot, n)), hole = [spots[count - 1][0], spots[0][1], v + 16, v + 55];
				plate(area, PLATE, (q) => {
					q.rect(hole[0] - 4, hole[1] + 4, v + 14, v + 57.5, '#55565a');
					q.tag(u + 30, v + 4, type, 50, 18);
					spots.forEach(([a], n) => { q.rect(a + 5, a + 19, v + 5, v + 12.5, '#3a3b3f'); for (const k of [24, 34]) q.rect(a + k, a + k + 7, v + 5.5, v + 12, k > 30 ? '#8b8a86' : ink); q.down(String(n), a + 49, v + 8.5, 9.5, '#17181b', true); });
					q.down('PON', 1120, v + 14, 7);
					lamp(q, 1135, v + 45, 'RUN/ALM');
				}, [hole]);
				spots.forEach((spot, n) => { gone.pon.push(middle(spot)); if (card.plugs[n]) plugs.pon[card.plugs[n] - 1].push(middle(spot)); });
				lever(u, area, 148, code, 1, 10);
				lever(end, area, 122, code, -1, 10);
			}
			else if (kind === 'control') {
				const spots = card.plugs.map((none, n) => OLT.uplink(slot, n)), jacks = [0, 1, 2].map((i) => [940 + i * 55, 988 + i * 55, v + 25, v + 67]), usb = [842, 890, v + 48, v + 68];
				plate(area, PLATE, (q) => {
					q.tag(u + 48, v + 6, type, 78, 20);
					q.rect(452, 706, v + 24, v + 69, '#4f4f52');
					spots.forEach(([a], n) => { q.down('TX', a + 8, v + 14, 7); q.down(String(n), a + 31, v + 14, 9, ink, true); q.down('RX', a + 54, v + 14, 7); });
					q.rect(475, 683, v + 75, v + 76, ink);
					q.rect(555, 603, v + 71, v + 81, PLATE);
					q.text('GE/10GE', 579, v + 76, 7.5);
					for (let n = 0; n < 4; n++) { q.rect(774, 784, v + 28 + n * 11, v + 34 + n * 11, '#6a6b6e'); q.rect(788, 798, v + 28 + n * 11, v + 34 + n * 11, '#6a6b6e'); q.text(String(n), 768, v + 31 + n * 11, 7); }
					q.down('LINK/ACT', 812, v + 47, 7);
					q.down('USB', 918, v + 43, 7.5);
					['ESC', 'ETH', 'CON'].forEach((words, i) => q.text(words, 964 + i * 55, v + 18, 9));
					q.down('RESET', 1115, v + 32, 7);
					q.dot(1115, v + 58, 4, '#060708');
					lamp(q, 1138, v + 46, 'ACT');
					lamp(q, 1156, v + 46, 'RUN/ALM');
				}, [[455, 703, v + 26, v + 67], usb, ...jacks]);
				spots.forEach((spot, n) => { gone.uplink.push(middle(spot)); if (card.plugs[n]) plugs.uplink[card.plugs[n] - 1].push(middle(spot)); });
				gone.jack.push(...jacks.map(middle));
				gone.usb.push(middle(usb));
				lever(u, area, 305, code, 1, 14);
				lever(end, area, 292, code, -1, 14);
			}
			else if (kind === 'universal') {
				const jacks = [56, 104, 160, 216, 264, 312, 360].map((k) => [u + k, u + k + 48, v + 22, v + 64]).filter((none, i) => i !== 1 && i !== 4 && i !== 5);
				plate(area, PLATE, (q) => { q.tag(u + 390, v + 6, type, 62, 18); lamp(q, 530, v + 50, 'RUN/ALM'); }, jacks);
				gone.jack.push(...jacks.map(middle));
				lever(u, area, 140, code, 1, 10);
				lever(end, area, 56, code, -1, 10);
			}
			else if (kind === 'power') {
				const dc = /^PIL/.test(code), cover = [u + 70, u + 206, v, v + 84], knob = X(end - 30), y = Y(v + 48);
				plate(area, PLATE, (q) => {
					q.rect(u + 46, u + 61, v + 20, v + 60, '#fbfbf9', '#a7a7a4');
					q.down(code, u + 53.5, v + 40, 10, ink, true);
					q.tag(end - 76, v + 5, type, 70, 19);
					q.down('PWR', end - 62, v + 40, 7.5);
					lamp(q, end - 62, v + 59);
				});
				add(plastic, rod(X(u + 24), Y(v + 41), .47, 0, .85), rod(X(u + 24), Y(v + 41), .36, .85, .95));
				add(dark, cube(X(u + 24) - .3, X(u + 24) + .3, Y(v + 41) - .04, Y(v + 41) + .04, .95, .97), cube(X(u + 24) - .04, X(u + 24) + .04, Y(v + 41) - .3, Y(v + 41) + .3, .95, .97));
				add(zinc, rod(knob, y, .48, 0, .95), rod(knob, y, .48, .95, 1.03, 28, .4), ...Array.from({length: 24}, (none, i) => { const a = i * Math.PI / 12; return cube(-.02, .02, -.02, .02, .1, .9).translate(knob + .49 * Math.cos(a), y + .49 * Math.sin(a), 0); }));
				// Capa preta dos bornes, com os dois cabos entrando por cima.
				const [x0, x1, y0, y1] = OLT.box(cover, 0);
				add(plastic, cut(round(T.Shape, x0, x1, y0, y1, .1), [], 0, 2.1, .06), cube(x0 - .08, x0 + .1, y0 - .06, y1 - .5, 0, 1.7), cube(x1 - .1, x1 + .08, y0 - .06, y1 - .5, 0, 1.7));
				const q = canvas(cover, 90), mid = u + 138;
				q.rect(...cover, '#1a1b1e');
				for (const k of [12, 73]) q.rect(u + 73, u + 203, v + k, v + k + 1, '#4d4e52');
				for (const k of [92, 116, 160, 184]) q.rect(u + k, u + k + 1, v + 12, v + 73, '#34353a');
				if (dc) { q.down('RTN(+)', u + 98, v + 43, 14, '#f1f2f2'); q.down('NEG(-)', u + 178, v + 43, 14, '#f1f2f2'); }
				else q.text(code, mid, v + 58, 12, '#f1f2f2');
				put(front, new T.PlaneGeometry(x1 - x0 - .14, y1 - y0 - .14), std('#fff', .3, .1, {map: q.map()}), (x0 + x1) / 2, (y0 + y1) / 2, 2.105);
				add(zinc, rod(X(mid), Y(v + 28), .25, 2.1, 2.2));
				add(dark, cube(X(mid) - .15, X(mid) + .15, Y(v + 28) - .025, Y(v + 28) + .025, 2.2, 2.21), cube(X(mid) - .025, X(mid) + .025, Y(v + 28) - .15, Y(v + 28) + .15, 2.2, 2.21));
			}
			else {
				// Placa que o desenho não conhece: a chapa, as alavancas e o nome.
				plate(area, PLATE, (q) => { q.tag(u + 46, v + 6, type, 70, 20); q.text(code, (u + end) / 2, (v + low) / 2, 16, '#4a4b50', 'center', true); lamp(q, 1135, v + 45, 'RUN/ALM'); });
				lever(u, area, 148, code, 1, 10);
				lever(end, area, 122, code, -1, 10);
			}
		}

		/* ----- gaiolas, módulos e conectores: uma malha por tipo de peça ----- */
		const mouth = (w, h) => cut(path(T.Shape, [[-w, -h], [w, -h], [w, h], [-w, h]]), [path(T.Path, [[-w + .07, -h + .07], [w - .07, -h + .07], [w - .07, h - .07], [-w + .07, h - .07]])], -.6, .11);
		const cap = (material, w, h, spots) => repeat(material, [cut(round(T.Shape, -w, w, -h, h, .12), [], .3, 1.15, .07), cut(round(T.Shape, -w * .6, w * .6, -h * .55, h * .55, .1), [], 1.15, 1.4, .05)], spots);
		for (const [name, w, h] of [['pon', .985, .62], ['uplink', 1.02, .65]]) {
			const some = [...plugs[name][0], ...plugs[name][1]], lift = -.06;
			repeat(nickel, [mouth(w, h), ...[-.36, -.12, .12, .36].map((y) => cube(w - .3, w - .12, y - .05, y + .05, -.5, .04))], gone[name]);
			repeat(hollow, [cube(-w + .06, w - .06, -h + .06, h - .06, -4, -.05)], gone[name]);
			repeat(nickel, [cut(path(T.Shape, [[-w + .12, -h + .1], [w - .12, -h + .1], [w - .12, h - .1], [-w + .12, h - .1]]), [], -3, .33, .03)], some);
			repeat(dark, [cube(-.56, .56, -h + .16 + lift, h - .2 + lift, .3, .345)], some);
			// Alça do módulo: azul na PON, preta no uplink.
			repeat(name === 'pon' ? std('#2c5fb3', .4, .1) : plastic, [cut(round(T.Shape, -w + .24, w - .24, h - .24, h - .1, .04), [], .2, .85, .03)], some);
			cap(plastic, .46, .4, plugs[name][0].map(([x, y]) => [x, y + lift]));
		}
		// Com sinal: a fibra no lugar da tampa. SC verde na PON, LC azul duplo no uplink.
		const lit = plugs.pon[1].map(([x, y]) => [x, y - .06]), pairs = plugs.uplink[1].flatMap(([x, y]) => [[x - .33, y - .06], [x + .33, y - .06]]), sleeve = std('#e8cf3f', .5);
		repeat(std('#2f9a5b', .42), [cut(round(T.Shape, -.45, .45, -.4, .4, .08), [], .3, 1.35, .05), ...[-1, 1].flatMap((side) => [0, 1, 2].map((i) => cube(side * .45 - .02, side * .45 + .02, -.28, .28, .6 + i * .22, .7 + i * .22)))], lit);
		repeat(std('#1c6a3b', .55), [rod(0, 0, .26, 1.35, 1.95, 20, .17)], lit);
		repeat(sleeve, [rod(0, 0, .1, 1.95, 2.3, 14)], [...lit, ...pairs]);
		repeat(std('#2f6fb8', .42), [cut(round(T.Shape, -.28, .28, -.4, .4, .06), [], .3, 1.3, .04), rod(0, 0, .19, 1.3, 1.95, 18, .13)], pairs);

		const shell = [[-.8, -.67], [.8, -.67], [.8, .67], [-.8, .67]], eyelet = outline({shape: 'rj45'}, 1.2, .98, true);
		repeat(nickel, [cut(path(T.Shape, shell), [path(T.Path, [[-.7, -.58], [.7, -.58], [.7, .58], [-.7, .58]])], -1.4, .09)], gone.jack);
		repeat(plastic, [cut(path(T.Shape, [[-.71, -.59], [.71, -.59], [.71, .59], [-.71, .59]]), [path(T.Path, eyelet)], -.35, .05)], gone.jack);
		repeat(hollow, [cube(-.64, .64, -.54, .54, -1.4, -.2)], gone.jack);
		repeat(gold, Array.from({length: 8}, (none, i) => cube(-.41 + i * .11, -.37 + i * .11, -.36, -.32, -1, -.1).rotateX(-.12)), gone.jack);
		repeat(std('#8a9a2a', .35), [cube(-.68, -.5, .42, .56, .03, .07)], gone.jack);
		repeat(std('#a5762a', .35), [cube(.5, .68, .42, .56, .03, .07)], gone.jack);
		repeat(nickel, [mouth(.78, .31)], gone.usb);
		repeat(hollow, [cube(-.72, .72, -.25, .25, -1.5, -.05)], gone.usb);
		repeat(std('#ecece8', .5), [cube(-.52, .52, -.16, -.03, -1.3, .02)], gone.usb);

		/* ----- trilhos com o nome dos slots e gaveta de ventilação ----- */
		for (const [a, b, right] of [[38, 65, false], [1223, 1249, true]]) {
			const area = [a, b, 21, 806], q = canvas(area, 60);
			q.rect(...area, '#aeadab');
			for (const [words, v, h] of [[right ? '10 | 11' : '0', 24, 80], ...[1, 2, 3, 4, 5, 6, 7].map((n) => ['LC ' + n, 109 + (n - 1) * 72, 70]), ...[8, 9].map((n) => ['MPU ' + n, 615 + (n - 8) * 94, 92])]) {
				const mid = v + h / 2, long = Math.max(24, words.length * 8 + 8);
				q.rect(a + 5, b - 5, mid - long / 2, mid + long / 2, '#f0efea', '#3a393e');
				q.down(words, (a + b) / 2, mid, words.length > 6 ? 9.5 : 11, '#1d1d21', true);
			}
			put(front, new T.PlaneGeometry(X(b) - X(a), Y(21) - Y(806)), std('#fff', .4, .55, {map: q.map()}), X((a + b) / 2), Y(413.5), .06);
			add(shade, cube(X(a), X(b), Y(806), Y(21), -.8, .05));
		}
		const tray = [1250, 1382, 12, 815], mid = 1316;
		add(shade, cube(X(619), X(638), Y(105), Y(22), -.5, .12), cube(X(66), X(1222), Y(108.4), Y(104.6), -.6, .05), cube(X(38), X(1249), Y(817), Y(803.5), -1, .02));
		plate(tray, '#302e39', (q) => {
			q.fan(mid, 325, 2.4, '#a9a8b0');
			q.dot(mid, 363.5, 4.6, '#6f6e76');
			q.text('STATUS', mid, 390, 14, '#b4b3bb');
			q.rect(mid - 25, mid + 25, 647, 672, '#f3efe2');
			for (const u of [mid - 22, mid + 3]) { q.path([[u, 668], [u + 9.5, 651], [u + 19, 668]], '#f0a51f', ink); q.rect(u + 8.7, u + 10.3, 656, 663, ink); q.dot(u + 9.5, 665.4, .9, ink); }
			q.rect(mid - 17, mid + 17, 725, 759, '#f5c518');
			q.path([[mid - 13, 753], [mid, 729], [mid + 13, 753]], '#17171a');
			q.path([[mid - 6, 750], [mid - 1, 741], [mid + 5, 742], [mid + 3, 750]], '#f5c518');
			q.rect(1255, 1277, 719, 761, '#fcfcfa');
			for (let i = 0; i < 9; i++) q.rect(1258 + i * 1.9, 1259 + i * 1.9, 740, 757, '#5c5d61');
			// Flor da marca e o nome.
			for (const a of [-80, -54, -27, 0, 27, 54, 80]) { const k = a * Math.PI / 180, turn = (x, y) => [mid - 40 + x * Math.cos(k) - y * Math.sin(k), 791 + x * Math.sin(k) + y * Math.cos(k)]; q.path([[0, 0], [-2.2, -5], [-1.8, -9], [0, -11.5], [1.8, -9], [2.2, -5]].map((one) => turn(...one)), '#dcdce0'); }
			q.text('HUAWEI', mid - 25, 785, 16.5, '#dcdce0', 'left', true);
		}, [], .1);
		// Punho de metal com a janela verde.
		const grip = [[1288, 20], [1376, 20], [1368, 78], [1362, 82], [1296, 82], [1290, 78]].map(([u, v]) => [X(u), Y(v)]);
		add(steel, cut(path(T.Shape, grip), [path(T.Path, [[1299, 40], [1355, 40], [1355, 67], [1299, 67]].map(([u, v]) => [X(u), Y(v)]))], 1.35, 1.6, .04), cube(X(1290), X(1374), Y(26), Y(20), .1, 1.4));
		add(dark, cube(X(1297), X(1357), Y(69), Y(38), 1.2, 1.38));
		put(front, new T.PlaneGeometry(X(1351) - X(1303), Y(44) - Y(63)), std('#a9bf3a', .25, .1), X(1327), Y(53.5), 1.4);
		add(zinc, rod(X(mid), Y(698), .5, .1, .3), rod(X(mid), Y(698), .33, .3, .42));
		add(plastic, rod(X(mid), Y(698), .19, .42, .43));
		front.position.z = FRONT;

		/* ----- orelhas e gabinete ----- */
		for (const [a, b] of [[-24.13, -22.2], [22.2, 24.13]]) {
			const x = (a + b) / 2 + Math.sign(a) * .35;
			add(paint, cut(round(T.Shape, a, b, -13.15, 13.15, .3), [9.86, -8.62].map((y) => round(T.Path, x - .55, x + .55, y - .3, y + .3, .29)), -.36, -.06, .03));
		}
		add(zinc, rod(X(1386) + .95, 0, .42, -.06, .5), rod(X(1386) + .95, 0, .24, .5, .62, 6));
		const low = Y(819), top = Y(8);
		sheet(all, round(T.Shape, -22.3, 22.3, low, top, .12), [round(T.Path, -22.15, 22.15, low + .14, top - .14, .05)], DEPTH, paint, FRONT + .1, .03);
		put(all, new T.BoxGeometry(44.2, top - low - .3, DEPTH - .3), night, 0, 0, FRONT - DEPTH / 2 - .1);
		for (const [material, shapes] of piles) put(front, fuse(shapes), material);
		all.add(front);
		const back = put(all, new T.PlaneGeometry(44.5, top - low - .1), paint, 0, 0, FRONT - DEPTH + .1);
		back.rotation.y = Math.PI;
		// Laterais perfuradas; na direita aparecem os ventiladores.
		for (const side of [-1, 1]) {
			const p = painter(T, DEPTH, top - low, 38), mesh = '#0b0b0e';
			if (side > 0) for (const [x, y] of [[-6, 8], [-6, 0], [-6, -8], [2.6, 8], [2.6, 0], [2.6, -8]]) { p.dot(x, y, 3.5, 'rgba(190, 192, 200, .5)'); p.dot(x, y, 1.3, 'rgba(20, 20, 24, .8)'); }
			for (let j = 0, y = -11.6; y < 11.7; y += .4, j++) for (let x = -11 + (j % 2 ? .23 : 0); x < 9.4; x += .46) p.dot(x, y, .16, mesh);
			for (const [x, y] of [[-12.4, 11], [-12.4, 0], [-12.4, -11], [11, 11], [11, -11], [0, 12.4], [0, -12.4]]) p.dot(x, y, .16, '#9a99a2');
			const wall = put(all, new T.PlaneGeometry(DEPTH, top - low), std('#fff', .7, .2, {map: p.map(), transparent: true}), side * 22.312, 0, FRONT - DEPTH / 2 + .1);
			wall.rotation.y = side * Math.PI / 2;
		}
		const lid = painter(T, 12, 5, 70);
		lid.rect(-6, 0, -2.4, 2.4, '#f4f4f1');
		for (let i = 0; i < 9; i++) lid.rect(-5.6, -1 - (i * 5 % 7) * .5, 1.8 - i * .42, 1.9 - i * .42, '#77787c');
		lid.rect(1.5, 6, .4, 2.4, '#f4f4f1');
		lid.rect(1.5, 6, 1.6, 2.4, '#ef8a1d');
		for (let i = 0; i < 3; i++) lid.rect(1.8, 5.5 - i * .6, .65 + i * .28, .72 + i * .28, '#55565a');
		put(all, new T.PlaneGeometry(12, 5), std('#fff', .6, 0, {map: lid.map(), transparent: true}), 9, top + .012, FRONT - 6).rotation.x = -Math.PI / 2;
		return all;
	};
	/* MikroTik RB4011iGS+RM, modelada pelas fotos do fabricante: 22,8 x 12 x 3 cm. "racked": com as orelhas que vêm na caixa, da largura do rack. */
	const rb4011 = (T, {racked}) => {
		const W = 22.8, H = 3, DEPTH = 12, REAR_Z = FRONT - DEPTH, half = W / 2, all = new T.Group(), dark = '#141517';
		const {std, round, path, circle, put, block, sheet, paint, nickel, pin, gold, plastic, pinned, hollow, dull, rough, white, ink} = datacomKit(T, W, H, 170);
		const lens = std('#7d9148', .25, .1), deep = new T.MeshBasicMaterial({color: '#0a0b0c'}), turn = Math.PI / 2;
		const square = (x0, x1, y0, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
		const face = (group, holes, draw, edge = square(-half + .02, half - .02, -H / 2 + .01, H / 2 - .06)) => {
			const shape = path(T.Shape, edge), p = painter(T, W, H, 170);
			shape.holes.push(...holes);
			const plate = new T.ShapeGeometry(shape, 12), {position, uv} = plate.attributes;
			for (let i = 0; i < position.count; i++) uv.setXY(i, position.getX(i) / W + .5, position.getY(i) / H + .5);
			p.rect(-half, half, -H / 2, H / 2, ink);
			draw(p);
			put(group, plate, std('#fff', .62, .25, {map: p.map(), bumpMap: rough(6, 1), bumpScale: .5}), 0, 0, .012);
		};
		const jack = (x, y, k = 1) => outline({shape: 'rj45'}, 1.24, 1.38, k > 0).map(([a, b]) => [x + a, y + b]);
		const screw = (x, y, z, up) => {
			const one = new T.Group();
			put(one, new T.CylinderGeometry(.2, .27, .07, 24), pinned);
			for (const [a, b] of [[.26, .05], [.05, .26]]) put(one, new T.BoxGeometry(a, .02, b), plastic, 0, .035);
			one.position.set(x, y, z);
			if (!up) one.rotation.x = Math.PI;
			all.add(one);
		};

		/* ----- frente ----- */
		const front = new T.Group(), rows = [[-7.24, .22, RB_JACKS.slice(0, 5)], [3.21, 10.67, RB_JACKS.slice(5)]], word = (p, text, x, y, size = .2) => p.text(text, x, y, size, white, 'center', false, '"Segoe UI", "Noto Sans", Arial');
		face(front, [...rows.map(([x0, x1]) => path(T.Path, square(x0, x1, -1.33, .35))), path(T.Path, square(-9.2, -7.65, -.93, .4))], (p) => {
			RB_JACKS.forEach((x, i) => word(p, String(i + 1), x, .58));
			word(p, 'RESET', -10.39, -.62, .17);
			word(p, 'PWR', -9.67, .43, .17);
			word(p, 'SFP+', -9.61, -.86, .17);
			word(p, 'SFP+', -8.42, .6, .18);
			for (let i = 0; i < 10; i++) word(p, String(i + 1), .7 + i % 5 * .507, i < 5 ? .43 : -.86, .19);
			for (const [text, x] of [['PoE in 18-57 V', -6.28], ['PoE out', 9.66]]) word(p, text, x, -1.42, .13);
			for (const [x0, x1] of rows) p.rect(x0 - .04, x1 + .04, -1.34, .39, dark);
			p.rect(-9.28, -7.57, -1, .47, dark);
		});
		for (const [x0, x1, jacks] of rows) {
			// Blindagem de metal com uma janela por conector; dentro dela, o corpo preto com o encaixe e os dois LEDs.
			sheet(front, round(T.Shape, x0 + .03, x1 - .03, -1.31, .33, .05), jacks.map((x) => path(T.Path, square(x - .67, x + .67, -1.15, .27))), .5, nickel, .12, .025);
			for (const x of jacks) {
				sheet(front, path(T.Shape, square(x - .69, x + .69, -1.17, .29)), [path(T.Path, jack(x, -.41))], .3, plastic, .07, 0);
				for (const [side, color] of [[-1, '#573616'], [1, '#234a2e']]) block(front, std(color, .3), x + side * .51 - .1, x + side * .51 + .1, .1, .24, 0, .09);
				put(front, new T.BoxGeometry(1.3, 1.44, 1.6), hollow, x, -.41, -.95);
				block(front, dull, x - .45, x + .45, -1.08, -.92, -1.2, -.12);
				for (let i = 0; i < 8; i++) block(front, gold, x - .4 + i * .109, x - .355 + i * .109, -.91, -.88, -1.15, -.16).rotation.x = .3;
			}
		}
		// Gaiola SFP+, com as molas em volta e a trava embaixo.
		sheet(front, path(T.Shape, square(-9.17, -7.68, -.9, .37)), [path(T.Path, square(-9.06, -7.79, -.8, .22))], .5, nickel, .08, .015);
		put(front, new T.BoxGeometry(1.3, 1.06, 4), std('#1d1a16', .8, .3, {side: T.BackSide, envMapIntensity: .2}), -8.425, -.29, -1.95);
		block(front, deep, -9.1, -7.75, -.85, .27, -1.5, -1.4);
		for (let i = 0; i < 4; i++) { const x = -8.92 + i * .33; block(front, nickel, x - .1, x + .1, .3, .36, .06, .13); if (i !== 1 && i !== 2) block(front, nickel, x - .07, x + .07, -.8, -.7, -.05, .07); }
		sheet(front, path(T.Shape, [[-8.62, -.82], [-8.23, -.82], [-8.29, -.62], [-8.56, -.62]]), [circle(T.Path, -8.425, -.71, .05)], .03, nickel, .1, 0);
		// Botão de reset e LEDs redondos.
		const lamp = (x, y, material) => { put(front, new T.TorusGeometry(.155, .03, 10, 28), plastic, x, y, .005); put(front, new T.CylinderGeometry(.115, .14, .07, 24), material, x, y, .035).rotation.x = turn; };
		put(front, new T.TorusGeometry(.2, .035, 10, 28), plastic, -10.39, -.16, 0);
		put(front, new T.CylinderGeometry(.18, .18, .1, 28), std('#5d6063', .5, .2), -10.39, -.16, .02).rotation.x = turn;
		lamp(-9.67, .07, std('#3f63d8', .25, .1));
		lamp(-9.61, -.49, lens);
		for (let i = 0; i < 10; i++) lamp(.7 + i % 5 * .507, i < 5 ? .09 : -.49, lens);
		block(front, paint, -half, half, 1.02, 1.44, -.1, .05); // dobra da tampa
		front.position.z = FRONT;
		all.add(front);

		/* ----- traseira, montada de frente para quem olha e depois virada ----- */
		const back = new T.Group(), low = -H / 2 + .01, high = H / 2 - .06;
		// Os dois recortes chegam até a borda de baixo.
		const edge = [[-half + .02, low], [4.49, low], [4.49, -.95], [4.95, -.95], [4.95, low], [5.85, low], [5.85, .38], [8.85, .38], [8.85, -.98], [9.1, low], [half - .02, low], [half - .02, high], [-half + .02, high]];
		face(back, [circle(T.Path, -7.54, -.02, .17)], (p) => {
			for (const x of [-10.25, -2.83, 2.77, 10.2]) p.dot(x, -.08, .69, ink, '#151617');
			p.rect(4.52, 4.86, -.72, -.36, '#17181a');
			p.c.globalAlpha = .5;
			word(p, '⏚', -7.54, -.62, .5);
			p.c.globalAlpha = 1;
		}, edge);
		put(back, new T.CylinderGeometry(.17, .17, .8, 24, 1, true), hollow, -7.54, -.02, -.4).rotation.x = turn;
		block(back, deep, 5.6, 9.3, -1.45, .6, -1.3, -1.2);
		block(back, deep, 5.6, 9.3, .54, .6, -1.25, -.05);
		block(back, deep, 4.3, 5.2, -1.45, -.8, -.7, -.6);
		// Entrada de energia redonda, com o pino no meio.
		sheet(back, round(T.Shape, 5.9, 6.72, -.42, .36, .1), [circle(T.Path, 6.3, -.02, .27)], .9, plastic, -.12, .03);
		put(back, new T.CylinderGeometry(.27, .27, .9, 28, 1, true), std('#8c9093', .35, .8, {side: T.BackSide}), 6.3, -.02, -.6).rotation.x = turn;
		put(back, new T.CylinderGeometry(.07, .07, .8, 18), pin, 6.3, -.02, -.6).rotation.x = turn;
		// Porta serial, com a trava para baixo.
		sheet(back, path(T.Shape, square(6.93, 8.55, -1.12, .5)), [path(T.Path, jack(7.74, -.36, -1))], .6, nickel, -.12, .02);
		put(back, new T.BoxGeometry(1.3, 1.44, 1), hollow, 7.74, -.36, -.65);
		for (let i = 0; i < 8; i++) block(back, gold, 7.34 + i * .109, 7.385 + i * .109, .16, .19, -1, -.3).rotation.x = -.3;
		back.rotation.y = Math.PI;
		back.position.z = REAR_Z;
		all.add(back);

		/* ----- gabinete: tampa com as aletas vazadas atrás, laterais com frestas ----- */
		const fins = Array.from({length: 33}, (none, i) => -10.67 + i * .667), lid = sheet(all, path(T.Shape, square(-half, half, 0, DEPTH)), fins.map((x) => path(T.Path, square(x - .25, x + .25, 9.62, 11.84))), .1, paint, 0, .04);
		lid.rotation.x = -turn;
		lid.position.set(0, H / 2 - .14, FRONT);
		block(all, paint, -half, half, -H / 2, -H / 2 + .1, REAR_Z + .02, FRONT - .02);
		for (const side of [-1, 1]) {
			const wall = sheet(all, path(T.Shape, square(0, DEPTH, -H / 2 + .02, H / 2 - .06)), Array.from({length: 7}, (none, i) => path(T.Path, square(6.2 + i * .62, 6.45 + i * .62, -.95, .95))), .08, paint, 0, .02);
			wall.rotation.y = turn;
			wall.position.set(side * (half - .06) - .06, 0, FRONT);
		}
		const ribs = new T.InstancedMesh(new T.BoxGeometry(.12, 2.6, 2.2), std('#222326', .62, .25, {polygonOffset: true, polygonOffsetFactor: 2, polygonOffsetUnits: 2}), 32), at = new T.Matrix4();
		for (let i = 0; i < 32; i++) {
			// Em cima da porta serial e da energia, e no furo do terra, as aletas são curtas.
			const x = -10.34 + i * .667, short = x < -5.5 && x > -9.4 || Math.abs(x - 7.54) < .3;
			ribs.setMatrixAt(i, at.makeScale(1, short ? .27 : 1, 1).setPosition(x, short ? .99 : .05, REAR_Z + 1.35));
		}
		ribs.computeBoundingBox();
		ribs.computeBoundingSphere();
		all.add(ribs);
		put(all, new T.BoxGeometry(W - .3, H - .3, DEPTH - .1), new T.MeshBasicMaterial({color: '#060607', side: T.BackSide}), 0, 0, FRONT - DEPTH / 2);
		block(all, deep, -half + .2, half - .2, -1.35, 1.3, FRONT - 9.4, FRONT - 9.3);

		const logo = painter(T, 7, 1.3, 170);
		logo.c.save();
		logo.c.transform(1, 0, -.18, 1, 20, 0);
		logo.text('Mikro', .55, -.05, 1.02, white, 'right', false, '"Segoe UI", "Noto Sans", Arial');
		logo.text('Tik', .6, -.05, 1.02, white, 'left', true, '"Segoe UI Black", "Arial Black", Arial');
		logo.c.restore();
		put(all, new T.PlaneGeometry(7, 1.3), std('#fff', .5, .3, {map: logo.map(), transparent: true}), -.2, H / 2 + .008, FRONT - 5.5).rotation.x = -turn;

		/* ----- fundo: furos sextavados, etiqueta e pés ----- */
		const under = painter(T, W, DEPTH, 60);
		for (let j = 0; j < 14; j++) for (let i = 0; i < 48; i++) {
			const x = -10.6 + i * .45 + (j % 2 ? .225 : 0), y = -3.2 + j * .39, near = Math.min(...[-5.8, 4.3].map((c) => Math.abs(x - c) + Math.abs(y + .7)));
			if (x < 10.7 && Math.abs(x + .75) > 2.4 && near > 2.1) under.hex(x, y, .2, '#08090a');
		}
		under.rect(-2.6, 1.1, -.8, 1.5, '#e4e5e3');
		for (let i = 0; i < 40; i++) under.rect(-2.2 + i * .073, -2.2 + i * .073 + (i * 7 % 3 + 1) * .016, -.2, .7, '#26282a');
		for (const [x0, x1] of [[-9.2, -3.8], [-1.6, 1.6], [3.9, 9]]) for (let x = x0; x < x1; x += .55) under.rect(x, x + .36, 3.6, 5.6, '#08090a');
		const sole = put(all, new T.PlaneGeometry(W, DEPTH), std('#fff', .7, .1, {map: under.map(), transparent: true}), 0, -H / 2 - .012, FRONT - DEPTH / 2);
		sole.rotation.set(turn, 0, Math.PI);
		for (const [x, z] of [[-10.6, 1.9], [10.7, 1.9], [0, 1.6], [-9.6, 8.9], [9.7, 8.9]]) screw(x, -H / 2 - .03, FRONT - DEPTH + z, false);
		if (!racked) for (const x of [-8.2, 8.2]) for (const z of [1.5, 8.4]) put(all, new T.CylinderGeometry(.62, .55, .2, 32), plastic, x, -H / 2 - .1, FRONT - z);

		/* ----- orelhas ----- */
		if (racked) for (const side of [-1, 1]) {
			const flip = (points) => points.map(([x, y]) => [side * x, y]), span = (a, b) => [side * a, side * b].sort((m, n) => m - n), [h0, h1] = span(22.7, 23.8), arm = [[half, -1.35], [19.4, -1.35], [20.3, -2.165], [23.98, -2.165], [24.11, -2.03], [24.11, 2.03], [23.98, 2.165], [20.3, 2.165], [19.4, 1.35], [half, 1.35]];
			sheet(all, path(T.Shape, flip(arm)), [1.585, -1.585].map((y) => round(T.Path, h0, h1, y - .3, y + .3, .28)), .16, paint, FRONT, .02);
			// Abas dobradas ao longo do braço, que dão a rigidez.
			for (const y of [-1.35, 1.35]) block(all, paint, ...span(12.6, 19.3), y - .07, y + .07, FRONT - .75, FRONT + .03);
			block(all, paint, ...span(half + .01, half + .13), -1.5, 1.5, FRONT - 4, FRONT);
			for (const y of [-1, 1]) { block(all, paint, ...span(9.7, half + .13), y * 1.55 - .05, y * 1.55 + .05, FRONT - 3.6, FRONT - .7); screw(side * 10.5, y * 1.63, FRONT - 2.2, y > 0); }
		}
		return all;
	};
	/* Brilho em volta de um LED aceso. */
	const haloOf = (T) => {
		const shade = document.createElement('canvas'), c = shade.getContext('2d'), fade = c.createRadialGradient(32, 32, 0, 32, 32, 32);
		shade.width = shade.height = 64;
		fade.addColorStop(0, 'rgba(255, 255, 255, .8)');
		fade.addColorStop(1, 'rgba(255, 255, 255, 0)');
		c.fillStyle = fade;
		c.fillRect(0, 0, 64, 64);
		return new T.CanvasTexture(shade);
	};
	/* ZTE ZXESM R311, bateria de lítio de 48 V e 100 Ah, modelada pelas fotos do fabricante: 44,2 x 40 x 13,05 cm. As orelhas ficam
	   recuadas: a frente avança 3,6 cm além do trilho. "lit": LEDs acesos agora, os mesmos do aparelho. */
	const R311 = {face: 24.8, soc: [-.72, -1.3, -1.88, -2.46], led: -17.5, run: 1.42, alm: .42};
	const r311 = (T, {lit = {}}) => {
		const W = 44.2, H = 13.05, DEPTH = 40, half = W / 2, top = H / 2, FACE = R311.face, REAR_Z = FACE - DEPTH, turn = Math.PI / 2, all = new T.Group();
		const {std, round, path, circle, put, block, sheet, paint, nickel, zinc, pin, gold, plastic, pinned, hollow, rough, white, ink} = datacomKit(T, W, H, 60);
		const green = std('#1f7a45', .5), silver = std('#d3d6d8', .3, .85), square = (x0, x1, y0, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
		const font = '"Segoe UI", "Noto Sans", Arial', word = (p, text, x, y, size, color = white, align = 'center', bold = false) => p.text(text, x, y, size, color, align, bold, font);
		// Parafuso Phillips, com a cabeça voltada para +z do grupo.
		const screw = (group, x, y, z, r = .26, material = pinned) => {
			const one = new T.Group();
			put(one, new T.CylinderGeometry(r * .82, r, r * .35, 24), material).rotation.x = turn;
			for (const [a, b] of [[r * 1.1, r * .2], [r * .2, r * 1.1]]) put(one, new T.BoxGeometry(a, b, .02), plastic, 0, 0, r * .18);
			one.position.set(x, y, z);
			group.add(one);
		};
		// Adesivo: uma imagem colada, sem relevo.
		const sticker = (group, w, h, x, y, z, draw, S = 90) => { const p = painter(T, w, h, S); draw(p); return put(group, new T.PlaneGeometry(w, h), std('#fff', .6, 0, {map: p.map()}), x, y, z); };
		const qr = (p, x, y, size) => { const n = 11, k = size / n; for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) if ((i * 7 + j * 5 + i * j * 3) % 5 < 2 || (i < 3 && j < 3) || (i > 7 && j < 3) || (i < 3 && j > 7)) p.rect(x + i * k, x + (i + 1) * k, y + j * k, y + (j + 1) * k, '#1b1c1e'); };
		const warn = (p, x, y, r) => { p.path([[x - r, y - r * .8], [x + r, y - r * .8], [x, y + r * .95]], '#f0b400', '#1b1c1e'); word(p, '!', x, y - r * .12, r * 1.15, '#1b1c1e', 'center', true); };

		/* ----- frente ----- */
		const front = new T.Group(), L = -half + .06, R = half - .06, B = -top + .06, U = top - .06;
		const poles = [19, 22, -3.15, 2.45], ground = [-21.95, -19.35, -5.85, -3.95], key = [-15.1, .3];
		const plate = path(T.Shape, square(L, R, B, U));
		plate.holes.push(path(T.Path, square(...poles)), path(T.Path, square(...ground)), circle(T.Path, ...key, 1.02));
		const skin = new T.ShapeGeometry(plate, 24), {position, uv} = skin.attributes, p = painter(T, W, H, 60);
		for (let i = 0; i < position.count; i++) uv.setXY(i, position.getX(i) / W + .5, position.getY(i) / H + .5);
		p.rect(-half, half, -top, top, ink);
		// Serigrafia do lado esquerdo: nome, símbolos das conexões e LEDs.
		p.c.strokeStyle = white;
		p.c.lineWidth = 5;
		p.c.beginPath();
		p.c.roundRect(...[.9, .8, 8, 2.75, .28].map((v) => v * 60));
		p.c.stroke();
		word(p, 'ZTE', -20.3, 4.35, 1.5, white, 'left', true);
		word(p, 'ZXESM R311', -17.55, 4.2, .74, white, 'left');
		const line = (points) => { p.c.strokeStyle = white; p.c.lineWidth = 2.6; p.c.beginPath(); points.forEach(([x, y], i) => p.c[i ? 'lineTo' : 'moveTo']((x + half) * 60, (top - y) * 60)); p.c.stroke(); };
		word(p, 'PE', -21.3, 1.9, .42, white, 'left');
		for (const [x, y] of [[-21.05, .95], [-21.3, .45], [-20.8, .45]]) p.rect(x - .13, x + .13, y - .1, y + .1, null, white);
		line([[-21.05, .85], [-21.05, .7], [-21.3, .7], [-21.3, .55]]);
		line([[-21.05, .7], [-20.8, .7], [-20.8, .55]]);
		for (const [x, y, text] of [[-21.3, -.55, 'DO1'], [-20, -.55, 'DO2'], [-21.3, -1.5, 'CAN1/CAN0']]) { line([[x, y + .22], [x + .2, y + .22], [x + .2, y - .22], [x, y - .22]]); word(p, text, x + .32, y, .38, white, 'left'); }
		word(p, 'COM', -20.75, -2.28, .36);
		word(p, 'IN  OUT', -20.75, -2.68, .36);
		for (const x of [-21.2, -20.3]) line([[x - .2, -3], [x + .2, -3], [x + .2, -3.3], [x, -3.5], [x - .2, -3.3], [x - .2, -3]]);
		for (const [text, y] of [['RUN', 1.88], ['ALM', .88], ['SOC', -.25]]) word(p, text, R311.led, y, .42);
		p.path([[-18.45, -.55], [-18, -.55], [-18.12, -2.6]], white);
		for (const y of [R311.run, R311.alm, ...R311.soc]) p.rect(R311.led - .24, R311.led + .24, y - .13, y + .13, '#111214');
		const mark = (x, y, r) => { p.c.beginPath(); p.c.arc((x + half) * 60, (top - y) * 60, r * 60, 0, 7); p.c.stroke(); };
		p.c.strokeStyle = white;
		p.c.lineWidth = 3;
		mark(-18.5, -4.8, .55);
		line([[-18.5, -4.4], [-18.5, -4.8]]);
		for (const [w, y] of [[.32, -4.8], [.2, -4.95], [.09, -5.1]]) line([[-18.5 - w, y], [-18.5 + w, y]]);
		p.c.beginPath();
		p.c.arc((key[0] + half) * 60, (top + 1.35) * 60, .26 * 60, -.9, Math.PI + .9);
		p.c.stroke();
		line([[key[0], -1.02], [key[0], -1.36]]);
		word(p, '+', 21.6, 3, .8);
		word(p, '–', 21.6, -3.6, .8);
		put(front, skin, std('#fff', .62, .25, {map: p.map(), bumpMap: rough(8, 2.4), bumpScale: .5}));
		// Placa da esquerda, separada por uma fresta.
		block(front, std('#0b0c0d', 1), -12.86, -12.8, B, U, -.02, .006);
		// Frisos claros em relevo, a marca do modelo.
		const ribs = new T.InstancedMesh(new T.BoxGeometry(.13, 10.6, .07), std('#e3e5e6', .45, .1), 24), at = new T.Matrix4();
		for (let i = 0; i < 24; i++) ribs.setMatrixAt(i, at.makeTranslation(-11.7 + i * 1.21, .1, .03));
		ribs.computeBoundingBox();
		ribs.computeBoundingSphere();
		front.add(ribs);
		// Botão de ligar, num anel fundo.
		put(front, new T.CylinderGeometry(1.02, 1.02, .8, 40, 1, true), hollow, key[0], key[1], -.4).rotation.x = turn;
		put(front, new T.TorusGeometry(1, .1, 12, 48), plastic, ...key, .03);
		put(front, new T.CylinderGeometry(.68, .74, .7, 40), std('#1a1b1d', .35, .1), key[0], key[1], -.12).rotation.x = turn;
		put(front, new T.TorusGeometry(.56, .035, 10, 40), pinned, ...key, .225);
		// Aterramento: rebaixo no canto, com a porca e o parafuso.
		const well = ([x0, x1, y0, y1], depth) => { put(front, new T.BoxGeometry(x1 - x0, y1 - y0, depth), std('#121315', .85, 0, {side: T.BackSide}), (x0 + x1) / 2, (y0 + y1) / 2, -depth / 2 + .004); };
		well(ground, 1.6);
		block(front, zinc, -21.6, -19.7, -5.6, -4.2, -1.5, -1.3);
		put(front, new T.CylinderGeometry(.78, .78, .14, 36), nickel, -20.65, -4.9, -1.1).rotation.x = turn;
		put(front, new T.CylinderGeometry(.62, .62, .34, 6), nickel, -20.65, -4.9, -.9).rotation.x = turn;
		screw(front, -20.65, -4.9, -.62, .5, silver);
		// Os dois polos, atrás da tampa transparente.
		well(poles, 2.4);
		block(front, plastic, 19, 22, -.55, -.2, -2.3, -.3);
		for (const y of [1, -1.75]) {
			block(front, std(y > 0 ? '#7a2622' : '#17181a', .5), 19.25, 21.75, y - 1.05, y + 1.05, -2.3, -1.7);
			block(front, nickel, 19.5, 21.5, y - .8, y + .8, -1.75, -1.45);
			put(front, new T.CylinderGeometry(.62, .62, .12, 36), nickel, 20.5, y, -1.35).rotation.x = turn;
			screw(front, 20.5, y, -1.15, .52, silver);
		}
		const cover = put(front, new T.BoxGeometry(3.05, 5.65, .1), std('#dfe6ea', .08, .1, {transparent: true, opacity: .2, depthWrite: false}), 20.5, -.35, .03);
		cover.renderOrder = 2;
		for (const y of [2.3, -3]) block(front, plastic, 19, 22, y - .16, y + .16, 0, .1);
		sticker(front, 3.1, 2, 20.15, 4.95, .012, (q) => { q.rect(-1.55, 1.55, -1, 1, '#eceded'); warn(q, -.8, .05, .55); qr(q, .15, -.62, 1.25); });
		sticker(front, 3.3, 1.75, 20.1, -5.25, .012, (q) => { q.rect(-1.65, 1.65, -.875, .875, '#eceded'); qr(q, -1.5, -.62, 1.2); for (let i = 0; i < 4; i++) q.rect(-.1, 1.3 - i % 2 * .4, .45 - i * .34, .56 - i * .34, '#4a4d50'); });
		// LEDs. Os de carga acendem de baixo para cima, como no aparelho.
		const halo = haloOf(T), lamp = (y, color, glow) => {
			block(front, glow ? new T.MeshBasicMaterial({color, toneMapped: false}) : std('#55595c', .35, .1), R311.led - .2, R311.led + .2, y - .09, y + .09, -.02, .03);
			if (glow) put(front, new T.PlaneGeometry(1.15, .8), new T.MeshBasicMaterial({color: glow, map: halo, transparent: true, depthWrite: false}), R311.led, y, .04);
		};
		lamp(R311.run, '#35ff72', lit.run && '#18e05a');
		lamp(R311.alm, '#ff3b30', lit.alm && '#ff2a1a');
		R311.soc.forEach((y, i) => lamp(y, '#35ff72', 4 - i <= (lit.soc || 0) && '#18e05a'));
		front.position.z = FACE + .012;
		all.add(front);

		/* ----- lado esquerdo da frente, entre a orelha e a quina: aterramento, rede, alarmes, CAN e COM ----- */
		const flank = new T.Group();
		// Aqui x cresce para a frente do aparelho e zero é a orelha.
		const plug = (y, rows) => { block(flank, green, .75, 2.1, y - rows * .27, y + rows * .27, -.3, .22); for (let i = 0; i < rows; i++) for (const x of [1.1, 1.75]) { block(flank, plastic, x - .2, x + .2, y + (i - (rows - 1) / 2) * .52 - .15, y + (i - (rows - 1) / 2) * .52 + .15, .2, .23); put(flank, new T.CylinderGeometry(.09, .09, .02, 14), silver, x, y + (i - (rows - 1) / 2) * .52, .235).rotation.x = turn; } };
		const socket = (x, y) => {
			sheet(flank, path(T.Shape, square(x - .8, x + .8, y - .72, y + .72)), [path(T.Path, outline({shape: 'rj45'}, 1.24, 1.1, true).map(([a, b]) => [x + a, y + b]))], .3, nickel, .1, .02);
			put(flank, new T.BoxGeometry(1.2, 1.06, .1), std('#08090a', .9), x, y, -.02);
			for (let i = 0; i < 8; i++) block(flank, gold, x - .4 + i * .109, x - .355 + i * .109, y - .45, y - .12, .03, .05);
		};
		plug(2.7, 2);
		socket(1.45, 1.2);
		plug(-.35, 2);
		plug(-1.6, 2);
		socket(1.45, -3);
		socket(1.45, -4.6);
		flank.rotation.y = -turn;
		flank.position.set(-half - .02, 0, FRONT);
		all.add(flank);

		/* ----- gabinete ----- */
		const shell = std('#2a2b2e', .62, .25, {bumpMap: rough(9, 8), bumpScale: .5});
		block(all, shell, -half, half, -top, top, REAR_Z, FACE - 2.6);
		// A frente tem 2,6 cm de fundo, para os rebaixos dos polos, do aterramento e do botão.
		sheet(all, path(T.Shape, square(-half, half, -top, top)), [path(T.Path, square(...poles)), path(T.Path, square(...ground)), circle(T.Path, ...key, 1.02)], 2.6, paint, FACE, .02);
		// Tampa dobrada por cima e a emenda da frente.
		block(all, shell, -half + .05, half - .05, top - .02, top + .05, REAR_Z + .1, FACE - 3.2);
		for (const side of [-1, 1]) {
			const wall = new T.Group();
			// Alça de metal num rebaixo, no meio da lateral.
			const [z, y] = [side * 3, .1];
			sheet(wall, round(T.Shape, z - 5, z + 5, y - 3.3, y + 3.3, .5), [round(T.Path, z - 4.6, z + 4.6, y - 2.9, y + 2.9, .4)], .1, paint, .1, .03);
			put(wall, new T.PlaneGeometry(9.2, 5.8), std('#0e0f11', .9), z, y, .02);
			for (const k of [-1, 1]) { block(wall, silver, z + k * 3.7 - .28, z + k * 3.7 + .28, y - 2, y + 1.4, .05, .4); put(wall, new T.CylinderGeometry(.3, .3, .5, 20), silver, z + k * 3.7, y + 1.4, .25).rotation.z = turn; }
			put(wall, new T.CylinderGeometry(.42, .42, 7.9, 24), plastic, z, y - 2, .34).rotation.z = turn;
			for (const [a, b] of [[-17, 5.4], [-9, 5.4], [0, 5.4], [9, 5.4], [-17, -5.4], [-9, -5.4], [0, -5.4], [9, -5.4], [-17, 0], [11.5, 2.6], [11.5, -2.6]]) screw(wall, side * a, b, .06, .3);
			wall.rotation.y = side * turn;
			wall.position.set(side * half, 0, (REAR_Z + FACE) / 2);
			all.add(wall);
		}
		const back = new T.Group();
		sheet(back, path(T.Shape, square(-half + .3, half - .3, -top + .3, top - .3)), [], .06, paint, .07, .03);
		for (const x of [-20.8, -10.4, 0, 10.4, 20.8]) for (const y of [-5.4, 5.4]) screw(back, x, y, .1, .3);
		back.rotation.y = Math.PI;
		back.position.z = REAR_Z;
		all.add(back);
		// Adesivos da tampa: dados do fabricante à esquerda e avisos à direita.
		const lid = new T.Group();
		sticker(lid, 8.4, 4, -14.6, 6.4, 0, (q) => { q.rect(-4.2, 4.2, -2, 2, '#e4e5e3'); word(q, 'ZTE', -3.8, 1.35, .9, '#26282a', 'left', true); word(q, 'ZXESM R311 · 48 V · 100 Ah', -1.8, 1.3, .42, '#26282a', 'left'); for (let i = 0; i < 6; i++) q.rect(-3.8, 1.4 - i % 3 * .7, .55 - i * .38, .65 - i * .38, '#6a6d70'); qr(q, 2.2, -1.5, 1.7); }, 60);
		sticker(lid, 11.5, 2, 12.5, 5, 0, (q) => { q.rect(-5.75, 5.75, -1, 1, '#f3f3f1'); q.rect(-5.75, 5.75, .55, 1, '#f08a1c'); for (const x of [-4.9, -1.9, 1.1, 4.1]) { warn(q, x, -.2, .45); for (let i = 0; i < 3; i++) q.rect(x + .55, x + 1.5, .05 - i * .28, .14 - i * .28, '#6a6d70'); } }, 60);
		lid.rotation.x = -turn;
		lid.position.set(0, top + .062, FACE);
		all.add(lid);

		/* ----- orelhas, com os rasgos do trilho ----- */
		for (const side of [-1, 1]) {
			const span = (a, b) => [side * a, side * b].sort((m, n) => m - n), [h0, h1] = span(22.75, 23.75);
			sheet(all, round(T.Shape, ...span(half - .05, 24.1), -6.5, 6.5, .3), [4.7, -4.7].map((y) => round(T.Path, h0, h1, y - .33, y + .33, .32)), .24, paint, FRONT, .03);
			block(all, paint, ...span(half, half + .16), -6.3, 6.3, FRONT - 3, FRONT);
			for (const y of [-5.6, -2, 2, 5.6]) { const one = new T.Group(); screw(one, 0, 0, .06, .26); one.rotation.y = side * turn; one.position.set(side * (half + .16), y, FRONT - 1.6); all.add(one); }
		}
		// Ponto de terra da orelha direita, com a etiqueta laranja.
		screw(all, 23.2, 2.9, FRONT + .1, .5, silver);
		sticker(all, 1.1, 1.2, 23.25, 1.5, FRONT + .015, (q) => { q.rect(-.55, .55, -.6, .6, '#f08a1c'); for (const [w, y] of [[.3, 0], [.19, -.14], [.08, -.28]]) q.rect(-w, w, y - .03, y + .03, '#1b1c1e'); q.rect(-.03, .03, 0, .35, '#1b1c1e'); });
		return all;
	};
	/* A bateria com os LEDs de agora, pelo que o Zabbix leu. Leitura velha não acende nada. */
	const batteryLights = (data) => {
		const parts = (data?.parts || []).filter(({kind}) => kind === 'battery'), fresh = (read) => parts.find((part) => part.read === read && !part.twin && part.value !== null && part.age <= 900);
		const charge = parseFloat(fresh('charge')?.value), state = fresh('state')?.value;
		const lit = {run: Number.isFinite(charge) && state !== 'Offline', alm: parts.some(({problems}) => problems.length) || [...parts].some(({value, twin, age}) => !twin && value === 'Em alarme' && age <= 900), soc: Number.isFinite(charge) ? Math.min(4, Math.ceil(charge / 25)) : 0};
		return {lit, sign: JSON.stringify(lit)};
	};
	/* Huawei ETP4890, fonte de -48 V e 90 A, modelada por fotos: 44,2 x 25,5 x 8,61 cm. À esquerda a entrada de energia, os disjuntores e os
	   bornes; à direita, três gavetas de retificador e a controladora. "lit": LEDs acesos agora; "count": retificadores no lugar. */
	const ETP = {bays: [[1, 11.4, .05, 4.22], [11.75, 22.04, .05, 4.22], [11.75, 22.04, -4.22, -.05]], smu: [1, 11.4, -4.22, -.05], feed: [-18.5, .72, -4.22, 4.22]};
	const etp4890 = (T, {lit = {}, count = 3}) => {
		const W = 44.2, H = 8.61, DEPTH = 25.5, half = W / 2, top = H / 2, REAR_Z = FRONT - DEPTH, turn = Math.PI / 2, all = new T.Group(), front = new T.Group();
		const {std, round, path, circle, put, block, sheet, paint, nickel, zinc, pin, gold, plastic, pinned, hollow, dull, rough, white, ink} = datacomKit(T, W, H, 60);
		const green = std('#2f9e4f', .5), amber = '#f0a51e', square = (x0, x1, y0, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
		const font = '"Segoe UI", "Noto Sans", Arial', word = (p, text, x, y, size, color = white, align = 'center', bold = false) => p.text(text, x, y, size, color, align, bold, font);
		const halo = haloOf(T);
		const screw = (group, x, y, z, r = .24, material = pinned) => {
			put(group, new T.CylinderGeometry(r * .82, r, r * .35, 24), material, x, y, z).rotation.x = turn;
			for (const [a, b] of [[r * 1.1, r * .2], [r * .2, r * 1.1]]) put(group, new T.BoxGeometry(a, b, .02), plastic, x, y, z + r * .18);
		};
		// Imagem colada: etiqueta ou serigrafia de uma peça.
		const sticker = (group, w, h, x, y, z, draw, S = 90, clear = false) => { const p = painter(T, w, h, S); draw(p); return put(group, new T.PlaneGeometry(w, h), std('#fff', .6, 0, {map: p.map(), transparent: clear}), x, y, z); };
		const warn = (p, x, y, r) => { p.path([[x - r, y - r * .8], [x + r, y - r * .8], [x, y + r * .95]], '#f0b400', '#1b1c1e'); word(p, '!', x, y - r * .12, r * 1.15, '#1b1c1e', 'center', true); };
		const led = (x, y, z, color) => {
			put(front, new T.CylinderGeometry(.1, .12, .08, 20), color ? new T.MeshBasicMaterial({color, toneMapped: false}) : std('#55595c', .35, .1), x, y, z).rotation.x = turn;
			if (color) put(front, new T.PlaneGeometry(.75, .75), new T.MeshBasicMaterial({color, map: halo, transparent: true, depthWrite: false}), x, y, z + .05);
		};
		// Muitas peças iguais, desenhadas de uma vez.
		const many = (group, geometry, material, spots) => {
			const mesh = new T.InstancedMesh(geometry, material, spots.length), at = new T.Matrix4();
			spots.forEach(([x, y, z], i) => mesh.setMatrixAt(i, at.makeTranslation(x, y, z)));
			mesh.computeBoundingBox();
			mesh.computeBoundingSphere();
			group.add(mesh);
		};

		/* ----- painel da esquerda: serigrafia ----- */
		const LEFT = .84, skin = new T.ShapeGeometry(path(T.Shape, square(-half + .06, LEFT, -top + .06, top - .06))), {position, uv} = skin.attributes, p = painter(T, W, H, 60);
		for (let i = 0; i < position.count; i++) uv.setXY(i, position.getX(i) / W + .5, position.getY(i) / H + .5);
		const breakers = [[-14.9, 2.55, 'BATT', '80'], [-7.85, 2.62, 'LOAD3', '40'], [-7.85, .72, 'LOAD4', '40'], [-2.3, 2.62, 'LOAD1', '10'], [-2.3, .72, 'LOAD2', '30']];
		p.rect(-half, half, -top, top, ink);
		word(p, 'ETP4890', -18.2, 3.92, .5, white, 'left', true);
		for (const x of [-14.9, -7.85, -2.3]) { word(p, 'ON', x - .62, 3.95, .36); word(p, 'OFF', x + .62, 3.95, .36); }
		breakers.forEach(([x, y, name, amps], i) => { const side = i > 2 ? 1.72 : -1.72, align = i > 2 ? 'left' : 'right'; word(p, name, x + side, y + .22, .36, white, align); word(p, amps + 'A', x + side, y - .24, .36, white, align); });
		for (const [x, a, b] of [[-17.5, 'BATT-', 'LOAD1-'], [-13.18, 'LOAD2-', 'LOAD3- LOAD4-'], [-8.86, 'BATT+', 'LOAD1+'], [-4.54, 'LOAD2+', 'LOAD3+ LOAD4+']]) for (const [k, text] of [[0, a], [2.16, b]]) { p.rect(x + k + .08, x + k + 2.02, -3.72, -3.68, white); word(p, text, x + k + 1.05, -3.97, text.length > 7 ? .24 : .32); }
		word(p, '⏚', -19.15, 3.72, .72);
		put(front, skin, std('#fff', .62, .25, {map: p.map(), bumpMap: rough(8, 1.6), bumpScale: .5}), 0, 0, .012);
		for (const [x, y] of [[-11.3, 2.5], [-11.3, .8], [-5.1, .2]]) screw(front, x, y, .05, .17);
		// Frestas de ventilação embaixo do disjuntor da bateria.
		for (let i = 0; i < 4; i++) { const slit = sheet(front, round(T.Shape, -15.8, -14, .18 + i * .24, .3 + i * .24, .05), [], .02, std('#050506', 1), .03, 0); slit.renderOrder = 1; }

		/* ----- disjuntores, com a tecla inclinada para o lado ligado ----- */
		for (const [x, y] of breakers) {
			const tall = .84;
			sheet(front, round(T.Shape, x - 1.5, x + 1.5, y - tall, y + tall, .1), [round(T.Path, x - 1.12, x + 1.12, y - .6, y + .6, .06)], .42, plastic, .46, .04);
			block(front, dull, x - 1.14, x + 1.14, y - .62, y + .62, .02, .1);
			const key = new T.Group(), body = std('#17181b', .38, .05);
			// Duas metades: a do ON, apertada, e a do OFF, mais para fora.
			for (const side of [-1, 1]) {
				const wing = new T.Group();
				put(wing, new T.BoxGeometry(1.06, 1.12, .5), body);
				sticker(wing, 1, .98, 0, 0, .256, (q) => {
					word(q, side < 0 ? 'ON' : 'OFF', side * .2, 0, .33, white, 'center', true);
					if (side < 0) q.rect(.24, .32, -.24, .24, white); else q.dot(-.32, 0, .12, '#17181b', white);
				}, 90, true);
				wing.rotation.y = side < 0 ? .2 : .1;
				wing.position.set(side * .53, 0, side < 0 ? .1 : .18);
				key.add(wing);
			}
			key.position.set(x, y, .12);
			front.add(key);
			for (const side of [-1, 1]) screw(front, x + side * 1.31, y, .5, .12);
		}

		/* ----- bornes verdes: 16 polos, com a alavanca em cima e a entrada do fio embaixo ----- */
		const poles = Array.from({length: 16}, (none, i) => -17 + i * 1.08), B0 = -3.5, B1 = -.42;
		sheet(front, path(T.Shape, square(-17.56, -.24, B0, B1)), poles.flatMap((x) => [circle(T.Path, x, -2.55, .38), round(T.Path, x - .3, x + .3, -1.62, -.72, .06)]), 1, green, 1.25, .03);
		block(front, std('#0c2013', .9), -17.5, -.3, B0 + .05, B1 - .05, .03, .2);
		many(front, new T.BoxGeometry(.52, .74, .34), std('#1c6a36', .55), poles.map((x) => [x, -1.17, .72]));
		many(front, new T.BoxGeometry(.3, .16, .06), zinc, poles.map((x) => [x, -1.3, .9]));
		many(front, new T.BoxGeometry(.5, .34, .5), zinc, poles.map((x) => [x, -2.72, .42]));
		many(front, new T.BoxGeometry(.06, B1 - B0 - .06, .16), std('#27883f', .5), Array.from({length: 17}, (none, i) => [-17.54 + i * 1.08, (B0 + B1) / 2, 1.3]));
		many(front, new T.BoxGeometry(.72, .1, .1), std('#45b866', .5), poles.map((x) => [x, -2.02, 1.28]));

		/* ----- entrada de energia: bornes L1, L2, L3 e N atrás da capa transparente ----- */
		const A = [-22.75, -18.78, -4.24, 3.16], lines = [1.55, -.05, -1.65, -3.25];
		block(front, plastic, A[0] + .25, A[1] - .2, A[2] + .1, A[3] - .7, 0, .8);
		lines.forEach((y, i) => {
			block(front, nickel, A[0] + .55, A[0] + 2.15, y - .5, y + .5, .8, 1);
			put(front, new T.CylinderGeometry(.42, .42, .22, 28), zinc, A[0] + 1.35, y, 1.1).rotation.x = turn;
			screw(front, A[0] + 1.35, y, 1.28, .36, zinc);
			if (i) block(front, plastic, A[0] + .25, A[1] - .2, y + .74, y + .86, .8, 1.9);
		});
		const glass = std('#dfe6ea', .1, .05, {transparent: true, opacity: .2, depthWrite: false}), cover = put(front, new T.BoxGeometry(A[1] - A[0], A[3] - A[2], 2.5), glass, (A[0] + A[1]) / 2, (A[2] + A[3]) / 2, 1.27);
		cover.renderOrder = 2;
		const rim = std('#eef2f4', .15, .05, {transparent: true, opacity: .5, depthWrite: false});
		for (const x of [A[0], A[1]]) block(front, rim, x - .04, x + .04, A[2], A[3], 2.46, 2.56);
		for (const y of [A[2], A[3]]) block(front, rim, A[0], A[1], y - .04, y + .04, 2.46, 2.56);
		put(front, new T.CylinderGeometry(.26, .26, .14, 24), zinc, -21.4, -.85, 2.56).rotation.x = turn;
		sticker(front, 1.15, 7, -19.5, -.58, 2.54, (q) => { q.rect(-.575, .575, -3.5, 3.5, '#eceded'); ['L1', 'L2', 'L3', 'N'].forEach((text, i) => word(q, text, 0, lines[i] + .58, .62, '#1b1c1e')); });
		sticker(front, 1.3, 1.15, -21, 2.42, 2.54, (q) => { q.rect(-.65, .65, -.575, .575, amber); warn(q, 0, 0, .42); });
		// Parafuso de terra do gabinete.
		put(front, new T.CylinderGeometry(.5, .5, .1, 32), zinc, -20.35, 3.68, .07).rotation.x = turn;
		put(front, new T.CylinderGeometry(.38, .38, .24, 6), zinc, -20.35, 3.68, .2).rotation.x = turn;
		screw(front, -20.35, 3.68, .36, .28, nickel);

		/* ----- gavetas ----- */
		const well = ([x0, x1, y0, y1], depth) => put(front, new T.BoxGeometry(x1 - x0, y1 - y0, depth), std('#0b0c0d', .9, 0, {side: T.BackSide}), (x0 + x1) / 2, (y0 + y1) / 2, -depth / 2 + .004);
		const rectifier = ([x0, x1, y0, y1], now) => {
			// Grade oval em colmeia, com o ventilador atrás.
			const gx = (x0 + x1) / 2 + .55, gy = (y0 + y1) / 2 - .16, gw = 3.75, gh = 1.42, hole = () => round(T.Path, gx - gw, gx + gw, gy - gh, gy + gh, 1.3);
			sheet(front, round(T.Shape, x0 + .05, x1 - .05, y0 + .03, y1 - .03, .06), [hole()], .3, paint, .1, .03);
			const cells = [], R = .235, dx = .47, dy = .407;
			for (let j = -3; j <= 3; j++) for (let i = -8; i <= 8; i++) {
				const x = gx + i * dx + (j % 2 ? dx / 2 : 0), y = gy + j * dy, out = Math.max(0, Math.abs(x - gx) - gw + 1.3), up = Math.max(0, Math.abs(y - gy) - gh + 1.3);
				if (Math.hypot(out, up) > 1.3 - R) continue;
				cells.push(path(T.Path, [0, 1, 2, 3, 4, 5].map((k) => [x + R * .84 * Math.sin(k * Math.PI / 3), y + R * .84 * Math.cos(k * Math.PI / 3)])));
			}
			sheet(front, round(T.Shape, gx - gw + .02, gx + gw - .02, gy - gh + .02, gy + gh - .02, 1.28), cells, .1, std('#1a1b1e', .5, .3), -.02, .012);
			const ring = put(front, new T.TorusGeometry(gh - .1, .09, 10, 40), pinned, gx, gy, -.5), fan = new T.Group();
			ring.scale.z = 2;
			put(fan, new T.CylinderGeometry(.52, .52, .3, 28), plastic).rotation.x = turn;
			for (let k = 0; k < 7; k++) { const arm = new T.Group(); put(arm, new T.BoxGeometry(.5, .95, .04), pinned, 0, .9, 0).rotation.y = .6; arm.rotation.z = k * Math.PI * 2 / 7; fan.add(arm); }
			fan.position.set(gx, gy, -.65);
			front.add(fan);
			sticker(front, 2.9, .8, x0 + 1.6, y1 - .5, .115, (q) => { word(q, 'HUAWEI', -1.35, .15, .4, white, 'left', true); word(q, 'R4830G', -1.35, -.22, .3, white, 'left'); }, 90, true);
			[['⏻', now?.run && '#35ff72'], ['△', now?.alm && '#ffc21a'], ['!', now?.bad && '#ff3b30']].forEach(([mark, color], i) => {
				const y = y1 - 1.45 - i * .68;
				led(x0 + 1.05, y, .13, color);
				sticker(front, .5, .5, x0 + .5, y, .115, (q) => { word(q, mark, 0, 0, .34); }, 90, true);
			});
			// Alavanca que prende o módulo, com a etiqueta clara.
			block(front, plastic, x1 - .5, x1 - .2, y0 + .35, y1 - .35, .1, .34);
			block(front, pinned, x1 - .5, x1 - .2, y1 - 1.05, y1 - .75, .34, .46);
			sticker(front, .26, 1.1, x1 - .35, y0 + 1.1, .345, (q) => { q.rect(-.13, .13, -.55, .55, '#e9ebec'); for (let i = 0; i < 9; i++) q.rect(-.09, .09, -.45 + i * .1, -.41 + i * .1, '#2a2b2e'); });
		};
		ETP.bays.forEach((bay, i) => {
			const [x0, x1, y0, y1] = bay;
			well(bay, 2.9);
			if (i < count) { rectifier(bay, lit.modules?.[i]); return; }
			sheet(front, round(T.Shape, x0 + .05, x1 - .05, y0 + .03, y1 - .03, .06), [], .2, paint, .08, .03);
			sheet(front, round(T.Shape, x0 + 1, x1 - 1, y0 + .9, y1 - .9, .2), [], .05, paint, .15, .03);
			for (const x of [x0 + .5, x1 - .5]) screw(front, x, (y0 + y1) / 2, .14);
		});

		/* ----- controladora: visor, botões, LEDs, bornes de alarme e as portas de rede ----- */
		const [s0, s1, s2, s3] = ETP.smu, lcd = [s0 + 1.6, s0 + 5.6, s3 - 2.15, s3 - .7], jacks = [[s1 - 1.3, s3 - .98], [s1 - 1.3, s3 - 2.24]];
		well(ETP.smu, 2.9);
		sheet(front, round(T.Shape, s0 + .05, s1 - .05, s2 + .03, s3 - .03, .06), [path(T.Path, square(...lcd)), ...jacks.map(([x, y]) => path(T.Path, square(x - .78, x + .78, y - .6, y + .6)))], .3, paint, .1, .03);
		block(front, std('#8fa08c', .25, 0, {emissive: '#4d5c49', emissiveIntensity: .35}), ...lcd, -.12, -.06);
		sheet(front, path(T.Shape, square(lcd[0] - .02, lcd[1] + .02, lcd[2] - .02, lcd[3] + .02)), [path(T.Path, square(lcd[0] + .18, lcd[1] - .18, lcd[2] + .16, lcd[3] - .16))], .05, plastic, 0, 0);
		const pane = block(front, glass, ...lcd, .03, .05);
		pane.renderOrder = 2;
		[['▲', 0, 0], ['ESC', 1, 0], ['▼', 0, 1], ['↵', 1, 1]].forEach(([text, i, j]) => {
			const x = s0 + 6.25 + i * .82, y = s3 - 1.05 - j * .76;
			sheet(front, round(T.Shape, x - .32, x + .32, y - .29, y + .29, .09), [], .16, std('#c9cdd0', .5, .1), .26, .03);
			sticker(front, .5, .44, x, y, .295, (q) => { q.rect(-.25, .25, -.22, .22, '#c9cdd0'); word(q, text, 0, 0, text.length > 1 ? .19 : .3, '#1b1c1e', 'center', true); });
		});
		sticker(front, 2.8, .56, s0 + 1.55, s3 - .36, .115, (q) => { word(q, 'HUAWEI', -1.3, 0, .38, white, 'left', true); word(q, 'SMU', .55, 0, .3, white, 'left'); }, 90, true);
		[lit.smu?.run && '#35ff72', lit.smu?.alm && '#ffc21a', lit.smu?.bad && '#ff3b30'].forEach((color, i) => led(s0 + .75, s3 - .95 - i * .55, .13, color));
		['DIN1 DIN2', 'ALM1 ALM2', 'ALM3 ALM4'].forEach((text, i) => {
			const x0 = s0 + .55 + i * 2.1, y = s2 + .72;
			sticker(front, 1.95, .34, x0 + .95, y + .68, .115, (q) => { word(q, text, 0, 0, .26); }, 90, true);
			block(front, std('#d9dbd6', .6), x0, x0 + 1.9, y - .42, y + .42, .1, .62);
			many(front, new T.BoxGeometry(.3, .28, .02), std('#1b1c1e', .8), [0, 1, 2, 3].map((k) => [x0 + .26 + k * .46, y - .17, .625]));
			many(front, new T.CylinderGeometry(.1, .1, .03, 14).rotateX(turn), zinc, [0, 1, 2, 3].map((k) => [x0 + .26 + k * .46, y + .2, .625]));
		});
		for (const k of [0, 1]) { const x = s0 + 6.95 + k * .76; block(front, std('#e6e0cc', .6), x - .34, x + .34, s2 + .38, s2 + 1.02, .1, .5); block(front, plastic, x - .24, x + .24, s2 + .48, s2 + .9, .49, .51); }
		sticker(front, 1.7, .34, s0 + 7.33, s2 + 1.24, .115, (q) => { word(q, 'TEMP  GATE', 0, 0, .26); }, 90, true);
		jacks.forEach(([x, y], i) => {
			sheet(front, path(T.Shape, square(x - .8, x + .8, y - .62, y + .62)), [path(T.Path, outline({shape: 'rj45'}, 1.2, .96, !i).map(([a, b]) => [x + a, y + b]))], .3, nickel, .16, .025);
			put(front, new T.BoxGeometry(1.24, 1, 1.3), hollow, x, y, -.6);
			for (let k = 0; k < 8; k++) block(front, gold, x - .41 + k * .11, x - .37 + k * .11, y + (i ? .2 : -.36), y + (i ? .36 : -.2), -.5, .02);
		});
		sticker(front, 2.1, .36, s1 - 1.1, s2 + .9, .115, (q) => { word(q, 'RS485/CAN  FE', 0, 0, .25); }, 90, true);
		front.position.z = FRONT;
		all.add(front);

		/* ----- gabinete: 3 cm ocos na frente, para as gavetas, e atrás, para a grade ----- */
		const shell = std('#2a2b2e', .62, .25, {bumpMap: rough(9, 6), bumpScale: .5});
		sheet(all, path(T.Shape, square(-half, half, -top, top)), [...ETP.bays, ETP.smu].map((bay) => path(T.Path, square(...bay))), 2.96, paint, FRONT, .02);
		block(all, shell, -half, half, -top, top, REAR_Z + 3, FRONT - 2.98);
		sheet(all, path(T.Shape, square(-half, half, -top, top)), [path(T.Path, square(-half + .12, half - .12, -top + .12, top - .12))], 2.96, paint, REAR_Z + 3, .02);

		/* ----- traseira, montada de frente para quem olha e depois virada: chapa furada, com as placas dos módulos atrás ----- */
		const back = new T.Group(), mesh = [];
		// Quatro folhas iguais de colmeia: uma geometria só.
		const LW = 9.9, LH = 7.6, leaf = path(T.Shape, square(-LW / 2, LW / 2, -LH / 2, LH / 2));
		for (let j = 0; j < 12; j++) for (let i = 0; i < (j % 2 ? 13 : 14); i++) { const x = -4.55 + i * .7 + (j % 2 ? .35 : 0), y = -3.33 + j * .606; mesh.push(path(T.Path, [0, 1, 2, 3, 4, 5].map((k) => [x + .29 * Math.sin(k * Math.PI / 3), y + .29 * Math.cos(k * Math.PI / 3)]))); }
		leaf.holes.push(...mesh);
		const plate = new T.ExtrudeGeometry(leaf, {depth: .1, bevelEnabled: false}), xs = [-16.5, -6.6, 6.6, 16.5];
		for (const x of xs) put(back, plate, paint, x, 0, -.1);
		sheet(back, path(T.Shape, square(-half + .05, half - .05, -top + .05, top - .05)), [path(T.Path, square(-21.45, -1.65, -LH / 2, LH / 2)), path(T.Path, square(1.65, 21.45, -LH / 2, LH / 2))], .1, paint, 0, 0);
		for (const [x, y] of [[0, 2.6], [0, -2.6], [-21.7, 0], [21.7, 0]]) screw(back, x, y, .05, .26);
		const board = std('#1d5a38', .7), coil = std('#c9992a', .5, .2), lump = std('#c8ccc8', .6), deep = std('#0a0b0c', 1);
		block(back, deep, -half + .15, half - .15, -top + .15, top - .15, -2.97, -2.9);
		for (const [x, y] of [[-16.3, 2.1], [-6.6, 2.1], [-16.3, -2.1]]) {
			block(back, board, x - 4.6, x + 4.6, y - 1.5, y - 1.38, -2.8, -.5);
			for (const k of [-3.2, -.4]) { put(back, new T.TorusGeometry(.55, .26, 10, 24), coil, x + k, y - .6, -1.3); block(back, plastic, x + k + .9, x + k + 1.9, y - 1.38, y - .1, -1.8, -1); }
			many(back, new T.CylinderGeometry(.3, .3, 1, 18), lump, [1.9, 2.7, 3.5, 4.2].map((k) => [x + k, y - .86, -1.3]));
		}
		// Barramento e fios da distribuição, atrás dos disjuntores.
		for (const y of [1.6, -.6]) block(back, nickel, 3, 20, y, y + .5, -2, -1.85);
		for (let i = 0; i < 7; i++) { const wire = put(back, new T.CylinderGeometry(.17, .17, 6.4, 12), std(['#15171a', '#234a8c', '#a3281f'][i % 3], .6), 4.5 + i * 2.3, -.2, -1.5); wire.rotation.z = i % 2 ? .12 : -.1; }
		back.rotation.y = Math.PI;
		back.position.z = REAR_Z;
		all.add(back);

		/* ----- tampa: avisos à esquerda e dados à direita; rebites nas laterais ----- */
		const lid = new T.Group();
		sticker(lid, 5.4, 1.9, -18.2, 1.9, 0, (q) => { q.rect(-2.7, 2.7, -.95, .95, '#f3f3f1'); q.rect(-2.7, 2.7, .5, .95, '#f08a1c'); warn(q, -2, -.2, .45); for (let i = 0; i < 4; i++) q.rect(-1.3, 2.4 - i % 2 * .6, .16 - i * .26, .24 - i * .26, '#6a6d70'); });
		for (const [x, w] of [[7.2, 7.4], [15.6, 7.8]]) sticker(lid, w, 3.2, x, 2.7, 0, (q) => { q.rect(-w / 2, w / 2, -1.6, 1.6, '#e4e5e3'); word(q, 'HUAWEI', -w / 2 + .3, 1.1, .55, '#26282a', 'left', true); word(q, 'ETP4890 · -48 V · 90 A', -w / 2 + .3, .45, .4, '#26282a', 'left'); for (let i = 0; i < 4; i++) q.rect(-w / 2 + .3, w / 2 - 1 - i % 2, -.1 - i * .36, -.02 - i * .36, '#6a6d70'); });
		for (const x of [-20.5, -7, 7, 20.5]) screw(lid, x, 24, .02, .26);
		lid.rotation.x = -turn;
		lid.position.set(0, top + .03, FRONT);
		all.add(lid);
		for (const side of [-1, 1]) {
			const wall = new T.Group();
			for (const z of [-9, -3, 3, 9]) for (const y of [-3.2, 3.2]) screw(wall, z, y, .02, .24);
			sheet(wall, round(T.Shape, -6, 6, -1.6, 1.6, .3), Array.from({length: 11}, (none, i) => round(T.Path, -5.35 + i, -4.95 + i, -1.2, 1.2, .18)), .05, paint, .06, .02);
			put(wall, new T.PlaneGeometry(11.4, 2.8), deep, 0, 0, .006);
			wall.rotation.y = side * turn;
			wall.position.set(side * (half + .02), 0, FRONT - DEPTH / 2);
			all.add(wall);
			/* ----- orelhas ----- */
			const span = (a, b) => [side * a, side * b].sort((m, n) => m - n), [h0, h1] = span(22.75, 23.75);
			sheet(all, round(T.Shape, ...span(half - .05, 24.1), -4.25, 4.25, .25), [3.91, -3.71].map((y) => round(T.Path, h0, h1, y - .3, Math.min(4.2, y + .3), .28)), .2, paint, FRONT, .02);
			block(all, paint, ...span(half, half + .14), -4, 4, FRONT - 3, FRONT);
		}
		sticker(all, 1, 2.6, 23.25, 0, FRONT + .012, (q) => { q.rect(-.5, .5, -1.3, 1.3, '#e4e5e3'); for (let i = 0; i < 8; i++) q.rect(-.38, .38 - i % 3 * .15, 1 - i * .28, 1.1 - i * .28, '#4a4d50'); });
		return all;
	};
	/* Os retificadores que estão na ETP4890 e os LEDs de agora, pelo que o Zabbix leu. Leitura velha não acende nada. */
	const etpModules = (data) => {
		const parts = (data?.parts || []).filter(({kind}) => ['feed', 'rectifier', 'smu'].includes(kind)), fresh = parts.filter(({value, age}) => value !== null && age <= 900);
		const told = parseInt(parts.find(({read}) => read === 'count')?.value, 10), numbers = parts.filter(({kind}) => kind === 'rectifier').map(({n}) => n);
		const count = Math.min(3, Math.max(told || 0, ...numbers) || 3), alarm = (list) => list.some(({problems}) => problems.length);
		const modules = Array.from({length: count}, (none, i) => {
			const own = parts.filter(({kind, n}) => kind === 'rectifier' && n === i + 1), state = fresh.find(({read, n}) => read === 'rectifier.state' && n === i + 1)?.value, off = /falha|comunica|desligado/i.test(state || '');
			return {run: fresh.length > 0 && !off, bad: off, alm: alarm(own) || !!state && !off && state !== 'Normal'};
		});
		const site = fresh.find(({read}) => read === 'site')?.value, smu = {run: fresh.length > 0, bad: false, alm: alarm(parts) || site === 'Alarmado' || parseInt(fresh.find(({read}) => read === 'alarms')?.value, 10) > 0};
		const lit = {modules, smu}, z = FRONT + .36, box = ([x0, x1, y0, y1], at = z) => [x0 + .05, x1 - .05, y0 + .03, y1 - .03, at];
		return {lit, count, sign: JSON.stringify(lit), parts: [
			{type: 'feed', n: 1, title: 'Distribuição de energia', box: box(ETP.feed, FRONT + .5), flat: FRONT + .5, shade: .12},
			...modules.map((none, i) => ({type: 'rectifier', n: i + 1, title: `Retificador ${i + 1}`, box: box(ETP.bays[i]), flat: z, shade: .12})),
			{type: 'smu', n: 1, title: 'Controladora', box: box(ETP.smu), flat: z, shade: .12}
		]};
	};
	const MAKERS = {datacom, datacom4050, ma5800x7, rb4011, r311, etp4890};

	/* Estúdio para os modelos com metal: reflexos de luz suave e sombra no chão. */
	const studio = (T, renderer, scene, bounds) => {
		const room = new T.Scene(), glow = (light, w, h, x, y, z) => { const mesh = new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshBasicMaterial({color: new T.Color(light, light, light), side: T.DoubleSide})); mesh.position.set(x, y, z); mesh.lookAt(0, 0, 0); room.add(mesh); };
		room.add(new T.Mesh(new T.SphereGeometry(50, 24, 16), new T.MeshBasicMaterial({color: '#4a4d50', side: T.BackSide})));
		glow(2.6, 26, 14, 0, 24, 6);
		glow(3.5, 30, 7, -8, 10, 26);
		glow(3.5, 30, 7, 8, 10, -26);
		// De frente e de trás, para o metal dos conectores brilhar em faixas em vez de ficar chapado.
		for (const z of [34, -34]) { glow(2.6, 40, 5, 0, 7, z); glow(1.5, 40, 6, 0, -5, z); }
		glow(2.2, 8, 24, -28, 4, 4);
		glow(2.2, 8, 24, 28, 4, -4);
		const maker = new T.PMREMGenerator(renderer), target = maker.fromScene(room, .02);
		scene.environment = target.texture;
		maker.dispose();
		room.traverse((node) => { node.geometry?.dispose(); node.material?.dispose(); });
		scene.traverse((node) => { if (node.isLight) node.intensity *= .4; });
		ground(T, scene, bounds);
		return target;
	};

	/* Sombra no chão, embaixo de "bounds". */
	const ground = (T, scene, bounds) => {
		const canvas = document.createElement('canvas'), c = canvas.getContext('2d');
		canvas.width = canvas.height = 256;
		c.filter = 'blur(16px)';
		c.fillStyle = 'rgba(0, 0, 0, .6)';
		c.fillRect(48, 48, 160, 160);
		const size = bounds.getSize(new T.Vector3()), center = bounds.getCenter(new T.Vector3());
		const floor = new T.Mesh(new T.PlaneGeometry(size.x * 1.6, size.z * 1.6), new T.MeshBasicMaterial({map: new T.CanvasTexture(canvas), transparent: true, depthWrite: false}));
		floor.rotation.x = -Math.PI / 2;
		floor.position.set(center.x, bounds.min.y - .02, center.z);
		scene.add(floor);
	};

	const COLORS = {ok: '#1fc95a', high: '#f0b000', down: '#e02f2f', select: '#1a8cff'};

	/* LEDs de uma porta: [x, y, forma, função]. Nas ópticas são as setas entre a porta de cima e a de baixo:
	   ▲ é da de cima e ▼ é da de baixo. Nas de 25G, 40G e 100G há uma seta só por porta. "dark": porta sem LED no desenho. */
	const lampsOf = ({type, shape, dark, top, mid, glow, box: [x0, x1, y0, y1]}, {arrows = [-.43, -.16, .19, .47]}) => {
		if (glow) return glow;
		const x = (x0 + x1) / 2, form = top ? 'up' : 'low';
		if (dark || !isPort(type) || type === 'M') return [];
		if (shape === 'rj45') {
			const y = top ? y1 - .08 : y0 + .08, side = (x1 - x0) / 2 - .1;
			return [[x - side, y, 'lamp', 'traffic'], [x + side, y, 'lamp', 'link']];
		}
		if (type === 'Y') return [[x + (top ? .47 : -.46), mid, form, 'both']];
		if (type === 'Q' || type === 'C') return [[x + (top ? -.72 : .72), mid, form, 'both']];
		const [link, traffic] = top ? [arrows[1], arrows[3]] : [arrows[0], arrows[2]];
		return [[x + link, mid, form, 'link'], [x + traffic, mid, form, 'traffic']];
	};

	/* Arquivo de um modelo, baixado uma vez por página: serve para todos os equipamentos iguais e para abrir de novo. */
	const files = new Map();
	const fileOf = (url, progress) => {
		if (!files.has(url)) {
			const file = {part: 0};
			file.wait = (async () => {
				const response = await fetch(url);
				if (!response.ok) throw new Error('Modelo 3D não encontrado.');
				const total = +response.headers.get('Content-Length'), chunks = [], reader = response.body.getReader();
				for (let got = 0, next; !(next = await reader.read()).done;) {
					chunks.push(next.value);
					got += next.value.length;
					if (total) file.tell?.(file.part = Math.min(1, got / total));
				}
				return new Blob(chunks).arrayBuffer();
			})();
			file.wait.catch(() => files.delete(url));
			files.set(url, file);
		}
		const file = files.get(url), before = file.tell;
		if (progress) { progress(file.part); file.tell = (part) => { before?.(part); progress(part); }; }
		return file.wait;
	};
	/* Adianta o que vai ser preciso: a biblioteca e os arquivos destes modelos. Se falhar, quem abrir tenta de novo e avisa. */
	const warm = ({lib, models}, names) => {
		library(full(lib)).catch(() => {});
		for (const name of names) {
			const model = MODELS[name];
			if (model && !model.make && !model.size) fileOf(full(models + (model.file || name) + '.glb')).catch(() => {});
		}
	};

	/* Superfície de um desenho vista de frente ou de trás. Medir com o Raycaster percorre todos os triângulos a cada ponto, e um
	   rack pede centenas: aqui eles são lidos uma vez e separados em quadradinhos. As regras de frente e verso são as mesmas dele. */
	const relief = (T, device) => {
		const CELL = .5, cells = new Map(), tris = [], point = new T.Vector3(), world = new T.Matrix4(), own = new T.Matrix4();
		const add = (a, b, c, side) => {
			const at = tris.length;
			tris.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2], side);
			const x1 = Math.floor(Math.max(a[0], b[0], c[0]) / CELL), y1 = Math.floor(Math.max(a[1], b[1], c[1]) / CELL);
			for (let x = Math.floor(Math.min(a[0], b[0], c[0]) / CELL); x <= x1; x++) for (let y = Math.floor(Math.min(a[1], b[1], c[1]) / CELL); y <= y1; y++) {
				const key = x * 10000 + y, cell = cells.get(key);
				if (cell) cell.push(at); else cells.set(key, [at]);
			}
		};
		device.traverse((node) => {
			if (!node.isMesh || !node.material) return;
			const {index, attributes: {position}, groups, drawRange} = node.geometry, many = Array.isArray(node.material);
			const all = index ? index.count : position.count, end = Math.min(all, drawRange.start + drawRange.count);
			const parts = many ? groups.map(({start, count, materialIndex}) => [Math.max(start, drawRange.start), Math.min(end, start + count), node.material[materialIndex]]) : [[drawRange.start, end, node.material]];
			for (let i = 0; i < (node.isInstancedMesh ? node.count : 1); i++) {
				world.copy(node.matrixWorld);
				if (node.isInstancedMesh) { node.getMatrixAt(i, own); world.multiply(own); }
				const flip = world.determinant() < 0 ? -1 : 1, spots = [];
				for (let k = 0; k < position.count; k++) { point.fromBufferAttribute(position, k).applyMatrix4(world); spots.push([point.x, point.y, point.z]); }
				for (const [from, to, material] of parts) {
					if (!material) continue;
					// 0: dos dois lados. 1 ou -1: para onde a face que conta aponta.
					const side = material.side === T.DoubleSide ? 0 : material.side === T.BackSide ? -flip : flip;
					for (let k = from; k + 2 < to; k += 3) add(...[k, k + 1, k + 2].map((n) => spots[index ? index.getX(n) : n]), side);
				}
			}
		});
		return (x, y, back) => {
			let best;
			for (const at of cells.get(Math.floor(x / CELL) * 10000 + Math.floor(y / CELL)) || []) {
				const ax = tris[at], ay = tris[at + 1], bx = tris[at + 3] - ax, by = tris[at + 4] - ay, cx = tris[at + 6] - ax, cy = tris[at + 7] - ay, area = bx * cy - by * cx, side = tris[at + 9];
				// Visto de trás, a face que conta é a que aponta para lá.
				if (!area || (side && Math.sign(area) !== (back ? -side : side))) continue;
				const px = x - ax, py = y - ay, u = (px * cy - py * cx) / area, v = (bx * py - by * px) / area;
				if (u < 0 || v < 0 || u + v > 1) continue;
				const az = tris[at + 2], z = az + u * (tris[at + 5] - az) + v * (tris[at + 8] - az);
				if (best === undefined || (back ? z < best : z > best)) best = z;
			}
			return best;
		};
	};

	/* Deixa os materiais prontos antes da primeira imagem. O navegador prepara vários de uma vez e a página não trava esperando. */
	const prepare = async (view) => {
		// Desenhar agora obrigaria a página a esperar.
		view.preparing = true;
		const {renderer, scene, camera} = view, all = [...renderer.compile(scene, camera)], limit = performance.now() + 8000;
		while (!view.dead && performance.now() < limit && all.some((material) => renderer.properties.get(material).currentProgram?.isReady() === false)) await new Promise((done) => setTimeout(done, 10));
		// Estas perguntas à placa de vídeo só voltam depois de tudo o que já foi mandado: vão antes das imagens dos painéis, que são grandes.
		if (!view.dead) for (const program of renderer.info.programs) if (program.isReady()) { program.getUniforms(); program.getAttributes(); }
		view.preparing = false;
		if (!view.dead) view.draw();
	};

	/* Biblioteca 3D, carregada só quando alguém abre um equipamento. */
	const library = async (lib) => {
		const [T, {GLTFLoader}, {OrbitControls}] = await Promise.all(['three.module.js', 'GLTFLoader.js', 'OrbitControls.js'].map((file) => import(lib + file)));
		return {T, GLTFLoader, OrbitControls};
	};
	const full = (path) => new URL(path, location.href).href;

	/* O equipamento de um modelo, pronto para entrar na cena. */
	/* Solta tudo de um desenho que não volta mais. A imagem de cada textura também: sem isso ela fica
	   na memória até o navegador resolver limpar, e abrir e fechar o rack várias vezes derruba a página. */
	const release = (root) => root.traverse((node) => {
		node.geometry?.dispose();
		for (const material of [node.material || []].flat()) {
			for (const value of Object.values(material)) {
				if (!value?.isTexture) continue;
				const image = value.image;
				value.dispose();
				if (image?.close) image.close();
				else if (image instanceof HTMLCanvasElement) image.width = image.height = 0;
			}
			material.dispose();
		}
	});
	const create = async ({T, GLTFLoader}, model, name, models, progress) => {
		let device = model.make ? MAKERS[model.make](T, model) : model.size ? build(T, model) : (await new GLTFLoader().parseAsync(await fileOf(full(models + (model.file || name) + '.glb'), progress), '')).scene;
		if (model.print) adapt(T, device, model);
		if (CHASSIS[name]) device = chassis(T, device, CHASSIS[name]);
		// As luzes e a câmera que vêm no arquivo são da página da Huawei.
		const extra = [];
		device.traverse((node) => (node.isLight || node.isCamera) && extra.push(node));
		for (const node of extra) node.removeFromParent();
		return device;
	};

	const lights = (T, scene) => {
		scene.add(new T.HemisphereLight('#ffffff', '#999999', 2.2));
		for (const z of [3, -3]) {
			const light = new T.DirectionalLight('#ffffff', 2);
			light.position.set(z / 3, 2, z);
			scene.add(light);
		}
	};

	class View {
		constructor(box, model, name, {lib, models}, on) {
			Object.assign(this, {box, model, name, lib, models, on, dead: false, slots: new Map()});
		}

		async load(progress) {
			const kit = await library(full(this.lib)), {T} = kit;
			if (this.dead) return;
			const device = this.device = await create(kit, this.model, this.name, this.models, progress);
			this.T = T;
			if (this.dead) { this.free(); return; }
			this.renderer = new T.WebGLRenderer({antialias: true, alpha: true});
			this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
			this.scene = new T.Scene();
			this.scene.add(device);
			lights(T, this.scene);
			const bounds = new T.Box3().setFromObject(device);
			this.center = bounds.getCenter(new T.Vector3());
			this.size = bounds.getSize(new T.Vector3());
			if (this.model.make) this.room = studio(T, this.renderer, this.scene, bounds);
			for (const slot of slots(this.model)) this.addSlot(slot);
			this.relief = null;
			this.look(kit);
			await prepare(this);
		}

		/* Com Ctrl (ou Command) apertado, o mouse pega o equipamento em vez de girar. Só no rack de quem pode editar. */
		grabs(e) { return (e.ctrlKey || e.metaKey) && !!this.on.free?.(); }

		/* Câmera, giro e mouse. */
		look({T, OrbitControls}) {
			this.camera = new T.PerspectiveCamera(this.model.lens ?? 20, 2, 1, 2000);
			const canvas = this.renderer.domElement;
			this.box.append(canvas);
			this.controls = new OrbitControls(this.camera, canvas);
			this.controls.target.copy(this.center);
			this.controls.addEventListener('change', () => this.draw());
			this.controls.addEventListener('start', () => { cancelAnimationFrame(this.turning); this.wasPosed = this.posed; this.posed = false; });
			this.resizer = new ResizeObserver(() => this.resize());
			this.resizer.observe(this.box);
			this.resize();
			this.face('front', false);

			let from = null;
			canvas.addEventListener('pointerdown', (e) => { from = [e.clientX, e.clientY]; });
			canvas.addEventListener('pointerup', (e) => {
				// Girar também termina em "soltar": só conta como clique se o mouse quase não andou.
				if (from && Math.hypot(e.clientX - from[0], e.clientY - from[1]) < 5 && !this.grabs(e)) { this.posed = this.wasPosed; this.on.pick(this.at(e), e); }
				from = null;
			});
			canvas.addEventListener('pointermove', (e) => {
				const id = e.buttons ? null : this.at(e);
				canvas.style.cursor = !id ? 'grab' : (this.sorting || this.grabs(e)) && id !== 'door' ? 'ns-resize' : 'pointer';
				this.hover(id, e);
			});
			canvas.addEventListener('pointerleave', (e) => this.hover(null, e));
		}

		addSlot(slot) {
			const {T} = this, [x0, x1, y0, y1, z] = slot.box, w = x1 - x0, h = y1 - y0;
			const points = (k) => outline(slot, w, h, isTop(slot)).map(([x, y]) => new T.Vector2(x + Math.sign(x) * k, y + Math.sign(y) * k));
			// Atrás a cor fica no painel e aparece por cima das alças, que saem dele.
			const plane = new T.ShapeGeometry(new T.Shape(points(0))), mesh = new T.Mesh(plane, new T.MeshBasicMaterial({transparent: true, opacity: 0, depthWrite: false, depthTest: slot.side !== 'back', polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -4}));
			const {face, rim} = isPort(slot.type) && !slot.flat && slot.side !== 'back' ? this.faceOf(slot) : {face: z, rim: z};
			mesh.position.set((x0 + x1) / 2, (y0 + y1) / 2, face);
			if (slot.side === 'back') mesh.rotation.y = Math.PI;
			mesh.userData.id = slot.id;
			// Moldura da peça escolhida, grossa o bastante para aparecer de longe.
			const t = this.ring ?? .12, ring = new T.Shape(points(t));
			ring.holes.push(new T.Path(points(0).reverse()));
			const frame = new T.Mesh(new T.ShapeGeometry(ring), new T.MeshBasicMaterial({color: COLORS.select, transparent: true, depthTest: slot.side !== 'back'}));
			// A borda da porta pode ser mais alta do que a face: a moldura fica por cima dela.
			frame.position.z = rim - face + .02;
			frame.visible = false;
			mesh.add(frame);
			this.scene.add(mesh);
			this.slots.set(slot.id, {...slot, mesh, frame, lamps: this.addLamps(slot), lights: this.addLights(slot)});
		}

		/* Uma placa entrou ou saiu: refaz o equipamento no lugar, sem mexer na câmera. */
		refit(model) {
			const {T, device} = this, parent = device.parent;
			for (const {mesh, lamps, lights} of this.slots.values()) {
				release(mesh);
				for (const node of [mesh, ...lamps.map(({lamp}) => lamp), ...lights.map(({light}) => light)]) node.removeFromParent();
			}
			this.slots.clear();
			device.removeFromParent();
			release(device);
			this.model = model;
			this.device = MAKERS[model.make](T, model);
			parent.add(this.device);
			this.relief = null;
			for (const slot of slots(model)) this.addSlot(slot);
			this.relief = null;
			this.over = null;
			this.draw();
		}

		/* Onde a cor de uma porta encosta: a face dela e o ponto mais alto da borda. Solta à frente, sairia do lugar vista de lado. */
		faceOf(slot) {
			const [x0, x1, y0, y1, z] = slot.box, w = x1 - x0, h = y1 - y0, x = x0 + w / 2, y = y0 + h / 2, middle = this.surface(x, y);
			// Furo fundo: a cor fecha a boca da porta, como uma tampa.
			if (middle === undefined || z - middle > .5) return {face: z, rim: z};
			// Cada porta mede o seu meio, que varia um pouco. O relevo em volta é igual nas portas do mesmo tipo.
			const key = slot.type + isTop(slot), reliefs = this.reliefs ??= new Map(), top = (points) => Math.max(0, ...points.map(([a, b]) => (this.surface(a, b) ?? middle) - middle));
			if (!reliefs.has(key)) reliefs.set(key, {
				inside: top([[x0 + w * .15, y0 + h * .15], [x1 - w * .15, y0 + h * .15], [x0 + w * .15, y1 - h * .15], [x1 - w * .15, y1 - h * .15]]),
				edge: top([[x, y0 - .06], [x, y1 + .06], [x0 - .06, y], [x1 + .06, y]])
			});
			const {inside, edge} = reliefs.get(key), face = Math.min(z, middle + inside + .004);
			return {face, rim: Math.min(z, Math.max(face, middle + edge))};
		}

		/* Superfície do desenho num ponto, vista de frente ou de trás. */
		surface(x, y, back = false) {
			this.relief ??= relief(this.T, this.device);
			return this.relief(x, y, back);
		}

		/* LEDs apagados: acendem em paint() e blink(). Encostados no painel: soltos à frente dele, sairiam do lugar vistos de lado. */
		addLamps(slot) {
			const {T} = this, kit = this.kit ??= this.lampKit();
			return lampsOf(slot, this.model).map(([x, y, form, job]) => {
				const lamp = new T.Group(), color = job !== 'traffic' ? 'green' : this.model.size ? 'yellow' : 'orange';
				const glow = new T.Mesh(kit.halo, kit[color + 'Glow']);
				// Cada LED mede a sua profundidade, que varia um pouco. A borda do furo é igual nas portas do mesmo tipo.
				const z = slot.flat ?? this.surface(x, y) ?? slot.box[4], key = [slot.type, form, job, y].join(), rims = this.rims ??= new Map();
				if (slot.flat) rims.set(key, 0);
				else if (!rims.has(key)) rims.set(key, Math.max(0, (this.surface(x, y + .2) ?? z) - z));
				// Seta vazada: ela fica no fundo do furo e o brilho, na borda.
				glow.position.z = rims.get(key) + .006;
				lamp.add(new T.Mesh(kit[form], kit[color]), glow);
				lamp.position.set(x, y, z + .004);
				lamp.visible = false;
				this.scene.add(lamp);
				return {lamp, job};
			});
		}

		/* LED de estado de uma fonte ou ventilador, encostado na chapa: verde normal, vermelho com problema, cinza sem dado no Zabbix. */
		addLights(slot) {
			const {T} = this, kit = this.kit, back = slot.side === 'back';
			return (slot.leds || []).flatMap(([x, y]) => {
				const z = slot.flat ?? this.surface(x, y, back);
				return z !== undefined ? ['green', 'red', 'gray'].map((color) => {
					const light = new T.Group(), own = kit[color + 'Glow'];
					light.add(new T.Mesh(kit.dot, kit[color]));
					if (own) light.add(new T.Mesh(kit.halo, own).translateZ(.006)); // o cinza não brilha: não é um LED aceso
					light.position.set(x, y, z + (back ? -.004 : .004));
					if (back) light.rotation.y = Math.PI;
					light.visible = false;
					this.scene.add(light);
					return {light, state: {green: 'ok', red: 'down', gray: 'unknown'}[color]};
				}) : [];
			});
		}

		lampKit() {
			const {T} = this, shape = (points) => new T.ShapeGeometry(new T.Shape(points.map(([x, y]) => new T.Vector2(x, y))));
			const canvas = document.createElement('canvas'), c = canvas.getContext('2d'), fade = c.createRadialGradient(32, 32, 0, 32, 32, 32);
			canvas.width = canvas.height = 64;
			fade.addColorStop(0, 'rgba(255, 255, 255, .75)');
			fade.addColorStop(1, 'rgba(255, 255, 255, 0)');
			c.fillStyle = fade;
			c.fillRect(0, 0, 64, 64);
			const map = new T.CanvasTexture(canvas), near = {polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -8};
			const light = (color) => new T.MeshBasicMaterial({color, toneMapped: false, ...near}), glow = (color) => new T.MeshBasicMaterial({color, map, transparent: true, depthWrite: false, ...near});
			return {
				up: shape([[-.11, -.12], [.11, -.12], [0, .12]]), low: shape([[-.11, .12], [0, -.12], [.11, .12]]), lamp: shape([[-.11, -.085], [.11, -.085], [.11, .085], [-.11, .085]]),
				dot: new T.CircleGeometry(.12, 24), gray: light('#aab0b5'), red: light('#ff3b30'), redGlow: glow('#ff2a1a'),
				halo: new T.PlaneGeometry(.56, .56), green: light('#35ff72'), greenGlow: glow('#18e05a'), yellow: light('#ffd23c'), yellowGlow: glow('#ffb400'), orange: light('#ff8a1f'), orangeGlow: glow('#ff7a00')
			};
		}

		/* states: peça => ok, high, down ou nada. traffic: porta => uso de 0 a 100, só das que têm tráfego. */
		paint(states, selected, traffic = new Map()) {
			for (const [id, slot] of this.slots) {
				const {type, mesh} = slot;
				for (const {light, state} of slot.lights) light.visible = states.get(id) === state;
				slot.up = ['ok', 'high'].includes(states.get(id));
				slot.use = slot.up ? traffic.get(id) : undefined;
				for (const {lamp, job} of slot.lamps) lamp.visible = slot.up && (job !== 'traffic' || (slot.use !== undefined && (!this.moving() || !!slot.lit)));
				const color = COLORS[states.get(id)];
				if (color) mesh.material.color.set(color);
				// Fonte e ventilador normais ficam como são: só ganham cor quando há problema.
				mesh.material.opacity = !color ? 0 : isPort(type) ? this.model.tint ?? .82 : states.get(id) === 'ok' ? 0 : slot.shade ?? .3;
			}
			this.selected = selected;
			this.outline();
			this.blink();
		}

		/* Fontes DC, por id. As outras ficam com o conector do desenho original. */
		supply(dc) {
			const now = [...dc].sort().join();
			if (now === (this.dc ?? '')) return;
			this.dc = now;
			this.device.userData.supply?.(dc);
			this.swaps ??= new Map(slots(this.model).filter((slot) => slot.dc).map((slot) => [slot.id, dcPower(this.T, this.device, slot)]));
			for (const [id, swap] of this.swaps) swap(dc.has(id));
			this.draw();
		}

		moving() { return this.on.blink?.() ?? true; }

		/* Pisca os LEDs das portas com tráfego, cada uma no seu tempo e mais rápido quanto maior o uso. Só redesenha quando algum muda. */
		blink() {
			clearTimeout(this.timer);
			const busy = [...this.slots.values()].filter(({use, lamps}) => use !== undefined && lamps.length);
			if (this.dead || !busy.length) return;
			if (document.hidden || !this.box.clientHeight || !this.moving()) {
				// Parado, o LED de tráfego fica aceso.
				const off = busy.flatMap(({lamps}) => lamps).filter(({lamp}) => !lamp.visible);
				for (const {lamp} of off) lamp.visible = true;
				if (off.length) this.draw();
				this.timer = setTimeout(() => this.blink(), 1000);
				return;
			}
			const now = performance.now();
			let changed = false;
			for (const slot of busy) {
				if (now < (slot.next ?? 0)) continue;
				slot.lit = !slot.lit;
				const rest = 90 + 800 * (1 - Math.min(1, slot.use / 100)) ** 6;
				// "both" é LED único: fica aceso e dá apagadas curtas.
				const single = slot.lamps[0].job === 'both', long = single ? slot.lit : !slot.lit;
				slot.next = now + (long ? rest : 90) * (.6 + Math.random() * .8);
				for (const {lamp, job} of slot.lamps) if (job !== 'link') lamp.visible = slot.lit;
				changed = true;
			}
			if (changed) this.draw();
			this.timer = setTimeout(() => this.blink(), 80);
		}

		/* Contorno na peça escolhida e na que está sob o mouse. */
		outline() {
			for (const [id, {frame}] of this.slots) frame.visible = id === this.selected || id === this.over;
			this.draw();
		}

		hover(id, e) {
			if (id !== this.over) { this.over = id; this.outline(); }
			this.on.hover(id, e);
		}

		at(e) {
			const {T} = this, area = this.renderer.domElement.getBoundingClientRect(), ray = this.ray ??= new T.Raycaster();
			ray.setFromCamera(new T.Vector2((e.clientX - area.left) / area.width * 2 - 1, 1 - (e.clientY - area.top) / area.height * 2), this.camera);
			// O verso de um plano não conta, então não dá para acertar a frente olhando de trás.
			return ray.intersectObjects([...this.slots.values()].map(({mesh}) => mesh), false)[0]?.object.userData.id ?? null;
		}

		resize() {
			const {clientWidth: w, clientHeight: h} = this.box;
			if (!w || !h) return;
			this.renderer.setSize(w, h, false);
			this.camera.aspect = w / h;
			// Visto de cima, o desenho fica mais para baixo do que o meio: sobe um pouco. Isto também recalcula a câmera.
			this.camera.setViewOffset(w, h, 0, this.model.lens ? 0 : Math.round(h * .08), w, h);
			const half = Math.tan(this.camera.fov * Math.PI / 360);
			const before = this.far;
			this.far = Math.max(this.size.x / 2 / (half * this.camera.aspect), this.size.y * (this.model.lens ? .8 : .9) / half) * 1.06 / (this.model.fill ?? 1) + this.size.z / 2;
			this.controls.minDistance = this.size.z / 2 + (this.model.lens ? this.far * .3 : 8);
			this.controls.maxDistance = this.far * 2;
			// Uma volta a cada dois terços da largura: pela altura, que é o padrão, girava rápido demais.
			this.controls.rotateSpeed = Math.min(1, h / (w * .65));
			// Ao mudar a janela, enquadra de novo. Se a pessoa já girou, mantém o ângulo e a aproximação dela.
			if (before && !this.posed) this.camera.position.sub(this.controls.target).multiplyScalar(this.far / before).add(this.controls.target);
			else this.face(this.side || 'front', false);
			this.controls.update();
			this.draw();
		}

		/* Quadro alto: olha mais de cima, para a tampa ocupar o espaço que sobraria vazio. */
		tilt() { return this.model.tilt ?? Math.min(.34, Math.max(.12, .12 + (1 / this.camera.aspect - .26) * 1.1)); }

		/* Vira para a frente ou para trás, com giro curto. */
		face(side, smooth = true) {
			this.side = side;
			this.posed = true;
			// Aba escondida: sem tamanho ainda não há distância. resize() chama de novo quando aparecer.
			if (!this.far) return;
			cancelAnimationFrame(this.turning);
			const {T} = this, start = new T.Spherical().setFromVector3(this.camera.position.clone().sub(this.controls.target));
			const end = {theta: (side === 'back' ? Math.PI : 0) + (this.model.turn ?? 0), phi: Math.PI / 2 - this.tilt(), radius: this.far}, from = this.controls.target.clone();
			const turn = ((end.theta - start.theta + Math.PI) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI) - Math.PI;
			const put = (k) => {
				this.controls.target.lerpVectors(from, this.center, k);
				const mix = (a, b) => a + (b - a) * k;
				this.camera.position.setFromSpherical(new T.Spherical(mix(start.radius, end.radius), mix(start.phi, end.phi), start.theta + turn * k)).add(this.controls.target);
				this.controls.update();
				this.draw();
			};
			if (!smooth || matchMedia('(prefers-reduced-motion: reduce)').matches) { put(1); return; }
			const began = performance.now();
			const step = (now) => {
				const k = Math.min(1, Math.max(0, now - began) / 600);
				put(1 - (1 - k) ** 3);
				if (k < 1) this.turning = requestAnimationFrame(step);
			};
			this.turning = requestAnimationFrame(step);
		}

		/* Só desenha quando algo muda: parado, não gasta a placa de vídeo. */
		draw() {
			this.frame ??= requestAnimationFrame(() => {
				this.frame = null;
				if (!this.dead && !this.preparing) this.renderer.render(this.scene, this.camera);
			});
		}

		free() {
			if (this.scene || this.device) release(this.scene || this.device);
		}

		close() {
			this.dead = true;
			clearTimeout(this.timer);
			cancelAnimationFrame(this.turning);
			this.resizer?.disconnect();
			this.controls?.dispose();
			this.free();
			this.room?.dispose();
			this.renderer?.dispose();
			this.renderer?.forceContextLoss();
			this.renderer?.domElement.remove();
		}
	}

	const RACK_U = 4.445, RACK = {size: 44, kind: 'closed', front: 'glass', back: 'mesh', sides: true};
	// Armário de 60 cm: o centro é o zero em x, os trilhos da frente ficam no zero em z e o primeiro U começa em cima da base.
	const SIGN = 7; // altura da placa com o nome, em cima do rack
	const CASE = {half: 30, base: 9, top: 6, front: 8, rail: 22.5};

	/* U de baixo de cada equipamento: Map(item => U), ou null se não couber. items: [{size: altura em U, u: posição ou nada}].
	   Quem não tem posição, ou está em cima de outro, entra de cima para baixo, na ordem. */
	const stack = (items, size) => {
		const taken = new Set(), spots = new Map(), fits = (u, high) => u > 0 && u + high - 1 <= size && !Array.from({length: high}, (none, i) => u + i).some((one) => taken.has(one));
		const put = (item, u) => { spots.set(item, u); for (let i = 0; i < item.size; i++) taken.add(u + i); };
		for (const item of items) {
			if (item.u && item.u + item.size - 1 > size) return null;
			if (item.u && fits(item.u, item.size)) put(item, item.u);
		}
		let from = size > 12 ? size - 2 : size;
		for (const item of items) {
			if (spots.has(item)) continue;
			let u = from - item.size + 1;
			while (u > 0 && !fits(u, item.size)) u--;
			// Acabou o espaço embaixo: tenta o que sobrou em cima.
			if (u < 1) for (u = size; u > 0 && !fits(u, item.size);) u--;
			if (u < 1) return null;
			put(item, u);
			from = u - 1;
		}
		return spots;
	};

	/* Peças sem monitoramento, para o desenho ficar igual ao rack real. "size" é a altura de costume, em U. */
	const PIECES = {
		dio: {name: 'DIO', size: 1}, patch: {name: 'Patch panel', size: 1}, cable: {name: 'Organizador de cabos', size: 1}, shelf: {name: 'Bandeja', size: 1},
		pdu: {name: 'Régua de tomadas', size: 1}, ups: {name: 'Nobreak', size: 2}, blank: {name: 'Tampa cega', size: 1}
	};
	const accessory = (T, {type, size}) => {
		const {std, put, block} = tools(T), group = new T.Group(), H = size * RACK_U - .1, half = 23.6, mid = H / 2;
		if (type === 'shelf') {
			const steel = std('#5b6166', .6, .4);
			block(group, steel, -21.8, 21.8, .05, .25, -40, 0);
			block(group, steel, -half, half, .05, 1.5, -.2, 0);
			for (const side of [-1, 1]) block(group, steel, Math.min(side * 21.6, side * 21.8), Math.max(side * 21.6, side * 21.8), .05, 2.4, -40, -.2);
			return group;
		}
		const color = {dio: '#d5d9dc', patch: '#202326', cable: '#202326', pdu: '#26292c', ups: '#1d1f22', blank: '#2b2f33'}[type], depth = {dio: 24, patch: 5, pdu: 6, ups: 48}[type], p = painter(T, half * 2, H, 40);
		block(group, std(color, .6, .2), -half, half, 0, H, -.25, 0);
		if (depth) block(group, std(type === 'dio' ? '#b9bec2' : '#2a2d30', .7, .2), -21.8, 21.8, .1, H - .1, -depth, -.25);
		p.rect(-half, half, -mid, mid, color);
		if (type === 'patch') for (let i = 0; i < 24; i++) {
			const x = -19.6 + i * 1.6 + Math.floor(i / 6) * .8;
			p.rect(x - .6, x + .6, -.75, .4, '#0b0c0d', '#555c61');
			for (let k = 0; k < 6; k++) p.rect(x - .42 + k * .15, x - .36 + k * .15, .02, .34, '#c9a24a');
			p.text(String(i + 1), x, .85, .55, '#e8eaec', 'center');
		}
		if (type === 'dio') for (let i = 0; i < 12; i++) {
			const x = -18.6 + i * 3.3;
			p.rect(x - 1, x + 1, -.8, .5, '#2f74b5', '#1c4c7a');
			for (const k of [-.45, .45]) { p.rect(x + k - .34, x + k + .34, -.5, .2, '#17395a'); p.dot(x + k, -.15, .16, '#f2f4f5'); }
			p.text(`${i * 2 + 1}-${i * 2 + 2}`, x, 1.05, .55, '#2b2f33', 'center');
		}
		if (type === 'pdu') {
			p.rect(-20.6, -18.6, -.8, .8, '#b3261e', '#5f1410');
			for (let i = 0; i < 8; i++) {
				const x = -14.8 + i * 4.7;
				p.hex(x, 0, 1.35, '#e6e9eb');
				for (const [k, y] of [[-.6, 0], [0, -.2], [.6, 0]]) p.dot(x + k, y, .2, '#1b1d1f');
			}
		}
		if (type === 'ups') {
			for (const side of [-1, 1]) for (let i = 0; i < 14; i++) p.rect(side * 14 - 5.4 + i * .8, side * 14 - 5 + i * .8, -mid + .7, mid - .7, '#0c0d0e');
			p.rect(-4, 4, -.2, Math.min(mid - .5, 2.4), '#0a0b0c', '#4a5156');
			p.rect(-3.5, 3.5, .1, Math.min(mid - .8, 2.1), '#28465c');
			p.dot(0, -mid + 1, .45, '#3a3f43', '#7d858b');
		}
		if (type === 'cable') {
			for (let i = 0; i < 4; i++) p.rect(-17 + i * 9, -10 + i * 9, -.7, .7, '#0b0c0d');
			for (let i = 0; i < 5; i++) put(group, new T.TorusGeometry(1.6, .16, 10, 28), std('#33383c', .5, .3), -18 + i * 9, mid, 1.6).rotation.y = Math.PI / 2;
		}
		put(group, new T.PlaneGeometry(half * 2, H), std('#fff', .6, .1, {map: p.map()}), 0, mid, .02);
		return group;
	};

	/* À direita do rack fica o espaço dos nomes. "cover": largura que o resumo ocupa. */
	const namesWidth = (w, cover) => { const free = w - cover; return cover ? free >= 620 ? 300 : free >= 440 ? 210 : 0 : w >= 960 ? 340 : w >= 640 ? 230 : 0; };
	const rackFar = ({high, deep, title}, half, aspect) => Math.max((high * 1.08 + (title ? SIGN * 2 : 0)) / 2 / half, 55 / (half * aspect)) + deep / 2;

	/* Rack com vários equipamentos. Cada um é um View sem câmera própria, dentro de um grupo que é levado para o lugar dele.
	   items: [{key, hostid, name, model: nome em MODELS ou nada, u, piece: {type, size, name} se não for equipamento}]. frame: como RACK.
	   u é o U de baixo do host: 0 é fora do rack, e nada é posição automática. As unidades de uma pilha andam juntas. */
	class Rack extends View {
		constructor(box, items, frame, paths, on) {
			super(box, {lens: 14}, 'rack', paths, on);
			this.items = items;
			this.frameNow = {...RACK, ...frame};
			this.units = new Map();
			this.opened = false; // porta do lado que está sendo visto
			this.lent = false; // aberta só para ver um equipamento de perto
			this.bare = {doors: false, sides: false}; // tirados só nesta tela
			this.near = null;
			this.title = ''; // nome na placa em cima do rack
		}

		async load(progress) {
			const kit = await library(full(this.lib)), {T} = kit;
			if (this.dead) return;
			this.scene = new T.Scene();
			const made = await this.make(kit, progress);
			if (this.dead) { for (const device of made) this.scene.add(device); this.free(); return; }
			this.renderer = new T.WebGLRenderer({antialias: true, alpha: true});
			this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
			lights(T, this.scene);
			this.stand(made);
			this.room = studio(T, this.renderer, this.scene, new T.Box3(new T.Vector3(-CASE.half, 0, CASE.front - this.deep), new T.Vector3(CASE.half, this.high, CASE.front)));
			this.look(kit);
			this.sort();
			await prepare(this);
		}

		/* Os desenhos dos equipamentos e das peças. Modelos iguais, também de outros racks da fileira, dividem a mesma geometria e as mesmas imagens. */
		async make(kit, progress, twins = new Map()) {
			const T = this.T = kit.T, parts = this.items.map(() => 0);
			this.twins = new Map();
			return Promise.all(this.items.map(async (item, i) => {
				const model = item.kit, done = (part) => { parts[i] = part; progress?.(parts.reduce((sum, one) => sum + one, 0) / parts.length); };
				let device;
				if (!model) device = item.piece ? accessory(T, item.piece) : this.plain(item);
				// Só os que vêm de arquivo: os outros guardam funções próprias ou são refeitos quando uma placa muda.
				else if (model.make || model.size || model.plug) device = await create(kit, {...model, racked: true}, item.model, this.models, done);
				else {
					const twin = twins.get(item.model), one = twin || {wait: create(kit, {...model, racked: true}, item.model, this.models, done)};
					twins.set(item.model, one);
					device = await one.wait;
					if (twin) device = device.clone(true);
					this.twins.set(device, one);
				}
				done(1);
				return device;
			}));
		}

		/* Põe no rack o que make() devolveu. */
		stand(made) {
			this.placed = [];
			this.blocks = new Map();
			this.items.forEach((item, i) => this.include(item, made[i]));
			// Cadastro maior que o rack: ele cresce para mostrar tudo.
			while (!stack(this.inside(), this.frameNow.size)) this.frameNow.size++;
			this.arrange(this.frameNow);
		}

		/* Põe um equipamento ou uma peça na conta do rack. O lugar é dado depois, em arrange(). */
		include(item, device) {
			const {T} = this, {piece} = item, model = item.kit || {blocks: [], parts: []}, unit = new View(this.box, model, item.model, this, this.on), group = new T.Group();
			// As peças são medidas com o equipamento no zero; só depois o grupo vai para o lugar.
			Object.assign(unit, {T, device, ring: .28, scene: group, draw: () => this.draw(), quiet: !!piece && !piece.name});
			group.add(device);
			const bounds = new T.Box3().setFromObject(device), size = bounds.getSize(new T.Vector3());
			const twin = this.twins?.get(device);
			if (twin?.relief) unit.relief = twin.relief;
			for (const slot of slots(model)) unit.addSlot(slot);
			if (twin) twin.relief = unit.relief;
			unit.relief = null;
			this.units.set(item.key, unit);
			this.scene.add(group);
			// O organizador de cabos tem argolas à frente do trilho: a frente da peça é sempre o zero.
			const face = piece ? 0 : model.front ?? Math.max(...model.blocks.map(({box}) => box[4])), front = Number.isFinite(face) ? face : bounds.max.z;
			const one = {key: item.key, hostid: item.hostid, u: item.u, piece, unit, group, bounds, front, wide: size.x, size: piece ? piece.size : Math.max(1, Math.ceil((size.y - .5) / RACK_U)), depth: front - bounds.min.z};
			const block = this.blocks.get(one.hostid) || {hostid: one.hostid, u: one.u, size: 0, units: []};
			this.placed.push(one);
			block.units.push(one);
			block.size += one.size;
			this.blocks.set(one.hostid, block);
		}

		/* Troca as peças sem monitoramento. Depois é preciso chamar seat(). */
		pieces(items) {
			for (const one of this.placed.filter(({piece}) => piece)) {
				one.group.removeFromParent();
				release(one.group);
				this.units.delete(one.key);
				this.blocks.delete(one.hostid);
			}
			this.placed = this.placed.filter(({piece}) => !piece);
			this.items = [...this.items.filter(({piece}) => !piece), ...items];
			for (const item of items) this.include(item, accessory(this.T, item.piece));
		}

		inside() { return [...this.blocks.values()].filter(({u}) => u !== 0); }

		/* Onde cada host está: Map(hostid => U de baixo, ou 0 fora do rack). */
		seats() { return new Map([...this.blocks].map(([hostid, {u, at}]) => [hostid, u === 0 ? 0 : at])); }

		/* Leva os hosts para estes lugares. Devolve false, sem mudar nada, se não couberem. */
		seat(seats) {
			const before = [...this.blocks.values()].map((block) => [block, block.u]);
			for (const [hostid, u] of seats) if (this.blocks.has(hostid)) this.blocks.get(hostid).u = u;
			if (this.arrange(this.frameNow)) return true;
			for (const [block, u] of before) block.u = u;
			return false;
		}

		/* U livre mais perto do pedido, para um host. 0 se não houver. */
		vacant(hostid, wanted) { return this.gap(this.blocks.get(hostid).size, wanted, hostid); }

		gap(size, wanted, but = null) {
			const others = this.inside().filter((block) => block.hostid !== but);
			let best = 0;
			for (let u = 1; u + size - 1 <= this.frameNow.size; u++) {
				if (others.some((block) => u < block.at + block.size && block.at < u + size)) continue;
				if (!best || Math.abs(u - wanted) < Math.abs(best - wanted)) best = u;
			}
			return best;
		}

		/* Com "sorting" ligado, ou com Ctrl, arrastar um equipamento muda o U dele em vez de girar o rack. */
		sort() {
			const canvas = this.renderer.domElement, {T} = this, ray = new T.Raycaster();
			let plane = null, first = 0, from = 0, shut = false;
			const height = (e) => {
				const area = canvas.getBoundingClientRect(), hit = new T.Vector3();
				ray.setFromCamera(new T.Vector2((e.clientX - area.left) / area.width * 2 - 1, 1 - (e.clientY - area.top) / area.height * 2), this.camera);
				return ray.ray.intersectPlane(plane, hit) ? hit.y : null;
			};
			// Na fase de captura: tem de chegar antes do controle que gira a câmera.
			this.box.addEventListener('pointerdown', (e) => {
				if (!(this.sorting || this.grabs(e)) || this.held || e.button) return;
				const block = this.blocks.get(this.placed.find(({key}) => key === this.at(e))?.hostid);
				if (!block) return;
				const back = this.camera.position.z < this.center.z, z = back ? -Math.max(...block.units.map(({depth}) => depth)) : 0;
				plane = new T.Plane(new T.Vector3(0, 0, 1), -z);
				first = height(e);
				if (first === null) return;
				from = block.at;
				this.held = block;
				this.wasPosed = this.posed;
				this.controls.enabled = false;
				canvas.setPointerCapture(e.pointerId);
				this.outline();
			}, true);
			this.box.addEventListener('pointermove', (e) => {
				if (!this.held) return;
				const now = height(e), u = now !== null && this.vacant(this.held.hostid, from + Math.round((now - first) / RACK_U));
				if (!u || u === this.held.at) return;
				// Porta fechada esconderia o equipamento: abre enquanto ele anda.
				if (!this.opened && this.doors[this.side || 'front'] && !this.bare.doors) { shut = true; this.set({opened: true}); }
				this.lift(this.held, u);
				this.on.moved(this.held.hostid, u, false);
			}, true);
			const drop = () => {
				if (!this.held) return;
				const {hostid, at} = this.held;
				this.held = null;
				this.controls.enabled = true;
				this.outline();
				if (shut) { shut = false; this.set({opened: false}); }
				if (at !== from) this.on.moved(hostid, at, true);
			};
			for (const name of ['pointerup', 'pointercancel']) this.box.addEventListener(name, drop, true);
		}

		/* Sobe ou desce um host sem remontar o rack. */
		lift(block, u) {
			const move = (u - block.at) * RACK_U;
			for (const {group, tray, unit} of block.units) {
				for (const node of [group, tray, unit.hit]) if (node) { node.position.y += move; node.updateMatrixWorld(true); }
				unit.high += move;
			}
			block.at = u;
			this.draw();
		}

		/* Monta o rack com este tamanho e estas portas e põe os equipamentos no lugar. Devolve false se não couberem. */
		arrange(frame) {
			const {T} = this, spots = stack(this.inside(), frame.size), high = this.high, signed = !!this.sign;
			if (!spots) return false;
			this.frameNow = {...frame};
			if (this.shell) { this.shell.removeFromParent(); this.drop(this.shell); }
			this.shell = new T.Group();
			this.scene.add(this.shell);
			this.deep = Math.max(80, Math.max(...this.placed.map(({depth}) => depth)) + 28);
			this.high = CASE.base + frame.size * RACK_U + CASE.top;
			for (const one of this.placed) { one.group.visible = false; one.tray = one.unit.hit = one.unit.edge = null; }
			for (const [block, u] of spots) {
				let y = CASE.base + (u - 1) * RACK_U;
				block.at = u;
				for (const one of block.units) {
					const {min, max} = one.bounds;
					one.group.visible = true;
					one.group.position.set(-(min.x + max.x) / 2, y + .04 - min.y, -one.front);
					one.group.updateMatrixWorld(true);
					this.frameOf(one, y);
					y += one.size * RACK_U;
				}
			}
			this.cabinet(frame);
			this.nameplate(frame);
			this.dress();
			this.center = new T.Vector3(0, this.high / 2, CASE.front - this.deep / 2);
			// Do mesmo tamanho, a câmera fica onde a pessoa deixou.
			if (this.camera) { if (high !== this.high || signed !== !!this.sign) { this.far = null; this.resize(); } else this.outline(); }
			return true;
		}

		drop(group) {
			release(group);
		}

		/* Equipamento sem desenho: caixa cinza com o nome e uma luz na cor do estado. */
		plain({name}) {
			const {T} = this, {std, put, block} = tools(T), all = new T.Group(), p = painter(T, 44, 4.3, 40);
			p.rect(-22, 22, -2.15, 2.15, '#8b9196');
			p.text(name, -19.4, 0, 1.3, '#fff', 'left', true);
			block(all, std('#7d8388', .7), -22, 22, -2.15, 2.15, -30, 0);
			put(all, new T.PlaneGeometry(44, 4.3), std('#fff', .7, 0, {map: p.map()}), 0, 0, .02);
			all.userData.light = put(all, new T.CircleGeometry(.5, 32), new T.MeshBasicMaterial({color: '#aab0b5', toneMapped: false}), -20.6, 0, .04);
			return all;
		}

		/* Área que recebe o mouse, contorno e fixação no rack. */
		frameOf(one, y) {
			const {T} = this, high = one.size * RACK_U, box = new T.BoxGeometry(45, high - .1, one.depth + 1.2);
			const hit = new T.Mesh(box, new T.MeshBasicMaterial({visible: false}));
			hit.position.set(0, y + high / 2, .6 - one.depth / 2);
			hit.userData.id = one.key;
			const edge = new T.LineSegments(new T.EdgesGeometry(box), new T.LineBasicMaterial({color: COLORS.select}));
			edge.visible = false;
			hit.add(edge);
			this.shell.add(hit);
			hit.updateMatrixWorld(true);
			Object.assign(one.unit, {hit, edge, high: y + high / 2, deep: one.depth, tall: high});
			this.mount(one, y);
		}

		/* O que prende o equipamento no rack: orelhas, se o desenho não tiver, bandeja, se for estreito, e os parafusos. */
		mount(one, y) {
			const {T} = this, {std, put, block} = tools(T), {rail} = CASE, tray = one.tray = new T.Group(), narrow = !one.piece && one.wide <= 40, own = one.piece || one.wide > 46;
			const steel = std(narrow ? '#7f868b' : '#54585c', .55, .35), zinc = std('#d9dde0', .3, .75), slot = std('#3c4145', .8, .2), from = narrow ? 22.4 : one.wide / 2, top = y + one.size * RACK_U;
			this.shell.add(tray);
			const plate = (side, x0, x1, ...rest) => block(tray, steel, Math.min(side * x0, side * x1), Math.max(side * x0, side * x1), ...rest);
			if (narrow) block(tray, steel, -22.4, 22.4, y - .12, y + .02, -one.depth, .1);
			// Os furos de cima e de baixo de cada trilho. A bandeja sem monitoramento só tem aba embaixo.
			const holes = one.piece?.type === 'shelf' ? [y + .64] : one.unit.model.screws?.map((at) => y + .04 - one.bounds.min.y + at) || [y + .64, top - .64], z = own ? .06 : -.06;
			for (const side of [-1, 1]) {
				if (!own) {
					// A aba para antes do número do U, que continua à vista.
					plate(side, from, 23.7, y + .12, top - .12, -.26, z);
					plate(side, from - .04, from + .12, y + .2, top - .2, -Math.min(5, one.depth), -.2);
				}
				for (const at of holes) {
					const x = side * (rail + .75);
					put(tray, new T.CylinderGeometry(.42, .42, .06, 24), zinc, x, at, z + .03).rotation.x = Math.PI / 2;
					put(tray, new T.CylinderGeometry(.3, .36, .2, 24), zinc, x, at, z + .15).rotation.x = Math.PI / 2;
					for (const [w, h] of [[.36, .08], [.08, .36]]) put(tray, new T.BoxGeometry(w, h, .02), slot, x, at, z + .255);
				}
			}
		}

		/* Placa com o nome do rack, em pé em cima dele e legível dos dois lados. */
		nameplate({kind}) {
			this.sign = null;
			if (!this.title) return;
			const {T} = this, {std, round, put, block, sheet} = tools(T), sign = this.sign = new T.Group(), pen = document.createElement('canvas').getContext('2d');
			pen.font = 'bold 100px Arial, sans-serif';
			// Nome comprido: a placa cresce até a largura do rack e depois a letra diminui.
			const long = pen.measureText(this.title).width / 100, size = Math.min(4, 52 / long), w = Math.max(18, long * size + 5), h = SIGN - 1.2, near = kind === 'closed' ? CASE.front - 1 : -.4;
			const p = painter(T, w, h, 36), black = std('#26282b', .6, .3);
			p.rect(-w / 2, w / 2, -h / 2, h / 2, '#26282b');
			p.text(this.title, 0, -.1, size, '#f2f4f5', 'center', true);
			sheet(sign, round(T.Shape, -w / 2, w / 2, -h / 2, h / 2, .2), [], .5, black, 0, .04);
			for (const side of [-1, 1]) {
				const face = put(sign, new T.PlaneGeometry(w - .2, h - .2), std('#fff', .6, .1, {map: p.map()}), 0, 0, side > 0 ? .1 : -.68);
				if (side < 0) face.rotation.y = Math.PI;
				block(sign, black, side * (w / 2 - 3) - .4, side * (w / 2 - 3) + .4, -h / 2 - .8, -h / 2 + .4, -.5, -.1);
			}
			sign.position.set(0, this.high + .8 + h / 2, near);
			this.shell.add(sign);
		}

		/* Trilhos numerados, estrutura e, no armário fechado, laterais e portas. */
		cabinet({size, kind, front, back, sides}) {
			const {T, shell, high, deep} = this, {std, put, block} = tools(T), {half, base, rail} = CASE, inner = size * RACK_U;
			const black = std('#26282b', .6, .3), dark = std('#3a3d40', .7, .2), S = Math.min(40, 8000 / inner), zs = [0, 28 - deep], closed = kind === 'closed', edge = closed ? half : 26;
			zs.forEach((z, behind) => {
				for (const side of [-1, 1]) {
					const p = painter(T, 2.5, inner, S), out = behind ? -side : side;
					p.rect(-1.25, 1.25, -inner / 2, inner / 2, '#aab0b4');
					for (let i = 0; i < size; i++) {
						const y = -inner / 2 + i * RACK_U;
						for (const k of [.64, 2.22, 3.81]) p.rect(out * -.4 - .24, out * -.4 + .24, y + k - .24, y + k + .24, '#1f2224');
						if (i) p.rect(-1.25, 1.25, y - .03, y + .03, '#7d8489');
						p.text(String(i + 1), out * .6, y + RACK_U / 2, .95, '#1f2224', 'center', true);
					}
					const x = side * (rail + 1.25), face = put(shell, new T.PlaneGeometry(2.5, inner), std('#fff', .7, .1, {map: p.map()}), x, base + inner / 2, z + (behind ? -.32 : -.28));
					if (behind) face.rotation.y = Math.PI;
					block(shell, dark, x - 1.25, x + 1.25, base, base + inner, behind ? z - .3 : z - 1.8, behind ? z + 1.5 : z - .3);
				}
			});
			// Colunas e quadros de cima e de baixo.
			const near = closed ? CASE.front - 1 : -.4, away = closed ? CASE.front - deep + 1 : 27.8 - deep;
			for (const side of [-1, 1]) for (const z of [near, away]) block(shell, black, Math.min(side * edge, side * (edge - 3)), Math.max(side * edge, side * (edge - 3)), 2, high, z === near ? z - 3 : z, z === near ? z : z + 3);
			block(shell, black, -edge, edge, 2, base - .3, away, near);
			for (const side of [-1, 1]) for (const z of [near - 5, away + 5]) put(shell, new T.CylinderGeometry(2, 2.4, 2, 20), dark, side * (edge - 5), 1, z);
			if (!closed) {
				for (const side of [-1, 1]) block(shell, black, Math.min(side * edge, side * (edge - 3)), Math.max(side * edge, side * (edge - 3)), high - 3, high, away, near);
				for (const z of [near - 3, away]) block(shell, black, -edge, edge, high - 3, high, z, z + 3);
				this.doors = {};
				this.walls = null;
				return;
			}
			block(shell, black, -half, half, high - CASE.top + .3, high, away, near);
			// Entre os trilhos e as laterais, a chapa que fecha a frente.
			for (const side of [-1, 1]) block(shell, dark, Math.min(side * 25, side * 29.5), Math.max(side * 25, side * 29.5), base, base + inner, -1.6, -1.2);

			this.walls = new T.Group();
			for (const side of [-1, 1]) {
				const wall = block(this.walls, black, side * half - .3, side * half + .3, 3, high - 1, away + 2.5, near - 2.5);
				wall.userData.id = null;
				for (const y of [high * .35, high * .65]) block(this.walls, dark, side * (half + .3) - .15, side * (half + .3) + .15, y - 2, y + 2, near - 12, near - 9);
			}
			this.walls.userData.on = sides;
			shell.add(this.walls);

			// A porta gira na dobradiça: o grupo fica nela e a folha vai para dentro do vão.
			this.doors = {};
			for (const [face, type] of [['front', front], ['back', back]]) {
				if (type === 'none') continue;
				const door = new T.Group(), k = face === 'front' ? 1 : -1, w = half * 2 - .4, low = 2.5, tall = high - 3, bar = type === 'glass' ? 3.4 : 2.6;
				const part = (material, x0, x1, y0, y1, z0 = 0, z1 = 1.6) => block(door, material, k > 0 ? x0 : -x1, k > 0 ? x1 : -x0, y0, y1, k > 0 ? z0 : -z1, k > 0 ? z1 : -z0);
				part(black, 0, bar, low, low + tall);
				part(black, w - bar, w, low, low + tall);
				part(black, bar, w - bar, low, low + bar);
				part(black, bar, w - bar, low + tall - bar, low + tall);
				part(std('#9aa1a6', .35, .7), w - 2.2, w - 1.1, high * .5 - 6, high * .5 + 6, 1.6, 2.6);
				let skin;
				if (type === 'glass') skin = std('#8fa3ad', .08, .1, {transparent: true, opacity: .2, side: T.DoubleSide, depthWrite: false});
				else {
					const canvas = document.createElement('canvas'), c = canvas.getContext('2d');
					canvas.width = canvas.height = 64;
					c.fillStyle = '#26282b';
					c.fillRect(0, 0, 64, 64);
					c.globalCompositeOperation = 'destination-out';
					for (const [x, y] of [[16, 16], [48, 16], [0, 48], [32, 48], [64, 48]]) { c.beginPath(); c.arc(x, y, 11, 0, 7); c.fill(); }
					const map = new T.CanvasTexture(canvas);
					map.wrapS = map.wrapT = T.RepeatWrapping;
					map.repeat.set((w - bar * 2) / 2.4, (tall - bar * 2) / 2.4);
					map.colorSpace = T.SRGBColorSpace;
					map.anisotropy = 8;
					skin = std('#fff', .6, .3, {map, transparent: true, side: T.DoubleSide, depthWrite: false});
				}
				put(door, new T.PlaneGeometry(w - bar * 2, tall - bar * 2), skin, k * w / 2, low + tall / 2, k * .8);
				const hit = put(door, new T.BoxGeometry(w, tall, 2), new T.MeshBasicMaterial({visible: false}), k * w / 2, low + tall / 2, k * .8);
				hit.userData.id = 'door';
				door.position.set(k * -(half - .2), 0, k > 0 ? near : away);
				door.userData.hit = hit;
				shell.add(door);
				this.doors[face] = door;
			}
		}

		/* Mostra ou esconde portas e laterais e abre só a porta do lado que está sendo visto. */
		dress(smooth = false) {
			if (this.walls) this.walls.visible = this.walls.userData.on && !this.bare.sides;
			const moves = Object.entries(this.doors).map(([face, door]) => {
				door.visible = !this.bare.doors;
				return {door, from: door.rotation.y, to: this.opened && face === (this.side || 'front') ? this.wide ? -2.75 : -1.95 : 0};
			}).filter(({from, to}) => from !== to);
			cancelAnimationFrame(this.swinging);
			const put = (k) => { for (const {door, from, to} of moves) door.rotation.y = from + (to - from) * k; this.shell.updateMatrixWorld(true); this.draw(); };
			if (!smooth || matchMedia('(prefers-reduced-motion: reduce)').matches) { put(1); return; }
			const began = performance.now(), step = (now) => {
				const k = Math.min(1, Math.max(0, now - began) / 600);
				put(1 - (1 - k) ** 3);
				if (k < 1) this.swinging = requestAnimationFrame(step);
			};
			this.swinging = requestAnimationFrame(step);
		}

		/* O que há para tirar e como está: {doors, sides, opened}. "doors" vale para o lado que está sendo visto. */
		parts() { return {doors: !!this.doors?.[this.side || 'front'], sides: !!this.walls?.userData.on, opened: this.opened, bare: this.bare, near: this.near}; }

		set(change) {
			if ('opened' in change) { this.opened = change.opened; this.lent = false; }
			Object.assign(this.bare, change.bare);
			this.dress(true);
			this.on.change();
		}

		/* now: {states, traffic, dc, color} de um equipamento. */
		show(key, {states, traffic, dc, color}) {
			const unit = this.units.get(key);
			if (!unit) return;
			if (unit.device.userData.light) { unit.device.userData.light.material.color.set(color); this.draw(); return; }
			if (dc) {
				// A troca do conector mede o desenho no zero.
				const at = unit.scene.position.clone(), {parent} = unit.scene;
				unit.scene.removeFromParent();
				unit.scene.position.set(0, 0, 0);
				unit.scene.updateMatrixWorld(true);
				unit.supply(dc);
				unit.scene.position.copy(at);
				parent.add(unit.scene);
				parent.updateMatrixWorld(true);
			}
			unit.paint(states, unit.selected ?? null, traffic);
		}

		outline() {
			for (const [key, {edge}] of this.units) if (edge) edge.visible = key === this.over || key === this.near || !!this.held?.units.some((one) => one.key === key);
			this.draw();
		}

		at(e) {
			const {T} = this, area = this.renderer.domElement.getBoundingClientRect(), ray = this.ray ??= new T.Raycaster();
			ray.setFromCamera(new T.Vector2((e.clientX - area.left) / area.width * 2 - 1, 1 - (e.clientY - area.top) / area.height * 2), this.camera);
			// Lateral e porta aberta ficam na frente dos equipamentos também para o mouse. Pela porta fechada se escolhe o equipamento que está atrás dela.
			const doors = this.bare.doors ? [] : Object.values(this.doors).map((door) => door.userData.hit), walls = this.walls?.visible ? this.walls.children : [];
			const hits = ray.intersectObjects([...[...this.units.values()].map(({hit}) => hit).filter(Boolean), ...doors, ...walls], false).map(({object}) => object.userData.id ?? null);
			return (hits[0] === 'door' && !this.opened && this.units.has(hits[1]) ? hits[1] : hits[0]) ?? null;
		}

		/* Porta, fonte ou ventilador de um equipamento embaixo do mouse. */
		slotAt(e, key) {
			const unit = this.units.get(key);
			if (!unit || this.at(e) !== key) return null;
			return this.ray.intersectObjects([...unit.slots.values()].map(({mesh}) => mesh), false)[0]?.object.userData.id ?? null;
		}

		/* Contorna a peça escolhida e a que está embaixo do mouse. */
		mark(key, id, over = false) {
			for (const [one, unit] of this.units) {
				const now = one === key ? id : null, name = over ? 'over' : 'selected';
				if ((unit[name] ?? null) === now) continue;
				unit[name] = now;
				unit.outline();
			}
		}

		/* Aproxima de um equipamento, ou volta ao rack inteiro sem "key". */
		zoom(key = null) {
			this.near = this.units.has(key) ? key : null;
			// Com a porta fechada não daria para ver nada de perto.
			if (this.near ? !this.opened : this.lent) { this.opened = this.lent = !!this.near; this.dress(true); }
			this.outline();
			this.face(this.side || 'front');
			this.on.change();
		}

		resize() {
			const {clientWidth: w, clientHeight: h} = this.box;
			if (!w || !h) return;
			const before = this.far, half = this.half = Math.tan(this.camera.fov * Math.PI / 360);
			this.renderer.setSize(w, h, false);
			this.camera.aspect = w / h;
			this.fit();
			this.controls.minDistance = 40;
			this.controls.rotateSpeed = Math.min(1, h / (w * .65));
			if (before && !this.posed) this.shift((this.on.cover() + (this.near ? 0 : this.names)) / 2);
			else this.face(this.side || 'front', false);
			this.controls.update();
			this.draw();
		}

		/* Distância para o rack inteiro caber no espaço que sobra ao lado do resumo e dos nomes. */
		fit() {
			const {clientWidth: w, clientHeight: h} = this.box, cover = this.near ? 0 : this.on.cover(), free = w - cover;
			this.names = namesWidth(w, cover);
			this.box.parentNode?.style.setProperty('--names', this.names - 4 + 'px');
			this.box.parentNode?.classList.toggle('bb-tight', cover > 0 && this.names < 300);
			this.far = rackFar(this, this.half, (free - this.names) / h);
			this.controls.maxDistance = this.far * 1.6;
		}

		/* Desloca a imagem para a esquerda. */
		shift(x) {
			const {clientWidth: w, clientHeight: h} = this.box;
			this.moved = x;
			this.camera.setViewOffset(w, h, x, 0, w, h);
		}

		face(side, smooth = true) {
			const turned = side !== (this.side || 'front');
			this.side = side;
			this.posed = true;
			// Visto de lado, a porta abre mais para não ficar na frente do equipamento.
			const wide = !this.near || this.on.cover() > 0, swing = wide !== !!this.wide;
			this.wide = wide;
			if ((turned || swing) && this.shell) this.dress(smooth);
			if (!this.far) return;
			this.fit();
			cancelAnimationFrame(this.turning);
			const {T} = this, unit = this.units.get(this.near), back = side === 'back', cover = this.on.cover(), from = this.controls.target.clone();
			const start = new T.Spherical().setFromVector3(this.camera.position.clone().sub(from)), slide = this.moved ?? 0;
			const to = unit ? new T.Vector3(0, unit.high, back ? -unit.deep : 0) : this.center;
			// Com os dados de uma peça ao lado, o equipamento fica no espaço que sobra, com a frente virada para eles.
			const free = (this.box.clientWidth - cover) / this.box.clientHeight;
			const end = {theta: (back ? Math.PI : 0) + (!unit ? -.2 : cover ? -.42 : 0), phi: Math.PI / 2 - (!unit ? .07 : cover ? .2 : .14), radius: unit ? Math.max(28 / (this.half * free), Math.max(14, unit.tall * .66) / this.half) : this.far, slide: (cover + (unit ? 0 : this.names)) / 2};
			const turn = ((end.theta - start.theta + Math.PI) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI) - Math.PI;
			const put = (k) => {
				const mix = (a, b) => a + (b - a) * k;
				this.controls.target.lerpVectors(from, to, k);
				this.shift(mix(slide, end.slide));
				this.camera.position.setFromSpherical(new T.Spherical(mix(start.radius, end.radius), mix(start.phi, end.phi), start.theta + turn * k)).add(this.controls.target);
				this.controls.update();
				this.draw();
			};
			if (!smooth || matchMedia('(prefers-reduced-motion: reduce)').matches) { put(1); return; }
			const began = performance.now(), step = (now) => {
				const k = Math.min(1, Math.max(0, now - began) / 700);
				put(1 - (1 - k) ** 3);
				if (k < 1) this.turning = requestAnimationFrame(step);
			};
			this.turning = requestAnimationFrame(step);
		}

		/* Depois de cada desenho, diz onde fica o nome de cada equipamento: à direita do rack, na altura dele. */
		draw() {
			this.frame ??= requestAnimationFrame(() => {
				this.frame = null;
				if (this.dead || !this.camera || this.preparing) return;
				this.renderer.render(this.scene, this.camera);
				const {T} = this, {clientWidth: w, clientHeight: h} = this.box, shown = !!this.names && !this.near;
				const corners = [-1, 1].flatMap((side) => [CASE.front, CASE.front - this.deep].map((z) => [side * (CASE.half + 1.5), z]));
				const spots = this.inside().filter(({units}) => !units[0].unit.quiet).flatMap(({at, units}) => units.map(({key, size, unit}, i) => {
					const u = at + units.slice(0, i).reduce((sum, one) => sum + one.size, 0), {high} = unit;
					const all = corners.map(([x, z]) => new T.Vector3(x, high, z).project(this.camera));
					return {key, x: (Math.max(...all.map(({x}) => x)) + 1) / 2 * w, y: (1 - all.reduce((sum, {y}) => sum + y, 0) / 4) / 2 * h, shown, u: size > 1 ? `U ${u}–${u + size - 1}` : `U ${u}`};
				})).sort((a, b) => a.y - b.y);
				// Vizinhos no rack têm menos altura do que o texto: empurra para não encostarem.
				const GAP = 22;
				for (let i = 1; i < spots.length; i++) spots[i].y = Math.max(spots[i].y, spots[i - 1].y + GAP);
				const over = spots.length ? spots[spots.length - 1].y - (h - GAP / 2) : 0;
				if (over > 0) for (let i = spots.length - 1, limit = h - GAP / 2; i >= 0; i--, limit -= GAP) spots[i].y = Math.min(spots[i].y, limit);
				this.on.place(spots);
			});
		}

		close() {
			for (const unit of this.units.values()) { unit.dead = true; clearTimeout(unit.timer); }
			cancelAnimationFrame(this.swinging);
			super.close();
		}
	}

	/* Os racks de um local em fileira, cada um com o mesmo desenho de quando está sozinho. cells: [{id, items, frame}]. */
	class Row extends View {
		constructor(box, cells, paths, on) {
			super(box, {lens: 14}, 'row', paths, on);
			this.cells = cells.map(({id, items, frame}) => ({id, rack: new Rack(box, items, frame, paths, {...on, change() {}})}));
			cells.forEach(({frame}, i) => { this.cells[i].rack.title = frame.name || ''; });
			this.flags = new Map(); // equipamento => cor do alerta
			this.moving = false; // arrastar move o equipamento também sem o Ctrl
			this.held = this.lit = null;
		}

		async load(progress) {
			const kit = await library(full(this.lib)), {T} = kit, parts = this.cells.map(() => 0), twins = new Map();
			if (this.dead) return;
			this.T = T;
			this.scene = new T.Scene();
			const made = await Promise.all(this.cells.map(({rack}, i) => rack.make(kit, (part) => { parts[i] = part; progress?.(parts.reduce((a, b) => a + b, 0) / parts.length); }, twins)));
			if (this.dead) { for (const device of made.flat()) this.scene.add(device); this.free(); return; }
			this.renderer = new T.WebGLRenderer({antialias: true, alpha: true});
			this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
			lights(T, this.scene);
			this.cells.forEach((cell, i) => {
				const {rack} = cell, x = (i - (this.cells.length - 1) / 2) * (CASE.half * 2 + 16);
				rack.scene = new T.Group();
				rack.draw = () => this.calm();
				rack.stand(made[i]);
				// O nome já está escrito em cima: a placa só aparece ao entrar no rack.
				if (rack.sign) rack.sign.visible = false;
				this.scene.add(rack.scene);
				const box = new T.BoxGeometry(CASE.half * 2 + 1, rack.high, rack.deep + 1), hit = cell.hit = new T.Mesh(box, new T.MeshBasicMaterial({visible: false}));
				hit.position.copy(rack.center);
				hit.userData.id = cell.id;
				cell.edge = new T.LineSegments(new T.EdgesGeometry(box), new T.LineBasicMaterial({color: COLORS.select}));
				cell.edge.visible = false;
				hit.add(cell.edge);
				rack.scene.add(hit);
				cell.x = rack.scene.position.x = x;
				rack.scene.updateMatrixWorld(true);
				const bounds = new T.Box3(new T.Vector3(-CASE.half, 0, CASE.front - rack.deep), new T.Vector3(CASE.half, rack.high, CASE.front));
				if (i) ground(T, rack.scene, bounds);
				else this.first = bounds.translate(new T.Vector3(x, 0, 0));
			});
			this.high = Math.max(...this.cells.map(({rack}) => rack.high));
			this.deep = Math.max(...this.cells.map(({rack}) => rack.deep));
			this.center = new T.Vector3(0, this.high / 2, CASE.front - this.deep / 2);
			this.room = studio(T, this.renderer, this.scene, this.first);
			// A sombra, última coisa posta na cena, acompanha o primeiro rack quando ele sai do lugar.
			this.cells[0].rack.scene.attach(this.scene.children[this.scene.children.length - 1]);
			this.look(kit);
			this.sort();
			await prepare(this);
		}

		rack(id) { return this.cells.find((cell) => cell.id === id)?.rack; }

		/* Contorna um equipamento na cor do alerta, ou tira o contorno. */
		flag(id, key, color) {
			if (!this.rack(id).units.has(key)) return;
			this.flags.set(key, color);
			this.tint();
		}

		/* Contornos: o equipamento que o mouse pega e, nos outros, a cor do alerta. */
		tint() {
			const now = this.held || this.lit;
			for (const {rack} of this.cells) for (const [key, {edge}] of rack.units) {
				const color = now?.units.some((one) => one.key === key) ? COLORS.select : this.flags.get(key);
				if (!edge) continue;
				edge.visible = !!color;
				if (color) edge.material.color.set(color);
			}
			this.draw();
		}

		outline() {
			for (const {id, edge} of this.cells) edge.visible = id === this.over && !this.held && !this.lit;
			this.draw();
		}

		grabs(e) { return (this.moving || e.ctrlKey || e.metaKey) && !!this.on.free?.(); }

		/* Equipamento ou peça embaixo do mouse: {cell, block}. */
		grip(e) {
			const id = this.at(e);
			if (id === null) return null;
			const key = this.ray.intersectObjects(this.cells.flatMap(({rack}) => [...rack.units.values()].map(({hit}) => hit).filter(Boolean)), false)[0]?.object.userData.id;
			const cell = this.cells.find(({rack}) => rack.units.has(key));
			// De lado, o rack da frente esconde o que está no de trás.
			return cell?.id === id ? {cell, block: [...cell.rack.blocks.values()].find(({units}) => units.some((one) => one.key === key))} : null;
		}

		/* Onde cada um está: Map(hostid => {id do rack, u guardado, at em que aparece}). */
		seats() { return new Map(this.cells.flatMap(({id, rack}) => [...rack.blocks].map(([hostid, {u, at}]) => [hostid, {id, u, at: u === 0 ? 0 : at}]))); }

		/* Passa um equipamento para outro rack, sem remontar nenhum dos dois. */
		hand(block, from, to) {
			if (from === to) return;
			from.rack.blocks.delete(block.hostid);
			to.rack.blocks.set(block.hostid, block);
			from.rack.placed = from.rack.placed.filter((one) => !block.units.includes(one));
			to.rack.placed.push(...block.units);
			for (const {key, unit, group, tray} of block.units) {
				from.rack.units.delete(key);
				to.rack.units.set(key, unit);
				to.rack.scene.add(group);
				for (const node of [tray, unit.hit]) if (node) to.rack.shell.add(node);
			}
		}

		/* Põe todos nestes lugares e remonta só os racks que mudaram: a profundidade do armário segue os equipamentos. */
		settle(seats, changed = new Set()) {
			for (const [hostid, {id, u}] of seats) {
				const from = this.cells.find(({rack}) => rack.blocks.has(hostid)), to = this.cells.find((cell) => cell.id === id), block = from?.rack.blocks.get(hostid);
				if (!block || !to) continue;
				if (from !== to || block.u !== u) changed.add(from).add(to);
				this.hand(block, from, to);
				block.u = u;
			}
			for (const {rack} of changed) {
				rack.arrange(rack.frameNow);
				if (rack.sign) rack.sign.visible = false;
			}
			this.tint();
		}

		/* Com Ctrl, ou com "moving" ligado, arrastar leva o equipamento para outro U ou outro rack. */
		sort() {
			const canvas = this.renderer.domElement, {T} = this;
			let plane = null, first = null, home = null, cell = null, from = 0, bare = false;
			const point = (e) => { this.at(e); return this.ray.ray.intersectPlane(plane, new T.Vector3()); };
			const doors = (off) => { if (bare !== off) { bare = off; for (const {rack} of this.cells) { rack.bare.doors = off; rack.dress(); } } };
			// Na fase de captura: tem de chegar antes do controle que gira a câmera.
			this.box.addEventListener('pointerdown', (e) => {
				if (this.held || e.button || !this.grabs(e)) return;
				const found = this.grip(e);
				if (!found) return;
				const {block} = found, back = this.camera.position.z < this.center.z;
				plane = new T.Plane(new T.Vector3(0, 0, 1), back ? Math.max(...block.units.map(({depth}) => depth)) : 0);
				first = point(e);
				if (!first) return;
				home = cell = found.cell;
				from = block.at;
				this.held = block;
				this.wasPosed = this.posed;
				this.controls.enabled = false;
				canvas.setPointerCapture(e.pointerId);
				this.outline();
				this.tint();
			}, true);
			this.box.addEventListener('pointermove', (e) => {
				if (!this.held) return;
				const now = point(e), block = this.held;
				if (!now) return;
				let to = this.cells.reduce((a, b) => Math.abs(b.x - now.x) < Math.abs(a.x - now.x) ? b : a), u = to.rack.gap(block.size, from + Math.round((now.y - first.y) / RACK_U), block.hostid);
				// Sem lugar neste rack: volta para onde estava, e a dica avisa.
				this.full = u ? null : to.id;
				if (!u) { to = home; u = from; }
				if (to === cell && u === block.at) return;
				// A porta fechada esconderia o equipamento.
				doors(true);
				this.hand(block, cell, to);
				cell = to;
				to.rack.lift(block, u);
				this.draw();
			}, true);
			const drop = () => {
				if (!this.held) return;
				const block = this.held, moved = cell !== home || block.at !== from, racks = [home, cell];
				this.held = this.lit = this.full = null;
				this.controls.enabled = true;
				doors(false);
				this.outline();
				this.tint();
				if (moved) this.on.moved(block.hostid, racks.map(({id}) => id), from);
			};
			for (const name of ['pointerup', 'pointercancel']) this.box.addEventListener(name, drop, true);
			const over = (e, found) => {
				const lit = found?.block || null;
				if (lit !== this.lit) { this.lit = lit; this.outline(); this.tint(); }
				this.on.grip?.(this.held || lit, e);
			};
			canvas.addEventListener('pointermove', (e) => {
				if (this.held) { canvas.style.cursor = 'grabbing'; over(e, {block: this.held}); return; }
				const ready = !e.buttons && this.grabs(e), found = ready ? this.grip(e) : null;
				if (ready) canvas.style.cursor = found ? 'move' : 'grab';
				over(e, found);
			});
			canvas.addEventListener('pointerleave', (e) => { if (!this.held) over(e, null); });
		}

		at(e) {
			if (this.leaving) return null;
			const {T} = this, area = this.renderer.domElement.getBoundingClientRect(), ray = this.ray ??= new T.Raycaster();
			ray.setFromCamera(new T.Vector2((e.clientX - area.left) / area.width * 2 - 1, 1 - (e.clientY - area.top) / area.height * 2), this.camera);
			return ray.intersectObjects(this.cells.map(({hit}) => hit), false)[0]?.object.userData.id ?? null;
		}

		resize() {
			const {clientWidth: w, clientHeight: h} = this.box;
			if (!w || !h || this.leaving) return;
			const before = this.far, half = this.half = Math.tan(this.camera.fov * Math.PI / 360), cover = this.on.cover();
			this.renderer.setSize(w, h, false);
			this.camera.aspect = w / h;
			// A fileira inteira cabe no espaço livre, com lugar para os nomes em cima.
			const wide = (this.cells.length * (CASE.half * 2 + 16) - 16) * Math.cos(.22) + this.deep * Math.sin(.22);
			this.far = Math.max(this.high * 1.04 / 2 / half * h / Math.max(h * .5, h - 112), wide * 1.1 / 2 / (half * (w - cover) / h)) + this.deep / 2;
			// Fileira longa: a câmera vai mais longe do que o alcance de costume.
			this.camera.near = this.far * .05;
			this.camera.far = Math.max(2000, this.far * 2.5);
			this.controls.minDistance = this.far * .35;
			this.controls.maxDistance = this.far * 1.6;
			this.controls.rotateSpeed = Math.min(1, h / (w * .65));
			if (before && !this.posed) this.shift(cover / 2);
			else this.face(this.side || 'front', false);
			this.controls.update();
			this.draw();
		}

		shift(x) {
			const {clientWidth: w, clientHeight: h} = this.box;
			this.moved = x;
			this.camera.setViewOffset(w, h, x, 0, w, h);
		}

		face(side, smooth = true) {
			this.side = side;
			this.posed = true;
			if (this.far) this.glide({to: this.center, theta: (side === 'back' ? Math.PI : 0) - .22, phi: Math.PI / 2 - .07, radius: this.far, slide: this.on.cover() / 2}, smooth);
		}

		/* Leva a câmera até um rack, no mesmo enquadramento de quando ele está sozinho, e afasta os outros.
		   "cover" é a largura do resumo dele. No fim, "done" recebe a imagem, que fica na tela até o rack abrir. */
		fly(id, cover, done) {
			const {T} = this, {clientWidth: w, clientHeight: h} = this.box, at = this.cells.findIndex((cell) => cell.id === id), {rack, x} = this.cells[at], names = namesWidth(w, cover);
			this.leaving = true;
			if (rack.sign) rack.sign.visible = true;
			this.controls.enabled = false;
			this.over = null;
			this.outline();
			this.controls.minDistance = 0;
			this.controls.maxDistance = Infinity;
			this.glide({to: rack.center.clone().add(new T.Vector3(x, 0, 0)), theta: -.2, phi: Math.PI / 2 - .07, radius: rackFar(rack, this.half, (w - cover - names) / h), slide: (cover + names) / 2}, true, (k) => {
				this.cells.forEach((cell, i) => { if (i !== at) { cell.rack.scene.position.x = cell.x + Math.sign(i - at) * 420 * k; cell.rack.scene.visible = k < 1; } });
			}, () => {
				const still = document.createElement('canvas'), {domElement} = this.renderer;
				still.width = domElement.width;
				still.height = domElement.height;
				this.renderer.render(this.scene, this.camera);
				still.getContext('2d').drawImage(domElement, 0, 0);
				done(still);
			});
		}

		glide(end, smooth, also, done) {
			cancelAnimationFrame(this.turning);
			const {T} = this, from = this.controls.target.clone(), start = new T.Spherical().setFromVector3(this.camera.position.clone().sub(from)), slide = this.moved ?? 0;
			const turn = ((end.theta - start.theta + Math.PI) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI) - Math.PI;
			const put = (k) => {
				const mix = (a, b) => a + (b - a) * k;
				this.controls.target.lerpVectors(from, end.to, k);
				this.shift(mix(slide, end.slide));
				this.camera.position.setFromSpherical(new T.Spherical(mix(start.radius, end.radius), mix(start.phi, end.phi), start.theta + turn * k)).add(this.controls.target);
				this.controls.update();
				also?.(k);
				this.draw();
			};
			if (!smooth || matchMedia('(prefers-reduced-motion: reduce)').matches) { put(1); done?.(); return; }
			const began = performance.now(), step = (now) => {
				if (this.dead) return;
				const k = Math.min(1, Math.max(0, now - began) / 700);
				put(1 - (1 - k) ** 3);
				if (k < 1) this.turning = requestAnimationFrame(step); else done?.();
			};
			this.turning = requestAnimationFrame(step);
		}

		/* LEDs de muitos equipamentos piscam ao mesmo tempo: junta as mudanças em até dez imagens por segundo. */
		calm() { if (this.camera) this.soon ??= setTimeout(() => { this.soon = null; this.draw(); }, 100); }

		/* Depois de cada desenho, diz onde fica o nome de cada rack: em cima dele. */
		draw() {
			this.frame ??= requestAnimationFrame(() => {
				this.frame = null;
				if (this.dead || !this.camera || this.preparing) return;
				this.renderer.render(this.scene, this.camera);
				const {T} = this, {clientWidth: w, clientHeight: h} = this.box, spot = (x, y, z) => new T.Vector3(x, y, z).project(this.camera);
				this.on.place(this.cells.map(({id, x, rack}) => {
					const all = [-1, 1].flatMap((side) => [CASE.front, CASE.front - rack.deep].map((z) => spot(x + side * CASE.half, rack.high, z))), xs = all.map((one) => (one.x + 1) / 2 * w);
					return {id, x: (Math.min(...xs) + Math.max(...xs)) / 2, y: (1 - Math.max(...all.map(({y}) => y))) / 2 * h, wide: Math.max(...xs) - Math.min(...xs)};
				}));
			});
		}

		close() {
			clearTimeout(this.soon);
			for (const {rack} of this.cells) {
				rack.dead = true;
				for (const unit of rack.units.values()) { unit.dead = true; clearTimeout(unit.timer); }
			}
			super.close();
		}
	}

	const guess = (data) => Object.keys(MODELS).find((name) => MODELS[name].match.test(data.about || '')) || Object.keys(MODELS).find((name) => MODELS[name].fits?.(data)) || null;

	/* O que mais importa do equipamento: CPU, memória, temperatura e tempo ligado. Os nomes mudam de um template para outro.
	   Com várias placas vale a pior. "level" é a cor: alerta aberto no item, uso alto ou temperatura no limite. */
	const vitals = (parts) => {
		const LIMIT = /limit|threshold|m[áa]xim/i, number = (text) => parseFloat(String(text).replace(',', '.'));
		const items = parts.filter(({kind, value, read, twin}) => (kind === 'health' || ((read === 'temp' || read === 'rectifier.temp') && !twin)) && value !== null);
		const worst = (list) => ['down', 'high'].find((level) => list.some((one) => one.level === level)) || 'ok';
		const late = ({age}) => age !== null && age > 3600;
		const result = [];
		const add = (title, list, text, more) => {
			if (!list.length) return;
			const fresh = list.filter((one) => !late(one.item)), top = (fresh.length ? fresh : list).reduce((a, b) => b.n > a.n || b.n === a.n && b.max ? b : a);
			// Leitura velha aparece, mas sem cor: não diz como está agora.
			result.push(fresh.length ? {title, value: text(top), level: worst(fresh), ...more?.(top)} : {title, value: text(top), level: null, note: 'dado antigo'});
		};
		const use = (title, name) => add(title, items.filter((item) => name.test(item.name) && /^[\d.,]+\s*%$/.test(item.value) && !LIMIT.test(item.name) && !/temperat|dispon|livre|free|availab/i.test(item.name)).map((item) => {
			const n = number(item.value);
			return {item, n, level: n >= 90 ? 'down' : n >= 80 || item.problems.length ? 'high' : 'ok'};
		}), ({n}) => Math.round(n) + ' %', ({n}) => ({share: n}));
		// Bateria: carga e saúde vêm antes de tudo.
		for (const [read, title, low, bad] of [['charge', 'Carga', 50, 20], ['health', 'Saúde', 80, 60]]) {
			add(title, parts.filter((part) => part.kind === 'battery' && part.read === read && !part.twin && part.value !== null).map((item) => {
				const n = number(item.value);
				return {item, n, level: n < bad ? 'down' : n < low || item.problems.length ? 'high' : 'ok'};
			}), ({n}) => Math.round(n) + ' %', ({n}) => ({share: n}));
		}
		// Fonte de -48 V. Abaixo de 48 V a energia já vem das baterias.
		const feed = (read, title, level, more) => add(title, parts.filter((part) => part.read === read && ['feed', 'smu'].includes(part.kind) && part.value !== null).map((item) => {
			const n = number(item.value);
			return {item, n, level: level(n) || (item.problems.length ? 'high' : 'ok')};
		}), ({item}) => item.value.replace('.', ','), more);
		feed('ac', 'Rede', (n) => n < 90 && 'down');
		feed('dc', 'Saída', (n) => n < 45 ? 'down' : n < 48 && 'high');
		feed('amps', 'Corrente', () => null);
		feed('load', 'Uso', (n) => n >= 90 ? 'down' : n >= 80 && 'high', ({n}) => ({share: n}));
		use('CPU', /\bcpu\b|processador|processor/i);
		use('Memória', /mem[óo]r/i);

		// "Placa 0: temperatura" e "Placa 0: limite de temperatura" são do mesmo sensor.
		const heat = items.filter(({value}) => /^-?[\d.,]+\s*°\s*C$/.test(value)), stem = (name) => name.toLowerCase().replace(/limite? de|limite?|threshold|temperatur[ea]|[:\s]+/g, '');
		add('Temperatura', heat.filter(({name}) => !LIMIT.test(name)).map((item) => {
			const n = number(item.value), max = number(heat.find(({name}) => LIMIT.test(name) && stem(name) === stem(item.name))?.value);
			return {item, n, max: max > 0 ? max : null, level: max > 0 && n >= max ? 'down' : item.problems.length ? 'high' : 'ok'};
		}), ({n}) => n.toLocaleString('pt-BR', {maximumFractionDigits: 1}) + ' °C', ({n, max}) => max ? {note: `limite ${Math.round(max)} °C`, share: n / max * 100} : {});

		// Há templates com dois contadores, um deles sempre zerado: vale o maior.
		add('Ligado há', items.filter(({name}) => /uptime|tempo ligado/i.test(name) && !/ospf|bgp|vizinh|neighbo|peer/i.test(name)).map((item) => {
			const found = item.value.match(/^(?:(\d+)\s*[a-z]+,?\s*)?(\d+):(\d+):(\d+)$/i);
			return found && {item, n: +(found[1] || 0) * 86400 + +found[2] * 3600 + +found[3] * 60 + +found[4], level: 'ok'};
		}).filter((one) => one?.n > 0), ({n}) => {
			const days = Math.floor(n / 86400), hours = Math.floor(n / 3600);
			return days ? `${days.toLocaleString('pt-BR')} ${days > 1 ? 'dias' : 'dia'}` : hours ? `${hours} h` : `${Math.max(1, Math.floor(n / 60))} min`;
		}, ({n}) => n < 86400 ? {level: 'high', note: 'reiniciou'} : {level: null});
		return result;
	};

	window.BbDevice = {warm, vitals, MODELS, PORTS, PARTS, View, Rack, Row, RACK, PIECES, stack, slots, fit, isPort, portOf, partItems, twins, health, partHealth, supplyOf, guess};
})();
