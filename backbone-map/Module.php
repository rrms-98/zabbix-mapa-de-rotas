<?php

namespace Modules\BackboneMap;

use APP;
use CMenuItem;
use Zabbix\Core\CModule;

class Module extends CModule {

	public function init(): void {
		$menu = APP::Component()->get('menu.main');

		if ($menu !== null) {
			$menu->findOrAdd(_('Monitoring'))
				->getSubMenu()
				->insertAfter(_('Maps'), (new CMenuItem('Mapa de rotas'))->setAction('bbmap.view'));
		}
	}
}
