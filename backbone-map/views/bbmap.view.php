<?php

/**
 * @var CView $this
 * @var array $data
 */

$this->addJsFile('leaflet.js');
$this->addJsFile('layout.mode.js');

foreach (['assets/styles/vendors/Leaflet/leaflet.css', 'assets/styles/vendors/Leaflet/Leaflet/leaflet.css'] as $css) {
	if (is_file($css)) {
		$this->addCssFile($css);
		break;
	}
}

$assets = $this->getAssetsPath();
$version = static fn(string $file): string => $file.'?v='.@filemtime($file);

$this->addCssFile($version($assets.'/css/bbmap.css'));
$this->enableLayoutModes();
$web_layout_mode = $this->getLayoutMode();

(new CHtmlPage())
	->setTitle('Mapa de rotas')
	->setWebLayoutMode($web_layout_mode)
	->setControls(
		(new CTag('nav', true, (new CList())->addItem(get_icon('kioskmode', ['mode' => $web_layout_mode]))))
			->setAttribute('aria-label', _('Content controls'))
	)
	->addItem((new CDiv())->setId('bbmap'))
	->show();

foreach (['bbanim.js', 'bbsound.js', 'bblanes.js', 'bbmenu.js', 'bbchart.js', 'bbfile.js', 'bblag.js', 'bbservice.js', 'bbdevice.js', 'bbmap.js'] as $file) {
	(new CTag('script', true))
		->setAttribute('src', $version($assets.'/js/'.$file))
		->show();
}

// Só são baixados por quem escolhe um mapa desenhado no navegador.
$data['config']['vector_js'] = array_map(static fn(string $file): string => $version($assets.'/js/vendor/'.$file),
	['maplibre-gl.js', 'leaflet-maplibre-gl.js']
);

// Desenho 3D dos equipamentos: só é baixado por quem abre um. A pasta leva a versão, então não precisa de "?v=".
$data['config']['device'] = ['lib' => $assets.'/js/vendor/three-0.188.0/', 'models' => $assets.'/models/'];

(new CScriptTag('new BackboneMap(document.getElementById("bbmap"), '.json_encode($data['config'], JSON_HEX_TAG).');'))
	->show();
