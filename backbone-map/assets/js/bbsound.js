'use strict';

/* Sons 8-bit gerados na hora com onda quadrada, triangular e ruído. Melodias próprias, sem arquivos de áudio. */
(function () {
	const DEFAULTS = {down: 'ship', back: 'powerup', high: 'none', lag: 'boss', repeat: 60};

	/* Notas: [frequência ou [de, até], início, duração, onda, força]. Onda "noise" usa a frequência como ritmo do ruído. */
	const run = (notes, step, wave = 'square', force = 1, length = step) => notes.map((note, i) => [note, i * step, length, wave, force]);
	const SOUNDS = {
		ship: {label: 'Alarme de nave', notes: [0, 0.5, 1].flatMap((t) => [[[520, 880], t, 0.22, 'square', 1], [[880, 520], t + 0.22, 0.22, 'square', 1]])},
		boss: {label: 'Chefão chegando', notes: [...[98, 98, 104, 98, 98, 117, 104, 92].map((f, i) => [f, i * 0.17, 0.14, 'square', 1]),
			...[0, 0.34, 0.68, 1.02].map((t) => [900, t, 0.06, 'noise', 0.5])]},
		gameover: {label: 'Fim de jogo', notes: [[494, 0, 0.18, 'square', 1], [415, 0.2, 0.18, 'square', 1], [349, 0.4, 0.18, 'square', 1], [[294, 140], 0.6, 0.7, 'square', 1], [147, 0.6, 0.7, 'triangle', 1]]},
		explosion: {label: 'Explosão', notes: [[[5000, 300], 0, 0.9, 'noise', 1], [[180, 40], 0, 0.5, 'square', 0.6]]},
		hit: {label: 'Dano', notes: [[[620, 110], 0, 0.16, 'square', 1], [2500, 0, 0.1, 'noise', 0.7], [[480, 80], 0.2, 0.2, 'square', 1]]},
		laser: {label: 'Laser', notes: [0, 0.16, 0.32].map((t) => [[1900, 180], t, 0.13, 'square', 0.9])},
		coin: {label: 'Moeda', notes: [[1175, 0, 0.07, 'square', 0.9], [1480, 0.07, 0.07, 'square', 0.9], [1760, 0.14, 0.32, 'square', 0.9]]},
		powerup: {label: 'Power-up', notes: run([294, 370, 440, 587, 370, 466, 587, 740, 440, 587, 740, 880], 0.06)},
		stage: {label: 'Fase concluída', notes: [...run([440, 440, 554, 659], 0.12, 'square', 0.9, 0.1), [880, 0.52, 0.5, 'square', 0.9], [554, 0.52, 0.5, 'square', 0.5], [220, 0, 0.5, 'triangle', 1], [110, 0.52, 0.5, 'triangle', 1]]},
		blip: {label: 'Blip', notes: [[740, 0, 0.06, 'square', 0.9], [988, 0.08, 0.08, 'square', 0.9]]}
	};

	let noise = null;
	const noiseBuffer = (ctx) => {
		if (noise?.sampleRate === ctx.sampleRate) return noise;
		noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
		const data = noise.getChannelData(0);
		for (let i = 0; i < data.length; i++) data[i] = Math.random() < 0.5 ? -1 : 1;
		return noise;
	};

	/* Agenda o som em qualquer contexto de áudio; devolve a duração em segundos. */
	const schedule = (ctx, name, volume, at = ctx.currentTime + 0.02) => {
		const master = ctx.createGain();
		master.gain.value = volume * 0.28;
		master.connect(ctx.destination);
		let end = 0;
		for (const [pitch, start, length, wave, force] of SOUNDS[name].notes) {
			const [from, to] = Array.isArray(pitch) ? pitch : [pitch, pitch];
			const t = at + start, gain = ctx.createGain();
			let source;
			if (wave === 'noise') {
				source = ctx.createBufferSource();
				source.buffer = noiseBuffer(ctx);
				source.loop = true;
				source.playbackRate.setValueAtTime(from / 8000, t);
				source.playbackRate.linearRampToValueAtTime(to / 8000, t + length);
			}
			else {
				source = ctx.createOscillator();
				source.type = wave;
				source.frequency.setValueAtTime(from, t);
				source.frequency.linearRampToValueAtTime(to, t + length);
			}
			gain.gain.setValueAtTime(0, t);
			gain.gain.linearRampToValueAtTime(force, t + 0.005);
			gain.gain.setValueAtTime(force, t + length * 0.6);
			gain.gain.linearRampToValueAtTime(0, t + length);
			source.connect(gain).connect(master);
			source.start(t);
			source.stop(t + length + 0.02);
			end = Math.max(end, start + length);
		}
		return end;
	};

	class RouteSound {
		constructor(onchange) {
			this.on = true;
			this.volume = 0.5;
			try {
				this.on = localStorage.getItem('bbmap.sound') !== '0';
				const volume = parseFloat(localStorage.getItem('bbmap.volume'));
				if (volume >= 0 && volume <= 1) this.volume = volume;
			}
			catch (e) { /* sem armazenamento local */ }

			const Context = window.AudioContext || window.webkitAudioContext;
			this.ctx = Context ? new Context() : null;
			if (!this.ctx) return;
			this.ctx.onstatechange = onchange;
			// O navegador só libera som depois de um clique ou tecla na página.
			const unlock = () => this.ctx.state === 'suspended' && this.ctx.resume();
			for (const name of ['pointerdown', 'keydown']) window.addEventListener(name, unlock, true);
		}

		get blocked() { return !this.ctx || this.ctx.state !== 'running'; }

		save(on, volume) {
			this.on = on;
			this.volume = volume;
			try {
				localStorage.setItem('bbmap.sound', on ? '1' : '0');
				localStorage.setItem('bbmap.volume', String(volume));
			}
			catch (e) { /* sem armazenamento local */ }
		}

		/* Aviso do mapa: respeita o ligado/desligado. Bloqueado não toca, para não sair atrasado depois. */
		play(name) {
			if (this.on && !this.blocked && SOUNDS[name]) schedule(this.ctx, name, this.volume);
		}

		async preview(name, volume) {
			if (!this.ctx || !SOUNDS[name]) return;
			await this.ctx.resume();
			schedule(this.ctx, name, volume);
		}
	}

	RouteSound.DEFAULTS = DEFAULTS;
	RouteSound.SOUNDS = SOUNDS;
	RouteSound.schedule = schedule;
	window.RouteSound = RouteSound;
})();
