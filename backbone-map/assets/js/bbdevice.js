'use strict';

/* Equipamento em 3D: posição das portas, fontes e ventiladores de cada modelo e o desenho. */
(function () {
	// Traseira do gabinete S6730-S/H de 44 cm: 4 ventiladores e 2 fontes.
	const REAR = [
		{type: 'M', n: 1, side: 'back', box: [16.43, 17.98, -1.4, -.2, -20.85]},
		{type: 'fan', n: 1, side: 'back', box: [10.35, 14.35, -2.05, 1.9, -20.9]},
		{type: 'fan', n: 2, side: 'back', box: [6.15, 10.15, -2.05, 1.9, -20.9]},
		{type: 'fan', n: 3, side: 'back', box: [1.95, 5.95, -2.05, 1.9, -20.9]},
		{type: 'fan', n: 4, side: 'back', box: [-2.3, 1.75, -2.05, 1.9, -20.9]},
		{type: 'power', n: 1, side: 'back', box: [-11.8, -2.75, -2.05, 1.9, -20.9]},
		{type: 'power', n: 2, side: 'back', box: [-21.45, -12.4, -2.05, 1.9, -20.9]}
	];

	const UPLINKS = [[14.135, 16.116], [16.713, 18.694], [19.287, 21.268]].map(([x0, x1], i) => ({type: 'C', first: 1 + i * 2, cols: 1, box: [x0, x1, -1.456, 1.097, 21.5]}));
	// Medidas do próprio modelo: [x esquerda, x direita, y baixo, y alto, z]. As portas ímpares ficam embaixo.
	// "cols": portas em pares, da esquerda para a direita. "side": em que face está.
	const MODELS = {
		'S6730-H24X4Y4C': {
			label: 'CloudEngine S6730-H24X4Y4C', match: /S6730-H24X4Y4C/i, note: 'Neste modelo as fontes ficam na frente.',
			blocks: [
				{type: 'X', first: 1, cols: 6, box: [-10.017, -1.318, -1.21, 1.39, 9.05]},
				{type: 'X', first: 13, cols: 6, box: [-.312, 8.387, -1.21, 1.39, 9.05]},
				{type: 'Y', first: 1, cols: 2, box: [9.458, 12.456, -1.292, 1.329, 9.05]},
				{type: 'C', first: 1, cols: 2, box: [13.49, 17.455, -1.247, 1.364, 9.05]}
			],
			parts: [
				{type: 'M', n: 1, box: [17.95, 19.5, -1.2, -.05, 9.02]},
				{type: 'power', n: 1, box: [-21.46, -16.6, -1.8, 2.2, 9.83]},
				{type: 'power', n: 2, box: [-16.47, -11.9, -1.8, 2.2, 9.83]}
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
				{type: 'power', n: 1, side: 'back', box: [11.65, 22, -2.05, 2.05, -20.85]},
				{type: 'fan', n: 1, side: 'back', box: [2.35, 11.55, -2.05, 2.05, -20.85]},
				{type: 'fan', n: 2, side: 'back', box: [-11.4, -2.2, -2.05, 2.05, -20.85]},
				{type: 'power', n: 2, side: 'back', box: [-21.9, -11.55, -2.05, 2.05, -20.85]}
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
				{type: 'fan', n: 1, side: 'back', box: [-1.27, 8.65, -2, 2, -21.32]},
				{type: 'power', n: 2, side: 'back', box: [-11.32, -1.37, -2, 2, -21.32]},
				{type: 'power', n: 1, side: 'back', box: [-22, -11.42, -2, 2, -21.32]}
			]
		},
		'DM4370': {
			label: 'Datacom DM4370 4GT+4GX+4XS', match: /DM4370/i, file: 'S6730-S24X6Q',
			blocks: [
				{type: 'G', first: 1, cols: 2, fill: .82, shape: 'rj45', box: [-3.305, .035, -1.46, 1.16, 21.24]},
				...[['G', 5, 1.09], ['G', 7, 3], ['T', 1, 4.9], ['T', 3, 6.8]].map(([type, first, x]) => ({type, first, cols: 1, box: [x - .724, x + .724, -1.431, 1.111, 21.5]}))
			],
			parts: [
				{type: 'fan', n: 1, side: 'back', box: [1.33, 4.98, -1.76, 1.89, 2.25]},
				{type: 'power', n: 1, side: 'back', box: [-7.75, -4.35, -1.05, 1.45, 2.25]},
				{type: 'power', n: 2, side: 'back', box: [-3.77, -2.71, -1.47, -.2, 2.25], spare: 'Entrada 12 V de reserva: sem fonte externa ligada, é normal ficar sem energia.'}
			]
		},
		// Sem arquivo 3D: a caixa é desenhada aqui. Neste as portas ímpares ficam em cima.
		'InstantOn-1930-48G': {
			label: 'Instant On 1930 48G', match: /Instant ?On 1930 48G|JL68[56]A/i, size: [44.2, 4.4, 25.7], title: ['Instant On', 'Switch Series 1930'],
			blocks: [
				{type: 'N', first: 1, cols: 6, oddTop: true, fill: .9, shape: 'rj45', box: [-21.56, -12.88, -1.55, 1.11, 12.88]},
				{type: 'N', first: 13, cols: 6, oddTop: true, fill: .9, shape: 'rj45', box: [-12.52, -3.81, -1.55, 1.11, 12.88]},
				{type: 'N', first: 25, cols: 6, oddTop: true, fill: .9, shape: 'rj45', box: [-3.45, 5.27, -1.55, 1.11, 12.88]},
				{type: 'N', first: 37, cols: 6, oddTop: true, fill: .9, shape: 'rj45', box: [5.58, 14.34, -1.55, 1.11, 12.88]},
				{type: 'N', first: 49, cols: 1, oddTop: true, fill: .9, box: [15, 16.6, -1.55, 1.11, 12.88]},
				{type: 'N', first: 51, cols: 1, oddTop: true, fill: .9, box: [17, 18.6, -1.55, 1.11, 12.88]}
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
		// Só o número, como "Porta 5" ou "5".
		N: {plain: /^(?:porta |port )?(\d+)$/i, name: 'Porta '}
	};
	const PARTS = {power: 'Fonte', fan: 'Ventilador'};
	const isPort = (type) => !!PORTS[type];

	/* Peças do modelo, uma por porta, fonte ou ventilador. */
	const slots = (model) => [
		...model.blocks.flatMap(({type, first, cols, oddTop = false, fill = .64, shape, box: [x0, x1, y0, y1, z]}) => {
			const w = (x1 - x0) / cols, h = (y1 - y0) / 2 * fill;
			return Array.from({length: cols * 2}, (none, i) => {
				const x = x0 + w * Math.floor(i / 2), top = !!(i % 2) !== oddTop;
				return {id: type + (first + i), type, n: first + i, shape, side: 'front', box: [x + w * .07, x + w * .93, top ? y1 - .06 - h : y0 + .06, top ? y1 - .06 : y0 + .06 + h, z]};
			});
		}),
		...model.parts.map((part) => ({side: 'front', ...part, id: part.type + part.n}))
	];

	/* Porta do Zabbix de uma peça: XGigabitEthernet0/0/5 é a peça X5 do equipamento 0 da pilha. */
	const portOf = (port, model) => {
		const all = slots(model), drawn = new Set(all.map(({id}) => id));
		let other = null;
		for (const text of [String(port.port ?? ''), String(port.label ?? '').split('(')[0]]) {
			for (const type of new Set(all.map((slot) => slot.type).filter(isPort))) {
				const {plain, test, card = 0} = PORTS[type];
				if (plain) {
					const number = text.trim().match(plain);
					if (number) return {unit: 0, id: type + +number[1]};
					continue;
				}
				const found = text.match(new RegExp(`(?:^|\\s)(?:${test})(\\d+)/${card}/(\\d+)\\s*$`, 'i'));
				if (!found) continue;
				// Há modelos com 40GE em dois tipos de porta: vale o que tem esse número. O número do meio é a placa: nos Huawei, 0 é o próprio equipamento.
				const at = {unit: +found[1], id: type + +found[2]};
				if (drawn.has(at.id)) return at;
				other ??= at;
			}
		}
		return other;
	};

	/* Número da fonte ou do ventilador no nome do item: "POWER Card 0/PWR2" é a 2 e "Fonte 0/5" é a 5. */
	const partNumber = ({name, kind}) => {
		const words = kind === 'fan' ? 'fan|ventilador|ventoinha|cooler' : 'pwr|psu|power|fonte';
		const near = [...name.matchAll(new RegExp(`(?:${words})\\D{0,10}?(?:\\d+/)*(\\d+)`, 'gi'))].pop();
		const first = near || name.match(/(\d+)(?!.*\d)/);
		return first ? +first[1] : null;
	};

	/* Itens de uma peça. Os números do Zabbix podem começar em 0 ou pular: vale a ordem. */
	const partItems = (parts, kind, n, count) => {
		const own = parts.filter((part) => part.kind === kind);
		// Uma peça só, como a bandeja com dois ventiladores do S6720-EI: é tudo dela.
		if (count === 1) return {items: own, shared: []};
		const numbers = [...new Set(own.map(partNumber).filter((one) => one !== null))].sort((a, b) => a - b);
		const at = numbers.every((one) => one >= 1 && one <= count) ? n : numbers[n - 1];
		const items = own.filter((part) => partNumber(part) === at && at !== undefined);
		return {items, shared: own.filter((part) => partNumber(part) === null)};
	};

	/* Lê "normal", "abnormal", "not supply"... O ruim vem antes: "abnormal" contém "normal". */
	const health = (items) => {
		if (items.some(({problems}) => problems.length)) return 'down';
		const words = items.map(({value}) => String(value ?? '').toLowerCase());
		if (words.some((word) => /abnormal|anormal|fail|falha|fault|not ?suppl|notsupply|absent|ausente|sem fornecer|sem energia|n[ãa]o fornec|\bdown\b|alarm|critical|unregist/.test(word))) return 'down';
		return words.some((word) => /^(normal|ok|up|on|suppl(y|ied)|fornecendo|presente?|registered|active|ativ[oa]|good|running)\b/.test(word)) ? 'ok' : null;
	};

	/* Situação de uma peça do desenho. Entrada de reserva sem energia não é defeito, a não ser que haja alerta. */
	const partHealth = (slot, items) => {
		const now = health(items);
		return now === 'down' && slot?.spare && !items.some(({problems}) => problems.length) ? null : now;
	};

	/* Contorno de uma peça, do centro. O conector de rede tem o encaixe da trava, para cima ou para baixo. */
	const outline = (slot, w, h, top) => {
		const x = w / 2, y = h / 2, k = top ? 1 : -1;
		return slot.shape !== 'rj45' ? [[-x, -y], [x, -y], [x, y], [-x, y]]
			: [[-x, -y * k], [x, -y * k], [x, y * .35 * k], [x * .62, y * .35 * k], [x * .62, y * .7 * k], [x * .34, y * .7 * k], [x * .34, y * k],
				[-x * .34, y * k], [-x * .34, y * .7 * k], [-x * .62, y * .7 * k], [-x * .62, y * .35 * k], [-x, y * .35 * k]];
	};
	const isTop = ({box}) => box[2] + box[3] > -.4;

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
	const painter = (T, width, height) => {
		const S = 90, canvas = document.createElement('canvas'), c = canvas.getContext('2d');
		canvas.width = Math.round(width * S);
		canvas.height = Math.round(height * S);
		const X = (x) => (x + width / 2) * S, Y = (y) => (height / 2 - y) * S;
		const p = {
			path: (points, color, line) => {
				c.beginPath();
				points.forEach(([x, y], i) => c[i ? 'lineTo' : 'moveTo'](X(x), Y(y)));
				c.closePath();
				if (color) { c.fillStyle = color; c.fill(); }
				if (line) { c.strokeStyle = line; c.lineWidth = .05 * S; c.stroke(); }
			},
			rect: (x0, x1, y0, y1, color, line) => p.path([[x0, y0], [x1, y0], [x1, y1], [x0, y1]], color, line),
			dot: (x, y, r, color, line) => { c.beginPath(); c.arc(X(x), Y(y), r * S, 0, 7); c.fillStyle = color; c.fill(); if (line) { c.strokeStyle = line; c.lineWidth = .05 * S; c.stroke(); } },
			text: (words, x, y, size, color = '#222', align = 'left', bold = false) => { c.font = `${bold ? 'bold ' : ''}${size * S}px Arial, sans-serif`; c.textAlign = align; c.textBaseline = 'middle'; c.fillStyle = color; c.fillText(words, X(x), Y(y)); },
			hex: (x, y, r, color) => p.path([0, 1, 2, 3, 4, 5].map((k) => [x + r * Math.sin(k * Math.PI / 3), y + r * Math.cos(k * Math.PI / 3)]), color),
			// Grade de colmeia com o canto de cima cortado, como nos módulos da Huawei.
			vent: (x0, x1, y0, y1, r, color, cell = '#0b0b0c', cut = .9) => {
				const edge = [[x0, y0], [x1, y0], [x1, y1], [x0 + cut, y1], [x0, y1 - cut]];
				p.path(edge, color);
				c.save();
				c.beginPath();
				edge.forEach(([x, y], i) => c[i ? 'lineTo' : 'moveTo'](X(x), Y(y)));
				c.clip();
				const dx = r * 2.02, dy = r * 1.75;
				for (let j = 0; y0 + j * dy < y1 + r; j++) for (let x = x0 + (j % 2 ? dx / 2 : 0); x < x1 + r; x += dx) p.hex(x, y0 + j * dy, r * .9, cell);
				c.restore();
				p.path(edge, null, '#77797b');
			},
			screw: (x, y, r = .32) => { p.dot(x, y, r, '#17181a', '#5b5d60'); p.rect(x - r * .6, x + r * .6, y - .04, y + .04, '#777'); p.rect(x - .04, x + .04, y - r * .6, y + r * .6, '#777'); },
			// Conector de rede: a trava fica para cima ou para baixo.
			rj45: (x0, x1, y0, y1, up) => {
				p.rect(x0, x1, y0, y1, '#d8dadb', '#8b8e90');
				const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, w = (x1 - x0) * .4, h = (y1 - y0) * .4, k = up ? 1 : -1;
				p.path([[-w, -h * k], [w, -h * k], [w, h * .3 * k], [w * .5, h * .3 * k], [w * .5, h * k], [-w * .5, h * k], [-w * .5, h * .3 * k], [-w, h * .3 * k]].map(([x, y]) => [cx + x, cy + y]), '#111');
				for (let i = 0; i < 8; i++) { const x = cx - w * .7 + i * w * .2; p.rect(x - .02, x + .02, cy - h * k, cy - h * .55 * k, '#b98a3c'); }
			},
			usb: (x0, x1, y0, y1) => { p.rect(x0, x1, y0, y1, '#101112', '#b9bcbe'); p.rect(x0 + (x1 - x0) * .4, x1 - (x1 - x0) * .2, y0 + .15, y1 - .15, '#e8eaeb'); },
			map: () => { const map = new T.CanvasTexture(canvas); map.colorSpace = T.SRGBColorSpace; map.anisotropy = 8; return map; }
		};
		return p;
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
			back: (p) => {
				p.rect(-22.1, 22.1, -2.18, 2.18, '#2b2b2d');
				const power = (x) => {
					p.rect(x, x + 10.45, -2.1, 2.1, '#303032', '#141415');
					p.screw(x + .82, 1.45);
					p.text('STATUS', x + 1.35, 1.5, .26, '#ddd');
					p.dot(x + 1.9, 1, .1, '#8d9092');
					p.vent(x + 2.16, x + 5.85, -1.6, 1.6, .27, '#5b5d60');
					p.rect(x + 6.05, x + 9.5, -1.55, 1.55, '#3b3b3e', '#8b8e90');
					p.rect(x + 6.5, x + 7.25, -.95, .95, '#1a1a1c', '#66686b');
					p.path([[x + 7.55, -1.25], [x + 9.25, -1.25], [x + 9.25, .75], [x + 8.8, 1.25], [x + 7.55, 1.25]], '#0d0d0e', '#5b5d60');
					for (const [a, b] of [[8.1, .7], [8.6, 0], [8.1, -.7]]) p.rect(x + a, x + a + .45, b - .1, b + .1, '#e4e6e7');
					p.dot(x + 9.95, 0, .24, '#0c0c0d', '#55575a');
					p.text('PAC-600WA-B', x + .6, -1.86, .3, '#eee');
					p.text('~100-240V;50/60 Hz;8A', x + 6, -1.86, .24, '#ddd');
				};
				const fan = (x) => {
					p.rect(x, x + 9.3, -2.1, 2.1, '#303032', '#141415');
					p.screw(x + .4, 1.45);
					p.text('STATUS', x + .85, 1.5, .24, '#ddd');
					p.vent(x + 1.5, x + 8.75, -1.6, 1.6, .27, '#5b5d60');
					p.text('FAN-40HA-B', x + .25, -1.86, .28, '#eee');
				};
				power(-22.05); fan(-11.6); fan(2.13); power(11.5);
				p.rect(-1.8, -.2, 1.25, 1.62, '#f3b9b3');
				p.text('CONSOLE', -1, 1.43, .24, '#7a2018', 'center');
				p.rj45(-1.75, -.25, .02, 1.2, true);
				p.rj45(-1.75, -.25, -1.2, -.02, false);
				p.rect(-1.8, -.2, -1.62, -1.25, '#f3b9b3');
				p.text('ETH', -1, -1.43, .24, '#7a2018', 'center');
				p.text('HUAWEI', 1.95, 1.8, .3, '#fff', 'right', true);
				[['SYS', 1.3], ['MST', .85]].forEach(([word, y]) => { p.text(word, .95, y, .22, '#ddd'); p.dot(1.75, y, .08, '#8d9092'); });
				[['ACT', .3], ['L/A', -.4], ['ID', -.95]].forEach(([word, y]) => p.text(word, .1, y, .2, '#ddd'));
				p.usb(1.05, 1.6, -1.3, .1);
				p.text('◀PWR1 FAN1', -1.95, -1.88, .22, '#ddd');
				p.text('FAN2 PWR2▶', 2, -1.88, .22, '#ddd', 'right');
			}
		},
		'S6720-54C-EI-48S-DC': {
			height: 4.44, depth: 42.47,
			// Grupos de 12 portas: o bloco de 8 duas vezes, com duas colunas uma sobre a outra.
			cages: [...[0, 1, 2, 3].flatMap((i) => [0, 2].map((k) => ['optical_interface_12', 9.478 - 20.2 + i * 8.83 + k * 5.79 / 4])), ['optical_ports_12-40GE', 15.93 - 14.135]],
			holes: [...[0, 1, 2, 3].map((i) => [-20.2 + i * 8.83, -11.515 + i * 8.83]), [15.93, 17.911]],
			front: (p) => {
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
				p.rj45(18.45, 19.9, -.13, .98, true);
				p.rj45(18.45, 19.9, -1.3, -.19, false);
				p.rect(18.4, 19.95, -1.7, -1.36, '#f3b9b3');
				p.text('ETH', 19.18, -1.53, .23, '#7a2018', 'center');
				p.text('▼', 20.75, 1, .3, '#222', 'center');
				p.usb(20.4, 21.1, -1.2, .55);
				p.text('USB', 20.75, -1.55, .24, '#222', 'center');
			},
			handles: [-3.8, 15.2],
			back: (p) => {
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
				p.screw(-18.2, 0);
				p.screw(-9.15, 0);
				p.rect(-8.7, 1.32, -2.05, 2.05, '#303032', '#141415');
				p.text('STATUS', -8.15, 1.55, .27, '#ddd');
				p.dot(-7.6, 1, .12, '#8d9092');
				p.vent(-7.28, -.23, -1.65, 1.55, .2, '#5b5d60');
				for (const x of [-5.84, -1.75]) {
					p.dot(x, 0, 1.08, '#d4d6d7', '#222');
					p.rect(x + .05, x + .5, -.95, .95, '#b89a63');
					for (let j = -5; j < 6; j++) for (let i = -5; i < 6; i++) { const a = (i + (j % 2 ? .5 : 0)) * .4, b = j * .35; if (Math.hypot(a, b) < 1.15) p.path([0, 1, 2, 3, 4, 5].map((k) => [x + a + .23 * Math.sin(k * Math.PI / 3), b + .23 * Math.cos(k * Math.PI / 3)]), null, '#26272a'); }
				}
				p.text('FAN-060B-B', -8.5, -1.83, .32, '#eee');
				p.screw(.72, 0);
				p.rect(11.37, 22.05, -2.05, 2.05, '#303032', '#141415');
				p.screw(11.75, 1.5);
				p.text('STATUS', 12.25, 1.55, .27, '#ddd');
				p.dot(12.8, 1, .12, '#8d9092');
				p.vent(13.07, 16.8, -1.6, 1.6, .3, '#c3c6c8');
				p.text('PDC-350WA-B', 11.6, -1.83, .32, '#eee');
				p.rect(18.85, 20.05, -1.6, 1.15, '#161618', '#77797b');
				for (const y of [-.9, .45]) { p.rect(19, 19.9, y - .5, y + .5, '#050506', '#444'); p.rect(19.15, 19.75, y - .28, y - .2, '#e4e6e7'); }
				p.text('RTN(+)', 20.25, .45, .27, '#ddd');
				p.text('NEG(-)', 20.25, -.9, .27, '#ddd');
				p.text('-48V~-60V;11A', 18, -1.84, .26, '#ddd');
			}
		},
		// Datacom, pelas fotos do fabricante. Os conectores de rede e os SFP são vazados.
		'DM4370': {
			width: 19.1, height: 4.38, depth: 18.9, columns: [1.09, 3, 4.9, 6.8],
			cages: [], handles: [],
			holes: [.29, 2.2, 4.1, 6].map((x) => [x + .08, x + 1.52]),
			jacks: [[-7.27, -6, .01, 1.1, true], [-7.27, -6, -1.4, -.31, false], [-3.17, -1.76, .02, 1.1, true], [-1.5, -.09, .02, 1.1, true], [-3.17, -1.76, -1.4, -.32, false], [-1.5, -.09, -1.4, -.32, false]],
			front: (p) => {
				const white = '#e6e8e9', metal = '#aaa59f';
				p.rect(-9.55, 9.55, -2.19, 2.19, '#2d2e30');
				p.rect(-9.55, 9.55, 2.02, 2.19, '#1f2022');
				p.rect(-9.55, 9.55, -2.19, -2.02, '#b9bec2');
				for (let x = -9.3; x < 9.3; x += .72) p.rect(x, x + .46, -2.14, -2.04, '#26272a');
				p.text('DATACOM', -9, 1.66, .4, white);
				p.text('DM4370 4GT+4GX+4XS', -6.5, 1.63, .27, white);
				p.rect(-7.5, -5.77, -1.47, 1.18, metal, '#d8dadb');
				p.rect(-3.37, .11, -1.47, 1.18, metal, '#d8dadb');
				// Luzes de cada conector: amarela à esquerda e verde à direita.
				for (const [x0, x1] of [[-7.45, -5.82], [-3.32, -1.63], [-1.63, .06]]) for (const y of [1.0, -1.29]) { p.rect(x0 + .03, x0 + .22, y - .09, y + .09, '#c9a92c'); p.rect(x1 - .22, x1 - .03, y - .09, y + .09, '#3f9e55'); }
				p.text('MGMT', -6.63, 1.34, .22, white, 'center');
				p.text('CONSOLE', -6.63, -1.66, .22, white, 'center');
				p.text('PWR', -8.1, -1.05, .22, white, 'center');
				p.text('ALARM', -5.07, -.85, .22, white, 'center');
				p.text('FAIL', -5.07, -1.07, .22, white, 'center');
				for (const x of [-8.1, -5.07]) p.rect(x - .09, x + .09, -1.48, -1.3, '#8d8f88', '#111');
				p.rect(-4.32, -3.72, -.75, -.72, white);
				p.dot(-4.32, -.735, .06, white);
				p.path([[-3.72, -.66], [-3.58, -.735], [-3.72, -.81]], white);
				p.path([[-4.45, -1.02], [-3.6, -1.02], [-3.6, -1.3], [-3.75, -1.47], [-4.3, -1.47], [-4.45, -1.3]], '#0d0d0e', '#c4c7c9');
				p.rect(-4.28, -3.77, -1.24, -1.14, '#6d7073');
				p.text('CONSOLE', -4.03, -1.66, .2, white, 'center');
				[[-2.46, 1, 2], [-.8, 3, 4], [1.09, 5, 6], [3, 7, 8], [4.9, 1, 2], [6.8, 3, 4]].forEach(([x, low, high]) => { p.text(String(high), x, 1.33, .22, white, 'center'); p.text(String(low), x, -1.63, .22, white, 'center'); });
				for (const x of [.29, 2.2, 4.1, 6]) p.rect(x, x + 1.6, -1.46, 1.16, '#8f8b84', '#d8dadb');
				for (const [x0, x1, x, word] of [[-3.37, 3.8, .24, 'GE'], [4.1, 7.6, 5.85, '10GE']]) { p.rect(x0, x1, -1.89, -1.86, white); p.rect(x - .32, x + .32, -1.97, -1.78, '#2d2e30'); p.text(word, x, -1.875, .2, white, 'center'); }
				for (let i = 0; i < 5; i++) p.rect(7.83, 8.88, 1.38 - i * .5, 1.69 - i * .5, '#070708', '#d8dadb');
				for (const x of [-8.83, 8.78]) { p.path([[x - .38, -1.75], [x + .38, -1.75], [x, -1.08]], '#2d2e30', white); p.dot(x, -1.52, .1, white); p.rect(x - .2, x + .2, -1.54, -1.5, white); }
			},
			side: (p, depth) => {
				p.rect(-depth / 2, depth / 2, -2.19, 2.19, '#323336');
				for (let j = 0; j < 5; j++) for (let i = 0; i < 13; i++) p.dot(-2.6 + i * .72 + (j % 2 ? .36 : 0), 1.15 - j * .55, .13, '#050506');
				for (const x of [-6.6, 7.9]) p.screw(x, -1.2, .22);
			},
			back: (p) => {
				p.rect(-9.55, 9.55, -2.19, 2.19, '#3a3a3c');
				p.rect(-9.55, 9.55, -2.19, -2.08, '#b9bec2');
				const cells = [];
				for (let i = 0; i < 6; i++) for (let j = 0; j < 6; j++) if (!([0, 5].includes(i) && [0, 5].includes(j))) cells.push([-4.93 + i * .595, 1.84 - j * .595]);
				for (const [x, y] of cells) p.rect(x, x + .55, y - .55, y, '#0a0a0b');
				p.dot(-3.16, .07, .92, '#dfe2e3', '#555');
				p.rect(-3.35, -3.1, -.82, .96, '#2f9e57');
				for (let i = 1; i < 6; i++) { p.rect(-4.95 + i * .595 - .025, -4.95 + i * .595 + .025, -1.71, 1.84, '#3a3a3c'); p.rect(-4.93, -1.38, 1.84 - i * .595 + .02, 1.84 - i * .595 + .07, '#3a3a3c'); }
				p.rect(2.76, 3.72, -1.42, -.25, '#151517', '#08080a');
				p.dot(3.22, -.75, .3, '#050506', '#55575a');
				p.dot(3.22, -.75, .1, '#b7a274');
				p.path([[4.65, 1.4], [7.45, 1.4], [7.7, 1.15], [7.7, -.75], [7.45, -1], [4.65, -1], [4.4, -.75], [4.4, 1.15]], '#17181a', '#08080a');
				p.path([[5.15, 1.05], [6.95, 1.05], [7.35, .65], [7.35, -.65], [4.75, -.65], [4.75, .65]], '#060607', '#3d3f42');
				for (const [x, y] of [[5.1, -.1], [5.92, .32], [6.6, -.1]]) p.rect(x, x + .18, y, y + .42, '#d9dcde');
			}
		}
	};

	const chassis = (T, source, {cages, holes, width = 44.2, height, depth, front, back, side, handles, columns = [], jacks = []}) => {
		const W = width, H = height, group = new T.Group(), rear = FRONT - depth;
		const add = (geometry, material, x = 0, y = 0, z = 0) => { const mesh = new T.Mesh(geometry, material); mesh.position.set(x, y, z); group.add(mesh); return mesh; };
		const shell = new T.MeshStandardMaterial({color: '#3a3c3f', roughness: .55, metalness: .25}), none = new T.MeshBasicMaterial({visible: false});
		add(new T.BoxGeometry(W, H, depth), [shell, shell, shell, shell, none, none], 0, 0, FRONT - depth / 2);
		// Por dentro é escuro: sem isto, dava para ver o fundo da janela através das portas.
		add(new T.BoxGeometry(W - .1, H - .1, FRONT - 14.8), new T.MeshBasicMaterial({color: '#0d0d0e', side: T.BackSide}), 0, 0, (FRONT + 14.8) / 2 - .02);

		// A frente é vazada onde ficam as portas.
		const box = (x0, x1, y0, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]].map((point) => new T.Vector2(...point));
		const face = new T.Shape(box(-W / 2, W / 2, -H / 2, H / 2));
		for (const [x0, x1] of holes) face.holes.push(new T.Path(box(x0 + .04, x1 - .04, -1.42, 1.08).reverse()));
		// Conector de rede: furo com o encaixe da trava, uma caixa escura atrás e os contatos dourados.
		for (const [x0, x1, y0, y1, up] of jacks) {
			const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, w = x1 - x0, h = y1 - y0;
			face.holes.push(new T.Path(outline({shape: 'rj45'}, w, h, up).map(([x, y]) => new T.Vector2(cx + x, cy + y)).reverse()));
			add(new T.BoxGeometry(w, h, 1.4), new T.MeshStandardMaterial({color: '#2b2d30', side: T.BackSide, roughness: .9}), cx, cy, FRONT - .7);
			const gold = new T.MeshStandardMaterial({color: '#c79a45', roughness: .5});
			for (let i = 0; i < 8; i++) add(new T.BoxGeometry(.04, .04, .9), gold, cx + (i - 3.5) * w * .085, cy - h * .38 * (up ? 1 : -1), FRONT - .75);
		}
		const plate = new T.ShapeGeometry(face), {position, uv} = plate.attributes;
		for (let i = 0; i < position.count; i++) uv.setXY(i, position.getX(i) / W + .5, position.getY(i) / H + .5);
		const drawn = (draw, wide = W) => { const p = painter(T, wide, H); draw(p, wide); return new T.MeshStandardMaterial({map: p.map(), roughness: .7}); };
		add(plate, drawn(front), 0, 0, FRONT);
		add(new T.PlaneGeometry(W, H), drawn(back), 0, 0, rear).rotation.y = Math.PI;
		if (side) add(new T.PlaneGeometry(depth, H), drawn(side, depth), -W / 2 - .01, 0, FRONT - depth / 2).rotation.y = -Math.PI / 2;

		source.updateMatrixWorld(true);
		for (const [name, x] of cages) {
			const from = source.getObjectByName(name), cage = from.clone();
			from.matrixWorld.decompose(cage.position, cage.quaternion, cage.scale);
			cage.position.x += x;
			group.add(cage);
		}
		// Uma coluna só, com duas portas, recortada do bloco de oito.
		if (columns.length) {
			const from = source.getObjectByName('optical_interface_12'), whole = from.geometry.toNonIndexed(), at = whole.attributes.position, x0 = -9.478, x1 = x0 + 5.79 / 4, keep = [], shade = [];
			for (let i = 0, v = new T.Vector3(); i < at.count; i += 3) {
				if ([0, 1, 2].every((j) => { const {x} = v.fromBufferAttribute(at, i + j).applyMatrix4(from.matrixWorld); return x > x0 - .05 && x < x1 + .05; })) keep.push(i, i + 1, i + 2);
			}
			// As chapas de dentro ficam escuras, como na foto.
			for (let k = 0, v = new T.Vector3(); k < keep.length; k += 3) {
				const inside = [0, 1, 2].some((n) => v.fromBufferAttribute(at, keep[k + n]).applyMatrix4(from.matrixWorld).z < FRONT - 1);
				shade.push(...Array(9).fill(inside ? .12 : 1));
			}
			const part = new T.BufferGeometry();
			for (const [name, all] of Object.entries(whole.attributes)) part.setAttribute(name, new T.Float32BufferAttribute(keep.flatMap((k) => Array.from({length: all.itemSize}, (none, n) => all.getComponent(k, n))), all.itemSize));
			part.setAttribute('color', new T.Float32BufferAttribute(shade, 3));
			const look = from.material.clone();
			look.vertexColors = true;
			for (const x of columns) {
				const cage = add(part, look);
				from.matrixWorld.decompose(cage.position, cage.quaternion, cage.scale);
				cage.position.x += x - (x0 + x1) / 2;
			}
		}
		const metal = new T.MeshStandardMaterial({color: '#d3d6d8', roughness: .35, metalness: .3});
		for (const x of handles) {
			add(new T.CylinderGeometry(.19, .19, 3, 16), metal, -x, 0, rear - 1.7);
			for (const y of [-1.4, 1.4]) add(new T.CylinderGeometry(.17, .17, 1.7, 12), metal, -x, y, rear - .85).rotation.x = Math.PI / 2;
		}
		return group;
	};

	const COLORS = {ok: '#1fc95a', high: '#f0b000', down: '#e02f2f', select: '#1a8cff'};

	class View {
		constructor(box, model, name, {lib, models}, on) {
			Object.assign(this, {box, model, name, lib, models, on, dead: false, slots: new Map()});
		}

		async load(progress) {
			const url = (path) => new URL(path, location.href).href, lib = url(this.lib);
			const [T, {GLTFLoader}, {OrbitControls}] = await Promise.all(['three.module.js', 'GLTFLoader.js', 'OrbitControls.js'].map((file) => import(lib + file)));
			if (this.dead) return;
			let device = this.model.size ? build(T, this.model) : (await new GLTFLoader().loadAsync(url(this.models + (this.model.file || this.name) + '.glb'), ({loaded, total}) => total && progress?.(loaded / total))).scene;
			if (this.model.print) adapt(T, device, this.model);
			if (CHASSIS[this.name]) device = chassis(T, device, CHASSIS[this.name]);
			this.device = device;
			this.T = T;
			if (this.dead) { this.free(); return; }
			this.renderer = new T.WebGLRenderer({antialias: true, alpha: true});
			this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
			this.scene = new T.Scene();
			// As luzes e a câmera que vêm no arquivo são da página da Huawei.
			const extra = [];
			device.traverse((node) => (node.isLight || node.isCamera) && extra.push(node));
			for (const node of extra) node.removeFromParent();
			this.scene.add(device, new T.HemisphereLight('#ffffff', '#999999', 2.2));
			for (const z of [3, -3]) {
				const light = new T.DirectionalLight('#ffffff', 2);
				light.position.set(z / 3, 2, z);
				this.scene.add(light);
			}
			const bounds = new T.Box3().setFromObject(device);
			this.center = bounds.getCenter(new T.Vector3());
			this.size = bounds.getSize(new T.Vector3());
			for (const slot of slots(this.model)) this.addSlot(slot);
			this.camera = new T.PerspectiveCamera(20, 2, 1, 2000);
			const canvas = this.renderer.domElement;
			this.box.append(canvas);
			this.controls = new OrbitControls(this.camera, canvas);
			this.controls.target.copy(this.center);
			this.controls.addEventListener('change', () => this.draw());
			this.controls.addEventListener('start', () => { cancelAnimationFrame(this.turning); });
			this.resizer = new ResizeObserver(() => this.resize());
			this.resizer.observe(this.box);
			this.resize();
			this.face('front', false);

			let from = null;
			canvas.addEventListener('pointerdown', (e) => { from = [e.clientX, e.clientY]; });
			canvas.addEventListener('pointerup', (e) => {
				// Girar também termina em "soltar": só conta como clique se o mouse quase não andou.
				if (from && Math.hypot(e.clientX - from[0], e.clientY - from[1]) < 5) this.on.pick(this.at(e));
				from = null;
			});
			canvas.addEventListener('pointermove', (e) => {
				const id = e.buttons ? null : this.at(e);
				canvas.style.cursor = id ? 'pointer' : 'grab';
				this.hover(id, e);
			});
			canvas.addEventListener('pointerleave', (e) => this.hover(null, e));
		}

		addSlot(slot) {
			const {T} = this, [x0, x1, y0, y1, z] = slot.box, w = x1 - x0, h = y1 - y0;
			const points = (k) => outline(slot, w, h, isTop(slot)).map(([x, y]) => new T.Vector2(x + Math.sign(x) * k, y + Math.sign(y) * k));
			// Atrás a cor fica no painel e aparece por cima das alças, que saem dele.
			const plane = new T.ShapeGeometry(new T.Shape(points(0))), mesh = new T.Mesh(plane, new T.MeshBasicMaterial({transparent: true, opacity: 0, depthWrite: false, depthTest: slot.side !== 'back'}));
			mesh.position.set((x0 + x1) / 2, (y0 + y1) / 2, z);
			if (slot.side === 'back') mesh.rotation.y = Math.PI;
			mesh.userData.id = slot.id;
			// Moldura da peça escolhida, grossa o bastante para aparecer de longe.
			const t = .12, ring = new T.Shape(points(t));
			ring.holes.push(new T.Path(points(0).reverse()));
			const frame = new T.Mesh(new T.ShapeGeometry(ring), new T.MeshBasicMaterial({color: COLORS.select, transparent: true, depthTest: slot.side !== 'back'}));
			frame.position.z = .02;
			frame.visible = false;
			mesh.add(frame);
			this.scene.add(mesh);
			this.slots.set(slot.id, {...slot, mesh, frame});
		}

		/* states: peça => ok, high, down ou nada. */
		paint(states, selected) {
			for (const [id, {type, mesh}] of this.slots) {
				const color = COLORS[states.get(id)];
				if (color) mesh.material.color.set(color);
				// Fonte e ventilador normais ficam como são: só ganham cor quando há problema.
				mesh.material.opacity = !color ? 0 : isPort(type) ? .82 : states.get(id) === 'ok' ? 0 : .3;
			}
			this.selected = selected;
			this.outline();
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
			// Um pouco acima do meio: embaixo fica a legenda, e em cima sobra o vazio da tampa.
			this.camera.setViewOffset(w, h, 0, Math.round(h * .1), w, h);
			const half = Math.tan(this.camera.fov * Math.PI / 360);
			const before = this.far;
			this.far = Math.max(this.size.x / 2 / (half * this.camera.aspect), this.size.y * .8 / half) * 1.06 + this.size.z / 2;
			this.controls.minDistance = this.size.z / 2 + 8;
			this.controls.maxDistance = this.far * 2;
			// Ao mudar a janela, mantém o ângulo e a aproximação de antes.
			if (before) this.camera.position.sub(this.controls.target).multiplyScalar(this.far / before).add(this.controls.target);
			this.controls.update();
			this.draw();
		}

		/* Vira para a frente ou para trás, com giro curto. */
		face(side, smooth = true) {
			cancelAnimationFrame(this.turning);
			const {T} = this, start = new T.Spherical().setFromVector3(this.camera.position.clone().sub(this.controls.target));
			const end = {theta: side === 'back' ? Math.PI : 0, phi: Math.PI / 2 - .12, radius: this.far}, from = this.controls.target.clone();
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
				if (!this.dead) this.renderer.render(this.scene, this.camera);
			});
		}

		free() {
			(this.scene || this.device)?.traverse((node) => {
				node.geometry?.dispose();
				for (const material of [node.material || []].flat()) {
					for (const value of Object.values(material)) if (value?.isTexture) value.dispose();
					material.dispose();
				}
			});
		}

		close() {
			this.dead = true;
			cancelAnimationFrame(this.turning);
			this.resizer?.disconnect();
			this.controls?.dispose();
			this.free();
			this.renderer?.dispose();
			this.renderer?.forceContextLoss();
			this.renderer?.domElement.remove();
		}
	}

	const guess = (text) => Object.keys(MODELS).find((name) => MODELS[name].match.test(text || '')) || null;

	window.BbDevice = {MODELS, PORTS, PARTS, View, slots, isPort, portOf, partItems, health, partHealth, guess};
})();
