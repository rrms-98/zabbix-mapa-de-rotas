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

foreach (['bbanim.js', 'bbsound.js', 'bblanes.js', 'bbmenu.js', 'bbchart.js', 'bbfile.js', 'bbmap.js'] as $file) {
	(new CTag('script', true))
		->setAttribute('src', $version($assets.'/js/'.$file))
		->show();
}

(new CScriptTag('new BackboneMap(document.getElementById("bbmap"), '.json_encode($data['config'], JSON_HEX_TAG).');'))
	->show();
