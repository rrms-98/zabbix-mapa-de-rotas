'use strict';

/* Equipamento em 3D: posição das portas, fontes e ventiladores de cada modelo e o desenho. */
(function () {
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
			parts: [
				{type: 'M', n: 1, side: 'back', box: [16.43, 17.98, -1.4, -.2, -20.85]},
				{type: 'fan', n: 1, side: 'back', box: [10.35, 14.35, -2.05, 1.9, -23]},
				{type: 'fan', n: 2, side: 'back', box: [6.15, 10.15, -2.05, 1.9, -23]},
				{type: 'fan', n: 3, side: 'back', box: [1.95, 5.95, -2.05, 1.9, -23]},
				{type: 'fan', n: 4, side: 'back', box: [-2.3, 1.75, -2.05, 1.9, -23]},
				{type: 'power', n: 1, side: 'back', box: [-11.8, -2.75, -2.05, 1.9, -23.05]},
				{type: 'power', n: 2, side: 'back', box: [-21.45, -12.4, -2.05, 1.9, -23.05]}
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
		for (const text of [String(port.port ?? ''), String(port.label ?? '').split('(')[0]]) {
			for (const type of new Set(slots(model).map((slot) => slot.type).filter(isPort))) {
				const {plain, test} = PORTS[type];
				if (plain) {
					const number = text.trim().match(plain);
					if (number) return {unit: 0, id: type + +number[1]};
					continue;
				}
				const found = text.match(new RegExp(`(?:^|\\s)(?:${test})(\\d+)/\\d+/(\\d+)\\s*$`, 'i'));
				if (found) return {unit: +found[1], id: type + +found[2]};
			}
		}
		return null;
	};

	/* Número da fonte ou do ventilador no nome do item: "POWER Card 0/PWR2" é a 2. */
	const partNumber = ({name, kind}) => {
		const words = kind === 'fan' ? 'fan|ventilador|ventoinha|cooler' : 'pwr|psu|power|fonte';
		const near = [...name.matchAll(new RegExp(`(?:${words})\\D{0,10}?(\\d+)`, 'gi'))].pop();
		const first = near || name.match(/(\d+)(?!.*\d)/);
		return first ? +first[1] : null;
	};

	/* Itens de uma peça. Os números do Zabbix podem começar em 0 ou pular: vale a ordem. */
	const partItems = (parts, kind, n, count) => {
		const own = parts.filter((part) => part.kind === kind), numbers = [...new Set(own.map(partNumber).filter((one) => one !== null))].sort((a, b) => a - b);
		const at = numbers.every((one) => one >= 1 && one <= count) ? n : numbers[n - 1];
		const items = own.filter((part) => partNumber(part) === at && at !== undefined);
		return {items, shared: own.filter((part) => partNumber(part) === null)};
	};

	/* Lê "normal", "abnormal", "not supply"... O ruim vem antes: "abnormal" contém "normal". */
	const health = (items) => {
		if (items.some(({problems}) => problems.length)) return 'down';
		const words = items.map(({value}) => String(value ?? '').toLowerCase());
		if (words.some((word) => /abnormal|anormal|fail|falha|fault|not ?suppl|notsupply|absent|ausente|\bdown\b|alarm|critical|unregist/.test(word))) return 'down';
		return words.some((word) => /^(normal|ok|up|on|suppl(y|ied)|present|registered|active|ativ[oa]|good|running)\b/.test(word)) ? 'ok' : null;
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

	const COLORS = {ok: '#1fc95a', high: '#f0b000', down: '#e02f2f', select: '#1a8cff'};

	class View {
		constructor(box, model, name, {lib, models}, on) {
			Object.assign(this, {box, model, name, lib, models, on, dead: false, slots: new Map()});
		}

		async load(progress) {
			const url = (path) => new URL(path, location.href).href, lib = url(this.lib);
			const [T, {GLTFLoader}, {OrbitControls}] = await Promise.all(['three.module.js', 'GLTFLoader.js', 'OrbitControls.js'].map((file) => import(lib + file)));
			if (this.dead) return;
			const device = this.model.size ? build(T, this.model) : (await new GLTFLoader().loadAsync(url(this.models + this.name + '.glb'), ({loaded, total}) => total && progress?.(loaded / total))).scene;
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
				this.on.hover(id, e);
			});
			canvas.addEventListener('pointerleave', (e) => this.on.hover(null, e));
		}

		addSlot(slot) {
			const {T} = this, [x0, x1, y0, y1, z] = slot.box, w = x1 - x0, h = y1 - y0;
			const points = (k) => outline(slot, w, h, isTop(slot)).map(([x, y]) => new T.Vector2(x + Math.sign(x) * k, y + Math.sign(y) * k));
			const plane = new T.ShapeGeometry(new T.Shape(points(0))), mesh = new T.Mesh(plane, new T.MeshBasicMaterial({transparent: true, opacity: 0, depthWrite: false}));
			mesh.position.set((x0 + x1) / 2, (y0 + y1) / 2, z);
			if (slot.side === 'back') mesh.rotation.y = Math.PI;
			mesh.userData.id = slot.id;
			// Moldura da peça escolhida, grossa o bastante para aparecer de longe.
			const t = .12, ring = new T.Shape(points(t));
			ring.holes.push(new T.Path(points(0).reverse()));
			const frame = new T.Mesh(new T.ShapeGeometry(ring), new T.MeshBasicMaterial({color: COLORS.select}));
			frame.position.z = .02;
			frame.visible = false;
			mesh.add(frame);
			this.scene.add(mesh);
			this.slots.set(slot.id, {...slot, mesh, frame});
		}

		/* states: peça => ok, high, down ou nada. */
		paint(states, selected) {
			for (const [id, {type, mesh, frame}] of this.slots) {
				const color = COLORS[states.get(id)];
				if (color) mesh.material.color.set(color);
				mesh.material.opacity = color ? isPort(type) ? .82 : .3 : 0;
				frame.visible = id === selected;
			}
			this.draw();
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
			this.camera.updateProjectionMatrix();
			const half = Math.tan(this.camera.fov * Math.PI / 360);
			const before = this.far;
			this.far = Math.max(this.size.x / 2 / (half * this.camera.aspect), this.size.y * 1.1 / half) * 1.06 + this.size.z / 2;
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

	window.BbDevice = {MODELS, PORTS, PARTS, View, slots, isPort, portOf, partItems, health, guess};
})();
