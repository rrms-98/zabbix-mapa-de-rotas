<?php

namespace Modules\BackboneMap\Actions;

use API;
use Modules\BackboneMap\Includes\Store;

/**
 * Camadas e objetos. Portas de hosts que o usuário não pode ver saem sem identificação.
 */
class MapData extends Base {

	protected function init(): void {
		$this->disableCsrfValidation();
	}

	protected function checkInput(): bool {
		return true;
	}

	protected function doAction(): void {
		$objects = Store::getObjects();
		$infos = Store::getInfos();
		$hostids = [];

		foreach ($objects as $object) {
			if ($object['hostid']) {
				$hostids[$object['hostid']] = true;
			}
			foreach ($object['links'] as $link) {
				foreach ($link as $end) {
					$hostids[$end['hostid']] = true;
				}
			}
		}

		$hosts = $hostids
			? API::Host()->get(['output' => ['hostid', 'name'], 'hostids' => array_keys($hostids), 'preservekeys' => true])
			: [];

		foreach ($objects as $objectid => &$object) {
			$object['info'] = (object) ($infos[$objectid] ?? []);
			$object['type'] = (int) $object['type'];
			$object['width'] = (int) $object['width'];
			$object['length_m'] = (int) $object['length_m'];

			if ($object['hostid']) {
				$object['host_name'] = $hosts[$object['hostid']]['name'] ?? null;
			}

			foreach ($object['links'] as $index => &$link) {
				foreach ($link as &$end) {
					$end = isset($hosts[$end['hostid']])
						? $end + ['host_name' => $hosts[$end['hostid']]['name']]
						: ['keep' => $index];
				}
				unset($end);
			}
			unset($link);
		}
		unset($object);

		$this->json(['animation' => Store::getConfig('animation'), 'sound' => Store::getConfig('sound'), 'layers' => Store::getLayers(), 'objects' => array_values($objects)]);
	}
}
