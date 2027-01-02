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
		$groups = Store::getGroups();
		$hostids = [];

		foreach ($groups as $group) {
			array_push($hostids, ...array_values(array_column($group['lag'], 'hostid')));
		}

		foreach ($objects as $object) {
			array_push($hostids, $object['hostid'], ...($infos[$object['objectid']]['hosts'] ?? []), ...($infos[$object['objectid']]['env'] ?? []));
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

				// Em serviço a posição diz de qual local é a porta.
				if ($clean || $object['type'] == Store::TYPE_SERVICE) {
					$links[] = $clean;
				}
			}

			if ($object['hostid'] && !isset($hosts[$object['hostid']])) {
				$hidden++;
			}

			$info = $infos[$objectid] ?? [];
			$others = [];
			$rack = [];

			foreach ($info['rack'] ?? [] as $hostid => $unit) {
				if (isset($hosts[$hostid])) {
					$rack[$hosts[$hostid]['host']] = $unit;
				}
			}

			$spot = [];
			foreach ($info['spot'] ?? [] as $hostid => $rackid) {
				if (isset($hosts[$hostid])) {
					$spot[$hosts[$hostid]['host']] = $rackid;
				}
			}

			foreach ($info['hosts'] ?? [] as $hostid) {
				if (isset($hosts[$hostid])) {
					$others[] = $hosts[$hostid]['host'];
				}
				else {
					$hidden++;
				}
			}

			$env = [];
			foreach ($info['env'] ?? [] as $hostid) {
				if (isset($hosts[$hostid])) {
					$env[] = $hosts[$hostid]['host'];
				}
				else {
					$hidden++;
				}
			}
			unset($info['hosts'], $info['rack'], $info['spot'], $info['env']);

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
				'info' => (object) $info
			] + ($others ? ['hosts' => $others] : []) + ($rack ? ['rack' => (object) $rack] : []) + ($spot ? ['spot' => (object) $spot] : []) + ($env ? ['env' => $env] : []);
		}

		// As rotas de cada caminho vão pela posição na lista de cima: os números mudam ao restaurar.
		$places = array_flip(array_map('strval', array_keys($objects)));

		foreach ($groups as &$group) {
			foreach ($group['lag'] as $side => &$end) {
				if (isset($hosts[$end['hostid']])) {
					$end = ['host' => $hosts[$end['hostid']]['host']] + array_diff_key($end, ['hostid' => true]);
				}
				else {
					unset($group['lag'][$side]);
					$hidden++;
				}
			}
			unset($end);

			foreach ($group['paths'] as &$path) {
				foreach ($path as &$member) {
					$pair = isset($member['pair'])
						? ['pair' => array_key_first(Store::memberLinks($member, $objects[$member['route']]['links'] ?? [])) ?? -1]
						: [];
					$member = ['object' => $places[$member['route']] ?? null] + $pair;
				}
				unset($member);
			}
			unset($path);

			$group['lag'] = (object) $group['lag'];
		}
		unset($group);

		$this->json([
			'format' => 'bbmap-backup',
			'version' => 1,
			'created' => date('c'),
			'hidden' => $hidden,
			'layers' => Store::getLayers(),
			'objects' => $result,
			'groups' => array_values($groups),
			'animation' => Store::getConfig('animation'),
			'sound' => Store::getConfig('sound')
		]);
	}
}
