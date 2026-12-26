<?php

namespace Modules\BackboneMap\Actions;

use API;
use Modules\BackboneMap\Includes\Store;

/**
 * Cópia de tudo que foi cadastrado no mapa. Hosts vão pelo nome técnico, para valer também em outro Zabbix.
 */
class MapBackup extends Base {

	protected function init(): void {
		$this->disableCsrfValidation();
	}

	protected function checkInput(): bool {
		return true;
	}

	protected function checkPermissions(): bool {
		return $this->canEdit();
	}

	protected function doAction(): void {
		$objects = Store::getObjects();
		$infos = Store::getInfos();
		$hostids = [];

		foreach ($objects as $object) {
			$hostids[] = $object['hostid'];
			foreach ($object['links'] as $link) {
				array_push($hostids, ...array_values(array_column($link, 'hostid')));
			}
		}

		$hostids = array_values(array_unique(array_filter($hostids)));
		$hosts = $hostids
			? API::Host()->get(['output' => ['hostid', 'host'], 'hostids' => $hostids, 'preservekeys' => true])
			: [];
		$hidden = 0;
		$result = [];

		foreach ($objects as $objectid => $object) {
			$links = [];

			foreach ($object['links'] as $link) {
				$clean = [];

				foreach ($link as $side => $end) {
					if (!isset($hosts[$end['hostid']])) {
						$hidden++;
						continue;
					}

					$clean[$side] = ['host' => $hosts[$end['hostid']]['host']] + array_diff_key($end, ['hostid' => true]);
				}

				if ($clean) {
					$links[] = $clean;
				}
			}

			if ($object['hostid'] && !isset($hosts[$object['hostid']])) {
				$hidden++;
			}

			$result[] = [
				'layerid' => $object['layerid'],
				'type' => (int) $object['type'],
				'name' => $object['name'],
				'grp' => $object['grp'],
				'descr' => $object['descr'],
				'color' => $object['color'],
				'width' => (int) $object['width'],
				'host' => $hosts[$object['hostid']]['host'] ?? null,
				'geom' => $object['geom'],
				'links' => $links,
				'info' => (object) ($infos[$objectid] ?? [])
			];
		}

		$this->json([
			'format' => 'bbmap-backup',
			'version' => 1,
			'created' => date('c'),
			'hidden' => $hidden,
			'layers' => Store::getLayers(),
			'objects' => $result,
			'animation' => Store::getConfig('animation'),
			'sound' => Store::getConfig('sound')
		]);
	}
}
