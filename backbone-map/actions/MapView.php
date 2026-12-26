<?php

namespace Modules\BackboneMap\Actions;

use CControllerResponseData;
use CCsrfTokenHelper;
use CSettingsHelper;
use Modules\BackboneMap\Includes\Store;

class MapView extends Base {

	protected function init(): void {
		$this->disableCsrfValidation();
	}

	protected function checkInput(): bool {
		return true;
	}

	protected function doAction(): void {
		Store::ensureTables();

		$providers = getTileProviders();
		$provider = CSettingsHelper::get(CSettingsHelper::GEOMAPS_TILE_PROVIDER);

		if ($provider === '') {
			$tiles = [
				'url' => CSettingsHelper::get(CSettingsHelper::GEOMAPS_TILE_URL),
				'max_zoom' => (int) CSettingsHelper::get(CSettingsHelper::GEOMAPS_MAX_ZOOM),
				'attribution' => htmlspecialchars(CSettingsHelper::get(CSettingsHelper::GEOMAPS_ATTRIBUTION), ENT_NOQUOTES, 'UTF-8')
			];
		}
		else {
			$tile = $providers[$provider] ?? reset($providers);
			$tiles = [
				'url' => $tile['geomaps_tile_url'],
				'max_zoom' => (int) $tile['geomaps_max_zoom'],
				'attribution' => $tile['geomaps_attribution']
			];
		}

		$response = new CControllerResponseData([
			'config' => [
				'can_edit' => $this->canEdit(),
				'tiles' => $tiles,
				'csrf' => [
					'name' => CCsrfTokenHelper::CSRF_TOKEN_NAME,
					'edit' => CCsrfTokenHelper::get('bbmap.edit')
				]
			]
		]);
		$response->setTitle('Mapa de rotas');
		$this->setResponse($response);
	}
}
